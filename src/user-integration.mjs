import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile);
export async function prepareUserIntegration(installDirectory,{profilePath}={}){
  if(process.platform!=='win32')return;
  await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('../tools/user-integration.ps1',import.meta.url)),'-InstallDirectory',installDirectory,...(profilePath?['-ApprovedProfile',profilePath]:[])],{windowsHide:true,timeout:45000});
}
export async function stopLegacyController(port){
  if(process.platform!=='win32')return false;
  await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('../tools/user-integration.ps1',import.meta.url)),'-Mode','StopController','-Port',String(port)],{windowsHide:true,timeout:15000});
  return true;
}
