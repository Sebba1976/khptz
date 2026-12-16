import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfigStore, NAMES, validateConfig, validateKey } from '../src/config.mjs';
import { ObsSetup, chooseDisplay } from '../src/setup.mjs';
import { SwitchingEngine } from '../src/engine.mjs';
import { MotionController } from '../src/motion.mjs';
import { CameraApi } from '../src/camera.mjs';
import { FakeOBS, temporaryStore } from './helpers.mjs';

function engineFixture(t) {
  const store=temporaryStore(t),obs=new FakeOBS(),calls=obs.calls;
  const camera={preset:async n=>calls.push({type:'preset',n})};
  const setup=new ObsSetup(obs,store,{wait:async()=>{},enumerateDisplays:async()=>[]});
  const waits=[];const engine=new SwitchingEngine({obs,camera,store,setup,wait:async ms=>waits.push(ms)});
  return {store,obs,camera,setup,engine,calls,waits};
}
test('freeze frame is on Program before camera moves and fades to live after the wait',async t=>{
  const {engine,calls,waits}=engineFixture(t);await engine.preset(2);
  const scenes=calls.filter(x=>x.type==='SetCurrentProgramScene');
  assert.deepEqual(scenes.map(x=>x.sceneName),[NAMES.freeze,NAMES.camera]);
  assert.ok(calls.findIndex(x=>x.type==='GetSourceScreenshot')<calls.findIndex(x=>x.type==='preset'));
  assert.ok(calls.findIndex(x=>x.type==='SetCurrentProgramScene'&&x.sceneName===NAMES.freeze)<calls.findIndex(x=>x.type==='preset'));
  assert.ok(waits.includes(3000));assert.equal(calls.find(x=>x.type==='SetCurrentSceneTransition').transitionName,'Localized cut');
});
test('black mode covers movement and honors per-key timing',async t=>{
  const {engine,calls,waits}=engineFixture(t);await engine.preset(3,{transitionMode:'black',holdMs:4800});
  assert.deepEqual(calls.filter(x=>x.type==='SetCurrentProgramScene').map(x=>x.sceneName),[NAMES.black,NAMES.camera]);
  assert.ok(waits.includes(4800));assert.ok(!calls.some(x=>x.type==='GetSourceScreenshot'));
});
test('failed preset stays covered in either mode',async t=>{
  for(const transitionMode of ['freeze','black']) {
    const {engine,camera,obs}=engineFixture(t);camera.preset=async()=>{throw Error('Camera offline');};
    await assert.rejects(engine.preset(2,{transitionMode}),/offline/);
    assert.equal(obs.current,transitionMode==='freeze'?NAMES.freeze:NAMES.black);
  }
});
test('screenshot failure prevents any camera movement',async t=>{
  const {engine,obs,calls}=engineFixture(t);const original=obs.call.bind(obs);
  obs.call=async(type,data)=>type==='GetSourceScreenshot'?{}:original(type,data);
  await assert.rejects(engine.preset(1),/capture/);assert.ok(!calls.some(x=>x.type==='preset'));
});
test('latest queued preset wins without revealing intermediate movement',async t=>{
  const {engine,calls}=engineFixture(t);await Promise.all([engine.preset(1),engine.preset(2),engine.preset(6)]);
  assert.deepEqual(calls.filter(x=>x.type==='preset').map(x=>x.n),[6]);
  assert.equal(calls.filter(x=>x.type==='SetCurrentProgramScene'&&x.sceneName===NAMES.camera).length,1);
});
test('Share arriving during a move cancels the reveal to camera',async t=>{
  const {engine,calls,store}=engineFixture(t);let shared;
  engine.wait=async ms=>{if(ms===store.config.presetHoldMs)shared=engine.share();};
  await engine.preset(1);await shared;
  assert.deepEqual(calls.filter(x=>x.type==='SetCurrentProgramScene').map(x=>x.sceneName),[NAMES.freeze,NAMES.share]);
});
test('rapid Share double press toggles using actual queued OBS state',async t=>{
  const {engine,obs}=engineFixture(t);await Promise.all([engine.share(),engine.share()]);assert.equal(obs.current,NAMES.camera);
});
test('FTB restores the actual previous display',async t=>{
  const {engine,obs}=engineFixture(t);obs.current=NAMES.share;await engine.toggleBlack();assert.equal(obs.current,NAMES.black);await engine.toggleBlack();assert.equal(obs.current,NAMES.share);
});
test('controls refuse a different OBS collection',async t=>{
  const {engine,obs,calls}=engineFixture(t);obs.collection='Another service';await assert.rejects(engine.preset(1),/collection/);assert.ok(!calls.some(x=>x.type==='preset'));
});
test('automatic setup creates actual capture sources, fits them, and is idempotent',async t=>{
  const {store,setup,obs}=engineFixture(t);await setup.apply();await setup.apply();
  assert.equal(obs.inputs.size,3);assert.equal(obs.scenes.size,4);
  assert.equal(obs.inputs.get(NAMES.usb).settings.video_device_id,'usb-ptz');
  assert.equal(obs.inputs.get(NAMES.usb).settings.deactivate_when_not_showing,false);
  assert.equal(obs.inputs.get(NAMES.display).settings.monitor_id,'display3');
  assert.equal(store.config.setupComplete,true);assert.equal(store.config.displayId,'display3');
  assert.ok(obs.calls.some(x=>x.type==='SetSceneItemTransform'&&x.sceneItemTransform.boundsWidth===1920));
});
test('setup refuses active outputs',async t=>{
  const {setup,obs}=engineFixture(t);obs.virtual=true;await assert.rejects(setup.apply(),/Stop OBS/);assert.equal(obs.inputs.size,0);
});
test('ambiguous USB cameras require one selection',async t=>{
  const {setup,obs}=engineFixture(t);obs.cameras=[{itemName:'Webcam A',itemValue:'a'},{itemName:'Webcam B',itemValue:'b'}];
  await assert.rejects(setup.apply(),/Choose the USB/);await setup.apply({usbDevice:'b'});assert.equal(obs.inputs.get(NAMES.usb).settings.video_device_id,'b');
});
test('disconnected selected monitor is not silently replaced',async t=>{
  const {setup}=engineFixture(t);await assert.rejects(setup.apply({displayId:'missing'}),/disconnected/);
});
test('display order uses Windows number rather than enumeration order',()=>{
  assert.equal(chooseDisplay([{itemName:'Other',itemValue:'\\\\.\\DISPLAY3'},{itemName:'Other',itemValue:'\\\\.\\DISPLAY1'}]).itemValue,'\\\\.\\DISPLAY3');
});
test('config persistence preserves secrets locally and redacts them in dashboard',t=>{
  const store=temporaryStore(t);store.update({obsPassword:'secret',cameraPassword:'also-secret'});
  const reloaded=new ConfigStore(store.directory);assert.equal(reloaded.config.obsPassword,'secret');
  assert.ok(!JSON.stringify(store.publicData()).includes('secret'));assert.equal(store.publicData().hasObsPassword,true);
});
test('invalid settings cannot mutate config or button state',t=>{
  const store=temporaryStore(t);assert.throws(()=>store.update({panSpeed:500}),/1–20/);assert.equal(store.config.panSpeed,8);
  assert.throws(()=>validateConfig({obsUrl:'ws://remote.example:4455'}),/localhost/);
  assert.throws(()=>validateKey({mode:'eval'}),/action/);
  assert.throws(()=>validateKey({mode:'preset',preset:-1}),/Preset/);
  assert.throws(()=>store.button('B','../oops',{mode:'noop'}),/slot/);
});
test('motion stop follows start even when HTTP start is delayed',async()=>{
  const calls=[];let started;const startReached=new Promise(r=>started=r);let finish;
  const camera={panTilt:async cmd=>{calls.push(cmd);if(cmd==='up'){started();await new Promise(r=>finish=r);}}};
  const motion=new MotionController(camera);const start=motion.start('one','ptz','up');await startReached;const stop=motion.stop('one');finish();await Promise.all([start,stop]);assert.deepEqual(calls,['up','ptzstop']);
});
test('old key release cannot stop a newer owner',async()=>{
  const calls=[];const motion=new MotionController({panTilt:async cmd=>calls.push(cmd)});
  await motion.start('first','ptz','up');await motion.start('second','ptz','left');await motion.stop('first');assert.equal(calls.at(-1),'left');await motion.stop('second');assert.equal(calls.at(-1),'ptzstop');
});
test('watchdog sends camera stop without key release',async()=>{
  const calls=[];const motion=new MotionController({zoom:async cmd=>calls.push(cmd)},{timeout:20});
  await motion.start('one','zoom','zoomin');await new Promise(r=>setTimeout(r,70));assert.deepEqual(calls,['zoomin','zoomstop']);
});
test('failed start response still sends a stop in case the motor received the command',async()=>{
  const calls=[];const motion=new MotionController({panTilt:async cmd=>{calls.push(cmd);if(cmd==='up')throw Error('Response lost');}});
  await assert.rejects(motion.start('one','ptz','up'),/lost/);assert.deepEqual(calls,['up','ptzstop']);assert.equal(motion.active.size,0);
});
test('transient stop failure is retried',async()=>{
  let stops=0;const motion=new MotionController({panTilt:async cmd=>{if(cmd==='ptzstop'&&++stops===1)throw Error('Transient network failure');}});
  await motion.start('one','ptz','up');await motion.stop('one');assert.equal(stops,2);
});
test('CGI preset and diagonal commands preserve original camera protocol',async()=>{
  const urls=[];const camera=new CameraApi(()=>({cameraUrl:'192.168.100.88',panSpeed:8,tiltSpeed:6,zoomSpeed:0}),async u=>{urls.push(String(u));return{ok:true};});
  await camera.preset(6);await camera.panTilt('leftup');await camera.zoom('zoomstop');
  assert.ok(urls[0].endsWith('?ptzcmd&poscall&6'));assert.ok(urls[1].endsWith('?ptzcmd&leftup&8&6'));assert.ok(urls[2].endsWith('?ptzcmd&zoomstop&0'));
});
