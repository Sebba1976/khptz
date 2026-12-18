import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {NAMES} from './config.mjs';

// OBS 32+ uses user.ini; older releases use global.ini. Enable the tray
// without changing whether a later manual OBS launch opens its window.
export function enableObsTray(directory){
  mkdirSync(directory,{recursive:true});
  for(const name of ['user.ini','global.ini']){
    const file=join(directory,name),original=existsSync(file)?readFileSync(file,'utf8'):'';
    const newline=original.includes('\r\n')?'\r\n':'\n',lines=original.replace(/^\uFEFF/,'').split(/\r?\n/);
    let inside=false,found=false,insertAt=lines.length,section=false;
    for(let i=0;i<lines.length;i++){
      const heading=/^\s*\[([^\]]+)\]\s*$/.exec(lines[i]);
      if(heading){if(inside)insertAt=i;inside=heading[1]==='BasicWindow';if(inside){section=true;insertAt=lines.length;}}
      else if(inside&&/^\s*SysTrayEnabled\s*=/.test(lines[i])){lines[i]='SysTrayEnabled=true';found=true;}
    }
    if(!found){if(section)lines.splice(insertAt,0,'SysTrayEnabled=true');else lines.push('[BasicWindow]','SysTrayEnabled=true');}
    const updated=(original.startsWith('\uFEFF')?'\uFEFF':'')+lines.join(newline);
    if(updated===original)continue;
    if(existsSync(file)&&!existsSync(file+'.kh-tray-backup'))copyFileSync(file,file+'.kh-tray-backup');
    writeFileSync(file,updated,{mode:0o600});
  }
}
export function obsLaunch(executable,config){return {
  args:['--minimize-to-tray',...(config.setupComplete?['--collection',NAMES.collection]:[]),...(config.setupComplete&&config.autoVirtualCam?['--startvirtualcam']:[])],
  options:{cwd:dirname(executable),detached:true,windowsHide:true,stdio:'ignore'}
};}
