import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const directory=mkdtempSync(join(tmpdir(),'kh-desktop-smoke-'));
const resultFile=join(directory,'result.json');
const packaged=process.argv.includes('--packaged');
const executable=packaged?join(root,'dist','win-unpacked','KH Studio.exe'):require('electron');
const args=packaged?['--smoke-test']:[root,'--smoke-test'];
const env={...process.env,KH_STUDIO_PORT:'19121',KH_STUDIO_DATA:directory,KH_SMOKE_RESULT:resultFile};
delete env.ELECTRON_RUN_AS_NODE;
try {
  const child=spawn(executable,args,{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
  let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
  const timer=setTimeout(()=>child.kill(),packaged ? 45000 : 180000);
  const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});clearTimeout(timer);
  if(code!==0)throw Error(`Desktop exited with ${code}: ${output.slice(-4000)}`);
  console.log('PASS desktop smoke:',JSON.parse(readFileSync(resultFile,'utf8')));
} finally {rmSync(directory,{recursive:true,force:true});}
