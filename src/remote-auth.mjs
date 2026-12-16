import { randomBytes, randomInt, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
const hash=value=>createHash('sha256').update(value).digest('hex');
export class RemoteAuth {
  constructor(directory,{now=()=>Date.now()}={}) {
    this.file=join(directory,'remote-devices.json');this.now=now;this.devices=existsSync(this.file)?JSON.parse(readFileSync(this.file,'utf8')):[];
    this.pairing=null;this.attempts=new Map();
  }
  save(){writeFileSync(this.file+'.tmp',JSON.stringify(this.devices,null,2),{mode:0o600});renameSync(this.file+'.tmp',this.file);}
  createPairing(){this.pairing={code:String(randomInt(10000000,100000000)),expiresAt:this.now()+180000};return {...this.pairing};}
  pair(code,name,address) {
    const previous=this.attempts.get(address);const attempt=previous&&previous.until>this.now()?previous:{count:0,until:this.now()+300000};
    if(attempt.count>=5)throw Error('Too many pairing attempts. Wait five minutes.');attempt.count++;
    if(this.attempts.size>500)this.attempts.clear();this.attempts.set(address,attempt);
    if(!this.pairing||this.pairing.expiresAt<this.now()||!/^\d{8}$/.test(String(code))||!timingSafeEqual(Buffer.from(String(code)),Buffer.from(this.pairing.code)))throw Error('Pairing code is invalid or expired. Create a new QR code on the PC.');
    const token=randomBytes(32).toString('base64url'),device={id:randomUUID(),name:String(name||'Remote controller').slice(0,60),tokenHash:hash(token),createdAt:this.now(),lastSeen:this.now()};
    this.devices.push(device);this.save();this.pairing=null;this.attempts.delete(address);return {token,deviceId:device.id};
  }
  authenticate(header) {
    const value=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(header||'')?.[1];if(!value)return null;
    const device=this.devices.find(x=>x.tokenHash===hash(value));if(device)device.lastSeen=this.now();return device||null;
  }
  list(){return this.devices.map(({id,name,createdAt,lastSeen})=>({id,name,createdAt,lastSeen}));}
  revoke(id){this.devices=this.devices.filter(x=>x.id!==id);this.save();}
}
