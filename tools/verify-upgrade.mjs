import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {VERSION} from '../src/version.mjs';
if(process.env.GITHUB_ACTIONS!=='true')throw Error('This upgrade test is restricted to disposable CI runners.');
const env={...process.env,KH_STUDIO_PORT:'19124'};delete env.KH_STUDIO_DATA;delete env.ELECTRON_RUN_AS_NODE;
const base='http://127.0.0.1:19124';let desktop;
const legacy=spawn(process.execPath,[fileURLToPath(new URL('./legacy-controller-fixture.mjs',import.meta.url))],{env,stdio:'ignore',windowsHide:true});
async function state(){return (await fetch(base+'/api/state',{signal:AbortSignal.timeout(1000)})).json();}
try{
  for(let i=0;i<100;i++){try{if((await state()).version==='0.1.7')break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.equal((await state()).version,'0.1.7');
  desktop=spawn(process.env.KH_INSTALLED_EXE,['--background'],{env,stdio:'ignore',windowsHide:true});
  let current;for(let i=0;i<180;i++){try{current=await state();if(current.version===VERSION&&current.capabilities?.sharedSettings===1)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  assert.equal(current?.version,VERSION);assert.equal(current?.capabilities.sharedSettings,1);assert.equal(current?.backend,'desktop');
  await new Promise(r=>setTimeout(r,2000));assert.equal(desktop.exitCode,null,'Updated desktop unexpectedly exited');assert.notEqual(legacy.exitCode,null,'Legacy helper was left owning the port');
  const plugin=join(process.env.APPDATA,'Elgato','StreamDeck','Plugins','org.thirlmere.khstudio.sdPlugin');
  assert.equal(JSON.parse(readFileSync(join(plugin,'manifest.json'),'utf8')).Version,VERSION+'.0');
  for(const name of ['Presets','PTZ'])assert.ok(existsSync(join(plugin,`KH Studio - ${name}.streamDeckProfile`)));
  console.log('PASS real installed upgrade from a running v0.1.7-style helper, shared settings and per-user Stream Deck deployment');
}finally{desktop?.kill();legacy.kill();await new Promise(r=>setTimeout(r,1000));}
