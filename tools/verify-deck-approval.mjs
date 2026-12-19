import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,readdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unzipSync,strFromU8} from 'fflate';
import {ConfigStore} from '../src/config.mjs';
import {prepareUserIntegration} from '../src/user-integration.mjs';
import {approvedProfileFile,automaticDeckAllowed} from '../src/deck-review.mjs';
import {PROFILE_ID,PAGE_IDS,pageFolder} from '../src/deck-profile.mjs';
import {VERSION} from '../src/version.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.platform!=='win32')throw Error('Profile deployment verification requires disposable Windows CI');
const directory=mkdtempSync(join(tmpdir(),'kh-deck-review-')),previous=process.env.APPDATA;
try{
  process.env.APPDATA=directory;
  const streamdeck=join(directory,'Elgato','StreamDeck'),plugin=join(streamdeck,'Plugins','org.thirlmere.khstudio.sdPlugin'),oldProfile=join(streamdeck,'ProfilesV2','legacy.sdProfile');mkdirSync(plugin,{recursive:true});mkdirSync(oldProfile,{recursive:true});
  const old=JSON.stringify({Name:'KH Studio - Presets',Version:'1.0',Actions:{}});writeFileSync(join(oldProfile,'manifest.json'),old);writeFileSync(join(plugin,'manifest.json'),JSON.stringify({Name:'KH Studio',Version:'0.1.6.0',Profiles:[{Name:'KH Studio - Presets'}]}));
  const store=new ConfigStore(join(directory,'data'));store.button('B','0,0',{mode:'preset',preset:8,title:'Keep custom preset'});
  assert.equal(automaticDeckAllowed(store.config,{current:{version:'0.1.6.0'}}),false);assert.equal(readFileSync(join(oldProfile,'manifest.json'),'utf8'),old);
  await prepareUserIntegration(join(process.cwd(),'dist','win-unpacked','resources','app'),{profilePath:approvedProfileFile(store)});
  const manifest=JSON.parse(readFileSync(join(plugin,'manifest.json'),'utf8'));assert.equal(manifest.Version,VERSION+'.0');assert.equal(manifest.Profiles.length,1);assert.equal(manifest.Profiles[0].Name,'KH Studio');assert.equal(manifest.Profiles[0].AutoInstall,true);
  assert.equal(readFileSync(join(oldProfile,'manifest.json'),'utf8'),old,'Existing profile changed during deployment');assert.ok(existsSync(join(streamdeck,'KH Studio Backups')));
  const files=unzipSync(readFileSync(join(plugin,'KH Studio.streamDeckProfile'))),page=JSON.parse(strFromU8(files[PROFILE_ID+'.sdProfile/Profiles/'+pageFolder(PAGE_IDS.B)+'/manifest.json']));assert.equal(page.Controllers[0].Actions['0,0'].Settings.khStudioKey.title,'Keep custom preset');
  assert.ok(readdirSync(join(streamdeck,'Plugins')).some(name=>name.includes('.kh-backup-')));console.log('PASS approved profile deployment: legacy keep gate, backup, one profile/two pages, custom assignments and AutoInstall after approval only');
}finally{if(previous===undefined)delete process.env.APPDATA;else process.env.APPDATA=previous;rmSync(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
