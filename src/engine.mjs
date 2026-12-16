import { writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { NAMES } from './config.mjs';
import { sleep } from './setup.mjs';

export class SwitchingEngine {
  constructor({ obs, camera, store, setup, wait = sleep, notify = () => {} }) {
    Object.assign(this, { obs, camera, store, setup, wait, notify });
    this.chain = Promise.resolve(); this.generation = 0; this.busy = false;
    this.status = 'Ready'; this.previous = NAMES.camera;
  }
  queue(operation) {
    const run = this.chain.then(async () => { this.busy = true; try { return await operation(); } finally { this.busy = false; } });
    this.chain = run.catch(error => this.report(`Error: ${error.message}`));
    return run;
  }
  report(message) { this.status = message; this.notify(message); }
  async current() { return (await this.obs.call('GetCurrentProgramScene')).currentProgramSceneName; }
  async transition(sceneName, duration, cut = false) {
    const { transitions } = await this.obs.call('GetSceneTransitionList');
    const transition = transitions.find(x => x.transitionKind === (cut ? 'cut_transition' : 'fade_transition'));
    if (!transition) throw Error('OBS needs its standard Cut and Fade transitions');
    await this.obs.call('SetCurrentSceneTransition', { transitionName: transition.transitionName });
    if (!cut) await this.obs.call('SetCurrentSceneTransitionDuration', { transitionDuration: duration });
    await this.obs.call('SetCurrentProgramScene', { sceneName });
    await this.wait(cut ? 80 : duration + 80);
  }
  async holdFrame() {
    const sourceName = await this.current();
    // Keep the current hold image when consecutive presets arrive while the camera is hidden.
    if (sourceName === NAMES.freeze || sourceName === NAMES.black) return;
    const { imageData } = await this.obs.call('GetSourceScreenshot', { sourceName, imageFormat: 'png' });
    if (!imageData?.startsWith('data:image/png;base64,')) throw Error('OBS could not capture the held frame; camera has not moved');
    const directory = join(this.store.directory, 'frames'); await mkdir(directory, { recursive: true });
    const file = join(directory, `${randomUUID()}.png`);
    await writeFile(file, Buffer.from(imageData.split(',')[1], 'base64'));
    await this.obs.call('SetInputSettings', { inputName: NAMES.still, inputSettings: { file, unload: false }, overlay: true });
    // Allow OBS's image source to reload. It remains loaded when hidden.
    await this.wait(180);
    await this.setup.fit(NAMES.freeze, NAMES.still);
    await this.transition(NAMES.freeze, 0, true);
    // Retain the current image and the previous image until OBS has released it.
    const files = await readdir(directory, { withFileTypes: true });
    const old = files.filter(x => x.isFile() && /^[a-f0-9-]+\.png$/.test(x.name) && x.name !== file.split(/[\\/]/).at(-1));
    for (const entry of old) await unlink(join(directory, entry.name)).catch(() => {});
  }
  preset(number, options = {}) {
    if (!Number.isInteger(Number(number)) || number < 1 || number > 255) return Promise.reject(Error('Invalid preset'));
    const generation = ++this.generation;
    return this.queue(async () => {
      if (generation !== this.generation) return;
      await this.setup.requireCollection();
      const cfg = this.store.config;
      this.report(`Preparing preset ${number}`);
      if ((options.transitionMode || cfg.transitionMode) === 'freeze') await this.holdFrame();
      else await this.transition(NAMES.black, cfg.fadeBlackMs);
      if (generation !== this.generation) return;
      this.report(`Moving to preset ${number}`);
      try { await this.camera.preset(number); }
      catch (error) { this.report('Camera command failed; output remains covered'); throw error; }
      // HTTP acknowledgement is not motor-position completion. User calibrates this per preset.
      const hold = Number(options.holdMs ?? cfg.presetHoldMs);
      if (!Number.isFinite(hold) || hold < 250 || hold > 60000) throw Error('Preset wait must be 250–60000 ms');
      await this.wait(hold);
      if (generation !== this.generation) return;
      await this.transition(NAMES.camera, cfg.fadeReturnMs);
      this.report(`Preset ${number} live`);
    });
  }
  share() {
    ++this.generation;
    return this.queue(async () => {
      await this.setup.requireCollection();
      const current = await this.current();
      const target = current === NAMES.share ? NAMES.camera : NAMES.share;
      await this.transition(target, this.store.config.shareFadeMs);
      this.report(target === NAMES.share ? 'Selected display live' : 'Camera live');
    });
  }
  cameraOnly() {
    ++this.generation;
    return this.queue(async () => {
      await this.setup.requireCollection(); await this.transition(NAMES.camera, this.store.config.fadeReturnMs); this.report('Camera live');
    });
  }
  toggleBlack() {
    ++this.generation;
    return this.queue(async () => {
      await this.setup.requireCollection(); const current = await this.current();
      let target;
      if (current === NAMES.black) target = this.previous;
      else { this.previous = [NAMES.camera,NAMES.share].includes(current) ? current : NAMES.camera; target = NAMES.black; }
      await this.transition(target, this.store.config.fadeBlackMs); this.report(target === NAMES.black ? 'Output black' : 'Output restored');
    });
  }
  async ensureVirtualCamera() {
    if (this.virtualStarting) return this.virtualStarting;
    this.virtualStarting = (async () => {
      await this.setup.requireCollection();
      let status = await this.obs.call('GetVirtualCamStatus');
      if (!status.outputActive) {
        await this.obs.call('StartVirtualCam');
        for (let attempt = 0; attempt < 30 && !status.outputActive; attempt++) {
          await this.wait(200); status = await this.obs.call('GetVirtualCamStatus');
        }
      }
      if (!status.outputActive) throw Error('OBS Virtual Camera did not start. Check the Virtual Camera controls in OBS.');
      this.report('Virtual Camera running — choose it in Zoom');
    })().finally(() => { this.virtualStarting = null; });
    return this.virtualStarting;
  }
}
