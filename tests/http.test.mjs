import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplication } from '../src/app.mjs';
import { FakeOBS, temporaryStore } from './helpers.mjs';

test('local API enforces origin and token, saves buttons and renders main page',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS();store.update({obsPassword:'fixture-password'});
  const app=createApplication({store,obs,camera:{},port:19109});await app.start();t.after(()=>app.close());
  const base='http://127.0.0.1:19109';const state=await(await fetch(base+'/api/state')).json();
  assert.equal(state.page,'B');assert.equal(state.keys['0,0'].title,'Wide');assert.equal(state.config.obsPassword,undefined);
  assert.equal((await fetch(base+'/api/state',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await fetch(base+'/api/config',{method:'POST',body:'{}'})).status,403);
  const headers={'Content-Type':'application/json','X-KH-Token':state.token};
  const save=await fetch(base+'/api/button',{method:'POST',headers,body:JSON.stringify({page:'B',slot:'3,0',value:{mode:'share',title:'Slides'}})});assert.equal(save.status,200);
  const fresh=await(await fetch(base+'/api/state')).json();assert.equal(fresh.keys['3,0'].title,'Slides');
  assert.equal((await fetch(base+'/api/page',{method:'POST',headers,body:JSON.stringify({page:'A'})})).status,200);
  assert.equal((await(await fetch(base+'/api/state')).json()).page,'A');
  const html=await(await fetch(base+'/')).text();assert.ok(html.includes('KH Studio'));assert.ok(html.includes('Hold frame'));
});
