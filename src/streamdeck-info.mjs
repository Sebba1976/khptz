import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
export const PROFILE_NAMES=Object.freeze({B:'KH Studio - Presets',A:'KH Studio - PTZ'});
export function installedDeckPlugins() {
  const root=process.env.APPDATA?join(process.env.APPDATA,'Elgato','StreamDeck','Plugins'):null;
  function manifest(uuid){if(!root)return null;const file=join(root,uuid+'.sdPlugin','manifest.json');if(!existsSync(file))return null;try{const data=JSON.parse(readFileSync(file,'utf8'));return {name:data.Name,version:data.Version,uuid:data.UUID};}catch{return null;}}
  return {current:manifest('org.thirlmere.khstudio'),legacy:manifest('org.thirlmere.khptz')};
}
