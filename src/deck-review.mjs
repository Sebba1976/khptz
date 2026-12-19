import {createHash,randomBytes} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {buttonKey,layouts} from './button-layout.mjs';
import {unifiedProfile,PROFILE_NAME,PROFILE_SCHEMA} from './deck-profile.mjs';
import {VERSION} from './version.mjs';
export function approvedProfileFile(store){const directory=join(store.directory,'streamdeck');mkdirSync(directory,{recursive:true});const file=join(directory,'KH Studio.streamDeckProfile');writeFileSync(file,unifiedProfile(store.data.buttons));return file;}
export function automaticDeckAllowed(config,installed){if(installed.current?.version===VERSION+'.0'&&installed.current.profiles?.includes(PROFILE_NAME))return false;return Boolean(config.deckAutoInstall&&(config.deckApprovedSchema===PROFILE_SCHEMA||(!installed.current&&!installed.legacy)));}
export class DeckReview{
  constructor(store,{now=()=>Date.now()}={}){this.store=store;this.now=now;this.proposal=null;}
  fingerprint(){return createHash('sha256').update(JSON.stringify(this.store.data.buttons)).digest('hex');}
  preview(installed){const id=randomBytes(24).toString('hex');this.proposal={id,expires:this.now()+600000,fingerprint:this.fingerprint()};return {reviewId:id,version:VERSION,profileName:PROFILE_NAME,schema:PROFILE_SCHEMA,installed,automatic:this.store.config.deckAutoInstall,pages:['B','A'].map(page=>({page,title:page==='B'?'Presets':'PTZ',keys:Object.fromEntries(Object.keys(layouts[page]).map(slot=>[slot,buttonKey(page,slot,this.store.data.buttons)]))})),message:'One KH Studio profile with Presets and PTZ pages. Your current actions, titles, icons and button positions are retained. Confirm to install/update, or keep your existing plugin/profile unchanged.'};}
  take(id){const p=this.proposal;if(!p||id!==p.id||p.expires<=this.now())throw Error('Preview expired. Review the profile again.');if(p.fingerprint!==this.fingerprint())throw Error('Buttons changed since this preview. Review the profile again.');this.proposal=null;}
}
