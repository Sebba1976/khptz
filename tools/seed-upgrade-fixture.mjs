import {ConfigStore} from '../src/config.mjs';
import {RemoteAuth} from '../src/remote-auth.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
if(process.env.GITHUB_ACTIONS!=='true')throw Error('CI only');
const store=new ConfigStore(join(process.env.APPDATA,'KH Studio'));store.update({cameraUrl:'http://192.168.55.88',setupComplete:true,usbDevice:'fixture-USB',obsPassword:'fixture-OBS'});store.button('B','0,0',{mode:'preset',preset:1,title:'Admin platform'});new RemoteAuth(store.directory).setPin('0042');
const root=join(process.env.APPDATA,'obs-studio');mkdirSync(join(root,'basic','scenes'),{recursive:true});mkdirSync(join(root,'basic','profiles','AdminProfile'),{recursive:true});
writeFileSync(join(root,'user.ini'),'[Basic]\nProfileDir=AdminProfile\n');writeFileSync(join(root,'basic','profiles','AdminProfile','basic.ini'),'[General]\nName=AdminProfile\n[Video]\nBaseCX=1920\nBaseCY=1080\n');writeFileSync(join(root,'basic','scenes','AdminKH.json'),JSON.stringify({name:'KH Studio v1',sources:[{name:'KH Studio - USB Camera',settings:{video_device_id:'fixture-USB'}}]}));
