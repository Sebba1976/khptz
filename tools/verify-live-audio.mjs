/** Read-only compatibility check: does not install drivers or change OBS. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ObsWebSocket} from '../src/obs.mjs';
import {audioDevices,audioChoices} from '../src/audio-routing.mjs';
if(!process.argv.includes('--run'))throw Error('Pass --run to query the installed OBS/audio endpoints without changing them.');
const ws=JSON.parse(readFileSync(join(process.env.APPDATA,'obs-studio','plugin_config','obs-websocket','config.json'),'utf8')),obs=new ObsWebSocket(()=>({obsUrl:'ws://127.0.0.1:'+ws.server_port,obsPassword:ws.auth_required?ws.server_password:''}));
try{
  const version=await obs.call('GetVersion');for(const request of ['GetInputAudioMonitorType','SetInputAudioMonitorType','SetProfileParameter','GetProfileParameter'])assert.ok(version.availableRequests.includes(request),request);
  assert.ok((await obs.call('GetInputKindList',{unversioned:true})).inputKinds.includes('wasapi_input_capture'));
  const inputs=(await obs.call('GetInputList')).inputs;let audioInputs=0,muted=0;
  for(const input of inputs){try{await obs.call('GetInputAudioMonitorType',{inputName:input.inputName});audioInputs++;if((await obs.call('GetInputMute',{inputName:input.inputName})).inputMuted)muted++;}catch(error){if(error.code!==604)throw error;}}
  await obs.call('GetProfileParameter',{parameterCategory:'Audio',parameterName:'MonitoringDeviceId'});
  const devices=audioChoices(await audioDevices());console.log('PASS read-only installed OBS audio compatibility:',{obsVersion:version.obsVersion,audioInputs,muted,physicalCaptureEndpoints:devices.microphones.length,cablePresent:Boolean(devices.cable),automaticPCInput:devices.automaticMicrophone?.name||null});
  if(!devices.cable)console.log('NOT VERIFIED: virtual-cable transport/Zoom participant audio; VB-CABLE is not installed. No settings or audio defaults changed.');
}finally{obs.close();}
