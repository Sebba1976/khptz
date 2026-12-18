// Runs the packaged shortcut command against an isolated hidden Windows fixture.
// Never closes a real OBS installation or a pre-existing controller.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,existsSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ConfigStore} from '../src/config.mjs';
import {FakeOBS} from '../tests/helpers.mjs';
import {socketServer} from '../tests/ws-server.mjs';
import {obsProcesses} from '../src/shutdown.mjs';
import {markStudioStopped,studioStopped} from '../src/studio-stop.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.platform!=='win32')throw Error('Packaged shutdown smoke is restricted to disposable Windows CI');
if((await obsProcesses('List')).length)throw Error('Refusing to close a pre-existing OBS process during a smoke test');
const run=promisify(execFile),directory=mkdtempSync(join(tmpdir(),'kh-shutdown-smoke-')),proof=join(directory,'proof'),native=join(directory,'obs64.exe');
const executable=join(process.cwd(),'dist','win-unpacked','KH Studio.exe'),base='http://127.0.0.1:19162',obs=new FakeOBS();
obs.current='Fixture Program';obs.collection='Fixture collection';obs.virtual=obs.streaming=obs.recording=true;
let connections=0,desktop,fixture,deck,obsServer,deckServer,output='';
const until=async check=>{for(let i=0;i<300;i++){if(await check())return;await new Promise(r=>setTimeout(r,100));}throw Error('Shutdown smoke timed out: '+output.slice(-3000));};
const start=(file,args,env)=>{const child=spawn(file,args,{env,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);return child;};
try{
  await run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',join(process.cwd(),'tools','compile-obs-fixture.ps1'),'-Output',native],{windowsHide:true});
  fixture=start(native,[proof],process.env);await until(()=>existsSync(proof+'.ready'));
  obsServer=await socketServer(peer=>{connections++;peer.send({op:0,d:{rpcVersion:1}});peer.onMessage(async m=>{
    if(m.op===1)peer.send({op:2,d:{negotiatedRpcVersion:1}});
    if(m.op===6){const type=m.d.requestType;if(type==='StopVirtualCam')obs.virtual=false;if(type==='StopRecord')obs.recording=false;if(type==='StopStream')obs.streaming=false;
      const responseData=await obs.call(type,m.d.requestData);peer.send({op:7,d:{requestType:type,requestId:m.d.requestId,requestStatus:{result:true,code:100},responseData}});}
  });});
  const store=new ConfigStore(directory);store.update({setupComplete:true,obsUrl:`ws://127.0.0.1:${obsServer.port}`,obsPassword:'fixture'});markStudioStopped(directory);
  const env={...process.env,KH_STUDIO_DATA:directory,KH_STUDIO_PORT:'19162',KH_SMOKE_KEEP_RUNNING:'1',KH_SMOKE_RESULT:join(directory,'desktop.json')};delete env.ELECTRON_RUN_AS_NODE;
  desktop=start(executable,['--smoke-test'],env);await until(()=>existsSync(env.KH_SMOKE_RESULT));assert.equal(studioStopped(directory),false,'Explicit launch must resume the controller');
  assert.equal((await(await fetch(base+'/api/state')).json()).backend,'desktop');
  deckServer=await socketServer(peer=>{peer.onMessage(m=>{if(m.event==='registerPlugin')peer.send({event:'willAppear',context:'shutdown-key',device:'fixture',payload:{coordinates:{column:0,row:0},settings:{layout:'B'}}});});});
  deck=start(process.execPath,['src/plugin.mjs','-port',String(deckServer.port),'-pluginUUID','org.thirlmere.khstudio','-registerEvent','registerPlugin'],env);
  await new Promise(r=>setTimeout(r,600));
  const command=start(executable,['--smoke-test','--shutdown'],env);await until(()=>command.exitCode!==null);await until(()=>desktop.exitCode!==null);await until(()=>fixture.exitCode!==null);
  assert.equal(command.exitCode,0);assert.equal(desktop.exitCode,0,output);assert.equal(readFileSync(proof+'.closed','utf8'),'normal WM_CLOSE');assert.equal(studioStopped(directory),true);
  for(const type of ['StopRecord','StopStream','StopVirtualCam'])assert.ok(obs.calls.some(call=>call.type===type));
  await new Promise(r=>setTimeout(r,1800));await assert.rejects(()=>fetch(base+'/api/state'));assert.equal(deck.exitCode,null,'Deck bridge should remain available without restarting the controller');
  const previous=connections,again=start(executable,['--smoke-test','--shutdown'],env);await until(()=>again.exitCode!==null);assert.equal(again.exitCode,0);assert.equal(connections,previous,'Repeated shutdown must not start OBS or a controller');
  console.log('PASS packaged --shutdown: second-instance handoff, output finalization, normal hidden-window exit, controller exit, no deck restart, repeated shutdown and explicit resume');
}finally{
  for(const child of [desktop,fixture,deck])if(child&&child.exitCode===null)child.kill();
  await new Promise(r=>setTimeout(r,400));await obsServer?.close();await deckServer?.close();rmSync(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
