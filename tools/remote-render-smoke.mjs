import { app, BrowserWindow, nativeImage } from 'electron';
import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ConfigStore,NAMES } from '../src/config.mjs';
import { RemoteServer } from '../src/remote.mjs';
import { fingerprint } from '../src/remote-tls.mjs';
const directory=mkdtempSync(join(tmpdir(),'kh-remote-render-'));let remote,window;
app.whenReady().then(async()=>{
  try {
    const store=new ConfigStore(directory);store.update({remotePort:19142});const layouts=JSON.parse(readFileSync(new URL('../src/layouts.json',import.meta.url),'utf8'));let page='B';
    const jpeg=nativeImage.createFromPath(fileURLToPath(new URL('../icons/plugin.png',import.meta.url))).resize({width:640}).toJPEG(55);
    remote=new RemoteServer({store,discoveryPort:0,obs:{call:async()=>({imageData:'data:image/jpg;base64,'+jpeg.toString('base64')})},addresses:()=>[],getState:async()=>({app:'KH Studio',version:'smoke',page,keys:layouts[page],obs:{connected:true,collection:NAMES.collection,scene:NAMES.camera},status:'Ready'}),action:async()=>{},setPage:async(_device,value)=>page=value,stopOwner:async()=>{},stopAll:async()=>{},cameraOnly:async()=>{}});
    await remote.start();window=new BrowserWindow({width:430,height:920,show:false,webPreferences:{partition:'remote-smoke-'+randomUUID(),backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
    window.webContents.session.setCertificateVerifyProc((request,callback)=>{try{callback(request.hostname==='127.0.0.1'&&fingerprint(request.certificate.data)===remote.tls.fingerprint?0:-3);}catch{callback(-2);}});
    await window.loadURL(remote.pairing().links[0].url);
    const result=await window.webContents.executeJavaScript(`(async()=>{for(let i=0;i<100;i++){if(document.querySelectorAll('#deck .key').length===15&&document.querySelector('#frame').naturalWidth>0&&!document.querySelector('#frame').hidden&&document.querySelector('#noFrame').hidden)break;await new Promise(r=>setTimeout(r,100));}const registration=await Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(()=>r(null),5000))]);return{keys:document.querySelectorAll('#deck .key').length,image:document.querySelector('#frame').naturalWidth,secure:isSecureContext,serviceWorker:Boolean(registration),connected:document.querySelector('#connection').textContent,visible:!document.querySelector('#frame').hidden&&document.querySelector('#noFrame').hidden};})()`);
    await new Promise(resolve=>setTimeout(resolve,150));
    if(process.env.KH_REMOTE_SCREENSHOT)writeFileSync(process.env.KH_REMOTE_SCREENSHOT,(await window.webContents.capturePage()).toPNG());
    assert.equal(result.keys,15,JSON.stringify(result));assert.ok(result.image>0,JSON.stringify(result));assert.equal(result.visible,true);assert.equal(result.secure,true);assert.equal(result.serviceWorker,true);assert.match(result.connected,/Connected/);
    console.log('PASS remote PWA rendering, paired HTTPS, live JPEG and service worker:',result);
  }catch(error){console.error(error);process.exitCode=1;}
  finally{window?.destroy();await remote?.close();rmSync(directory,{recursive:true,force:true});app.exit(process.exitCode||0);}
});
setTimeout(()=>{console.error('Remote rendering timed out');app.exit(1);},25000).unref();
