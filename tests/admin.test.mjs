import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {AdminAuth,validateRecovery} from '../src/admin-auth.mjs';
import {createApplication} from '../src/app.mjs';
import {FakeOBS,temporaryStore} from './helpers.mjs';
import {createBackup} from '../src/backups.mjs';

test('initial Admin PIN remains usable, stores a salted verifier and expires/locks sessions',t=>{
  const store=temporaryStore(t);let now=1000000;const auth=new AdminAuth(store.directory,{now:()=>now});
  const stored=JSON.parse(readFileSync(auth.file));assert.ok(!readFileSync(auth.file,'utf8').includes('"0000"'));assert.equal(stored.pin.hash.length,64);
  const other=new AdminAuth(temporaryStore(t).directory);assert.notEqual(other.data.pin.salt,auth.data.pin.salt);
  const cookie='KHAdmin='+auth.unlock('0000','local');assert.equal(auth.authenticated(cookie),true);
  assert.equal(auth.authenticated('KHAdmin=0000'),false);now+=600001;assert.equal(auth.authenticated(cookie),false);
  const second='KHAdmin='+auth.unlock('0000','local');auth.lock(second);assert.equal(auth.authenticated(second),false);
  const absolute='KHAdmin='+auth.unlock('0000','local');for(let i=0;i<4;i++){now+=400000;assert.equal(auth.authenticated(absolute),true);}now+=200001;assert.equal(auth.authenticated(absolute),false);
  assert.equal(new AdminAuth(store.directory).checkPin('0000'),true);
});
test('Admin PIN changes require existing PIN and matching four-digit confirmation',t=>{
  const auth=new AdminAuth(temporaryStore(t).directory),cookie='KHAdmin='+auth.unlock('0000','test');
  assert.throws(()=>auth.changePin({currentPin:'9999',newPin:'0042',confirmPin:'0042'},'test'),/existing/);
  assert.throws(()=>auth.changePin({currentPin:'0000',newPin:'0042',confirmPin:'0043'},'test'),/match/);
  assert.throws(()=>auth.changePin({currentPin:'0000',newPin:'123',confirmPin:'123'},'test'),/four digits/);
  auth.changePin({currentPin:'0000',newPin:'0042',confirmPin:'0042'},'test');assert.equal(auth.authenticated(cookie),false);assert.equal(auth.checkPin('0000'),false);assert.ok(new AdminAuth(join(auth.file,'..')).checkPin('0042'));
});
test('Admin guesses are rate-limited globally and per client',t=>{
  let now=1000000;const auth=new AdminAuth(temporaryStore(t).directory,{now:()=>now});
  for(let i=0;i<5;i++)assert.throws(()=>auth.unlock('9999','local'),/Incorrect/);
  assert.throws(()=>auth.unlock('0000','local'),/Too many/);now+=300001;assert.ok(auth.unlock('0000','local'));
  for(let i=0;i<20;i++)assert.throws(()=>auth.unlock('9999','client'+i),/Incorrect/);assert.throws(()=>auth.unlock('0000','another'),/Too many/);
});
test('recovery email is fixed, codes are hashed, single-use, expiring and attempt-limited',async t=>{
  let now=1000000;const mails=[],auth=new AdminAuth(temporaryStore(t).directory,{now:()=>now,sendMail:async mail=>mails.push(mail)});
  await assert.rejects(()=>auth.requestReset(),/unavailable/);
  auth.configureRecovery({email:'admin@example.com',from:'studio@example.com',host:'smtp.example.com',password:'secret'});
  assert.equal(auth.recoverySettings().password,undefined);assert.equal(auth.recoverySettings().hasPassword,true);
  auth.configureRecovery({port:587,secure:false});assert.equal(auth.data.recovery.password,'secret');
  await auth.testDelivery();assert.equal(mails.length,1);
  const result=await auth.requestReset(),code=mails[1].text.match(/\b\d{8}\b/)[0];assert.equal(result.code,undefined);assert.ok(!JSON.stringify(auth.reset).includes(code));
  await assert.rejects(()=>auth.requestReset(),/wait/);assert.throws(()=>auth.resetPin({code:'bad',newPin:'1234',confirmPin:'1234'}),/invalid/);
  assert.throws(()=>auth.resetPin({code,newPin:'1234',confirmPin:'1235'}),/match/);
  auth.resetPin({code,newPin:'0123',confirmPin:'0123'});assert.ok(auth.checkPin('0123'));assert.throws(()=>auth.resetPin({code,newPin:'1234',confirmPin:'1234'}),/invalid/);
  now+=60001;await auth.requestReset();const expired=mails.at(-1).text.match(/\b\d{8}\b/)[0];now+=600001;assert.throws(()=>auth.resetPin({code:expired,newPin:'1234',confirmPin:'1234'}),/expired/);
  await auth.requestReset();for(let i=0;i<5;i++)assert.throws(()=>auth.resetPin({code:'bad'}),/invalid/);assert.throws(()=>auth.resetPin({code:mails.at(-1).text.match(/\b\d{8}\b/)[0]}),/invalid/);
});
test('failed delivery cannot leave a usable reset code and recovery rejects header injection',async t=>{
  const auth=new AdminAuth(temporaryStore(t).directory,{sendMail:async()=>{throw Error('delivery fixture failed');}});auth.configureRecovery({email:'a@example.com',from:'b@example.com',host:'smtp.example.com'});
  await assert.rejects(()=>auth.requestReset(),/failed/);assert.equal(auth.reset,null);
  for(const patch of [{email:'a@example.com,b@example.com'},{from:'a@example.com\r\nBcc: b@example.com'},{host:'smtp://example.com'},{port:0}])assert.throws(()=>validateRecovery(patch));
});
test('local API guards every settings mutation and camera query; operation stays available',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS();store.update({obsPassword:'fixture'});let scans=0,saves=0,settings=0;
  const app=createApplication({store,obs,port:19144,scan:async()=>{scans++;return {cameras:[]};},camera:{query:async()=>({contrast:7}),setting:async()=>settings++,savePreset:async()=>saves++}});await app.start();t.after(()=>app.close());
  const base='http://127.0.0.1:19144',state=await app.state(),headers={'Content-Type':'application/json','X-KH-Token':state.token};
  const post=(path,data={},h=headers)=>fetch(base+'/api/'+path,{method:'POST',headers:h,body:JSON.stringify(data)});
  for(const path of ['config','button','setup','discover','discover-obs','prepare-obs','import','remote/config','remote/pairing','remote/revoke','backups/import','cameras/scan','cameras/test','cameras/setting','cameras/save-preset','admin/change-pin','admin/recovery','admin/test-email','streamdeck/install','streamdeck/profile'])assert.equal((await post(path)).status,403,path);
  for(const path of ['admin/recovery','cameras/settings','backups/export?kind=full'])assert.equal((await fetch(base+'/api/'+path)).status,403,path);
  assert.equal((await post('page',{page:'A'})).status,200);assert.equal((await post('action',{slot:'4,0'})).status,200);assert.equal(scans+saves+settings,0);
  const login=await post('admin/unlock',{pin:'0000'});assert.equal(login.status,200);assert.match(login.headers.get('Set-Cookie'),/HttpOnly; SameSite=Strict; Path=\/api/);assert.equal((await login.json()).token,undefined);
  const authenticated={...headers,Cookie:login.headers.get('Set-Cookie').split(';')[0]};
  const malformed=await fetch(base+'/api/admin/unlock',{method:'POST',headers,body:'{"pin":"SENSITIVE-CONTENT"broken'});assert.equal(malformed.status,400);assert.equal((await malformed.json()).error,'Invalid JSON request');assert.ok(!JSON.stringify(await app.state()).includes('SENSITIVE-CONTENT'));
  for(const [path,data]of [['cameras/scan',{}],['cameras/setting',{name:'contrast',value:7}],['cameras/save-preset',{preset:1}]])assert.equal((await post(path,data,authenticated)).status,200);
  assert.equal(scans+saves+settings,3);assert.equal((await fetch(base+'/api/cameras/settings',{headers:authenticated})).status,200);
  assert.equal((await post('admin/lock',{},authenticated)).status,200);assert.equal((await post('config',{},authenticated)).status,403);
  const publicData=JSON.stringify(await app.state());assert.ok(!publicData.includes('smtpPassword'));assert.ok(!publicData.includes(app.admin.data.pin.hash));
});
test('automatic Virtual Camera starts after setup and its failure does not mark OBS offline',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS();store.update({setupComplete:true});const app=createApplication({store,obs,camera:{},port:19145});
  await app.refresh();assert.equal(obs.virtual,true);assert.equal((await app.state()).obs.virtualCamera,true);
  obs.virtual=false;const failure=new FakeOBS();failure.call=async(type,data)=>{if(type==='StartVirtualCam')throw Error('virtual driver missing');return FakeOBS.prototype.call.call(failure,type,data);};
  const other=createApplication({store,obs:failure,camera:{},port:19146});await other.refresh();const state=await other.state();assert.equal(state.obs.connected,true);assert.equal(state.obs.virtualCamera,false);assert.match(state.lastError,/driver missing/);
  await other.refresh();assert.match((await other.state()).lastError,/driver missing/);
});
test('HTTP full restore validates before applying and switches to the backed-up Admin PIN',async t=>{
  const store=temporaryStore(t),source=temporaryStore(t),auth=new AdminAuth(source.directory);source.update({cameraUrl:'http://192.168.1.22',cameraPassword:'restore-secret'});auth.changePin({currentPin:'0000',newPin:'0042',confirmPin:'0042'},'test');
  const app=createApplication({store,obs:new FakeOBS(),camera:{},port:19149});await app.start();t.after(()=>app.close());const state=await app.state(),headers={'Content-Type':'application/json','X-KH-Token':state.token,Cookie:'KHAdmin='+app.admin.unlock('0000','test')};
  const post=(path,data,h=headers)=>fetch('http://127.0.0.1:19149/api/'+path,{method:'POST',headers:h,body:JSON.stringify(data)});
  const invalid=await post('backups/import',{kind:'full',archive:createBackup(source,'deck').toString('base64')});assert.equal(invalid.status,400);assert.notEqual(store.config.cameraUrl,source.config.cameraUrl);assert.ok(app.admin.checkPin('0000'));
  const good=await post('backups/import',{kind:'full',archive:createBackup(source,'full').toString('base64')});assert.equal(good.status,200);assert.match(good.headers.get('Set-Cookie'),/Max-Age=0/);assert.equal(store.config.cameraPassword,'restore-secret');assert.ok(app.admin.checkPin('0042'));assert.equal((await post('config',{})).status,403);
  const exported=await fetch('http://127.0.0.1:19149/api/backups/export?kind=deck',{headers:{Cookie:'KHAdmin='+app.admin.unlock('0042','test')}});assert.equal(exported.status,200);assert.equal(exported.headers.get('Content-Type'),'application/zip');assert.ok((await exported.arrayBuffer()).byteLength>1000);
});
