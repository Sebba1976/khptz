import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {readFileSync} from 'node:fs';
import { ObsWebSocket } from '../src/obs.mjs';
import { createApplication } from '../src/app.mjs';
import { NAMES } from '../src/config.mjs';
import { FakeOBS, temporaryStore, PNG } from './helpers.mjs';
import { socketServer, until } from './ws-server.mjs';
const hash=text=>createHash('sha256').update(text).digest('base64');

test('OBS v5 authenticates, multiplexes calls and reconnects after disconnect',async t=>{
  let peer,connections=0;const errors=[];
  const server=await socketServer(p=>{
    peer=p;connections++;p.send({op:0,d:{rpcVersion:1,authentication:{salt:'fixture-salt',challenge:'fixture-challenge'}}});
    p.onMessage(m=>{
      if(m.op===1){if(m.d.authentication!==hash(hash('passwordfixture-salt')+'fixture-challenge'))errors.push('wrong auth');p.send({op:2,d:{negotiatedRpcVersion:1}});}
      if(m.op===6)p.send({op:7,d:{...m.d,requestStatus:{result:true,code:100},responseData:{obsVersion:'fixture',request:m.d.requestType}}});
    });
  });t.after(()=>server.close());
  const client=new ObsWebSocket(()=>({obsUrl:`ws://127.0.0.1:${server.port}`,obsPassword:'password'}));t.after(()=>client.close());
  const results=await Promise.all([client.call('GetVersion'),client.call('GetStats')]);assert.equal(results[0].request,'GetVersion');assert.equal(results[1].request,'GetStats');assert.deepEqual(errors,[]);
  peer.close();await until(()=>!client.identified);assert.equal((await client.call('GetVersion')).obsVersion,'fixture');assert.equal(connections,2);
});

test('Stream Deck bridge registers, renders both layouts, recalls presets, and stops on release',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS(),commands=[];
  store.update({setupComplete:true,obsPassword:'fixture-password'});
  const camera={preset:async n=>commands.push(`preset:${n}`),panTilt:async d=>commands.push(d),zoom:async d=>commands.push(d)};
  const app=createApplication({store,obs,camera,port:19111});app.engine.wait=async()=>{};await app.start();t.after(()=>app.close());
  const events=[];let deck;
  const server=await socketServer(peer=>{deck=peer;peer.onMessage(m=>events.push(m));});t.after(()=>server.close());
  const child=spawn(process.execPath,[fileURLToPath(new URL('../src/plugin.mjs',import.meta.url)),'-port',String(server.port),'-pluginUUID','org.thirlmere.khstudio','-registerEvent','registerPlugin','-info',JSON.stringify({devices:[{id:'test',type:0}]})],{env:{...process.env,KH_STUDIO_PORT:'19111'},stdio:['ignore','pipe','pipe']});
  let stderr='';child.stderr.on('data',data=>stderr+=data);t.after(async()=>{child.kill();await new Promise(resolve=>child.once('exit',resolve));assert.equal(stderr,'');});
  await until(()=>events.some(m=>m.event==='registerPlugin'));
  deck.send({event:'didReceiveGlobalSettings',payload:{settings:{}}});
  await new Promise(resolve=>setTimeout(resolve,50));assert.ok(!events.some(m=>m.event==='switchToProfile'),'Existing profiles must not be switched before approval');
  const appear=layout=>{for(const [col,row]of [[0,0],[1,0],[4,2]])deck.send({event:'willAppear',device:'test',context:`ctx${col}${row}`,payload:{coordinates:{column:col,row},settings:{layout,profileSchema:3}}});};
  const disappear=()=>{for(const context of ['ctx00','ctx10','ctx42'])deck.send({event:'willDisappear',context});};
  appear('B');
  await until(()=>events.some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title===''));
  deck.send({event:'keyDown',context:'ctx00'});await until(()=>commands.includes('preset:1'));await until(()=>obs.current===NAMES.camera);
  // Exercise the actual app editor endpoint while the hardware bridge is running.
  const state=await app.state();
  const cookie='KHAdmin='+app.admin.unlock('0000','fixture');
  const save=async(page,title)=>{const result=await fetch('http://127.0.0.1:19111/api/button',{method:'POST',headers:{'Content-Type':'application/json','X-KH-Token':state.token,Cookie:cookie},body:JSON.stringify({page,slot:'0,0',value:page==='B'?{mode:'preset',preset:2,title,customIcon:PNG}:{mode:'ptz',direction:'leftup',title}})});assert.equal(result.status,200);};
  await save('B','Updated Wide');
  await until(()=>events.some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title==='Updated Wide'));
  assert.ok(events.some(m=>m.event==='setImage'&&m.context==='ctx00'&&m.payload.image===PNG));
  const clearOffset=events.length;await save('B','');await until(()=>events.slice(clearOffset).some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title===''));assert.equal((await app.state('deck-test','B')).keys['0,0'].label,'Speaker');
  const restoreOffset=events.length;await save('B','Updated Wide');await until(()=>events.slice(restoreOffset).some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title==='Updated Wide'));
  deck.send({event:'keyDown',context:'ctx42'});
  await until(()=>events.some(m=>m.event==='switchToProfile'&&m.payload.profile==='KH Studio'&&m.payload.page===1&&m.device==='test'&&m.context==='org.thirlmere.khstudio'));
  const pageOffset=events.length,upImage='data:image/png;base64,'+readFileSync(new URL('../icons/up.png',import.meta.url)).toString('base64');disappear();appear('A');
  await until(()=>events.slice(pageOffset).some(m=>m.event==='setImage'&&m.context==='ctx10'&&m.payload.image===upImage)&&events.slice(pageOffset).some(m=>m.event==='setTitle'&&m.context==='ctx10'&&m.payload.title===''));
  await save('A','Tilt left');
  await until(()=>events.some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title==='Tilt left'));
  deck.send({event:'keyDown',context:'ctx10'});deck.send({event:'keyUp',context:'ctx10'});await until(()=>commands.includes('ptzstop'));
  assert.ok(commands.indexOf('up')<commands.indexOf('ptzstop'));
  deck.send({event:'sendToPlugin',context:'ctx00',payload:{command:'open',page:'B',slot:'0,0'}});
  await until(()=>events.some(m=>m.event==='openUrl'));const url=events.find(m=>m.event==='openUrl').payload.url;
  assert.ok(url.includes('slot=0%2C0'));assert.ok(url.includes('page=A'));
  const offset=events.length;
  deck.send({event:'keyDown',context:'ctx42'});
  await until(()=>events.slice(offset).some(m=>m.event==='switchToProfile'&&m.payload.profile==='KH Studio'&&m.payload.page===0));
  disappear();appear('B');
  await until(()=>events.slice(offset).some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title==='Updated Wide'));
  assert.equal((await app.state('deck-test','A')).keys['0,0'].title,'Tilt left');
  assert.equal((await app.state('deck-test','B')).keys['0,0'].title,'Updated Wide');
  const legacyOffset=events.length;disappear();
  for(const [col,row]of [[0,0],[1,0],[4,2]])deck.send({event:'willAppear',device:'test',context:`ctx${col}${row}`,payload:{coordinates:{column:col,row},settings:{layout:'B'}}});
  await until(()=>events.slice(legacyOffset).some(m=>m.event==='setTitle'&&m.context==='ctx00'&&m.payload.title==='Updated Wide'));
  const legacySwitchOffset=events.length;deck.send({event:'keyDown',context:'ctx42'});await until(()=>events.slice(legacySwitchOffset).some(m=>m.event==='setImage'&&m.context==='ctx10'&&m.payload.image===upImage)&&events.slice(legacySwitchOffset).some(m=>m.event==='setTitle'&&m.context==='ctx10'&&m.payload.title===''));
  assert.ok(!events.slice(legacyOffset).some(m=>m.event==='switchToProfile'),'Kept legacy layouts must switch virtually without an unapproved profile import');
});
