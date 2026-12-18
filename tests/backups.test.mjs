import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {zipSync,unzipSync,strToU8} from 'fflate';
import {createBackup,inspectBackup,applyBackup,nativeProfile} from '../src/backups.mjs';
import {AdminAuth} from '../src/admin-auth.mjs';
import {RemoteAuth} from '../src/remote-auth.mjs';
import {remoteIdentity} from '../src/remote-tls.mjs';
import {ConfigStore} from '../src/config.mjs';
import {provisionObs} from '../src/machine-settings.mjs';
import {temporaryStore,PNG} from './helpers.mjs';
test('full backup restores program settings, hashed PINs, remote identities, actions and icons with rollback',t=>{
  const source=temporaryStore(t),target=temporaryStore(t);source.update({cameraUrl:'http://192.168.1.20',cameraPassword:'camera-secret',setupComplete:true,autoVirtualCam:false});source.button('B','0,0',{mode:'preset',preset:5,title:'Custom',customIcon:PNG});
  const auth=new AdminAuth(source.directory);auth.changePin({currentPin:'0000',newPin:'0123',confirmPin:'0123'},'test');auth.configureRecovery({email:'a@example.com',from:'b@example.com',host:'smtp.example.com',password:'mail-secret'});
  const remote=new RemoteAuth(source.directory);remote.setPin('0042');const token=remote.pairPin('0042','Phone','local').token;const identity=remoteIdentity(join(source.directory,'remote-tls'),['192.168.1.2']);
  const bytes=createBackup(source,'full'),backup=inspectBackup(bytes,'full');assert.equal(backup.admin.pin.hash,auth.data.pin.hash);applyBackup(target,backup);new AdminAuth(target.directory).restore(backup.admin);
  assert.equal(target.config.cameraPassword,'camera-secret');assert.equal(target.config.autoVirtualCam,false);assert.equal(target.data.buttons['B:0,0'].customIcon,PNG);assert.equal(new ConfigStore(target.directory).config.autoVirtualCam,false);
  assert.ok(new AdminAuth(target.directory).checkPin('0123'));assert.ok(new RemoteAuth(target.directory).authenticate('Bearer '+token));assert.equal(remoteIdentity(join(target.directory,'remote-tls'),['192.168.1.2']).fingerprint,identity.fingerprint);assert.equal(readdirSync(join(target.directory,'backups')).length,1);
});
test('deck archive contains both native profiles and icons but excludes connection and security data',t=>{
  const store=temporaryStore(t);store.update({cameraPassword:'SECRET'});new AdminAuth(store.directory);store.button('A','1,0',{mode:'ptz',direction:'up',title:'Tilt',customIcon:PNG});
  const bytes=createBackup(store,'deck'),files=unzipSync(bytes);assert.ok(files['profiles/KH-Studio-Presets.streamDeckProfile']);assert.ok(files['profiles/KH-Studio-PTZ.streamDeckProfile']);assert.ok(Object.keys(files).some(x=>x.startsWith('icons/custom/')));assert.ok(!Object.keys(files).some(x=>x.startsWith('settings/')));
  const other=temporaryStore(t);other.update({cameraPassword:'keep'});applyBackup(other,inspectBackup(bytes,'deck'));assert.equal(other.config.cameraPassword,'keep');assert.equal(other.data.buttons['A:1,0'].title,'Tilt');assert.throws(()=>inspectBackup(bytes,'full'),/does not match/);
  const native=inspectBackup(nativeProfile('A',store.data.buttons),'deck');assert.equal(native.buttons['A:1,0'].title,'Tilt');assert.equal(native.buttons['A:1,0'].customIcon,PNG);
  other.button('B','0,0',{mode:'preset',preset:1,title:'Preserve other page'});applyBackup(other,native);assert.equal(other.data.buttons['B:0,0'].title,'Preserve other page');
});
test('backup validates every setting and safe ZIP paths before mutation',t=>{
  const store=temporaryStore(t);store.save();const before=readFileSync(store.file,'utf8'),files=unzipSync(createBackup(store,'full'));
  files['settings/settings.json']=strToU8(JSON.stringify({version:2,config:{panSpeed:999},buttons:{}}));assert.throws(()=>inspectBackup(zipSync(files),'full'),/panSpeed/);assert.equal(readFileSync(store.file,'utf8'),before);
  assert.throws(()=>inspectBackup(zipSync({'../escape':strToU8('bad')}),'deck'),/Unsafe/);
  assert.throws(()=>inspectBackup(Buffer.from('not zip'),'deck'));
  const bad=unzipSync(createBackup(store,'full'));bad['settings/remote-tls/ca.pem']=strToU8('invalid');assert.throws(()=>inspectBackup(zipSync(bad),'full'),/Incomplete/);
});
test('v1 settings migrate once to automatic Virtual Camera and later Admin opt-out persists',t=>{
  const store=temporaryStore(t);writeFileSync(store.file,JSON.stringify({version:1,config:{autoVirtualCam:false,cameraUrl:'http://192.168.1.2'},buttons:{}}));const migrated=new ConfigStore(store.directory);assert.equal(migrated.config.autoVirtualCam,true);assert.equal(migrated.data.version,2);assert.equal(migrated.config.cameraUrl,'http://192.168.1.2');migrated.update({autoVirtualCam:false});assert.equal(new ConfigStore(store.directory).config.autoVirtualCam,false);
});
test('OBS restore rebases frame paths and can force a saved profile over a matching provisioning marker',t=>{
  const source=temporaryStore(t),target=temporaryStore(t),obsDirectory=join(target.directory,'obs-studio');source.save();
  writeFileSync(join(source.directory,'obs-template.json'),JSON.stringify({schema:1,fingerprint:'a'.repeat(64),scene:{name:'KH Studio v1',sources:[{name:'KH Studio - Still',settings:{file:'C:/old-user/frames/abcdef.png'}}]},profile:{'basic.ini':'[General]\nName=Saved\n'}}));
  const backup=inspectBackup(createBackup(source,'full'),'full');applyBackup(target,backup);assert.equal(target.config.pendingObsRestore,true);
  assert.equal(JSON.parse(readFileSync(join(target.directory,'obs-template.json'))).scene.sources[0].settings.file,join(target.directory,'frames','abcdef.png'));
  assert.equal(provisionObs(target.directory,obsDirectory),true);const profile=join(obsDirectory,'basic','profiles','KH_Studio_Shared','basic.ini');writeFileSync(profile,'changed after provisioning');
  assert.equal(provisionObs(target.directory,obsDirectory),false);assert.equal(provisionObs(target.directory,obsDirectory,{force:true}),true);assert.match(readFileSync(profile,'utf8'),/KH Studio Shared/);
});
