import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {VERSION} from '../src/version.mjs';
if(process.env.GITHUB_ACTIONS!=='true')throw Error('This upgrade test is restricted to disposable CI runners.');
const env={...process.env,KH_STUDIO_PORT:'19124'};delete env.KH_STUDIO_DATA;delete env.ELECTRON_RUN_AS_NODE;
const base='http://127.0.0.1:19124';let desktop;
let diagnostics='';
const legacy=spawn(process.execPath,[fileURLToPath(new URL('./legacy-controller-fixture.mjs',import.meta.url))],{env,stdio:'ignore',windowsHide:true});
async function state(){return (await fetch(base+'/api/state',{signal:AbortSignal.timeout(1000)})).json();}
try{
  const registration=join(process.env.ProgramData,'KH Studio','installation.json');assert.ok(existsSync(registration),'Machine registration missing after installation');
  const machine=JSON.parse(readFileSync(registration,'utf8'));assert.ok(existsSync(join(machine.resourcesDirectory,'tools','user-integration.ps1')),'Installed upgrade helper missing');
  for(let i=0;i<100;i++){try{if((await state()).version==='0.1.7')break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.equal((await state()).version,'0.1.7');
  desktop=spawn(process.env.KH_INSTALLED_EXE,['--background'],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});desktop.stdout.on('data',data=>diagnostics+=data);desktop.stderr.on('data',data=>diagnostics+=data);
  let current;for(let i=0;i<180;i++){if(desktop.exitCode!==null)throw Error('Installed desktop exited early: '+diagnostics);try{current=await state();if(current.version===VERSION&&current.capabilities?.sharedSettings===1)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  assert.equal(current?.version,VERSION);assert.equal(current?.capabilities.sharedSettings,1);assert.equal(current?.backend,'desktop');
  await new Promise(r=>setTimeout(r,2000));assert.equal(desktop.exitCode,null,'Updated desktop unexpectedly exited: '+diagnostics);assert.notEqual(legacy.exitCode,null,'Legacy helper was left owning the port');
  const plugin=join(process.env.APPDATA,'Elgato','StreamDeck','Plugins','org.thirlmere.khstudio.sdPlugin');
  for(let i=0;i<100&&!existsSync(join(plugin,'manifest.json'));i++){if(desktop.exitCode!==null)throw Error(diagnostics);await new Promise(r=>setTimeout(r,200));}
  assert.equal(JSON.parse(readFileSync(join(plugin,'manifest.json'),'utf8')).Version,VERSION+'.0');
  assert.ok(existsSync(join(plugin,'KH Studio.streamDeckProfile')));const manifest=JSON.parse(readFileSync(join(plugin,'manifest.json'),'utf8'));assert.equal(manifest.Profiles.length,1);assert.equal(manifest.Profiles[0].AutoInstall,false);
  console.log('PASS real installed upgrade from a running v0.1.7-style helper, shared settings and per-user Stream Deck deployment');
}catch(error){console.error(diagnostics);throw error;}finally{desktop?.kill();legacy.kill();await new Promise(r=>setTimeout(r,1000));}
