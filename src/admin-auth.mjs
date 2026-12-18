import {randomBytes,randomInt,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import nodemailer from 'nodemailer';
import {atomicJson} from './machine-settings.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const pinPattern=/^[0-9]{4}$/;
const emailPattern=/^[A-Za-z0-9.!#$%&'*+\-/=?^_`{|}~]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/;
export function pinVerifier(pin){if(typeof pin!=='string'||!pinPattern.test(pin))throw Error('Enter exactly four digits');const salt=randomBytes(16).toString('hex');return {salt,hash:scryptSync(pin,salt,32).toString('hex')};}
export function validateAdminSettings(value){
  if(!value||value.version!==1||!/^[a-f0-9]{32}$/.test(value.pin?.salt||'')||!/^[a-f0-9]{64}$/.test(value.pin?.hash||''))throw Error('Invalid admin settings in backup');
  const recovery=validateRecovery(value.recovery||{});return {version:1,pin:{salt:value.pin.salt,hash:value.pin.hash},recovery};
}
export function validateRecovery(value,previous={}){
  const text=(name,max=254)=>String(value[name]??previous[name]??'').trim().slice(0,max);
  const email=text('email'),from=text('from'),host=text('host'),username=text('username'),password=String(value.password??previous.password??'');
  if(email&&!emailPattern.test(email))throw Error('Enter one valid recovery email address');
  if(from&&!emailPattern.test(from))throw Error('Enter one valid sender email address');
  if(host&&!/^[A-Za-z0-9.-]+$/.test(host))throw Error('Enter an SMTP hostname without a URL or port');
  const port=Number(value.port??previous.port??465);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid SMTP port');
  if(password.length>4096||/[\r\n]/.test(username))throw Error('Invalid email credentials');
  return {email,from,host,port,secure:Boolean(value.secure??previous.secure??true),username,password};
}

export class AdminAuth {
  constructor(directory,{now=()=>Date.now(),sendMail}={}){
    this.file=join(directory,'admin-security.json');this.now=now;this.sessions=new Map();this.attempts=new Map();this.reset=null;this.resetRequests=[];
    this.data=existsSync(this.file)?validateAdminSettings(JSON.parse(readFileSync(this.file,'utf8'))):{version:1,pin:pinVerifier('0000'),recovery:validateRecovery({})};
    if(!existsSync(this.file))this.save();this.sendMail=sendMail||((mail)=>this.deliver(mail));
  }
  save(){atomicJson(this.file,this.data);}
  checkPin(pin){return typeof pin==='string'&&pinPattern.test(pin)&&timingSafeEqual(scryptSync(pin,this.data.pin.salt,32),Buffer.from(this.data.pin.hash,'hex'));}
  attempt(address){const now=this.now();for(const [key,item]of this.attempts)if(item.until<=now)this.attempts.delete(key);const global=this.attempts.get('*')||{count:0,until:now+300000},local=this.attempts.get(address)||{count:0,until:now+300000};if(local.count>=5||global.count>=20||this.attempts.size>100)throw Error('Too many PIN attempts. Wait five minutes.');local.count++;global.count++;this.attempts.set('*',global);this.attempts.set(address,local);}
  issue(){const token=randomBytes(32).toString('base64url'),now=this.now();for(const [key,value]of this.sessions)if(value.until<=now||value.absolute<=now)this.sessions.delete(key);if(this.sessions.size>=100)this.sessions.delete(this.sessions.keys().next().value);this.sessions.set(digest(token),{until:now+600000,absolute:now+1800000});return token;}
  unlock(pin,address){this.attempt(address);if(!this.checkPin(pin))throw Error('Incorrect admin PIN');this.attempts.delete(address);const global=this.attempts.get('*');if(global)global.count--;return this.issue();}
  cookieToken(cookie){return /(?:^|;\s*)KHAdmin=([A-Za-z0-9_-]{43})(?:;|$)/.exec(cookie||'')?.[1];}
  authenticated(cookie){const token=this.cookieToken(cookie);if(!token)return false;const key=digest(token),session=this.sessions.get(key),now=this.now();if(!session||session.until<=now||session.absolute<=now){this.sessions.delete(key);return false;}session.until=Math.min(now+600000,session.absolute);return true;}
  lock(cookie){const token=this.cookieToken(cookie);if(token)this.sessions.delete(digest(token));}
  require(cookie){if(!this.authenticated(cookie)){const error=Error('Enter the admin PIN to change settings');error.status=403;throw error;}}
  summary(cookie){const recovery=this.data.recovery,email=recovery.email;return {unlocked:this.authenticated(cookie),recoveryConfigured:this.canRecover(),recoveryEmail:email?email.slice(0,1)+'…@'+email.split('@')[1]:'',defaultPinAllowed:true};}
  changePin({currentPin,newPin,confirmPin},address){this.attempt(address);if(!this.checkPin(currentPin))throw Error('Incorrect existing admin PIN');if(newPin!==confirmPin)throw Error('The new PIN entries do not match');this.data.pin=pinVerifier(newPin);this.save();this.sessions.clear();this.reset=null;this.attempts.clear();}
  recoverySettings(){const {password,...publicSettings}=this.data.recovery;return {...publicSettings,hasPassword:Boolean(password)};}
  configureRecovery(value){const recovery=validateRecovery(value,this.data.recovery);this.data.recovery=recovery;this.reset=null;this.save();return this.recoverySettings();}
  canRecover(){const r=this.data.recovery;return Boolean(r.email&&r.host&&r.from);}
  async deliver(mail){
    const r=this.data.recovery;if(!this.canRecover())throw Error('Recovery email delivery has not been configured');
    const transport=nodemailer.createTransport({host:r.host,port:r.port,secure:r.secure,requireTLS:!r.secure,tls:{minVersion:'TLSv1.2',rejectUnauthorized:true},auth:r.username?{user:r.username,pass:r.password}:undefined,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});
    try{await transport.sendMail({from:r.from,to:r.email,...mail});}catch{throw Error('Email delivery failed. Check the SMTP settings and account permissions.');}finally{transport.close();}
  }
  async testDelivery(){await this.sendMail({subject:'KH Studio recovery email test',text:'This address can receive KH Studio administrator PIN recovery emails.'});return {message:'Test email sent. Check the recovery mailbox.'};}
  async requestReset(){
    const now=this.now();this.resetRequests=this.resetRequests.filter(at=>at>now-3600000);
    if(this.resetRequests.length>=5||this.resetRequests.some(at=>at>now-60000))throw Error('Please wait before requesting another recovery code');
    if(!this.canRecover())throw Error('PIN recovery is unavailable until an administrator configures email delivery');
    this.resetRequests.push(now);const code=String(randomInt(0,100000000)).padStart(8,'0');this.reset=null;
    await this.sendMail({subject:'KH Studio administrator PIN reset',text:`Your KH Studio reset code is ${code}. It expires in 10 minutes and can be used once. If you did not request this, ignore this message.`});
    this.reset={hash:digest(code),until:now+600000,attempts:0};return {message:'A reset code was sent to the configured recovery email.'};
  }
  resetPin({code,newPin,confirmPin}){
    const reset=this.reset;if(!reset||reset.until<=this.now()||reset.attempts>=5)throw Error('Reset code is invalid or expired');reset.attempts++;
    if(typeof code!=='string'||!/^\d{8}$/.test(code)||!timingSafeEqual(Buffer.from(digest(code)),Buffer.from(reset.hash)))throw Error('Reset code is invalid or expired');
    if(newPin!==confirmPin)throw Error('The new PIN entries do not match');this.data.pin=pinVerifier(newPin);this.save();this.sessions.clear();this.reset=null;this.attempts.clear();return {message:'Admin PIN reset. Unlock Admin with the new PIN.'};
  }
  restore(value){this.data=validateAdminSettings(value);this.save();this.sessions.clear();this.reset=null;this.attempts.clear();}
}
