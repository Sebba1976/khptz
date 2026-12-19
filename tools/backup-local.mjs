import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),directory=join(dirname(root),'Local Backups');mkdirSync(directory,{recursive:true});
const stamp=new Date().toISOString().replaceAll(':','-'),commit=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim(),file=join(directory,`KH-Studio-${stamp}-${commit}.zip`);
execFileSync('git',['archive','--format=zip','--output='+file,'HEAD'],{cwd:root});console.log('Dated source backup:',file);
