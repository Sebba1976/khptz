import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { enableObsTray, obsLaunch } from './obs-launch.mjs';
import { installedMachine, provisionObs, iniValue } from './machine-settings.mjs';
const run = promisify(execFile);
const obsRoot = () => join(process.env.APPDATA || '', 'obs-studio');
const wsFile = () => join(obsRoot(), 'plugin_config', 'obs-websocket', 'config.json');
export async function windowsDisplays() {
  if (process.platform !== 'win32') return [];
  const script = fileURLToPath(new URL('../tools/displays.ps1', import.meta.url));
  const { stdout } = await run('powershell.exe', ['-NoProfile','-ExecutionPolicy','Bypass','-File',script], { windowsHide: true, timeout:15000 });
  return JSON.parse(stdout.replace(/^\uFEFF/, '').trim());
}
export function discoverObsCredentials(store) {
  const file = wsFile();
  if (!existsSync(file)) return { found: false, message: 'OBS WebSocket settings not yet created. Use Prepare / launch OBS.' };
  const cfg = JSON.parse(readFileSync(file, 'utf8'));
  store.update({ obsUrl: `ws://127.0.0.1:${cfg.server_port || 4455}`, obsPassword: cfg.auth_required ? cfg.server_password || '' : '' });
  return { found: true, enabled: Boolean(cfg.server_enabled), message: cfg.server_enabled ? 'Local OBS connection settings discovered.' : 'OBS WebSocket is disabled. Use Prepare / launch OBS.' };
}
export function findObs() {
  return [join(process.env.ProgramFiles || 'C:/Program Files', 'obs-studio/bin/64bit/obs64.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'obs-studio/bin/64bit/obs64.exe')].find(existsSync);
}
export async function obsRunning() {
  if (process.platform !== 'win32') return false;
  const { stdout } = await run('tasklist.exe', ['/FI','IMAGENAME eq obs64.exe','/FO','CSV','/NH'], { windowsHide: true });
  return /"obs64\.exe"/i.test(stdout);
}
export async function prepareObs(store) {
  if (process.platform !== 'win32') throw Error('Automatic OBS launch currently supports Windows only');
  const exe = findObs(); if (!exe) throw Error('Install OBS Studio from obsproject.com, open it once, then try again.');
  const running = await obsRunning();
  const file = wsFile();
  let cfg = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (!cfg.server_enabled) {
    if (running) throw Error('Close OBS once, then click Prepare / launch OBS. This lets KH enable its WebSocket connection.');
    mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file)) copyFileSync(file, `${file}.kh-backup-${Date.now()}`);
    cfg = { ...cfg, server_enabled: true, server_port: cfg.server_port || 4455, auth_required: true,
      server_password: cfg.server_password || randomBytes(24).toString('base64url'), first_load: false };
    writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  }
  if(installedMachine()||store.config.pendingObsRestore){
    if(!running){provisionObs(store.directory,obsRoot(),{force:store.config.pendingObsRestore});store.machineObsReady=true;}
    else store.machineObsReady=existsSync(join(obsRoot(),'kh-studio-template.json'));
  }
  if(store.config.pendingObsRestore){if(running)return {message:'Close OBS, then click Prepare / launch OBS again to apply the restored settings.'};store.update({pendingObsRestore:false});}
  discoverObsCredentials(store);
  if (!running) {
    enableObsTray(obsRoot());
    const {args,options}=obsLaunch(exe,store.config);
    const child = spawn(exe, args, options);
    child.unref();
  }
  return { message: running ? 'OBS is running. Discover devices next.' : 'OBS launched in the Windows notification area. Allow a few seconds, then discover devices.' };
}
export function openDashboard() {
  if (process.platform !== 'win32') return;
  const child = spawn('powershell.exe', ['-NoProfile','-Command', "Start-Process 'http://127.0.0.1:19101'"], { windowsHide: true, stdio: 'ignore' });
  child.unref();
}
