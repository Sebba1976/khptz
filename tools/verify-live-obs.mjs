/** Opt-in verification against local OBS; camera commands are replaced with a stub. */
import assert from 'node:assert/strict';
import { ConfigStore, NAMES } from '../src/config.mjs';
import { ObsWebSocket } from '../src/obs.mjs';
import { ObsSetup } from '../src/setup.mjs';
import { SwitchingEngine } from '../src/engine.mjs';
if (!process.argv.includes('--run')) throw Error('Pass --run to verify the configured local KH Studio collection. No Ethernet camera commands are sent.');
const store=new ConfigStore(),obs=new ObsWebSocket(()=>store.config),setup=new ObsSetup(obs,store);
let original,wasVirtual=false,startedVirtual=false;
try {
  await setup.requireCollection();original=(await obs.call('GetCurrentProgramScene')).currentProgramSceneName;
  wasVirtual=(await obs.call('GetVirtualCamStatus')).outputActive;
  const source=await obs.call('GetInputSettings',{inputName:NAMES.usb});assert.ok(source.inputSettings.video_device_id);
  const display=await obs.call('GetInputSettings',{inputName:NAMES.display});assert.ok(display.inputSettings.monitor_id || display.inputSettings.monitor !== undefined);
  let moves=0;
  const camera={preset:async()=>{
    const scene=(await obs.call('GetCurrentProgramScene')).currentProgramSceneName;
    assert.ok([NAMES.freeze,NAMES.black].includes(scene));
    if(scene===NAMES.freeze) {
      const shot=await obs.call('GetSourceScreenshot',{sourceName:NAMES.freeze,imageFormat:'png'});
      assert.ok(shot.imageData.length>100);console.log('PASS: held frame rendered by real OBS before simulated move');
    }
    moves++;
  }};
  const engine=new SwitchingEngine({obs,camera,setup,store});
  await engine.preset(1,{transitionMode:'freeze',holdMs:250});assert.equal(await engine.current(),NAMES.camera);
  await engine.preset(2,{transitionMode:'black',holdMs:250});assert.equal(await engine.current(),NAMES.camera);
  await engine.share();assert.equal(await engine.current(),NAMES.share);await engine.share();assert.equal(await engine.current(),NAMES.camera);
  await engine.toggleBlack();assert.equal(await engine.current(),NAMES.black);await engine.toggleBlack();assert.equal(await engine.current(),NAMES.camera);
  if(!wasVirtual){startedVirtual=true;await engine.ensureVirtualCamera();}
  assert.equal((await obs.call('GetVirtualCamStatus')).outputActive,true);
  console.log(`PASS: ${moves} simulated presets, both transitions, Share round trip, FTB restore and Virtual Camera against installed OBS`);
} finally {
  if(startedVirtual){await obs.call('StopVirtualCam').catch(()=>{});for(let i=0;i<30;i++){if(!(await obs.call('GetVirtualCamStatus')).outputActive)break;await new Promise(r=>setTimeout(r,200));}}
  if(original)await obs.call('SetCurrentProgramScene',{sceneName:original}).catch(()=>{});
  obs.close();
}
