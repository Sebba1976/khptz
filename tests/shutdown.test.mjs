import test from 'node:test';
import assert from 'node:assert/strict';
import {stopObsOutputs,shutdownStudio} from '../src/shutdown.mjs';
import {studioStopped,markStudioStopped,resumeStudio} from '../src/studio-stop.mjs';
import {createApplication,ensureService} from '../src/app.mjs';
import {FakeOBS,temporaryStore} from './helpers.mjs';

test('shutdown finishes active OBS outputs and waits for finalization',async()=>{
  const calls=[],status=new Map(['Record','Stream','ReplayBuffer','VirtualCam'].map(name=>['Get'+name+'Status',2]));
  const obs={call:async type=>{calls.push(type);if(type.startsWith('Get')){const left=status.get(type);status.set(type,Math.max(0,left-1));return {outputActive:left>0};}return {};}};
  await stopObsOutputs(obs,{wait:async()=>{}});
  for(const type of ['StopRecord','StopStream','StopReplayBuffer','StopVirtualCam'])assert.ok(calls.includes(type));
  assert.ok(calls.indexOf('StopRecord')>calls.indexOf('GetRecordStatus'));assert.ok(calls.filter(type=>type==='GetRecordStatus').length>=3);
});
test('unconfigured replay buffer does not prevent stopping Virtual Camera; output timeout is bounded',async()=>{
  const calls=[],obs={call:async type=>{calls.push(type);if(type==='GetReplayBufferStatus')throw Error('not configured');return {outputActive:type==='GetVirtualCamStatus'&&calls.filter(x=>x===type).length===1};}};
  await stopObsOutputs(obs,{wait:async()=>{}});assert.ok(calls.includes('StopVirtualCam'));
  let now=0;await assert.rejects(()=>stopObsOutputs({call:async()=>({outputActive:true})},{timeout:500,now:()=>now,wait:async ms=>now+=ms}),/still finishing/);
});
test('shutdown pauses deck restart before closing controller, finalizes OBS and requests normal exit',async()=>{
  const events=[],targets=[{pid:42,started:'fixture'}];let closed=false;
  await shutdownStudio({markStopped:()=>events.push('pause-deck'),stopController:async()=>events.push('controller-closed'),settings:()=>({obsPassword:'fixture'}),processes:async(mode,value)=>{events.push(mode);if(mode==='List')return targets;assert.equal(closed,true);assert.equal(value,targets);return [];},createObs:()=>({call:async type=>{assert.ok(events.includes('controller-closed'));events.push(type);return {outputActive:false};},close:()=>{closed=true;events.push('obs-disconnected');}})});
  assert.equal(events[0],'pause-deck');assert.ok(events.indexOf('controller-closed')<events.indexOf('GetRecordStatus'));assert.ok(events.indexOf('obs-disconnected')<events.indexOf('Close'));
});
test('shutdown works with OBS closed, reports blocked exit and falls back to normal OBS handling on connection failure',async()=>{
  let requested=0;await shutdownStudio({markStopped:()=>{},stopController:async()=>requested++,processes:async()=>[],settings:()=>{throw Error('must not load or start OBS');}});assert.equal(requested,1);
  await assert.rejects(()=>shutdownStudio({markStopped:()=>{},stopController:async()=>requested++,processes:async()=>{throw Error('enumeration unavailable');}}),/enumeration unavailable/);assert.equal(requested,2);
  const messages=[],targets=[{pid:42}];let disconnected=false;
  await assert.rejects(()=>shutdownStudio({markStopped:()=>{},settings:()=>({}),notify:message=>messages.push(message),processes:async()=>targets,createObs:()=>({call:async()=>{throw Error('cannot connect');},close:()=>disconnected=true})}),/not force-terminated/);assert.ok(disconnected);assert.match(messages[0],/cannot connect/);
});
test('intentional stop prevents Stream Deck automatic startup until an explicit resume',async t=>{
  const store=temporaryStore(t),previous=process.env.KH_STUDIO_DATA;process.env.KH_STUDIO_DATA=store.directory;
  try{assert.equal(studioStopped(),false);markStudioStopped();assert.equal(studioStopped(),true);await assert.rejects(()=>ensureService(19166,{client:true}),/closed for shutdown/);resumeStudio();assert.equal(studioStopped(),false);resumeStudio();}finally{if(previous===undefined)delete process.env.KH_STUDIO_DATA;else process.env.KH_STUDIO_DATA=previous;}
});
test('controller close is idempotent and a pending refresh cannot restart Virtual Camera',async t=>{
  const store=temporaryStore(t),obs=new FakeOBS();store.update({setupComplete:true,obsPassword:'fixture'});let finish;
  const call=obs.call.bind(obs);obs.call=(type,data)=>type==='GetCurrentProgramScene'?new Promise(resolve=>finish=()=>resolve({currentProgramSceneName:'Camera'})):call(type,data);
  const app=createApplication({store,obs,camera:{},port:19167});await app.start();const a=app.close(),b=app.close();assert.equal(a,b);await a;finish();await new Promise(resolve=>setImmediate(resolve));assert.ok(!obs.calls.some(c=>c.type==='StartVirtualCam'));await assert.rejects(()=>app.action({slot:'0,0'}),/shutting down/);
});
