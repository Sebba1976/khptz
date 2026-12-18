import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,statSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {enableObsTray,obsLaunch} from '../src/obs-launch.mjs';
import {temporaryStore} from './helpers.mjs';
import {NAMES} from '../src/config.mjs';
import {checkServiceOwner} from '../src/service-owner.mjs';

test('OBS uses the tray flag and executable working directory with and without a configured collection',()=>{
  const executable=join('C:','Program Files','obs-studio','bin','64bit','obs64.exe');
  const launch=obsLaunch(executable,{setupComplete:true});assert.deepEqual(launch.args,['--minimize-to-tray','--collection',NAMES.collection]);
  assert.equal(launch.options.cwd,dirname(executable));assert.equal(launch.options.windowsHide,true);
  assert.deepEqual(obsLaunch(executable,{setupComplete:false}).args,['--minimize-to-tray']);
  assert.ok(obsLaunch(executable,{setupComplete:true,autoVirtualCam:true}).args.includes('--startvirtualcam'));
  assert.ok(!obsLaunch(executable,{setupComplete:false,autoVirtualCam:true}).args.includes('--startvirtualcam'));
});
test('tray setup supports old and new OBS config files, preserves other settings and keeps a backup',t=>{
  const directory=temporaryStore(t).directory;
  const user='\uFEFF[General]\r\nFirstRun=false\r\n[BasicWindow]\r\nSysTrayEnabled=false\r\nSysTrayWhenStarted=false\r\n[Basic]\r\nSceneCollection=Existing\r\n';
  const global='[General]\nLanguage=en-GB\n[BasicWindow]\nPreviewEnabled=false\n[Audio]\nSampleRate=48000\n';
  writeFileSync(join(directory,'user.ini'),user);writeFileSync(join(directory,'global.ini'),global);enableObsTray(directory);
  assert.equal(readFileSync(join(directory,'user.ini'),'utf8'),user.replace('SysTrayEnabled=false','SysTrayEnabled=true'));
  const updated=readFileSync(join(directory,'global.ini'),'utf8');assert.ok(updated.includes('SysTrayEnabled=true\n[Audio]'));assert.ok(updated.includes('SampleRate=48000'));
  assert.equal(readFileSync(join(directory,'user.ini.kh-tray-backup'),'utf8'),user);
  const modified=statSync(join(directory,'user.ini')).mtimeMs;enableObsTray(directory);assert.equal(statSync(join(directory,'user.ini')).mtimeMs,modified);
});
test('a fresh Windows account gets the OBS tray setting without requiring an existing INI',t=>{
  const directory=temporaryStore(t).directory;enableObsTray(directory);
  for(const name of ['user.ini','global.ini'])assert.match(readFileSync(join(directory,name),'utf8'),/\[BasicWindow\]\nSysTrayEnabled=true/);
});
test('a second Windows profile cannot silently reuse the other operator session',()=>{
  assert.doesNotThrow(()=>checkServiceOwner({ownerId:'same'},'same'));
  assert.throws(()=>checkServiceOwner({ownerId:'first'},'second'),/another Windows user profile/);
});
