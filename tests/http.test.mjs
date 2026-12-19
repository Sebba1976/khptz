import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplication, ensureService } from '../src/app.mjs';
import { createServer } from 'node:http';
import { FakeOBS, temporaryStore } from './helpers.mjs';

test('local API enforces origin and token, saves buttons and renders main page',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS();store.update({obsPassword:'fixture-password'});
  const app=createApplication({store,obs,camera:{},port:19109});await app.start();t.after(()=>app.close());
  const base='http://127.0.0.1:19109';const state=await(await fetch(base+'/api/state')).json();
  assert.equal(state.page,'B');assert.equal(state.keys['0,0'].title,'');assert.equal(state.keys['0,0'].label,'Wide');assert.equal(state.config.obsPassword,undefined);
  assert.equal((await fetch(base+'/api/state',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await fetch(base+'/api/config',{method:'POST',body:'{}'})).status,403);
  const headers={'Content-Type':'application/json','X-KH-Token':state.token};
  const unlock=await fetch(base+'/api/admin/unlock',{method:'POST',headers,body:JSON.stringify({pin:'0000'})});assert.equal(unlock.status,200);headers.Cookie=unlock.headers.get('Set-Cookie').split(';')[0];
  const save=await fetch(base+'/api/button',{method:'POST',headers,body:JSON.stringify({page:'B',slot:'3,0',value:{mode:'share',title:'Slides'}})});assert.equal(save.status,200);
  const fresh=await(await fetch(base+'/api/state')).json();assert.equal(fresh.keys['3,0'].title,'Slides');
  const pinSave=await fetch(base+'/api/remote/config',{method:'POST',headers,body:JSON.stringify({pin:'0042'})});assert.equal(pinSave.status,200);assert.equal((await pinSave.json()).pinConfigured,true);
  const publicState=await(await fetch(base+'/api/state')).json();assert.equal(publicState.pin,undefined);assert.equal(publicState.config.remotePin,undefined);assert.ok(!JSON.stringify(publicState).includes('remote-pin'));
  const invalidPin=await fetch(base+'/api/remote/config',{method:'POST',headers,body:JSON.stringify({pin:'123'})});assert.equal(invalidPin.status,400);assert.ok(app.remote.auth.pairPin('0042','Phone','local-test').token);
  assert.equal((await fetch(base+'/api/page',{method:'POST',headers,body:JSON.stringify({page:'A'})})).status,200);
  assert.equal((await(await fetch(base+'/api/state')).json()).page,'A');
  const html=await(await fetch(base+'/')).text();assert.ok(html.includes('KH Studio'));assert.ok(html.includes('Hold frame'));
});


test('Program preview follows fresh OBS output outside the managed collection and reports errors',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS();store.update({obsPassword:'fixture-password'});
  const app=createApplication({store,obs,camera:{},port:19112});await app.start();t.after(()=>app.close());
  obs.collection='Other collection';obs.current='Live Program / Camera';
  const response=await fetch('http://127.0.0.1:19112/api/preview');
  assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'image/png');
  assert.equal(decodeURIComponent(response.headers.get('X-KH-Program-Scene')),obs.current);
  const call=obs.calls.findLast(c=>c.type==='GetSourceScreenshot');assert.equal(call.sourceName,obs.current);assert.equal(call.imageWidth,768);
  const html=await fetch('http://127.0.0.1:19112/');assert.match(html.headers.get('Content-Security-Policy'),/img-src[^;]*blob:/);
  obs.current='';const failure=await fetch('http://127.0.0.1:19112/api/preview');assert.equal(failure.status,400);assert.match((await failure.json()).error,/no active Program/);
});

test('startup rejects incompatible protocols but accepts v0.1.7 without the v0.1.8 startup flag',async t=>{
  let protocol;
  const server=createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({app:'KH Studio',version:'0.1.7',serviceProtocol:protocol,capabilities:protocol===2?{remotePin:1}:{}}));});
  await new Promise(resolve=>server.listen(19113,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  await assert.rejects(()=>ensureService(19113),/older KH Studio controller/);
  protocol=2;assert.equal(await ensureService(19113),null);
});
