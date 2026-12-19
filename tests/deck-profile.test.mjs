import test from 'node:test';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {readFileSync} from 'node:fs';
import {unifiedProfile,PROFILE_ID,PAGE_IDS,pageFolder} from '../src/deck-profile.mjs';
import {DeckReview,automaticDeckAllowed} from '../src/deck-review.mjs';
import {buttonKey} from '../src/button-layout.mjs';
import {inspectBackup} from '../src/backups.mjs';
import {createApplication} from '../src/app.mjs';
import {temporaryStore,FakeOBS,PNG} from './helpers.mjs';
test('one native V2 profile has two real pages, separate bindings and embedded custom artwork',t=>{
  const store=temporaryStore(t);store.button('A','0,0',{mode:'ptz',direction:'leftup',title:'Custom PTZ',customIcon:PNG});
  const bytes=unifiedProfile(store.data.buttons),files=unzipSync(bytes),root=PROFILE_ID+'.sdProfile/',profile=JSON.parse(strFromU8(files[root+'manifest.json']));assert.equal(profile.Name,'KH Studio');assert.equal(profile.Version,'2.0');assert.deepEqual(profile.Pages.Pages,[PAGE_IDS.B,PAGE_IDS.A]);
  for(const page of ['B','A']){const dir=root+'Profiles/'+pageFolder(PAGE_IDS[page])+'/',document=JSON.parse(strFromU8(files[dir+'manifest.json']));assert.equal(Object.keys(document.Controllers[0].Actions).length,15);for(const [slot,action]of Object.entries(document.Controllers[0].Actions)){assert.equal(action.Settings.layout,page);assert.equal(action.Settings.profileSchema,3);assert.equal(action.States[0].Title,'');assert.equal(action.Settings.khStudioKey.title,page==='A'&&slot==='0,0'?'Custom PTZ':'');assert.ok(files[dir+slot+'/CustomImages/state0.png']);}}
  const imported=inspectBackup(bytes,'deck');assert.equal(imported.buttons['A:0,0'].title,'Custom PTZ');assert.equal(imported.buttons['A:0,0'].customIcon,PNG);assert.equal(Object.keys(imported.buttons).length,30);
});
test('drag swap preserves default/custom artwork, preset timing, direction and the other page',t=>{
  const store=temporaryStore(t);store.button('B','0,0',{mode:'preset',preset:8,title:'Uploaded',holdMs:4200,transitionMode:'black',customIcon:PNG});
  const first=buttonKey('B','0,0',store.data.buttons),second=buttonKey('B','1,0',store.data.buttons),ptz=buttonKey('A','0,0',store.data.buttons);store.swapButtons('B','0,0','1,0');
  assert.equal(buttonKey('B','1,0',store.data.buttons).title,first.title);assert.equal(buttonKey('B','1,0',store.data.buttons).holdMs,4200);assert.equal(buttonKey('B','1,0',store.data.buttons).customIcon,PNG);assert.equal(buttonKey('B','0,0',store.data.buttons).icon,second.icon);assert.deepEqual(buttonKey('A','0,0',store.data.buttons),ptz);
  assert.equal(buttonKey('B','0,0',store.data.buttons).title,'');assert.equal(buttonKey('B','0,0',store.data.buttons).label,'Speaker');
  const saved=readFileSync(store.file,'utf8');assert.throws(()=>store.swapButtons('C','0,0','1,0'));assert.throws(()=>store.swapButtons('B','0,0','9,0'));assert.equal(readFileSync(store.file,'utf8'),saved);
});
test('profile previews expire, are single-use and reject changed button configurations',t=>{
  const store=temporaryStore(t);let now=1;const review=new DeckReview(store,{now:()=>now});let p=review.preview({});assert.equal(p.pages.length,2);assert.equal(p.profileName,'KH Studio');assert.equal(store.config.deckApprovedSchema,0);
  store.button('B','0,0',{mode:'preset',preset:1,title:'New'});assert.throws(()=>review.take(p.reviewId),/Buttons changed/);p=review.preview({});now+=600001;assert.throws(()=>review.take(p.reviewId),/expired/);p=review.preview({});review.take(p.reviewId);assert.throws(()=>review.take(p.reviewId),/expired/);
  assert.equal(automaticDeckAllowed({deckAutoInstall:true,deckApprovedSchema:0},{current:{version:'0.1.17'}}),false);assert.equal(automaticDeckAllowed({deckAutoInstall:true,deckApprovedSchema:0},{legacy:{}}),false);assert.equal(automaticDeckAllowed({deckAutoInstall:false,deckApprovedSchema:3},{}),false);assert.equal(automaticDeckAllowed({deckAutoInstall:true,deckApprovedSchema:3},{current:{}}),true);
});
test('settings API protects drag moves and profile approval and requires a fresh preview',async t=>{
  const store=temporaryStore(t),app=createApplication({store,obs:new FakeOBS(),camera:{},port:19168});let applies=0;app.server.on('streamdeck-apply',done=>{applies++;done();});await app.start();t.after(()=>app.close());
  const state=await app.state(),headers={'Content-Type':'application/json','X-KH-Token':state.token},post=(path,data,h=headers)=>fetch('http://127.0.0.1:19168/api/'+path,{method:'POST',headers:h,body:JSON.stringify(data)});
  for(const path of ['buttons/swap','streamdeck/preview','streamdeck/apply'])assert.equal((await post(path,{})).status,403);
  const auth={...headers,Cookie:'KHAdmin='+app.admin.unlock('0000','fixture')};assert.equal((await post('config',{deckApprovedSchema:3},auth)).status,400);assert.equal((await post('streamdeck/apply',{reviewId:'invalid'},auth)).status,400);
  const before=(await app.state()).keys['0,0'];assert.equal((await post('buttons/swap',{page:'B',from:'0,0',to:'1,0'},auth)).status,200);assert.equal((await app.state()).keys['1,0'].title,before.title);
  const preview=await(await post('streamdeck/preview',{},auth)).json();assert.equal(applies,0);assert.equal(store.config.deckApprovedSchema,0);assert.equal((await post('streamdeck/apply',{reviewId:preview.reviewId},auth)).status,200);assert.equal(applies,1);assert.equal(store.config.deckApprovedSchema,3);assert.equal((await post('streamdeck/apply',{reviewId:preview.reviewId},auth)).status,400);
});
