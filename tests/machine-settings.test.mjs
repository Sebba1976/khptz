import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {initializeMachine,provisionObs,captureObsTemplate,iniValue} from '../src/machine-settings.mjs';
import {ConfigStore} from '../src/config.mjs';
import {temporaryStore} from './helpers.mjs';

test('admin migration preserves settings, PIN, images and OBS setup for another Windows profile',t=>{
  const root=temporaryStore(t).directory,legacy=join(root,'admin','KH Studio'),adminObs=join(root,'admin','obs-studio'),generalObs=join(root,'operator','obs-studio');
  const admin=new ConfigStore(legacy);admin.update({cameraUrl:'http://192.168.10.10',setupComplete:true,usbDevice:'USB-ID',obsPassword:'fixture-private-password'});admin.button('B','0,0',{mode:'preset',preset:3,title:'Platform',customIcon:'data:image/png;base64,AAAA'});
  writeFileSync(join(legacy,'remote-pin.json'),JSON.stringify({salt:'fixture-salt',hash:'fixture-verifier'}));
  mkdirSync(join(adminObs,'basic','scenes'),{recursive:true});mkdirSync(join(adminObs,'basic','profiles','Main'),{recursive:true});
  writeFileSync(join(adminObs,'basic','scenes','OriginalKH.json'),JSON.stringify({name:'KH Studio v1',sources:[{name:'KH Studio - USB Camera',settings:{video_device_id:'USB-ID'}}]}));
  writeFileSync(join(adminObs,'user.ini'),'[Basic]\nProfileDir=Main\n[BasicWindow]\nSysTrayEnabled=false\n');
  writeFileSync(join(adminObs,'basic','profiles','Main','basic.ini'),'[General]\nName=Admin profile\n[Video]\nBaseCX=1920\nBaseCY=1080\n');
  writeFileSync(join(adminObs,'basic','profiles','Main','service.json'),'private unrelated streaming credentials');
  const machine=join(root,'machine'),data=initializeMachine({root:machine,installDirectory:'fixture-install',legacy,obsRoot:adminObs});
  const operator=new ConfigStore(data);assert.equal(operator.config.cameraUrl,admin.config.cameraUrl);assert.equal(operator.config.obsPassword,admin.config.obsPassword);assert.equal(operator.data.buttons['B:0,0'].title,'Platform');assert.equal(operator.data.buttons['B:0,0'].customIcon,admin.data.buttons['B:0,0'].customIcon);
  assert.ok(existsSync(join(data,'remote-pin.json')));assert.ok(!readFileSync(join(data,'obs-template.json'),'utf8').includes('unrelated streaming credentials'));
  mkdirSync(join(generalObs,'basic','scenes'),{recursive:true});writeFileSync(join(generalObs,'basic','scenes','Personal.json'),JSON.stringify({name:'Personal',sources:[]}));writeFileSync(join(generalObs,'global.ini'),'[General]\nLanguage=nl-NL\n');
  assert.equal(provisionObs(data,generalObs),true);assert.equal(provisionObs(data,generalObs),false);
  const scene=JSON.parse(readFileSync(join(generalObs,'basic','scenes','KH_Studio_Shared.json'),'utf8'));assert.equal(scene.sources[0].settings.video_device_id,'USB-ID');assert.ok(existsSync(join(generalObs,'basic','scenes','Personal.json')));
  const ini=readFileSync(join(generalObs,'global.ini'),'utf8');assert.equal(iniValue(ini,'General','Language'),'nl-NL');assert.equal(iniValue(ini,'Basic','ProfileDir'),'KH_Studio_Shared');
  assert.ok(readFileSync(join(generalObs,'basic','profiles','KH_Studio_Shared','basic.ini'),'utf8').includes('BaseCX=1920'));
  operator.update({cameraUrl:'http://192.168.10.11'});initializeMachine({root:machine,installDirectory:'new-version',legacy,obsRoot:adminObs});assert.equal(new ConfigStore(data).config.cameraUrl,'http://192.168.10.11');
  assert.equal(new ConfigStore(legacy).config.cameraUrl,'http://192.168.10.10');
});

test('OBS synchronization updates only the KH collection and does not create duplicate names',t=>{
  const root=temporaryStore(t).directory,admin=join(root,'first'),operator=join(root,'second');
  for(const directory of [admin,operator]){mkdirSync(join(directory,'basic','scenes'),{recursive:true});writeFileSync(join(directory,'basic','scenes','ExistingKH.json'),JSON.stringify({name:'KH Studio v1',sources:[]}));}
  captureObsTemplate(root,admin);provisionObs(root,operator);assert.ok(!existsSync(join(operator,'basic','scenes','KH_Studio_Shared.json')));assert.ok(existsSync(join(operator,'basic','scenes','ExistingKH.json.kh-backup')));
});
