import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {temporaryStore} from './helpers.mjs';
import {obsProcesses} from '../src/shutdown.mjs';
const run=promisify(execFile);
test('Windows shutdown helper closes only the selected hidden OBS window through WM_CLOSE',{skip:process.platform!=='win32'},async t=>{
  const store=temporaryStore(t),executable=join(store.directory,'obs64.exe'),proof=join(store.directory,'proof');
  await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',join(process.cwd(),'tools','compile-obs-fixture.ps1'),'-Output',executable],{windowsHide:true});
  const child=spawn(executable,[proof],{windowsHide:true,stdio:'ignore'});t.after(()=>{if(child.exitCode===null)child.kill();});
  for(let i=0;i<100&&!existsSync(proof+'.ready');i++)await new Promise(r=>setTimeout(r,50));assert.ok(existsSync(proof+'.ready'));
  const target=(await obsProcesses('List')).find(item=>item.pid===child.pid);assert.ok(target);
  const wrong={...target,started:'0'};const skipped=await obsProcesses('Close',[wrong]);assert.equal(skipped.length,0);assert.equal(child.exitCode,null,'A mismatched process identity was closed');
  assert.deepEqual(await obsProcesses('Close',[target]),[]);assert.equal(readFileSync(proof+'.closed','utf8'),'normal WM_CLOSE');
});
