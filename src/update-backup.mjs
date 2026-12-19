import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createBackup} from './backups.mjs';
import {VERSION} from './version.mjs';
import {atomicJson} from './machine-settings.mjs';
import {validateConfig,validateKey} from './config.mjs';
export function backupDirectoryBeforeUpdate(directory,version=VERSION,options){
  const file=join(directory,'settings.json');
  if(!existsSync(file))return backupBeforeUpdate({directory,file,data:{version:2,config:{},buttons:{}}},version,options);
  const data=JSON.parse(readFileSync(file,'utf8'));validateConfig(data.config||{});
  for(const [slot,value]of Object.entries(data.buttons||{})){if(!/^[AB]:[0-4],[0-2]$/.test(slot))throw Error('Invalid button position in update backup');validateKey(value);}
  return backupBeforeUpdate({directory,file,data:{...data,config:data.config||{},buttons:data.buttons||{}}},version,options);
}
export function backupBeforeUpdate(store,version=VERSION,{now=()=>new Date()}={}){
  const marker=join(store.directory,'update-version.json');let previous;
  try{previous=JSON.parse(readFileSync(marker,'utf8')).version;}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw Error('Cannot read update backup marker: '+error.message);}
  if(previous===version)return null;
  let file=null;
  if(existsSync(store.file)){
    const directory=join(store.directory,'backups','updates');mkdirSync(directory,{recursive:true});
    file=join(directory,`KH-Studio-before-${version}-${now().toISOString().replaceAll(':','-')}-${randomUUID()}.zip`);
    writeFileSync(file,createBackup(store,'full'),{flag:'wx',mode:0o600});
  }
  atomicJson(marker,{version,previous:previous||null,backup:file,at:now().toISOString()});
  return file;
}
