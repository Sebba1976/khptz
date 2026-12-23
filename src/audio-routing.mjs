import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {NAMES} from './config.mjs';
import {obsProcesses} from './shutdown.mjs';
import {prepareObs} from './platform.mjs';
import {captureObsTemplate} from './machine-settings.mjs';
import {join} from 'node:path';
import {createBackup} from './backups.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const run=promisify(execFile);
export async function audioSnapshot(obs,names){const state={};for(const inputName of names){try{const [{monitorType},{inputMuted}]=await Promise.all([obs.call('GetInputAudioMonitorType',{inputName}),obs.call('GetInputMute',{inputName})]);state[inputName]={monitoring_type:({OBS_MONITORING_TYPE_NONE:0,OBS_MONITORING_TYPE_MONITOR_ONLY:1,OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT:2})[monitorType],muted:inputMuted};}catch(error){if(error.code!==600)throw error;}}return state;}
const persistAudio=async(obs,store,names)=>captureObsTemplate(store.directory,join(process.env.APPDATA||'','obs-studio'),{audioState:await audioSnapshot(obs,names)});
export const MICROPHONE=NAMES.microphone;
export async function audioDevices(){
  if(process.platform!=='win32')throw Error('OBS to Zoom virtual audio currently supports Windows');
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('../tools/audio-devices.ps1',import.meta.url))],{windowsHide:true,timeout:20000});
  return JSON.parse(stdout.replace(/^\uFEFF/,'').trim());
}
export function chooseCable(devices){
  const render=devices.filter(x=>x.flow==='render'&&/^CABLE Input \(VB-Audio Virtual Cable\)$/i.test(x.name)),capture=devices.filter(x=>x.flow==='capture'&&/^CABLE Output \(VB-Audio Virtual Cable\)$/i.test(x.name));
  if(render.length!==1||capture.length!==1)throw Error('VB-CABLE Input/Output are not both active. Install VB-CABLE, restart Windows if requested, then scan again.');
  return {render:render[0],capture:capture[0]};
}
export function audioChoices(devices){
  let cable=null;try{cable=chooseCable(devices);}catch{}
  const microphones=devices.filter(x=>x.flow==='capture'&&!/VB-Audio|CABLE Output|VoiceMeeter/i.test(x.name));
  const candidates=microphones.filter(x=>!/stereo\s*mix|what (?:u|you) hear|loopback/i.test(x.name));
  const automaticMicrophone=candidates.find(x=>x.defaultCommunications)||candidates.find(x=>x.defaultRecording)||(candidates.length===1?candidates[0]:null);
  return {cable,microphones,automaticMicrophone};
}
export async function restartAudioObs(obs,store){
  const targets=await obsProcesses('List');if(!targets.length)throw Error('OBS closed before audio could be applied. Open it and try again.');
  if((await obs.call('GetVirtualCamStatus')).outputActive){await obs.call('StopVirtualCam');for(let i=0;i<50;i++){if(!(await obs.call('GetVirtualCamStatus')).outputActive)break;await new Promise(r=>setTimeout(r,100));}}
  obs.close();const remaining=await obsProcesses('Close',targets);if(remaining.length)throw Error('OBS needs attention before audio can finish applying. Check its window and retry.');
  // Normal OBS exit saves scene audio settings. Capture only after that flush,
  // otherwise shared provisioning could restore the pre-audio scene on restart.
  captureObsTemplate(store.directory,join(process.env.APPDATA||'','obs-studio'));
  await prepareObs(store);
  for(let i=0;i<40;i++){try{await obs.call('GetVersion');return;}catch{await new Promise(r=>setTimeout(r,250));}}
  throw Error('OBS did not reconnect after applying audio. Open OBS and retry.');
}
export class AudioRouting{
  constructor(obs,store,setup,{enumerate=audioDevices,restart=restartAudioObs,persist=persistAudio}={}){this.obs=obs;this.store=store;this.setup=setup;this.enumerate=enumerate;this.restart=restart;this.persist=persist;this.status={enabled:store.config.audioEnabled,ready:false,message:'Scan and configure OBS audio in Admin.'};}
  async discover(){return audioChoices(await this.enumerate());}
  async configure({microphoneId}={}){
    await this.setup.requireCollection();
    for(const request of ['GetStreamStatus','GetRecordStatus','GetReplayBufferStatus']){let result;try{result=await this.obs.call(request);}catch(error){if(request==='GetReplayBufferStatus')continue;throw error;}if(result.outputActive)throw Error('Stop OBS recording, streaming and replay buffer before configuring audio.');}
    const devices=await this.enumerate(),cable=chooseCable(devices),choices=audioChoices(devices);
    const requested=microphoneId??(this.store.config.audioEnabled?this.store.config.audioMicrophoneId:'auto');
    const microphone=requested==='auto'?choices.automaticMicrophone:requested?choices.microphones.find(x=>x.id===requested):null;
    if(requested&&!microphone)throw Error(requested==='auto'?'No unambiguous PC microphone/line input was found. Set the room feed as the Windows default recording/communications input, or scan and select it manually.':'The chosen microphone is unavailable or is a virtual cable. Scan and select a physical microphone.');
    // Validate before changing any OBS source or profile setting.
    const {scenes}=await this.obs.call('GetSceneList');for(const sceneName of [NAMES.camera,NAMES.share,NAMES.freeze,NAMES.black])if(!scenes.some(s=>s.sceneName===sceneName))throw Error('Build the KH OBS scenes before configuring audio.');
    const backups=join(this.store.directory,'backups');mkdirSync(backups,{recursive:true});writeFileSync(join(backups,`before-audio-${new Date().toISOString().replaceAll(':','-')}-${randomUUID()}.zip`),createBackup(this.store,'full'),{flag:'wx',mode:0o600});
    if(microphone){for(const scene of [NAMES.camera,NAMES.share,NAMES.freeze,NAMES.black])await this.setup.input(scene,MICROPHONE,'wasapi_input_capture',{device_id:microphone.id});await this.obs.call('SetInputMute',{inputName:MICROPHONE,inputMuted:true});}
    else if((await this.obs.call('GetInputList')).inputs.some(x=>x.inputName===MICROPHONE))await this.obs.call('SetInputMute',{inputName:MICROPHONE,inputMuted:true});
    const {inputs}=await this.obs.call('GetInputList'),routed=[],excluded=[];
    for(const input of inputs){
      const name=input.inputName,kind=input.unversionedInputKind||input.inputKind;
      // Desktop loopback can contain Zoom participants: never send it back to Zoom.
      const settings=(await this.obs.call('GetInputSettings',{inputName:name})).inputSettings||{};
      const captureId=String(settings.device_id||'').toLowerCase();
      if(kind==='wasapi_output_capture'||captureId===cable.capture.id.toLowerCase()||settings.audio_device_id===cable.capture.id||(kind==='wasapi_input_capture'&&(!captureId||captureId==='default'))||/zoom\.exe$/i.test(settings.window||'')){excluded.push(name);await this.obs.call('SetInputAudioMonitorType',{inputName:name,monitorType:'OBS_MONITORING_TYPE_NONE'});continue;}
      if(name===MICROPHONE&&!microphone)continue;
      try{await this.obs.call('GetInputAudioMonitorType',{inputName:name});}catch(error){if(error.code===604&&/does not support audio/i.test(error.message))continue;throw error;}
      // Stage sources silently until OBS has restarted on the cable endpoint.
      await this.obs.call('SetInputAudioMonitorType',{inputName:name,monitorType:'OBS_MONITORING_TYPE_NONE'});routed.push(name);
    }
    for(const [parameterName,parameterValue]of [['MonitoringDeviceId',cable.render.id],['MonitoringDeviceName',cable.render.name]])await this.obs.call('SetProfileParameter',{parameterCategory:'Audio',parameterName,parameterValue});
    this.status={enabled:true,ready:false,message:'Applying audio; OBS is restarting.',microphone:microphone?.name||'Existing OBS sources only',zoomMicrophone:cable.capture.name,routed,excluded};
    await this.restart(this.obs,this.store);
    const check=await this.obs.call('GetProfileParameter',{parameterCategory:'Audio',parameterName:'MonitoringDeviceId'});
    if(check.parameterValue!==cable.render.id)throw Error('OBS did not retain the selected cable monitoring device. Configure audio again.');
    for(const inputName of routed)await this.obs.call('SetInputAudioMonitorType',{inputName,monitorType:'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT'});
    if(microphone)await this.obs.call('SetInputMute',{inputName:MICROPHONE,inputMuted:false});
    const managed=[...new Set([...routed,...excluded])];
    await this.persist(this.obs,this.store,managed);
    this.store.update({audioEnabled:true,audioMicrophoneId:microphone?.id||'',audioCableId:cable.render.id,audioManagedInputs:managed});
    this.devices=devices;this.detectedCable=cable;this.checkedAt=Date.now();
    this.status={...this.status,ready:true,message:`${microphone?'PC mic/line input: '+microphone.name+'. ':''}OBS audio is routed to ${cable.capture.name}. Select that microphone once in Zoom; keep Zoom speakers on your normal speakers/headphones.`};
    return {...this.status};
  }
  async check(){
    if(!this.store.config.audioEnabled)return;
    try{
      if(!this.checkedAt||Date.now()-this.checkedAt>60000){this.devices=await this.enumerate();this.detectedCable=chooseCable(this.devices);this.checkedAt=Date.now();}
      const {parameterValue}=await this.obs.call('GetProfileParameter',{parameterCategory:'Audio',parameterName:'MonitoringDeviceId'});
      if(parameterValue!==this.detectedCable.render.id)throw Error('OBS audio monitoring device changed. Configure audio again in Admin.');
      const id=this.store.config.audioMicrophoneId,microphone=id?audioChoices(this.devices).microphones.find(x=>x.id===id):null;
      if(id){
        if(!microphone)throw Error('The saved PC microphone/line input is disconnected. Reconnect it or configure the correct input in Admin.');
        const [{inputSettings},{monitorType},{inputMuted}]=await Promise.all([this.obs.call('GetInputSettings',{inputName:MICROPHONE}),this.obs.call('GetInputAudioMonitorType',{inputName:MICROPHONE}),this.obs.call('GetInputMute',{inputName:MICROPHONE})]);
        if(String(inputSettings?.device_id||'').toLowerCase()!==id.toLowerCase()||monitorType!=='OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT')throw Error('The PC microphone/line input is not routed to the cable. Configure audio again in Admin.');
        if(inputMuted)throw Error('The PC microphone/line input is muted in OBS. Unmute it or configure audio again in Admin.');
      }
      this.status={...this.status,enabled:true,ready:true,microphone:microphone?.name||'Existing OBS sources only',zoomMicrophone:this.detectedCable.capture.name,message:(microphone?'PC mic/line input: '+microphone.name+'. ':'PC microphone is not included; use automatic PC mic setup in Admin to add the room feed. ')+'OBS cable is configured. In Zoom choose CABLE Output as microphone and normal speakers/headphones for playback.'};
    }catch(error){this.status={...this.status,enabled:true,ready:false,message:error.message};}
  }
  async snapshot(){return this.store.config.audioEnabled?audioSnapshot(this.obs,this.store.config.audioManagedInputs):{};}
}
export async function installAudioDriver(){
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('../tools/install-vbcable.ps1',import.meta.url)),'-Package',fileURLToPath(new URL('../assets/VBCABLE_Driver_Pack46.zip',import.meta.url))],{windowsHide:true,timeout:600000});
  return {message:stdout.trim()};
}
