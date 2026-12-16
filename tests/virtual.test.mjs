import test from 'node:test';
import assert from 'node:assert/strict';
import { SwitchingEngine } from '../src/engine.mjs';
test('Virtual Camera reports success only after OBS confirms asynchronous startup',async()=>{
 let polls=0,starts=0;
 const obs={call:async type=>{
   if(type==='GetVirtualCamStatus')return {outputActive:++polls>=4};
   if(type==='StartVirtualCam')starts++;return {};
 }};
 const engine=new SwitchingEngine({obs,setup:{requireCollection:async()=>{}},wait:async()=>{}});
 await Promise.all([engine.ensureVirtualCamera(),engine.ensureVirtualCamera()]);assert.equal(starts,1);assert.ok(polls>=4);assert.match(engine.status,/running/);
});
