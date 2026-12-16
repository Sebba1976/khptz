import { mkdirSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
const root=new URL('../',import.meta.url);
const target=new URL('android/app/src/main/assets/remote/',root);mkdirSync(target,{recursive:true});
cpSync(new URL('remote/',root),target,{recursive:true});cpSync(new URL('icons/',root),new URL('icons/',target),{recursive:true});
const drawable=new URL('android/app/src/main/res/drawable/',root);mkdirSync(drawable,{recursive:true});
cpSync(new URL('icons/plugin.png',root),new URL('app_icon.png',drawable));
console.log('Android remote assets prepared');
