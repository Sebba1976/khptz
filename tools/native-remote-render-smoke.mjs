import {app,BrowserWindow,ipcMain,nativeImage} from 'electron';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createSocket} from 'node:dgram';
import https from 'node:https';
import assert from 'node:assert/strict';
import {ConfigStore,NAMES} from '../src/config.mjs';
import {RemoteServer} from '../src/remote.mjs';

const directory=mkdtempSync(join(tmpdir(),'kh-native-remote-'));let remote,window,configured=false;
async function query(){
  const socket=createSocket('udp4'),nonce=randomUUID();
  try{
    const info=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Discovery timed out')),2000);
      socket.once('error',reject);socket.once('message',bytes=>{clearTimeout(timer);resolve(JSON.parse(bytes));});
      socket.send(Buffer.from(JSON.stringify({service:'kh-studio',version:1,nonce})),remote.discovery.port,'127.0.0.1');
    });assert.equal(info.nonce,nonce);
    return {...info,address:`https://127.0.0.1:${info.port}`,host:'127.0.0.1'};
  }finally{socket.close();}
}
function pcRequest(path,method,body,token,image){return new Promise((resolve,reject)=>{
  const request=https.request({hostname:'127.0.0.1',port:remote.port,path:'/remote/api/'+path,method,ca:remote.tls.ca,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}},response=>{
    const chunks=[];response.on('data',bytes=>chunks.push(bytes));response.on('end',()=>{try{const bytes=Buffer.concat(chunks);if(response.statusCode!==200)throw Error(JSON.parse(bytes).error);resolve(image?{image:'data:image/jpeg;base64,'+bytes.toString('base64')}:JSON.parse(bytes));}catch(error){reject(error);}});
  });request.on('error',reject);if(method==='POST')request.write(body);request.end();
});}
async function until(script){for(let i=0;i<100;i++){if(await window.webContents.executeJavaScript(script))return;await new Promise(r=>setTimeout(r,70));}throw Error('Native UI did not reach expected state: '+script);}
app.whenReady().then(async()=>{
  try{
    const store=new ConfigStore(directory);store.update({remotePort:19144});const layouts=JSON.parse(readFileSync(new URL('../src/layouts.json',import.meta.url),'utf8'));
    const jpeg=nativeImage.createFromPath(fileURLToPath(new URL('../icons/plugin.png',import.meta.url))).resize({width:640}).toJPEG(55);
    remote=new RemoteServer({store,discoveryPort:0,addresses:()=>[],obs:{call:async()=>({imageData:'data:image/jpg;base64,'+jpeg.toString('base64')})},getState:async()=>({app:'KH Studio',version:'test',page:'B',keys:layouts.B,obs:{connected:true,collection:NAMES.collection,scene:NAMES.camera},status:'Ready'}),action:async()=>{},setPage:async()=>{},stopOwner:async()=>{},stopAll:async()=>{},cameraOnly:async()=>{}});
    remote.auth.setPin('0042');await remote.start();
    ipcMain.on('kh-native-smoke',async(_event,operation,...args)=>{
      if(operation==='configure'){const info=JSON.parse(args[0]);assert.equal(info.fingerprint,remote.tls.fingerprint);configured=true;return;}
      const [id]=args;let ok=true,value;
      try{if(operation==='discover')value={instances:[await query()]};else {assert.ok(configured);value=await pcRequest(...args.slice(1));}}
      catch(error){ok=false;value=error.message;}
      if(!window.isDestroyed())await window.webContents.executeJavaScript(`window.khNativeResult(${JSON.stringify(id)},${ok},${JSON.stringify(ok?JSON.stringify(value):value)})`);
    });
    window=new BrowserWindow({show:false,width:430,height:920,webPreferences:{partition:'native-smoke-'+randomUUID(),preload:fileURLToPath(new URL('./native-remote-smoke-preload.cjs',import.meta.url)),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    await window.loadFile(fileURLToPath(new URL('../remote/index.html',import.meta.url)));
    await until("document.querySelectorAll('#instances button').length===1");
    await window.webContents.executeJavaScript("document.querySelector('#instances button').click();document.querySelector('#pairPin').value='0000';document.querySelector('#pinForm').requestSubmit()");
    await until("document.querySelector('#message').textContent.includes('Incorrect PIN')");
    await window.webContents.executeJavaScript("document.querySelector('#pairPin').value='0042';document.querySelector('#pinForm').requestSubmit()");
    await until("!document.querySelector('#console').hidden&&document.querySelectorAll('#deck .key').length===15&&document.querySelector('#frame').naturalWidth===640");
    assert.equal(remote.auth.list().length,1);assert.ok(configured);
    console.log('PASS APK file-origin UI: UDP discovery, PC selection, wrong PIN, correct PIN, 15 keys and 640px live preview');
  }catch(error){console.error(error);process.exitCode=1;}
  finally{window?.destroy();await remote?.close();rmSync(directory,{recursive:true,force:true});app.exit(process.exitCode||0);}
});
setTimeout(()=>{console.error('Native remote smoke timed out');app.exit(1);},25000).unref();
