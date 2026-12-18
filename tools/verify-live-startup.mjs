/** Opt-in check; temporary settings, no camera commands, restores Virtual Camera. */
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ConfigStore,NAMES} from '../src/config.mjs';
import {ObsWebSocket} from '../src/obs.mjs';
import {createApplication} from '../src/app.mjs';
if(!process.argv.includes('--run'))throw Error('Pass --run with OBS idle; this briefly starts and stops Virtual Camera, without moving any camera.');
const directory=mkdtempSync(join(tmpdir(),'kh-live-startup-')),store=new ConfigStore(directory),ws=JSON.parse(readFileSync(join(process.env.APPDATA,'obs-studio','plugin_config','obs-websocket','config.json'),'utf8'));
store.update({obsUrl:'ws://127.0.0.1:'+ws.server_port,obsPassword:ws.auth_required?ws.server_password:'',setupComplete:true});
const obs=new ObsWebSocket(()=>store.config);let started=false;
try{
  for(const type of ['GetStreamStatus','GetRecordStatus','GetVirtualCamStatus'])if((await obs.call(type)).outputActive)throw Error('Stop OBS outputs before running this local verification');
  assert.equal((await obs.call('GetSceneCollectionList')).currentSceneCollectionName,NAMES.collection);
  const current=(await obs.call('GetCurrentProgramScene')).currentProgramSceneName;
  const application=createApplication({store,obs,camera:{},port:19148});started=true;await application.refresh();
  assert.equal((await application.state()).obs.connected,true);assert.equal((await application.state()).obs.virtualCamera,true);
  assert.equal((await obs.call('GetCurrentProgramScene')).currentProgramSceneName,current);
  const shot=await obs.call('GetSourceScreenshot',{sourceName:current,imageFormat:'png',imageWidth:768});assert.match(shot.imageData,/^data:image\/png;base64,/);
  console.log('PASS installed OBS: application automatically starts Virtual Camera, OBS confirms active, Program preview returns PNG, Program scene remains unchanged');
}finally{
  if(started){await obs.call('StopVirtualCam').catch(()=>{});for(let i=0;i<30;i++){if(!(await obs.call('GetVirtualCamStatus')).outputActive)break;await new Promise(r=>setTimeout(r,200));}}
  obs.close();rmSync(directory,{recursive:true,force:true});
}
