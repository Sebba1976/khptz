import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,copyFileSync,readdirSync,cpSync} from 'node:fs';
import {join,dirname,resolve,relative,isAbsolute,basename} from 'node:path';
import {createHash} from 'node:crypto';

export function machineRoot(){return process.platform==='win32'&&process.env.ProgramData?join(process.env.ProgramData,'KH Studio'):null;}
export function legacyDirectory(){return join(process.env.APPDATA||process.env.HOME||'.','KH Studio');}
export function installedMachine(){const root=machineRoot();if(!root)return null;try{return {...JSON.parse(readFileSync(join(root,'installation.json'),'utf8')),root,data:join(root,'data')};}catch{return null;}}
export function settingsDirectory(){return process.env.KH_STUDIO_DATA||installedMachine()?.data||legacyDirectory();}
export function atomicJson(file,value){mkdirSync(dirname(file),{recursive:true});const temporary=file+'.'+process.pid+'.tmp';writeFileSync(temporary,JSON.stringify(value,null,2),{mode:0o600});renameSync(temporary,file);}
function child(root,name){const file=resolve(root,name),part=relative(resolve(root),file);if(!part||part.startsWith('..')||isAbsolute(part))throw Error('Invalid managed settings path');return file;}
export function iniValue(text,section,key){let active=false;for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){const header=/^\[([^\]]+)\]$/.exec(line.trim());if(header)active=header[1]===section;else if(active&&line.startsWith(key+'='))return line.slice(key.length+1);}return '';}
function setIni(text,section,values){const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),pending={...values};let active=false,found=false,end=lines.length;for(let i=0;i<lines.length;i++){const heading=/^\[([^\]]+)\]$/.exec(lines[i].trim());if(heading){if(active)end=i;active=heading[1]===section;if(active){found=true;end=lines.length;}}else if(active){const key=lines[i].split('=')[0];if(key in pending){lines[i]=key+'='+pending[key];delete pending[key];}}}if(!found)lines.push('['+section+']');lines.splice(found?end:lines.length,0,...Object.entries(pending).map(([key,value])=>key+'='+value));return lines.join('\n');}

export function initializeMachine({root,installDirectory,resourcesDirectory,legacy=legacyDirectory(),obsRoot=join(process.env.APPDATA||'','obs-studio')}){
  const data=join(root,'data');mkdirSync(data,{recursive:true});
  // Migrate only once. Future installers must not replace the shared operator settings.
  for(const name of ['settings.json','admin-security.json','remote-pin.json','remote-devices.json'])if(existsSync(join(legacy,name))&&!existsSync(join(data,name)))copyFileSync(join(legacy,name),join(data,name));
  for(const name of ['remote-tls','frames'])if(existsSync(join(legacy,name))&&!existsSync(join(data,name)))cpSync(join(legacy,name),join(data,name),{recursive:true});
  atomicJson(join(root,'installation.json'),{schema:1,installDirectory,resourcesDirectory});
  if(!existsSync(join(data,'obs-template.json')))captureObsTemplate(data,obsRoot);
  return data;
}

export function captureObsTemplate(data,obsRoot,{audioState={}}={}){
  const sceneDirectory=join(obsRoot,'basic','scenes');if(!existsSync(sceneDirectory))return false;
  let scene;for(const name of readdirSync(sceneDirectory)){if(!name.endsWith('.json'))continue;try{const value=JSON.parse(readFileSync(join(sceneDirectory,name),'utf8'));if(value.name==='KH Studio v1'){scene=value;break;}}catch{}}
  if(!scene)return false;
  // Audio RPC changes can precede OBS's disk save. Overlay verified live states
  // in the shared copy only, preserving all unrelated sources and the OBS file.
  for(const source of [...(scene.sources||[]),...Object.values(scene).filter(value=>value&&typeof value==='object'&&!Array.isArray(value)&&value.name)]){
    const state=audioState[source.name];if(!state)continue;
    if([0,1,2].includes(state.monitoring_type))source.monitoring_type=state.monitoring_type;
    if(typeof state.muted==='boolean')source.muted=state.muted;
  }
  const user=existsSync(join(obsRoot,'user.ini'))?readFileSync(join(obsRoot,'user.ini'),'utf8'):'';
  const global=existsSync(join(obsRoot,'global.ini'))?readFileSync(join(obsRoot,'global.ini'),'utf8'):'';
  const profileDir=iniValue(user,'Basic','ProfileDir')||iniValue(global,'Basic','ProfileDir');
  const files={};if(profileDir){const profile=child(join(obsRoot,'basic','profiles'),profileDir);for(const name of ['basic.ini','recordEncoder.json','streamEncoder.json'])if(existsSync(join(profile,name)))files[name]=readFileSync(join(profile,name),'utf8');}
  // Held frames from older per-user installs must not point into the admin's profile.
  for(const source of scene.sources||[])if(source.name==='KH Studio - Still'&&source.settings?.file){const name=source.settings.file.split(/[\\/]/).at(-1);if(/^[a-f0-9-]+\.png$/i.test(name)&&existsSync(join(data,'frames',name)))source.settings.file=join(data,'frames',name);}
  const template={schema:1,scene,profile:files};const fingerprint=createHash('sha256').update(JSON.stringify(template)).digest('hex');const file=join(data,'obs-template.json');
  if(existsSync(file)){try{if(JSON.parse(readFileSync(file,'utf8')).fingerprint===fingerprint)return false;}catch{}}
  atomicJson(file,{...template,fingerprint});return true;
}

export function provisionObs(data,obsRoot,{force=false}={}){
  const file=join(data,'obs-template.json');if(!existsSync(file))return false;
  const template=JSON.parse(readFileSync(file,'utf8'));if(template.schema!==1||template.scene?.name!=='KH Studio v1')throw Error('Invalid shared KH OBS template');
  const marker=join(obsRoot,'kh-studio-template.json');if(!force&&existsSync(marker)&&JSON.parse(readFileSync(marker,'utf8')).fingerprint===template.fingerprint)return false;
  mkdirSync(join(obsRoot,'basic','scenes'),{recursive:true});
  let sceneFile=join(obsRoot,'basic','scenes','KH_Studio_Shared.json');
  for(const name of readdirSync(join(obsRoot,'basic','scenes')))if(name.endsWith('.json')){try{if(JSON.parse(readFileSync(join(obsRoot,'basic','scenes',name),'utf8')).name==='KH Studio v1'){sceneFile=join(obsRoot,'basic','scenes',name);break;}}catch{}}
  if(existsSync(sceneFile)&&!existsSync(sceneFile+'.kh-backup'))copyFileSync(sceneFile,sceneFile+'.kh-backup');
  atomicJson(sceneFile,template.scene);
  const profileDirectory=join(obsRoot,'basic','profiles','KH_Studio_Shared');mkdirSync(profileDirectory,{recursive:true});
  for(const name of ['basic.ini','recordEncoder.json','streamEncoder.json'])if(typeof template.profile?.[name]==='string')writeFileSync(join(profileDirectory,name),name==='basic.ini'?setIni(template.profile[name],'General',{Name:'KH Studio Shared'}):template.profile[name]);
  for(const name of ['user.ini','global.ini']){const target=join(obsRoot,name),original=existsSync(target)?readFileSync(target,'utf8'):'';if(original&&!existsSync(target+'.kh-shared-backup'))copyFileSync(target,target+'.kh-shared-backup');writeFileSync(target,setIni(original,'Basic',{Profile:'KH Studio Shared',ProfileDir:'KH_Studio_Shared',SceneCollection:'KH Studio v1',SceneCollectionFile:basename(sceneFile,'.json')}));}
  atomicJson(marker,{fingerprint:template.fingerprint});return true;
}
