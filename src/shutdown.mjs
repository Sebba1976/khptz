import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {ObsWebSocket} from './obs.mjs';
import {markStudioStopped} from './studio-stop.mjs';
const run=promisify(execFile),script=fileURLToPath(new URL('../tools/close-obs.ps1',import.meta.url));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function obsProcesses(mode='List',targets=[]){
  if(process.platform!=='win32')throw Error('The clean shutdown shortcut supports Windows');
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Mode',mode,...(mode==='Close'?['-Targets',JSON.stringify(targets)]:[])],{windowsHide:true,timeout:90000});
  return JSON.parse(stdout.replace(/^\uFEFF/,'').trim()||'[]');
}
export async function stopObsOutputs(obs,{wait=pause,timeout=60000,now=()=>Date.now()}={}){
  const outputs=[['GetRecordStatus','StopRecord'],['GetStreamStatus','StopStream'],['GetReplayBufferStatus','StopReplayBuffer'],['GetVirtualCamStatus','StopVirtualCam']];
  const active=[];
  // Replay buffer may not be configured. Failure leaves OBS's normal close
  // handling available; no force termination or suppressed OBS error dialogs.
  for(const [status,stop]of outputs){let result;try{result=await obs.call(status);}catch(error){if(status==='GetReplayBufferStatus')continue;throw error;}if(result.outputActive){await obs.call(stop);active.push(status);}}
  const end=now()+timeout;
  while(active.length){for(let i=active.length-1;i>=0;i--)if(!(await obs.call(active[i])).outputActive)active.splice(i,1);if(!active.length)return;if(now()>=end)throw Error('OBS outputs are still finishing');await wait(200);}
}
export async function shutdownStudio({stopController=async()=>{},settings,processes=obsProcesses,createObs=config=>new ObsWebSocket(()=>config),markStopped=markStudioStopped,notify=()=>{}}={}){
  markStopped();
  let targets;
  try{targets=await processes('List');}catch(error){await stopController();throw error;}
  let controllerError;
  try{await stopController();}catch(error){controllerError=error;} // Removes automatic Virtual Camera polling first.
  if(!targets.length){if(controllerError)throw controllerError;return;}
  let obs;
  try{obs=createObs(await settings());await stopObsOutputs(obs);}
  catch(error){notify('OBS output connection: '+error.message);}
  finally{obs?.close();}
  // A normal window-close request lets OBS save its profile and finalize files.
  const remaining=await processes('Close',targets);
  if(remaining.length)throw Error('OBS has not finished closing. Check its window for a recording, remux or other dialog, then try the shortcut again. OBS was not force-terminated.');
  if(controllerError)throw Error('OBS closed, but stopping KH Studio controls reported: '+controllerError.message);
}
