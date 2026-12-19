import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
export function installedDeckPlugins() {
  const root=process.env.APPDATA?join(process.env.APPDATA,'Elgato','StreamDeck','Plugins'):null;
  function manifest(uuid){if(!root)return null;const file=join(root,uuid+'.sdPlugin','manifest.json');if(!existsSync(file))return null;try{const data=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));return {name:data.Name,version:data.Version,uuid:data.UUID,profiles:(data.Profiles||[]).map(profile=>profile.Name)};}catch{return null;}}
  return {current:manifest('org.thirlmere.khstudio'),legacy:manifest('org.thirlmere.khptz')};
}
