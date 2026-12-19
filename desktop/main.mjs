import { app, BrowserWindow, Menu, Tray, nativeImage, shell, dialog } from 'electron';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { ensureService } from '../src/app.mjs';
import { VERSION } from '../src/version.mjs';
import { initializeMachine, machineRoot, installedMachine, settingsDirectory } from '../src/machine-settings.mjs';
import { prepareUserIntegration } from '../src/user-integration.mjs';
import { ConfigStore } from '../src/config.mjs';
import { shutdownStudio } from '../src/shutdown.mjs';
import { markStudioStopped, resumeStudio } from '../src/studio-stop.mjs';
import {installedDeckPlugins} from '../src/streamdeck-info.mjs';
import {approvedProfileFile,automaticDeckAllowed} from '../src/deck-review.mjs';
import {PROFILE_SCHEMA} from '../src/deck-profile.mjs';
import {backupDirectoryBeforeUpdate} from '../src/update-backup.mjs';

const port = Number(process.env.KH_STUDIO_PORT) || 19101;
const dashboard = `http://127.0.0.1:${port}`;
const smoke = process.argv.includes('--smoke-test');
const background = process.argv.includes('--background');
const shutdown = process.argv.includes('--shutdown');
let window, tray, service, startupTask, shutdownTask, quitting = false, stopped = false;
if(smoke&&process.env.KH_STUDIO_DATA)app.setPath('userData',join(process.env.KH_STUDIO_DATA,'electron-smoke'));
if(process.argv.includes('--machine-init')){
  try{const data=initializeMachine({root:machineRoot(),installDirectory:dirname(process.execPath),resourcesDirectory:app.getAppPath()});backupDirectoryBeforeUpdate(data);app.exit(0);}catch(error){console.error(error);app.exit(1);}
}else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_event,argv) => {if(argv.includes('--shutdown'))closeStudio();else if(!argv.includes('--background'))showWindow();});
  app.on('activate', () => showWindow());
  app.on('window-all-closed', () => { /* Tray keeps the Stream Deck service available. */ });
  app.on('before-quit', event => {
    if (stopped) return;
    event.preventDefault(); if (quitting) return; quitting = true;
    (async () => {
      try { if (service) await service.close(); }
      catch(error) { console.error('Service shutdown:',error.message); }
      finally { tray?.destroy(); stopped = true; setImmediate(()=>app.quit()); }
    })();
  });
  // Do not block Electron's main-module completion on its own ready event.
  if(shutdown)app.whenReady().then(closeStudio);
  else startupTask=app.whenReady().then(async () => {
  try {
    resumeStudio();
    service = await ensureService(port,{upgrade:!smoke});
    const machine=installedMachine();
    if(machine&&!smoke&&service&&automaticDeckAllowed(service.store.config,installedDeckPlugins())){
      const profilePath=service.store.config.deckApprovedSchema===PROFILE_SCHEMA?approvedProfileFile(service.store):undefined;
      await prepareUserIntegration(machine.resourcesDirectory,{profilePath});service ||= await ensureService(port,{upgrade:!smoke});
    }
    const file = (...parts) => join(app.getAppPath(), ...parts);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label:'KH Studio',submenu:[{label:'Show controller',click:showWindow},{label:'Open settings folder',click:()=>shell.openPath(service?.store.directory || settingsDirectory())},{type:'separator'},{label:'Quit KH Studio',click:()=>app.quit()}]},
      { label:'Stream Deck',submenu:[{label:'Auto Install / Update Plugin / Profile…',click:()=>showAdmin('update')},{label:'Manage settings (Admin)',click:()=>showAdmin()}]},
      { label:'View',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
      { label:'Help',submenu:[{label:'Download releases',click:()=>shell.openExternal('https://github.com/Sebba1976/khptz/releases')},{label:'Setup guide',click:()=>shell.openExternal('https://github.com/Sebba1976/khptz/blob/main/docs/SETUP.md')},{label:`Version ${VERSION}`,enabled:false}]}
    ]));
    window = new BrowserWindow({
      title:`KH Studio ${VERSION}`, width:1440, height:1000, minWidth:760, minHeight:600,
      backgroundColor:'#101820', show:false, icon:file('icons','plugin.png'),
      webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,devTools:!app.isPackaged,backgroundThrottling:!smoke}
    });
    window.webContents.setWindowOpenHandler(({url}) => {if(['https://vb-audio.com/Services/licensing.htm','https://vb-audio.com/Cable/'].includes(url))shell.openExternal(url);return {action:'deny'};});
    window.webContents.on('will-navigate',(event,url) => { if (new URL(url).origin !== dashboard) event.preventDefault(); });
    window.webContents.session.setPermissionRequestHandler((_contents,_permission,callback) => callback(false));
    window.on('close',event => { if (!quitting && !smoke) {event.preventDefault();window.hide();} });
    {
      tray = new Tray(nativeImage.createFromPath(file('icons','plugin.png')).resize({width:24,height:24}));
      tray.setToolTip(`KH Studio ${VERSION}`);
      tray.setContextMenu(Menu.buildFromTemplate([{label:'Open KH Studio',click:showWindow},{label:'Stream Deck settings (Admin)',click:()=>showAdmin()},{type:'separator'},{label:'Quit',click:()=>app.quit()}]));
      tray.on('double-click',showWindow);
      tray.on('click',showWindow);
    }
    await window.loadURL(dashboard);
    service?.server.on('streamdeck-apply',done=>prepareUserIntegration(machine?.resourcesDirectory||app.getAppPath(),{profilePath:approvedProfileFile(service.store)}).then(()=>done(),done));
    if(!smoke&&service&&!service.store.config.setupComplete){tray.displayBalloon({title:'Welcome to KH Studio',content:'Open KH Studio from this tray icon to run guided camera and OBS setup. Initial Admin PIN: 0000.'});tray.on('balloon-click',showWindow);}
    if (smoke) {
      let result;
      for(let i=0;i<100;i++){
        result=await window.webContents.executeJavaScript(`(()=>{const image=document.querySelector('#preview');return {title:document.title,keys:document.querySelectorAll('#deck .key').length,previewWidth:image.naturalWidth,previewVisible:!image.hidden,previewStatus:document.querySelector('#previewStatus').textContent,adminPrompt:document.querySelector('#adminGate')?.open};})()`);
        if(result.keys===15&&result.previewWidth&&result.previewVisible)break;
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      const state=await(await fetch(dashboard+'/api/state')).json();Object.assign(result,{app:state.app,version:state.version,background,windowVisible:window.isVisible(),trayCreated:Boolean(tray)});
      if (result.keys !== 15 || result.app !== 'KH Studio' || result.version !== VERSION || !result.previewVisible || !result.previewWidth || !result.previewStatus.includes('Fixture Program')) throw Error('Desktop rendering failed: '+JSON.stringify(result));
      if(result.windowVisible||!result.trayCreated)throw Error('Startup must keep KH Studio in the notification area');
      if(process.env.KH_SMOKE_FIRST_RUN&&!result.adminPrompt)throw Error('First-run Admin prompt is missing');
      if (process.env.KH_SMOKE_RESULT) writeFileSync(process.env.KH_SMOKE_RESULT,JSON.stringify({...result,electron:process.versions.electron,node:process.versions.node}));
      if(!process.env.KH_SMOKE_KEEP_RUNNING)app.quit();
    }
  } catch(error) {
    console.error(error);
    if (!smoke && !background) dialog.showErrorBox('KH Studio could not start', error.message);
    if(background){const directory=join(app.getPath('appData'),'KH Studio');mkdirSync(directory,{recursive:true});writeFileSync(join(directory,'startup-error.log'),`${new Date().toISOString()} ${error.message}\n`);}
    process.exitCode = 1; app.quit();
  }
  });
}
function showWindow() { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } }
function showAdmin(section='streamdeck'){if(window){window.loadURL(dashboard+'/?admin='+section);showWindow();}}
function closeStudio(){
  if(shutdownTask)return shutdownTask;
  shutdownTask=(async()=>{
    let controller;
    try{
      markStudioStopped();await startupTask;
      controller=service;service=null;
      await shutdownStudio({stopController:()=>controller?.close(),settings:()=>controller?.store.config||new ConfigStore().config,notify:message=>console.error(message)});
    }catch(error){console.error(error);dialog.showErrorBox('KH Studio shutdown needs attention',error.message);}
    finally{try{await(controller||service)?.close();}catch(error){console.error('Service shutdown:',error.message);}service=null;quitting=true;stopped=true;tray?.destroy();app.quit();}
  })();return shutdownTask;
}
