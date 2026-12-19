import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
import {readFileSync,existsSync,readdirSync,mkdirSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,X509Certificate,createPrivateKey} from 'node:crypto';
import {validateConfig,validateKey,DEFAULTS} from './config.mjs';
import {validateAdminSettings} from './admin-auth.mjs';
import {unifiedProfile} from './deck-profile.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const layouts=JSON.parse(readFileSync(join(root,'src','layouts.json'),'utf8'));
const LIMIT=64*1024*1024;
const knownFiles=new Set(['settings.json','admin-security.json','remote-pin.json','remote-devices.json','obs-template.json','remote-tls/ca.pem','remote-tls/ca-key.pem','remote-tls/server.pem','remote-tls/server-key.pem']);
const allowedFile=name=>knownFiles.has(name)||/^frames\/[a-f0-9-]+\.png$/i.test(name);
function parseJson(bytes){try{return JSON.parse(strFromU8(bytes));}catch{throw Error('Invalid JSON in backup');}}
function validateButtons(buttons){if(!buttons||typeof buttons!=='object'||Array.isArray(buttons))throw Error('Invalid button backup');const result={};for(const [key,value]of Object.entries(buttons)){if(!/^[AB]:[0-4],[0-2]$/.test(key))throw Error('Invalid button position in backup');result[key]=validateKey(value);}return result;}
export function nativeProfile(layout,buttons){
  const name=layout==='B'?'KH Studio - Presets':'KH Studio - PTZ',profile={Name:name,Version:'1.0',Actions:{}};
  for(const [slot,base]of Object.entries(layouts[layout])){const key={...base,...buttons[`${layout}:${slot}`]};profile.Actions[slot]={Name:'KH Studio Key',UUID:'org.thirlmere.khstudio.control',Settings:{layout,slot,khStudioKey:key},State:0,States:[{FFamily:'Segoe UI',FSize:'12',FStyle:'Bold',Title:'',TitleAlignment:'bottom',TitleColor:'#ffffff',TitleShow:'show'}]};}
  const uuid=layout==='B'?'5B8F7FA1-CFBA-421B-B5F5-38D788B05102':'9EE484F1-FE70-44D2-B9D1-1FF90D460910';
  return zipSync({[uuid+'.sdProfile/manifest.json']:strToU8(JSON.stringify(profile))});
}
function readArchive(bytes){
  if(bytes.length>LIMIT)throw Error('Backup is too large');let total=0,count=0;
  const files=unzipSync(bytes,{filter:file=>{count++;if(count>200||file.originalSize>LIMIT)throw Error('Invalid backup archive size');total+=file.originalSize;if(total>LIMIT)throw Error('Backup expands beyond the size limit');const name=file.name.replace(/\/$/,'');if(name.includes('\\')||name.startsWith('/')||name.split('/').some(part=>part==='..'||part==='.'||!part)||name.includes(':'))throw Error('Unsafe path in backup');return !file.name.endsWith('/');}});
  for(const value of Object.values(files))if(value.length>LIMIT)throw Error('Backup entry is too large');return files;
}
export function createBackup(store,kind){
  if(!['full','deck'].includes(kind))throw Error('Choose full settings or Stream Deck/icons');
  const files={'KH-Studio-backup.json':strToU8(JSON.stringify({app:'KH Studio',version:1,kind,createdAt:new Date().toISOString(),buttons:store.data.buttons}))};
  files['profiles/KH-Studio.streamDeckProfile']=unifiedProfile(store.data.buttons);
  for(const name of readdirSync(join(root,'icons')))if(/^[a-z0-9@-]+\.png$/.test(name))files['icons/default/'+name]=new Uint8Array(readFileSync(join(root,'icons',name)));
  for(const [id,key]of Object.entries(store.data.buttons))if(key.customIcon)files['icons/custom/'+id.replace(':','-').replace(',','-')+'.png']=new Uint8Array(Buffer.from(key.customIcon.split(',')[1],'base64'));
  if(kind==='full'){
    for(const name of knownFiles)if(existsSync(join(store.directory,name)))files['settings/'+name]=new Uint8Array(readFileSync(join(store.directory,name)));
    files['settings/settings.json']=strToU8(JSON.stringify(store.data));
    const frames=join(store.directory,'frames');if(existsSync(frames))for(const name of readdirSync(frames))if(/^[a-f0-9-]+\.png$/i.test(name))files['settings/frames/'+name]=new Uint8Array(readFileSync(join(frames,name)));
  }
  files['READ-ME.txt']=strToU8('Import this ZIP in KH Studio Admin to restore button actions, labels and uploaded icons. The included native profiles bind to the KH Studio plugin. Full backups include camera/mail credentials and PIN verifiers: store securely. Camera hardware preset positions remain in the camera; they are not exported by this HTTP interface. Restart OBS after a full restore to apply its saved profile.');
  let size=0;for(const value of Object.values(files))size+=value.length;if(size>LIMIT)throw Error('Settings backup exceeds 64 MB');return Buffer.from(zipSync(files,{level:6}));
}
export function inspectBackup(bytes,expectedKind){
  if(!['full','deck'].includes(expectedKind))throw Error('Choose an import type');
  const files=readArchive(bytes);
  if(!files['KH-Studio-backup.json']){
    if(expectedKind!=='deck')throw Error('This is not a full KH Studio settings backup');
    const entry=Object.keys(files).find(name=>/\.sdProfile\/manifest\.json$/.test(name));if(!entry)throw Error('Use a KH Studio backup ZIP or native KH profile');
    const profile=parseJson(files[entry]),buttons={};
    const pages=['2.0','3.0'].includes(profile.Version)?Object.entries(files).filter(([name])=>/\.sdProfile\/Profiles\/[^/]+\/manifest\.json$/.test(name)).map(([,bytes])=>parseJson(bytes)):[profile];
    for(const page of pages)for(const [slot,action]of Object.entries(page.Actions||page.Controllers?.find(controller=>controller.Type==='Keypad')?.Actions||{})){const layout=action.Settings?.layout;if(action.UUID!=='org.thirlmere.khstudio.control'||!['A','B'].includes(layout)||!action.Settings?.khStudioKey)throw Error('This profile does not contain KH Studio action settings');buttons[`${layout}:${slot}`]=action.Settings.khStudioKey;}
    if(!Object.keys(buttons).length)throw Error('No KH Studio actions in this profile');
    return {kind:'deck',partial:true,buttons:validateButtons(buttons),files:{}};
  }
  const manifest=parseJson(files['KH-Studio-backup.json']);
  if(manifest.app!=='KH Studio'||manifest.version!==1||manifest.kind!==expectedKind)throw Error('Backup type does not match the selected import');
  const result={kind:expectedKind,buttons:validateButtons(manifest.buttons),files:{}};
  if(expectedKind==='deck')return result;
  for(const [path,bytes]of Object.entries(files))if(path.startsWith('settings/')){const name=path.slice(9);if(!allowedFile(name))throw Error('Unsupported settings file in backup');result.files[name]=Buffer.from(bytes);}
  if(!result.files['settings.json'])throw Error('Full backup has no program settings');
  const saved=parseJson(result.files['settings.json']);if(![1,2].includes(saved.version))throw Error('Unsupported settings version');result.settings={version:2,config:validateConfig(saved.config||{}),buttons:validateButtons(saved.buttons||{})};
  const tls=['ca.pem','ca-key.pem','server.pem','server-key.pem'].map(name=>result.files['remote-tls/'+name]);
  if(tls.some(Boolean)){if(!tls.every(Boolean))throw Error('Incomplete remote certificate backup');try{const ca=new X509Certificate(tls[0]),server=new X509Certificate(tls[2]);if(!ca.checkPrivateKey(createPrivateKey(tls[1]))||!server.checkPrivateKey(createPrivateKey(tls[3]))||!server.verify(ca.publicKey))throw Error('mismatch');}catch{throw Error('Invalid remote certificate backup');}}
  if(result.files['admin-security.json'])result.admin=validateAdminSettings(parseJson(result.files['admin-security.json']));
  if(result.files['remote-pin.json']){const pin=parseJson(result.files['remote-pin.json']);if(!/^[a-f0-9]{32}$/.test(pin.salt||'')||!/^[a-f0-9]{64}$/.test(pin.hash||''))throw Error('Invalid remote PIN verifier');}
  if(result.files['remote-devices.json']){const devices=parseJson(result.files['remote-devices.json']);if(!Array.isArray(devices)||devices.length>1000||devices.some(item=>typeof item.id!=='string'||!/^[a-f0-9]{64}$/.test(item.tokenHash||'')||typeof item.name!=='string'))throw Error('Invalid paired-device backup');}
  if(result.files['obs-template.json']){const template=parseJson(result.files['obs-template.json']);if(template.schema!==1||template.scene?.name!=='KH Studio v1'||!template.profile||!/^[a-f0-9]{64}$/.test(template.fingerprint||''))throw Error('Invalid OBS template');}
  return result;
}
export function applyBackup(store,backup){
  const rollback=join(store.directory,'backups');mkdirSync(rollback,{recursive:true});
  writeFileSync(join(rollback,`before-import-${Date.now()}-${randomUUID()}.zip`),createBackup(store,backup.kind),{mode:0o600});
  if(backup.kind==='deck'){store.data.buttons=backup.partial?{...store.data.buttons,...backup.buttons}:backup.buttons;store.save();return;}
  // Everything is parsed and validated before replacing any persistent settings.
  for(const name of knownFiles)if(name!=='settings.json'&&name!=='admin-security.json'&&!backup.files[name]&&existsSync(join(store.directory,name)))unlinkSync(join(store.directory,name));
  for(const [name,bytes]of Object.entries(backup.files))if(name!=='settings.json'&&name!=='admin-security.json'){
    const file=join(store.directory,name);mkdirSync(dirname(file),{recursive:true});const temporary=file+'.import-'+process.pid;writeFileSync(temporary,bytes,{mode:0o600});renameSync(temporary,file);
  }
  store.data={...backup.settings,config:{...DEFAULTS,...backup.settings.config}};
  if(backup.files['obs-template.json']){
    const file=join(store.directory,'obs-template.json'),template=JSON.parse(readFileSync(file,'utf8'));
    for(const source of template.scene.sources||[])if(source.name==='KH Studio - Still'&&source.settings?.file){const name=source.settings.file.split(/[\\/]/).at(-1);if(/^[a-f0-9-]+\.png$/i.test(name))source.settings.file=join(store.directory,'frames',name);}
    writeFileSync(file,JSON.stringify(template));store.data.config.pendingObsRestore=true;
  }
  store.machineObsReady=false;store.save();
}
