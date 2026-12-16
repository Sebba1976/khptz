import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {createSocket} from 'node:dgram';
import {RemoteDiscovery} from '../src/remote-discovery.mjs';
import {randomUUID} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { RemoteAuth } from '../src/remote-auth.mjs';
import { remoteIdentity } from '../src/remote-tls.mjs';
import { RemoteServer } from '../src/remote.mjs';
import { temporaryStore } from './helpers.mjs';
import { NAMES } from '../src/config.mjs';
function call(port,path,{method='GET',token,body,ca,headers={}}={}){return new Promise((resolve,reject)=>{
  const request=https.request({hostname:'127.0.0.1',port,path:'/remote/'+path,method,ca,headers:{...headers,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})}},response=>{const chunks=[];response.on('data',c=>chunks.push(c));response.on('end',()=>{const bytes=Buffer.concat(chunks);let data;try{data=JSON.parse(bytes.toString());}catch{}resolve({status:response.statusCode,data,bytes,headers:response.headers});});});request.on('error',reject);if(body)request.write(JSON.stringify(body));request.end();
});}
test('pairing codes are one-use, expire, persist hashed sessions and support revocation',t=>{
  const store=temporaryStore(t);let now=1000;const auth=new RemoteAuth(store.directory,{now:()=>now});
  const code=auth.createPairing().code;const paired=auth.pair(code,'Phone','ip1');assert.equal(auth.authenticate('Bearer '+paired.token).name,'Phone');
  assert.ok(!readFileSync(auth.file,'utf8').includes(paired.token));assert.throws(()=>auth.pair(code,'Other','ip2'),/invalid/);
  const restored=new RemoteAuth(store.directory);assert.ok(restored.authenticate('Bearer '+paired.token));restored.revoke(paired.deviceId);assert.equal(restored.authenticate('Bearer '+paired.token),null);
  const expired=auth.createPairing().code;now+=181000;assert.throws(()=>auth.pair(expired,'Phone','ip3'),/expired/);
});
test('pairing brute-force attempts are throttled per address',t=>{const auth=new RemoteAuth(temporaryStore(t).directory);auth.createPairing();for(let i=0;i<5;i++)assert.throws(()=>auth.pair('00000000','x','ip'),/invalid/);assert.throws(()=>auth.pair('00000000','x','ip'),/Too many/);});
test('HTTPS remote exposes only paired controls, caches camera preview and expires motion leases',async t=>{
  const store=temporaryStore(t);store.update({remotePort:19132,remoteFps:2});const calls=[],stops=[];let screenshots=0,currentPage='B';
  const keys={'0,0':{mode:'ptz',direction:'up',title:'Up',icon:'up'}};
  const remote=new RemoteServer({store,discoveryPort:0,obs:{call:async(type,data)=>{screenshots++;calls.push(data);return {imageData:'data:image/jpg;base64,/9j/2Q=='};}},
    getState:async()=>({app:'KH Studio',version:'test',page:currentPage,keys,token:'LOCAL-ADMIN-SECRET',config:{obsPassword:'secret'},obs:{connected:true,collection:NAMES.collection,scene:NAMES.share},status:'Ready'}),
    action:async data=>calls.push(data),setPage:async(_device,page)=>currentPage=page,stopOwner:async owner=>stops.push(owner),stopAll:async()=>stops.push('*'),cameraOnly:async()=>{},addresses:()=>[],leaseMs:40});
  await remote.start();t.after(()=>remote.close());const ca=remote.tls.ca;
  assert.equal((await call(19132,'api/state',{ca})).status,401);
  remote.auth.setPin('0042');const pinResult=await call(19132,'api/pair',{method:'POST',ca,body:{pin:'0042',name:'PIN phone'}});assert.equal(pinResult.status,200);assert.equal((await call(19132,'api/state',{ca,token:pinResult.data.token})).status,200);
  const pair=remote.pairing();assert.match(pair.links[0].url,/^https:/);assert.ok(pair.links[0].qr.startsWith('data:image/'));
  const result=await call(19132,'api/pair',{method:'POST',ca,body:{code:pair.code,name:'Phone'}});assert.equal(result.status,200);const token=result.data.token;
  const state=await call(19132,'api/state',{token,ca});assert.equal(state.status,200);assert.equal(state.data.config,undefined);assert.equal(state.data.token,undefined);assert.ok(!state.bytes.toString().includes('secret'));
  assert.equal((await call(19132,'api/state',{token,ca,headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await call(19132,'../api/config',{token,ca})).status,404);
  await Promise.all([call(19132,'api/frame?source=camera',{token,ca}),call(19132,'api/frame?source=camera',{token,ca})]);assert.equal(screenshots,1);assert.equal(calls[0].sourceName,NAMES.camera);assert.equal(calls[0].imageWidth,640);
  const command={slot:'0,0',event:'down',pressId:'press-one'};await call(19132,'api/action',{method:'POST',token,ca,body:command});await new Promise(r=>setTimeout(r,55));await remote.expire();assert.ok(stops.some(owner=>owner.endsWith(':press-one')));
  const before=calls.length;await call(19132,'api/action',{method:'POST',token,ca,body:{...command,event:'up',pressId:'released-first'}});await call(19132,'api/action',{method:'POST',token,ca,body:{...command,pressId:'released-first'}});assert.equal(calls.length,before);
  await remote.revoke(result.data.deviceId);assert.equal((await call(19132,'api/state',{token,ca})).status,401);
  const manifest=await call(19132,'manifest.webmanifest',{ca});assert.equal(manifest.data.display,'standalone');
});
test('local TLS identity is stable and certificate covers the paired LAN address',t=>{
  const directory=temporaryStore(t).directory;const first=remoteIdentity(directory,['192.168.1.55']);const second=remoteIdentity(directory,['192.168.1.55']);assert.equal(first.fingerprint,second.fingerprint);
  const changed=remoteIdentity(directory,['192.168.1.56']);assert.notEqual(first.fingerprint,changed.fingerprint);assert.equal(first.caFingerprint,changed.caFingerprint);
});


test('user PIN preserves leading zeroes, persists only a salted verifier, and issues revocable sessions',t=>{
  const auth=new RemoteAuth(temporaryStore(t).directory);assert.throws(()=>auth.pairPin('0042','Phone','one'),/Set a four-digit/);
  for(const pin of ['123','12345','abcd',1234])assert.throws(()=>auth.setPin(pin),/exactly four/);
  auth.setPin('0042');const verifier=JSON.parse(readFileSync(auth.pinFile,'utf8'));assert.deepEqual(Object.keys(verifier).sort(),['hash','salt']);assert.match(verifier.hash,/^[a-f0-9]{64}$/);assert.match(verifier.salt,/^[a-f0-9]{32}$/);
  const restored=new RemoteAuth(auth.file.replace(/remote-devices.json$/,''));
  assert.throws(()=>restored.pairPin('0043','Phone','one'),/Incorrect PIN/);
  const paired=restored.pairPin('0042','My phone','one');assert.equal(restored.authenticate('Bearer '+paired.token).name,'My phone');
  restored.setPin('7654');assert.throws(()=>restored.pairPin('0042','New phone','two'),/Incorrect PIN/);
  assert.ok(restored.pairPin('7654','New phone','two').token);restored.revoke(paired.deviceId);assert.equal(restored.authenticate('Bearer '+paired.token),null);
});

test('PIN guesses have per-address and global limits that expire and can be reset locally',t=>{
  let now=1000;const auth=new RemoteAuth(temporaryStore(t).directory,{now:()=>now});auth.setPin('4321');
  for(let i=0;i<5;i++)assert.throws(()=>auth.pairPin('0000','x','same'),/Incorrect/);
  assert.throws(()=>auth.pairPin('4321','x','same'),/Too many/);
  for(let i=0;i<15;i++)assert.throws(()=>auth.pairPin('0000','x','other'+i),/Incorrect/);
  assert.throws(()=>auth.pairPin('4321','x','new'),/Too many/);now+=300001;assert.ok(auth.pairPin('4321','x','same').token);
  for(let i=0;i<5;i++)assert.throws(()=>auth.pairPin('0000','x','same'),/Incorrect/);
  auth.setPin('9876');assert.ok(auth.pairPin('9876','x','same').token);
});

test('LAN discovery returns only public metadata, ignores malformed queries and releases its port',async t=>{
  const fingerprint='ab'.repeat(32),discovery=new RemoteDiscovery({port:0,describe:()=>({port:19102,fingerprint,pinConfigured:true,token:'NEVER-EXPOSE',pin:'1234'})});
  await discovery.start();t.after(()=>discovery.close());const socket=createSocket('udp4');t.after(()=>socket.close());
  await new Promise(resolve=>socket.bind(0,'127.0.0.1',resolve));let count=0;socket.on('message',()=>count++);
  socket.send(Buffer.from('not json'),discovery.port,'127.0.0.1');await new Promise(r=>setTimeout(r,60));assert.equal(count,0);
  const nonce=randomUUID(),response=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No discovery reply')),2000);socket.once('message',bytes=>{clearTimeout(timer);resolve(JSON.parse(bytes));});});
  socket.send(Buffer.from(JSON.stringify({service:'kh-studio',version:1,nonce})),discovery.port,'127.0.0.1');
  const info=await response;assert.equal(info.nonce,nonce);assert.equal(info.pinConfigured,true);assert.equal(info.fingerprint,fingerprint);assert.equal(info.port,19102);assert.equal(info.pin,undefined);assert.equal(info.token,undefined);
  const port=discovery.port;await discovery.close();const replacement=createSocket('udp4');await new Promise((resolve,reject)=>{replacement.once('error',reject);replacement.bind(port,'0.0.0.0',resolve);});replacement.close();
});
