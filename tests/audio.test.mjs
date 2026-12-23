import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {AudioRouting,chooseCable,audioChoices,MICROPHONE,audioDevices,audioSnapshot} from '../src/audio-routing.mjs';
import {ObsSetup} from '../src/setup.mjs';
import {NAMES,ConfigStore} from '../src/config.mjs';
import {FakeOBS,temporaryStore} from './helpers.mjs';
import {backupBeforeUpdate,backupDirectoryBeforeUpdate} from '../src/update-backup.mjs';
import {inspectBackup} from '../src/backups.mjs';
import {createApplication} from '../src/app.mjs';
import {captureObsTemplate,provisionObs} from '../src/machine-settings.mjs';
export const AUDIO_DEVICES=[{id:'cable-render',name:'CABLE Input (VB-Audio Virtual Cable)',flow:'render'},{id:'cable-capture',name:'CABLE Output (VB-Audio Virtual Cable)',flow:'capture'},{id:'physical-mic',name:'USB mixer',flow:'capture'}];
export class AudioOBS extends FakeOBS{
  constructor(){super();this.parameters={};this.monitoring={};this.muted={};}
  async call(type,data={}){
    if(type==='GetInputSettings')return {inputSettings:this.inputs.get(data.inputName)?.settings||{}};
    if(type==='GetInputAudioMonitorType'){if(['image_source','monitor_capture'].includes(this.inputs.get(data.inputName)?.kind))throw Object.assign(Error('The specified input does not support audio.'),{code:604});return {monitorType:this.monitoring[data.inputName]||'OBS_MONITORING_TYPE_NONE'};}
    if(type==='SetInputAudioMonitorType')this.monitoring[data.inputName]=data.monitorType;
    if(type==='SetInputMute')this.muted[data.inputName]=data.inputMuted;
    if(type==='GetInputMute')return {inputMuted:this.muted[data.inputName]||false};
    if(type==='SetProfileParameter')this.parameters[data.parameterName]=data.parameterValue;
    if(type==='GetProfileParameter')return {parameterValue:this.parameters[data.parameterName]||null};
    return super.call(type,data);
  }
}
test('virtual cable requires both active endpoints and never offers itself as a microphone',()=>{
  assert.equal(chooseCable(AUDIO_DEVICES).render.id,'cable-render');assert.throws(()=>chooseCable(AUDIO_DEVICES.slice(1)),/not both active/);assert.throws(()=>chooseCable([...AUDIO_DEVICES,AUDIO_DEVICES[0]]),/not both active/);assert.deepEqual(audioChoices(AUDIO_DEVICES).microphones.map(x=>x.id),['physical-mic']);
});
test('automatic PC input prefers Windows communications/recording roles and never selects a cable or loopback',()=>{
  const webcam={id:'webcam',name:'Webcam microphone',flow:'capture'},line={id:'pc-line',name:'PC line input',flow:'capture',defaultRecording:true},room={id:'room-feed',name:'PC microphone input',flow:'capture',defaultCommunications:true};
  assert.equal(audioChoices([...AUDIO_DEVICES,webcam,line,room]).automaticMicrophone.id,'room-feed');
  assert.equal(audioChoices([{...AUDIO_DEVICES[1],defaultCommunications:true},webcam,line]).automaticMicrophone.id,'pc-line');
  assert.equal(audioChoices([{id:'mix',name:'Stereo Mix',flow:'capture',defaultCommunications:true},webcam]).automaticMicrophone.id,'webcam');
  assert.equal(audioChoices([webcam]).automaticMicrophone.id,'webcam');assert.equal(audioChoices([webcam,{...room,defaultCommunications:false}]).automaticMicrophone,null);assert.equal(audioChoices([]).automaticMicrophone,null);
});
test('automatic setup mixes the PC default input with existing OBS media and saves a concrete device',async t=>{
  const store=temporaryStore(t),obs=new AudioOBS(),setup=new ObsSetup(obs,store,{enumerateDisplays:async()=>[]});await setup.apply();await setup.input(NAMES.share,'Existing media','ffmpeg_source',{local_file:'presentation.mp4'});obs.muted['Existing media']=false;
  const devices=[...AUDIO_DEVICES,{id:'pc-line',name:'PC mic/line input',flow:'capture',defaultCommunications:true,defaultRecording:true}],route=new AudioRouting(obs,store,setup,{enumerate:async()=>devices,restart:async()=>{},persist:async()=>{}});
  const result=await route.configure();assert.equal(result.microphone,'PC mic/line input');assert.equal(store.config.audioMicrophoneId,'pc-line');assert.equal(obs.inputs.get(MICROPHONE).settings.device_id,'pc-line');assert.equal(obs.monitoring[MICROPHONE],'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT');assert.equal(obs.muted[MICROPHONE],false);assert.equal(obs.monitoring['Existing media'],'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT');assert.equal(obs.muted['Existing media'],false);assert.equal(obs.inputs.get('Existing media').settings.local_file,'presentation.mp4');
  for(const scene of [NAMES.camera,NAMES.share,NAMES.freeze,NAMES.black])assert.equal(obs.scenes.get(scene).filter(x=>x.sourceName===MICROPHONE).length,1);
  await route.configure({microphoneId:'physical-mic'});await route.configure();assert.equal(store.config.audioMicrophoneId,'physical-mic','Previously saved manual selections must survive an omitted choice');await route.configure({microphoneId:'auto'});assert.equal(store.config.audioMicrophoneId,'pc-line');assert.equal(new ConfigStore(store.directory).config.audioMicrophoneId,'pc-line');
});
test('ambiguous auto input fails before changing OBS and explicit OBS-only setup remains supported',async t=>{
  const store=temporaryStore(t),obs=new AudioOBS(),setup=new ObsSetup(obs,store,{enumerateDisplays:async()=>[]});await setup.apply();obs.calls=[];const devices=[...AUDIO_DEVICES,{id:'other',name:'Other microphone',flow:'capture'}],route=new AudioRouting(obs,store,setup,{enumerate:async()=>devices,restart:async()=>{},persist:async()=>{}});
  await assert.rejects(()=>route.configure({microphoneId:'auto'}),/No unambiguous PC/);assert.ok(!obs.calls.some(x=>/^(Set|Create)/.test(x.type)));assert.equal(store.config.audioEnabled,false);assert.ok(!obs.inputs.has(MICROPHONE));await route.configure({microphoneId:''});await route.configure();assert.equal(store.config.audioMicrophoneId,'');assert.ok(!obs.inputs.has(MICROPHONE));
});
test('routing status detects a muted, misrouted or disconnected PC input instead of reporting a working room feed',async t=>{
  const store=temporaryStore(t),obs=new AudioOBS(),setup=new ObsSetup(obs,store,{enumerateDisplays:async()=>[]});await setup.apply();let devices=AUDIO_DEVICES;const route=new AudioRouting(obs,store,setup,{enumerate:async()=>devices,restart:async()=>{},persist:async()=>{}});await route.configure({microphoneId:'auto'});await route.check();assert.equal(route.status.ready,true);
  obs.muted[MICROPHONE]=true;await route.check();assert.equal(route.status.ready,false);assert.match(route.status.message,/muted/);obs.muted[MICROPHONE]=false;obs.monitoring[MICROPHONE]='OBS_MONITORING_TYPE_NONE';await route.check();assert.equal(route.status.ready,false);assert.match(route.status.message,/not routed/);obs.monitoring[MICROPHONE]='OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT';devices=AUDIO_DEVICES.slice(0,2);route.checkedAt=0;await route.check();assert.equal(route.status.ready,false);assert.match(route.status.message,/disconnected/);
});
test('audio config routes mic on all pages, preserves video setup and excludes feedback sources',async t=>{
  const store=temporaryStore(t),obs=new AudioOBS(),setup=new ObsSetup(obs,store,{enumerateDisplays:async()=>[]});await setup.apply();
  await setup.input(NAMES.share,'Presentation','ffmpeg_source',{});await setup.input(NAMES.share,'Desktop','wasapi_output_capture',{device_id:'speakers'});await setup.input(NAMES.camera,'Cable feedback','wasapi_input_capture',{device_id:'cable-capture'});await setup.input(NAMES.camera,'Default mic','wasapi_input_capture',{device_id:'default'});
  let restarts=0;const route=new AudioRouting(obs,store,setup,{enumerate:async()=>AUDIO_DEVICES,restart:async()=>{assert.equal(obs.muted[MICROPHONE],true);assert.equal(obs.monitoring.Presentation,'OBS_MONITORING_TYPE_NONE');restarts++;},persist:async()=>{}});const result=await route.configure({microphoneId:'physical-mic'});
  assert.equal(restarts,1);assert.equal(result.ready,true);assert.equal(obs.parameters.MonitoringDeviceId,'cable-render');assert.equal(store.config.audioMicrophoneId,'physical-mic');assert.equal(obs.inputs.get(MICROPHONE).settings.device_id,'physical-mic');assert.equal(obs.muted[MICROPHONE],false);
  for(const scene of [NAMES.camera,NAMES.share,NAMES.freeze,NAMES.black])assert.equal(obs.scenes.get(scene).filter(x=>x.sourceName===MICROPHONE).length,1);
  for(const name of ['Desktop','Cable feedback','Default mic'])assert.equal(obs.monitoring[name],'OBS_MONITORING_TYPE_NONE');assert.equal(obs.monitoring.Presentation,'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT');
  assert.equal(readdirSync(join(store.directory,'backups')).filter(x=>x.startsWith('before-audio-')).length,1);
  await setup.apply();await route.configure({microphoneId:'physical-mic'});assert.equal(obs.scenes.get(NAMES.black).length,1,'Rebuilding cannot duplicate the microphone');
  await route.check();assert.equal(route.status.ready,true);obs.parameters.MonitoringDeviceId='other';await route.check();assert.equal(route.status.ready,false);
});
test('audio config rejects missing cable, cable-as-mic, active outputs and unrelated collection before mutation',async t=>{
  const store=temporaryStore(t),obs=new AudioOBS(),setup=new ObsSetup(obs,store);let devices=AUDIO_DEVICES;const route=new AudioRouting(obs,store,setup,{enumerate:async()=>devices,restart:async()=>{}});
  obs.recording=true;await assert.rejects(()=>route.configure(),/Stop OBS/);obs.recording=false;devices=[];await assert.rejects(()=>route.configure(),/not both active/);devices=AUDIO_DEVICES;await assert.rejects(()=>route.configure({microphoneId:'cable-capture'}),/physical microphone/);obs.collection='Personal';await assert.rejects(()=>route.configure(),/KH Studio/);assert.equal(obs.inputs.size,0);assert.equal(store.config.audioEnabled,false);
});
test('audio APIs require Admin and report routing failures instead of false success',async t=>{
  const store=temporaryStore(t),obs=new AudioOBS(),app=createApplication({store,obs,port:19169,audioOptions:{enumerate:async()=>[],restart:async()=>{}},camera:{}});await app.start();t.after(()=>app.close());
  const state=await app.state(),headers={'Content-Type':'application/json','X-KH-Token':state.token},post=(path,data,h=headers)=>fetch('http://127.0.0.1:19169/api/'+path,{method:'POST',headers:h,body:JSON.stringify(data)});
  for(const path of ['audio/discover','audio/configure','audio/install-driver'])assert.equal((await post(path,{})).status,403);
  const auth={...headers,Cookie:'KHAdmin='+app.admin.unlock('0000','fixture')};assert.equal((await post('audio/discover',{},auth)).status,200);assert.equal((await post('audio/configure',{},auth)).status,400);assert.equal((await app.state()).audio.ready,false);
});
test('every changed version gets a dated restorable local backup, once, without recursively including backups',t=>{
  const store=temporaryStore(t);store.update({cameraUsername:'original'});const now=()=>new Date('2026-12-19T01:02:03.004Z');const first=backupBeforeUpdate(store,'0.1.19',{now});assert.match(first,/2026-12-19T01-02-03.004Z/);assert.equal(inspectBackup(readFileSync(first),'full').settings.config.cameraUsername,'original');assert.equal(backupBeforeUpdate(store,'0.1.19',{now}),null);
  store.update({cameraUsername:'changed'});const second=backupBeforeUpdate(store,'0.1.20',{now});assert.notEqual(first,second);assert.equal(inspectBackup(readFileSync(second),'full').settings.config.cameraUsername,'changed');assert.equal(readdirSync(join(store.directory,'backups','updates')).length,2);
  writeFileSync(join(store.directory,'update-version.json'),'{invalid');assert.ok(backupBeforeUpdate(store,'0.1.21'),'Damaged metadata takes an extra backup without preventing startup');
});
test('failed backup cannot mark a new version as backed up',t=>{
  const store=temporaryStore(t);store.save();mkdirSync(join(store.directory,'backups'));writeFileSync(join(store.directory,'backups','updates'),'blocked');assert.throws(()=>backupBeforeUpdate(store,'0.1.19'));assert.throws(()=>readFileSync(join(store.directory,'update-version.json')));
});
test('first update snapshot preserves legacy settings before ConfigStore migrates them',t=>{
  const store=temporaryStore(t),saved={version:1,config:{autoVirtualCam:false,cameraUsername:'legacy'},buttons:{}};writeFileSync(store.file,JSON.stringify(saved));const file=backupDirectoryBeforeUpdate(store.directory,'0.1.19');assert.equal(inspectBackup(readFileSync(file),'full').settings.config.autoVirtualCam,false);assert.deepEqual(JSON.parse(readFileSync(store.file)),saved);assert.equal(new ConfigStore(store.directory).config.autoVirtualCam,true);
});
test('native Windows audio enumeration returns active endpoints without changing defaults',{skip:process.platform!=='win32'},async()=>{const devices=await audioDevices();assert.ok(Array.isArray(devices));for(const item of devices){assert.ok(['render','capture'].includes(item.flow));assert.equal(typeof item.name,'string');assert.equal(typeof item.defaultCommunications,'boolean');assert.equal(typeof item.defaultRecording,'boolean');if(item.defaultCommunications||item.defaultRecording)assert.equal(item.flow,'capture');assert.match(item.id,/^\{0\.0\.[01]\.00000000\}\.\{/);}});
test('shared OBS template retains verified live monitoring/mute state before OBS autosave and provisions another account',async t=>{
  const store=temporaryStore(t),first=join(store.directory,'first-obs'),second=join(store.directory,'second-obs'),scenes=join(first,'basic','scenes');mkdirSync(scenes,{recursive:true});
  const original={name:NAMES.collection,sources:[{name:MICROPHONE,id:'wasapi_input_capture',muted:true,monitoring_type:0,settings:{device_id:'physical-mic'}},{name:'Other source',muted:true,monitoring_type:1}]};const file=join(scenes,'KH.json');writeFileSync(file,JSON.stringify(original));
  const obs=new AudioOBS();obs.monitoring[MICROPHONE]='OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT';obs.muted[MICROPHONE]=false;const audioState=await audioSnapshot(obs,[MICROPHONE]);captureObsTemplate(store.directory,first,{audioState});
  assert.deepEqual(JSON.parse(readFileSync(file)),original,'OBS original disk data must not be modified');provisionObs(store.directory,second);
  const scene=JSON.parse(readFileSync(join(second,'basic','scenes','KH_Studio_Shared.json')));assert.equal(scene.sources[0].monitoring_type,2);assert.equal(scene.sources[0].muted,false);assert.equal(scene.sources[0].settings.device_id,'physical-mic');assert.deepEqual(scene.sources[1],original.sources[1]);
});
