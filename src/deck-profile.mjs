import {zipSync,strToU8} from 'fflate';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {buttonKey,layouts} from './button-layout.mjs';
export const PROFILE_NAME='KH Studio',PROFILE_SCHEMA=3;
export const PROFILE_ID='C1F3275A-7E19-4CA8-B3B4-830D26237CF2';
// Distinct from the legacy profile IDs, which may still exist on the user's PC.
export const PAGE_IDS={B:'8D64E13F-ED75-4EBE-8B34-DC0352D8FA51',A:'7E8E334D-04FD-45D1-9EA3-09C75263B536'};
export function pageFolder(uuid){return (uuid.replaceAll('-','')+'000').match(/.{5}/g).map(part=>parseInt(part,16).toString(32).padStart(4,'0')).join('').slice(0,26).toUpperCase().replaceAll('V','W').replaceAll('U','V')+'Z';}
export function profileEntries(buttons={}){
  const base=PROFILE_ID+'.sdProfile/',pages=['B','A'],entries={};
  entries[base+'manifest.json']=strToU8(JSON.stringify({Name:PROFILE_NAME,Version:'2.0',Pages:{Current:PAGE_IDS.B,Default:PAGE_IDS.B,Pages:pages.map(page=>PAGE_IDS[page])}}));
  for(const page of pages){const path=base+'Profiles/'+pageFolder(PAGE_IDS[page])+'/',actions={};
    for(const slot of Object.keys(layouts[page])){const key=buttonKey(page,slot,buttons),image=`${slot}/CustomImages/state0.png`;
      entries[path+image]=key.customIcon?Buffer.from(key.customIcon.split(',')[1],'base64'):readFileSync(new URL(`../icons/${key.icon||'blank'}.png`,import.meta.url));
      actions[slot]={ActionID:randomUUID(),LinkedTitle:true,Name:'KH Studio Key',UUID:'org.thirlmere.khstudio.control',Settings:{layout:page,slot,profileSchema:PROFILE_SCHEMA,khStudioKey:key},State:0,States:[{Title:'',Image:'state0.png',ShowTitle:true,FontFamily:'Segoe UI',FontSize:12,FontStyle:'Bold',TitleAlignment:'bottom',TitleColor:'#ffffff'}]};
    }
    entries[path+'manifest.json']=strToU8(JSON.stringify({Name:page==='B'?'Presets':'PTZ',Controllers:[{Type:'Keypad',Actions:actions}]}));
  }
  return entries;
}
export function unifiedProfile(buttons={}){return Buffer.from(zipSync(profileEntries(buttons),{level:6}));}
