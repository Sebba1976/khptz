import { NAMES } from './config.mjs';
import { windowsDisplays } from './platform.mjs';
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export function chooseDisplay(items, requested = '') {
  const available = items.filter(x => x.itemEnabled !== false && x.itemValue !== 'DUMMY');
  if (!available.length) throw Error('OBS found no displays');
  if (requested) {
    const selected = available.find(x => String(x.itemValue) === String(requested));
    if (!selected) throw Error('The selected display is disconnected. Choose another display.');
    return selected;
  }
  // OBS enumeration order need not match Windows screen numbers. Prefer DISPLAYn in IDs/names.
  const screenNumber = x => {
    if (x.screenNumber) return x.screenNumber;
    const text = `${x.itemValue} ${x.itemName}`;
    const match = /DISPLAY\s*(\d+)/i.exec(text) || /(?:display|screen|monitor)\s*(\d+)/i.exec(text);
    return match ? Number(match[1]) : -1;
  };
  return available.map((item, i) => ({ item, n: screenNumber(item), i }))
    .sort((a,b) => a.n - b.n || a.i - b.i).at(-1).item;
}
export class ObsSetup {
  constructor(obs, store, { wait = sleep, enumerateDisplays = windowsDisplays } = {}) { this.obs = obs; this.store = store; this.wait = wait; this.enumerateDisplays = enumerateDisplays; }
  async assertIdle() {
    const states = await Promise.all(['GetStreamStatus', 'GetRecordStatus', 'GetVirtualCamStatus'].map(x => this.obs.call(x)));
    if (states.some(x => x.outputActive)) throw Error('Stop OBS streaming, recording and Virtual Camera before changing the setup.');
  }
  async collection(create = false) {
    const result = await this.obs.call('GetSceneCollectionList');
    if (result.currentSceneCollectionName === NAMES.collection) return;
    await this.assertIdle();
    if ((result.sceneCollections || []).includes(NAMES.collection)) {
      await this.obs.call('SetCurrentSceneCollection', { sceneCollectionName: NAMES.collection });
    } else if (create) {
      await this.obs.call('CreateSceneCollection', { sceneCollectionName: NAMES.collection });
    } else throw Error('Run automatic OBS setup first.');
  }
  async requireCollection() {
    const r = await this.obs.call('GetSceneCollectionList');
    if (r.currentSceneCollectionName !== NAMES.collection) throw Error('Select the KH Studio v1 scene collection in OBS, or run automatic setup.');
  }
  async scene(name) {
    const { scenes } = await this.obs.call('GetSceneList');
    if (!scenes.some(x => x.sceneName === name)) await this.obs.call('CreateScene', { sceneName: name });
  }
  async input(sceneName, inputName, inputKind, settings = {}) {
    const { inputs } = await this.obs.call('GetInputList');
    const existing = inputs.find(x => x.inputName === inputName);
    if (existing && existing.unversionedInputKind !== inputKind && existing.inputKind !== inputKind) throw Error(`Source ${inputName} has an unexpected type. Rename it in OBS and rerun setup.`);
    if (!existing) await this.obs.call('CreateInput', { sceneName, inputName, inputKind, inputSettings: settings, sceneItemEnabled: true });
    else {
      if (Object.keys(settings).length) await this.obs.call('SetInputSettings', { inputName, inputSettings: settings, overlay: true });
      const { sceneItems } = await this.obs.call('GetSceneItemList', { sceneName });
      if (!sceneItems.some(x => x.sourceName === inputName)) await this.obs.call('CreateSceneItem', { sceneName, sourceName: inputName, sceneItemEnabled: true });
    }
  }
  async fit(sceneName, inputName) {
    const { baseWidth, baseHeight } = await this.obs.call('GetVideoSettings');
    const { sceneItemId } = await this.obs.call('GetSceneItemId', { sceneName, sourceName: inputName });
    await this.obs.call('SetSceneItemTransform', { sceneName, sceneItemId, sceneItemTransform: {
      alignment: 5, positionX: 0, positionY: 0, rotation: 0,
      boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0,
      boundsWidth: baseWidth, boundsHeight: baseHeight,
      cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0
    } });
  }
  async discover() {
    await this.collection(true);
    await this.scene(NAMES.camera); await this.scene(NAMES.share);
    await this.input(NAMES.camera, NAMES.usb, 'dshow_input');
    await this.input(NAMES.share, NAMES.display, 'monitor_capture', { capture_cursor: false });
    const cameras = await this.obs.call('GetInputPropertiesListPropertyItems', { inputName: NAMES.usb, propertyName: 'video_device_id' });
    // Current Windows OBS uses stable monitor_id strings. Older releases use monitor integers.
    let displays, displayProperty = 'monitor_id';
    try {
      displays = await this.obs.call('GetInputPropertiesListPropertyItems', { inputName: NAMES.display, propertyName: displayProperty });
    } catch (error) {
      if (error.code !== 601 && error.code !== 602) throw error;
      displayProperty = 'monitor';
      displays = await this.obs.call('GetInputPropertiesListPropertyItems', { inputName: NAMES.display, propertyName: displayProperty });
    }
    let windows = [];
    try { windows = await this.enumerateDisplays(); } catch { /* OBS labels/order remain usable when Windows enumeration is restricted. */ }
    const displayItems = displays.propertyItems.filter(x => x.itemEnabled !== false && x.itemValue !== 'DUMMY').map(item => {
      const match = windows.find(x => x.deviceId?.toLowerCase() === String(item.itemValue).toLowerCase());
      const screenNumber = Number(/DISPLAY(\d+)/i.exec(match?.windowsName || '')?.[1]) || undefined;
      return { ...item, ...(screenNumber ? { screenNumber, itemName: `Screen ${screenNumber} — ${item.itemName}` } : {}) };
    });
    this.discovery = {
      cameras: cameras.propertyItems.filter(x => x.itemEnabled !== false && x.itemValue && !/obs virtual camera/i.test(x.itemName)),
      displays: displayItems, displayProperty
    };
    return this.discovery;
  }
  async apply({ usbDevice, displayId } = {}) {
    await this.assertIdle();
    const found = await this.discover();
    const selected = usbDevice ?? this.store.config.usbDevice;
    let camera = found.cameras.find(x => x.itemValue === selected);
    if (selected && !camera) throw Error('The chosen USB camera is disconnected. Rediscover devices and choose another.');
    if (!camera) {
      const ptz = found.cameras.filter(x => /ptz|usb video|capture/i.test(x.itemName));
      if (ptz.length === 1) camera = ptz[0];
      else if (found.cameras.length === 1) camera = found.cameras[0];
      else throw Error(found.cameras.length ? 'Choose the USB camera from the list, then run setup.' : 'No USB camera found. Connect it and rediscover devices.');
    }
    const display = chooseDisplay(found.displays, displayId ?? this.store.config.displayId);
    for (const name of [NAMES.black, NAMES.freeze]) await this.scene(name);
    await this.input(NAMES.camera, NAMES.usb, 'dshow_input', { video_device_id: camera.itemValue, deactivate_when_not_showing: false });
    await this.input(NAMES.share, NAMES.display, 'monitor_capture', { [found.displayProperty]: display.itemValue, capture_cursor: false });
    await this.input(NAMES.freeze, NAMES.still, 'image_source', { unload: false });
    for (const [scene, source] of [[NAMES.camera,NAMES.usb], [NAMES.share,NAMES.display], [NAMES.freeze,NAMES.still]]) await this.fit(scene, source);
    for (const sceneName of [NAMES.camera,NAMES.share,NAMES.black,NAMES.freeze]) {
      // Remove per-scene overrides so a preset can reliably cut to the held frame and fade back.
      await this.obs.call('SetSceneSceneTransitionOverride', { sceneName, transitionName: null, transitionDuration: null });
    }
    const blackItems = await this.obs.call('GetSceneItemList', { sceneName: NAMES.black });
    if (blackItems.sceneItems.some(item=>item.sourceName!==NAMES.microphone)) throw Error('KH Studio - Black must have no visual sources. Remove its visual sources and rerun setup.');
    const specials = await this.obs.call('GetSpecialInputs');
    // The audio setup panel controls the dedicated microphone. Avoid an
    // unexpected global desktop/microphone mix during video-only setup.
    for (const inputName of Object.values(specials).filter(x => typeof x === 'string' && x)) await this.obs.call('SetInputMute', { inputName, inputMuted: true });
    await this.obs.call('SetInputMute', { inputName: NAMES.usb, inputMuted: true });
    await this.obs.call('SetCurrentProgramScene', { sceneName: NAMES.camera });
    this.store.update({ usbDevice: camera.itemValue, displayId: String(display.itemValue), setupComplete: true });
    return { camera: camera.itemName, display: display.itemName, collection: NAMES.collection, message: 'Scenes and capture sources are ready. Start Virtual Camera, then choose OBS Virtual Camera in Zoom.' };
  }
}
