import {readFileSync,readdirSync} from 'node:fs';
export const layouts=JSON.parse(readFileSync(new URL('./layouts.json',import.meta.url),'utf8'));
export const buttonIcons=new Set(readdirSync(new URL('../icons/',import.meta.url)).filter(name=>name.endsWith('.png')).map(name=>name.slice(0,-4)));
const identity=key=>`${key.mode}:${key.mode==='preset'?key.preset:['ptz','zoom'].includes(key.mode)?key.direction:''}`;
const labels=new Map(Object.values(layouts).flatMap(page=>Object.values(page)).map(key=>[identity(key),key.label]));
export function buttonKey(page,slot,buttons={}){
  const base=layouts[page]?.[slot],override=buttons[`${page}:${slot}`],result={...base,...override};
  if(override&&!override.icon&&override.mode!==base?.mode)result.icon=({share:'share',black:'black',camera:'camera',layout:'switch',home:'home',startvirtual:'camera',noop:'blank',stop:'black'})[result.mode]
    ||(result.mode==='preset'?`preset${Math.min(6,Number(result.preset)||1)}`:result.mode==='ptz'?({leftup:'upleft',rightup:'upright',leftdown:'downleft',rightdown:'downright'})[result.direction]||result.direction:result.direction==='zoomout'?'zoomminus':'zoomplus');
  result.label=result.title||labels.get(identity(result))||(result.mode==='preset'?`Preset ${result.preset}`:({stop:'Stop camera',camera:'Return to camera',startvirtual:'Start Virtual Camera'})[result.mode])||'Unused button';
  return result;
}
