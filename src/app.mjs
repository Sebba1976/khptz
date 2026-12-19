import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { ConfigStore, NAMES } from './config.mjs';
import { ObsWebSocket } from './obs.mjs';
import { CameraApi, CAMERA_SETTINGS } from './camera.mjs';
import { AdminAuth } from './admin-auth.mjs';
import { scanCameras } from './camera-discovery.mjs';
import { createBackup, inspectBackup, applyBackup } from './backups.mjs';
import { RemoteAuth } from './remote-auth.mjs';
import { ObsSetup } from './setup.mjs';
import { SwitchingEngine } from './engine.mjs';
import { MotionController } from './motion.mjs';
import { discoverObsCredentials, prepareObs } from './platform.mjs';
import { VERSION } from './version.mjs';
import { RemoteServer } from './remote.mjs';
import { installedDeckPlugins } from './streamdeck-info.mjs';
import { serviceOwnerId, checkServiceOwner } from './service-owner.mjs';
import { installedMachine, captureObsTemplate,settingsDirectory } from './machine-settings.mjs';
import { stopLegacyController } from './user-integration.mjs';
import { spawn } from 'node:child_process';
import { studioStopped } from './studio-stop.mjs';
import {buttonKey} from './button-layout.mjs';
import {DeckReview} from './deck-review.mjs';
import {PROFILE_SCHEMA} from './deck-profile.mjs';
import {AudioRouting,installAudioDriver} from './audio-routing.mjs';
import {backupBeforeUpdate,backupDirectoryBeforeUpdate} from './update-backup.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const layouts = JSON.parse(readFileSync(join(root, 'src/layouts.json'), 'utf8'));
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.png':'image/png', '.svg':'image/svg+xml' };
export function createApplication({ store, obs, camera, admin, scan = scanCameras, audioOptions, port = 19101 } = {}) {
  if(!store){const directory=settingsDirectory();backupDirectoryBeforeUpdate(directory);store=new ConfigStore(directory);}else backupBeforeUpdate(store);
  obs ||= new ObsWebSocket(() => store.config);
  camera ||= new CameraApi(() => store.config);
  admin ||= new AdminAuth(store.directory);
  const setup = new ObsSetup(obs, store);
  const audio=new AudioRouting(obs,store,setup,audioOptions);
  const messages = []; const token = randomBytes(24).toString('hex');
  const log = message => { messages.push({ at: new Date().toISOString(), message }); if (messages.length > 40) messages.shift(); };
  const engine = new SwitchingEngine({ obs, camera, store, setup, notify: log });
  const motion = new MotionController(camera, { notify: log });
  const deckReview=new DeckReview(store);
  const pages = new Map(); let deckSeen = 0, output = {}, lastError = '', setupBusy = false;
  let configured = JSON.stringify([store.config.obsUrl, store.config.obsPassword]), virtualRetry = 0, virtualError = '', scanBusy = false, closing = false, closePromise;
  const page = device => pages.get(device) || 'B';
  function key(device, slot, selectedPage) {
    return buttonKey(['A','B'].includes(selectedPage)?selectedPage:page(device),slot,store.data.buttons);
  }
  async function action({ device = 'dashboard', slot, event = 'down', owner, layout }) {
    if(closing)throw Error('KH Studio is shutting down');
    if (!/^[0-4],[0-2]$/.test(slot || '')) throw Error('Invalid button position');
    if (!['down','up'].includes(event)) throw Error('Invalid button event');
    const id = `${device}:${owner || slot}`;
    if (event === 'up') return motion.stop(id);
    const data = key(device, slot, layout);
    if (data.mode === 'layout') {
      await motion.stop('*'); pages.set(device, page(device) === 'B' ? 'A' : 'B'); return;
    }
    if (data.mode === 'noop') return;
    if (store.config.pendingObsRestore && data.mode !== 'stop') throw Error('Restart OBS using Prepare / launch OBS to finish restoring settings');
    if (setupBusy) throw Error('Wait for OBS setup to finish');
    if (['ptz','zoom'].includes(data.mode)) {
      if (engine.busy) throw Error('Wait for the current scene change to finish');
      return motion.start(id, data.mode, data.direction);
    }
    if (data.mode === 'stop') { ++engine.generation; return motion.stopAll(); }
    if (data.mode === 'home') {
      if (engine.busy) throw Error('Wait for the preset to finish');
      await motion.stop('*'); return camera.panTilt('home');
    }
    if (!store.config.setupComplete) throw Error('Run automatic OBS setup first');
    if (data.mode === 'preset') { await motion.stop('*'); return engine.preset(Number(data.preset || 1), data); }
    if (data.mode === 'share') return engine.share();
    if (data.mode === 'black') return engine.toggleBlack();
    if (data.mode === 'camera') return engine.cameraOnly();
    if (data.mode === 'startvirtual') return engine.ensureVirtualCamera();
    throw Error('Unknown action');
  }
  store.on('change', () => {
    const next = JSON.stringify([store.config.obsUrl, store.config.obsPassword]);
    if (next !== configured) { configured = next; obs.close(); }
  });
  async function refresh() {
    if(closing)return;
    try {
      const [current, virtual, collection] = await Promise.all([obs.call('GetCurrentProgramScene'), obs.call('GetVirtualCamStatus'), obs.call('GetSceneCollectionList')]);
      if(closing)return;
      output = { connected: true, scene: current.currentProgramSceneName, virtualCamera: virtual.outputActive, collection: collection.currentSceneCollectionName };
      if(virtual.outputActive||!store.config.autoVirtualCam)virtualError='';lastError=virtualError;
      if(!setupBusy&&output.collection===NAMES.collection&&store.config.audioEnabled)await audio.check();
      if(store.machineObsReady&&!setupBusy&&!store.config.pendingObsRestore&&output.collection===NAMES.collection)try{captureObsTemplate(store.directory,join(process.env.APPDATA||'','obs-studio'),{audioState:await audio.snapshot()});}catch(error){log('Shared OBS settings: '+error.message);}
      if (store.config.setupComplete && !store.config.pendingObsRestore && store.config.autoVirtualCam && output.collection === NAMES.collection && !virtual.outputActive && !setupBusy && Date.now() >= virtualRetry) {
        virtualRetry = Date.now() + 10000;
        try { await engine.ensureVirtualCamera(); output.virtualCamera = Boolean((await obs.call('GetVirtualCamStatus')).outputActive); if(!output.virtualCamera)throw Error('OBS Virtual Camera did not start');virtualError='';lastError=''; }
        catch(error) { lastError = virtualError = 'Virtual Camera: ' + error.message; log(lastError); }
      }
    } catch (error) { output = { connected: false }; lastError = error.message; }
  }
  async function state(device = 'dashboard', selectedPage) {
    const currentPage=['A','B'].includes(selectedPage)?selectedPage:page(device);
    return { app: 'KH Studio', version: VERSION, ownerId:serviceOwnerId(), backend:process.versions.electron?'desktop':'helper', pid:process.pid, serviceProtocol:2, capabilities:{remote:true,streamDeckProfiles:1,streamDeckPages:2,programPreview:2,remotePin:1,remoteDiscovery:1,adminPin:1,cameraDiscovery:1,backups:1,backgroundStartup:1,sharedSettings:store.directory===installedMachine()?.data?1:0}, token, ...store.publicData(), layouts,
      page: currentPage, keys: Object.fromEntries(Object.keys(layouts.B).map(slot => [slot, key(device,slot,currentPage)])),
      obs: output, lastError, status: engine.status, busy: engine.busy || setupBusy,
      deckConnected: Date.now() - deckSeen < 5000, streamDeck:installedDeckPlugins(), audio:audio.status, messages, devices: setup.discovery || null };
  }
  const remote=new RemoteServer({store,obs,getState:state,action,
    setPage:async(device,value)=>{await motion.stop('*');pages.set(device,value);},
    stopOwner:owner=>motion.stop(owner),
    stopAll:async()=>{++engine.generation;await motion.stopAll();},cameraOnly:()=>{if(closing)throw Error('KH Studio is shutting down');if(store.config.pendingObsRestore)throw Error('Restart OBS to finish restoring settings');return engine.cameraOnly();},notify:log});
  async function readBody(req, limit = 12 * 1024 * 1024) {
    let data = ''; for await (const chunk of req) { data += chunk; if (data.length > limit) throw Error('Request too large'); }
    try{return data ? JSON.parse(data) : {};}catch{throw Error('Invalid JSON request');}
  }
  function json(res, code, data) { res.writeHead(code, { 'Content-Type':'application/json', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); }
  const protectedPaths = new Set(['/api/config','/api/button','/api/buttons/swap','/api/discover-obs','/api/prepare-obs','/api/discover','/api/setup','/api/import','/api/remote/config','/api/remote/pairing','/api/remote/revoke','/api/backups/import','/api/cameras/scan','/api/cameras/test','/api/cameras/setting','/api/cameras/save-preset','/api/admin/change-pin','/api/admin/recovery','/api/admin/test-email','/api/streamdeck/install','/api/streamdeck/profile','/api/streamdeck/preview','/api/streamdeck/apply']);
  for(const path of ['/api/audio/discover','/api/audio/configure','/api/audio/install-driver'])protectedPaths.add(path);
  const idle = () => { if(engine.busy || setupBusy || motion.active.size)throw Error('Wait until controls are idle'); };
  const adminCookie = (res,value='') => res.setHeader('Set-Cookie',`KHAdmin=${value}; HttpOnly; SameSite=Strict; Path=/api; ${value?'Max-Age=1800':'Max-Age=0'}`);
  const server = createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'");
    const expected = `127.0.0.1:${port}`;
    if (req.headers.host !== expected || (req.headers.origin && req.headers.origin !== `http://${expected}`) || req.headers['sec-fetch-site'] === 'cross-site') return json(res,403,{error:'Local access only'});
    const url = new URL(req.url, `http://${expected}`);
    try {
      if(closing&&url.pathname.startsWith('/api/'))return json(res,503,{error:'KH Studio is shutting down'});
      if (req.method === 'GET' && url.pathname === '/api/state') {
        const device = url.searchParams.get('device') || 'dashboard';
        if (device.startsWith('deck-')) deckSeen = Date.now();
        return json(res,200,await state(device,url.searchParams.get('layout')));
      }
      if(req.method==='GET'&&url.pathname==='/api/remote/info')return json(res,200,remote.info());
      if(req.method==='GET'&&url.pathname==='/api/admin/status')return json(res,200,admin.summary(req.headers.cookie));
      if(req.method==='GET'&&url.pathname==='/api/admin/recovery'){admin.require(req.headers.cookie);return json(res,200,admin.recoverySettings());}
      if(req.method==='GET'&&url.pathname==='/api/cameras/settings'){admin.require(req.headers.cookie);return json(res,200,{values:await camera.query('image'),controls:CAMERA_SETTINGS});}
      if(req.method==='GET'&&url.pathname==='/api/backups/export'){
        admin.require(req.headers.cookie); idle();const kind=url.searchParams.get('kind');if(kind==='full'&&!store.config.pendingObsRestore&&output.collection===NAMES.collection)captureObsTemplate(store.directory,join(process.env.APPDATA||'','obs-studio'));const bytes=createBackup(store,kind);
        res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="KH-Studio-${kind}-backup.zip"`,'Cache-Control':'no-store'});return res.end(bytes);
      }
      if (req.method === 'GET' && url.pathname === '/api/preview') {
        const sourceName = (await obs.call('GetCurrentProgramScene')).currentProgramSceneName;
        if(!sourceName)throw Error('OBS has no active Program scene');
        const { imageData } = await obs.call('GetSourceScreenshot', { sourceName, imageFormat:'png', imageWidth:768 });
        if(!/^data:image\/png;base64,/.test(imageData||''))throw Error('OBS did not return a valid Program preview');
        res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-KH-Program-Scene':encodeURIComponent(sourceName)}); return res.end(Buffer.from(imageData.split(',')[1],'base64'));
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
        if (req.headers['x-kh-token'] !== token) return json(res,403,{error:'Reload KH Studio to reconnect'});
        if(protectedPaths.has(url.pathname))admin.require(req.headers.cookie);
        const data = await readBody(req,url.pathname==='/api/backups/import'?90*1024*1024:12*1024*1024); let result = {};
        switch (url.pathname) {
          case '/api/admin/unlock': adminCookie(res,admin.unlock(data.pin,req.socket.remoteAddress));result=admin.summary(res.getHeader('Set-Cookie'));break;
          case '/api/admin/lock': admin.lock(req.headers.cookie);adminCookie(res);break;
          case '/api/admin/change-pin':admin.changePin(data,req.socket.remoteAddress);adminCookie(res);result={message:'PIN changed. Unlock Admin with the new PIN.'};break;
          case '/api/admin/recovery':result=admin.configureRecovery(data);break;
          case '/api/admin/test-email':result=await admin.testDelivery();break;
          case '/api/admin/request-reset':result=await admin.requestReset();break;
          case '/api/admin/reset-pin':result=admin.resetPin(data);adminCookie(res);break;
          case '/api/cameras/scan':
            if(scanBusy)throw Error('A camera scan is already running');scanBusy=true;
            try{result=await scan({networkAddress:data.networkAddress});}finally{scanBusy=false;}break;
          case '/api/cameras/test':result={device:await camera.query('device'),message:'Camera responded to a read-only device query.'};break;
          case '/api/cameras/setting':case '/api/cameras/save-preset':
            idle();setupBusy=true;
            try{if(url.pathname.endsWith('setting')){await camera.setting(data.name,data.value);result={message:'Camera setting sent.'};}else{await camera.savePreset(data.preset);result={message:'Current camera position saved to the selected hardware preset.'};}}
            finally{setupBusy=false;}break;
          case '/api/audio/discover':result=await audio.discover();break;
          case '/api/audio/configure':
            idle();setupBusy=true;
            try{result=await audio.configure(data);}catch(error){audio.status={...audio.status,ready:false,message:error.message};throw error;}finally{setupBusy=false;}break;
          case '/api/audio/install-driver':
            idle();setupBusy=true;try{result=await installAudioDriver();}finally{setupBusy=false;}break;
          case '/api/streamdeck/install':case '/api/streamdeck/profile':
            throw Error('Use Auto Install / Update Plugin / Profile to preview and confirm the change.');
          case '/api/streamdeck/preview':result=deckReview.preview(installedDeckPlugins());break;
          case '/api/streamdeck/apply':
            idle();if(!server.listenerCount('streamdeck-apply'))throw Error('Open this action in the KH Studio desktop app');
            deckReview.take(data.reviewId);setupBusy=true;
            try{await new Promise((resolve,reject)=>server.emit('streamdeck-apply',error=>error?reject(error):resolve()));store.update({deckApprovedSchema:PROFILE_SCHEMA});result={message:'Approved KH Studio plugin and two-page profile installed or staged. Stream Deck will load it when it starts.'};}finally{setupBusy=false;}break;
          case '/api/backups/import': {
            idle();if(typeof data.archive!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.archive))throw Error('Select a valid backup archive');
            const backup=inspectBackup(Buffer.from(data.archive,'base64'),data.kind);
            setupBusy=true;
            try{
              if(backup.kind==='full')await remote.close();
              applyBackup(store,backup);let remoteError='';
              if(backup.kind==='full'){if(backup.admin){admin.restore(backup.admin);adminCookie(res);}remote.auth=new RemoteAuth(store.directory);if(store.config.remoteEnabled)await remote.start().catch(error=>{remoteError=' Remote restart failed: '+error.message;log(remoteError);});}
              result={message:(backup.kind==='full'?'Full settings restored. '+(backup.admin?'Unlock with the backup PIN. ':'')+'Close OBS, then use Prepare / launch OBS to apply its saved profile.':'Stream Deck actions, labels and icons restored.')+remoteError};
            }finally{setupBusy=false;}break;
          }
          case '/api/remote/config': {
            if(data.pin!==undefined)remote.auth.setPin(data.pin);
            if(data.port!==undefined&&remote.server&&Number(data.port)!==remote.port)await remote.close();
            store.update({...(data.enabled!==undefined?{remoteEnabled:data.enabled}:{}),...(data.port!==undefined?{remotePort:data.port}:{}),...(data.fps!==undefined?{remoteFps:data.fps}:{}),...(data.width!==undefined?{remoteWidth:data.width}:{})});
            if(store.config.remoteEnabled){try{await remote.start();}catch(error){store.update({remoteEnabled:false});throw error;}}
            else await remote.close();
            result=remote.info();break;
          }
          case '/api/remote/pairing':result=remote.pairing();break;
          case '/api/remote/revoke':await remote.revoke(data.id);result=remote.info();break;
          case '/api/action': await action(data); break;
          case '/api/page':
            if (!['A','B'].includes(data.page)) throw Error('Invalid page');
            await motion.stop('*'); pages.set(data.device || 'dashboard',data.page); break;
          case '/api/camera':
            if(store.config.pendingObsRestore)throw Error('Restart OBS using Prepare / launch OBS to finish restoring settings');
            if (!store.config.setupComplete || setupBusy) throw Error('Complete OBS setup first');
            await engine.cameraOnly(); break;
          case '/api/stop': ++engine.generation; await motion.stopAll(); engine.report('PTZ stop sent; any pending camera reveal cancelled'); break;
          case '/api/config':
            if(data.deckApprovedSchema!==undefined)throw Error('Preview and confirm the Stream Deck profile to approve it');
            if (engine.busy || setupBusy || motion.active.size) throw Error('Wait until controls are idle before saving connections');
            store.update(data); break;
          case '/api/button': store.button(data.page,data.slot,data.value); break;
          case '/api/buttons/swap':idle();store.swapButtons(data.page,data.from,data.to);break;
          case '/api/discover-obs':
            if (engine.busy || setupBusy) throw Error('Wait for the operation to finish');
            result = discoverObsCredentials(store); await refresh(); break;
          case '/api/prepare-obs':
            if (engine.busy || setupBusy || motion.active.size) throw Error('Wait until controls are idle');
            result = await prepareObs(store); break;
          case '/api/discover': case '/api/setup': {
            if (engine.busy || setupBusy || motion.active.size) throw Error('Wait until controls are idle before running setup');
            setupBusy = true;
            try { result = url.pathname === '/api/setup' ? await setup.apply(data) : await setup.discover();if(url.pathname==='/api/setup'&&installedMachine())store.machineObsReady=true; }
            finally { setupBusy = false; await refresh(); }
            break;
          }
          case '/api/virtual': await engine.ensureVirtualCamera(); await refresh(); break;
          case '/api/import': {
            if (engine.busy || setupBusy || motion.active.size) throw Error('Wait until controls are idle');
            // Validate the entire appearance backup before making any change. Connection secrets are excluded.
            const { validateKey } = await import('./config.mjs'); const buttons = {};
            for (const [id,value] of Object.entries(data.buttons || {})) {
              if (!/^[AB]:[0-4],[0-2]$/.test(id)) throw Error('Invalid button in backup'); buttons[id] = validateKey(value);
            }
            store.data.buttons = buttons; store.save(); break;
          }
          default: return json(res,404,{error:'Unknown operation'});
        }
        return json(res,200,{ok:true,...result});
      }
      if (req.method !== 'GET') return json(res,405,{error:'Method not allowed'});
      let file;
      if (url.pathname === '/') file = join(root,'web/index.html');
      else if (/^\/(app\.js|admin\.js|deck-manager\.js|audio-setup\.js|remote-setup\.js|style\.css)$/.test(url.pathname)) file = join(root,'web',url.pathname.slice(1));
      else if (/^\/icons\/[a-z0-9@-]+\.png$/.test(url.pathname)) file = join(root,url.pathname.slice(1));
      if (!file || !existsSync(file)) return json(res,404,{error:'Not found'});
      res.writeHead(200,{'Content-Type':MIME[extname(file)] || 'application/octet-stream'}); res.end(readFileSync(file));
    } catch(error) { log(error.message); json(res,error.status||400,{error:error.message}); }
  });
  let polling;
  return { server, store, obs, engine, setup, motion, remote, admin, action, state, refresh,
    async start() {
      await new Promise((resolve,reject) => { server.once('error',reject); server.listen(port,'127.0.0.1',resolve); });
      if (!store.config.obsPassword) { try { discoverObsCredentials(store); } catch(error) { log(error.message); } }
      refresh(); let refreshing = false;
      polling = setInterval(async () => { if (refreshing) return; refreshing = true; try { await refresh(); } finally { refreshing = false; } }, 2500);
      if(store.config.remoteEnabled)await remote.start().catch(error=>log('Remote: '+error.message));
      return this;
    },
    close() {
      if(closePromise)return closePromise;
      closing=true;clearInterval(polling);++engine.generation;
      closePromise=(async()=>{try { await remote.close();await motion.stop('*'); }
      finally { obs.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }})();
      return closePromise;
    }
  };
}
export async function ensureService(port = Number(process.env.KH_STUDIO_PORT) || 19101,{upgrade=false,client=false}={}) {
  if(client&&studioStopped())throw Error('KH Studio was closed for shutdown. Open KH Studio to use the controls again.');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local service port');
  const base = `http://127.0.0.1:${port}`,machine=installedMachine();
  const read=async()=>{const response=await fetch(`${base}/api/state`,{signal:AbortSignal.timeout(3500)});if(!response.ok)throw Error(`Port ${port} is already in use`);return response.json();};
  let existing;try{existing=await read();}catch(error){if(!/fetch failed/i.test(error.message))throw error;}
  if(existing){
    if(existing.app!=='KH Studio')throw Error(`Port ${port} is already in use`);
    checkServiceOwner(existing);
    if(upgrade&&machine&&(!existing.capabilities?.sharedSettings||existing.backend!=='desktop')){
      await stopLegacyController(port);
      for(let i=0;i<30;i++){try{await read();await new Promise(r=>setTimeout(r,100));}catch{existing=null;break;}}
    }
    // Protocol compatibility, not a desktop startup feature, determines reuse.
    if(existing){if(existing.serviceProtocol===2)return null;throw Error('Close the older KH Studio controller once to finish updating.');}
  }
  if(client&&machine){
    const executable=join(machine.installDirectory,'KH Studio.exe');
    const child=spawn(executable,['--background'],{detached:true,windowsHide:true,stdio:'ignore'});child.on('error',()=>{});child.unref();
    for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,250));try{const state=await read();checkServiceOwner(state);if(state.app==='KH Studio'&&state.serviceProtocol===2)return null;}catch{}}
    throw Error('KH Studio is starting. Open it from the Start menu if it does not connect.');
  }
  const app = createApplication({ port });
  try {
    await app.start();
    if (process.platform === 'win32') {try { await prepareObs(app.store); } catch(error) { app.engine.report(error.message); }}
    return app;
  }catch(error){
    if(error.code==='EADDRINUSE'){const state=await read();checkServiceOwner(state);if(state.app==='KH Studio'&&state.serviceProtocol===2)return null;}
    throw error;
  }
}
