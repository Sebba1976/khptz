import forge from 'node-forge';
import { generateKeyPairSync, randomBytes, createHash, X509Certificate } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { networkInterfaces } from 'node:os';

export function lanAddresses() {
  return [...new Set(Object.entries(networkInterfaces()).sort(([a],[b])=>Number(/virtual|vethernet|wsl|docker|tailscale/i.test(a))-Number(/virtual|vethernet|wsl|docker|tailscale/i.test(b))).flatMap(([,entries])=>entries||[]).filter(x => x.family === 'IPv4' && !x.internal && isLanAddress(x.address)).map(x=>x.address))];
}
export function isLanAddress(value){const ip=String(value||'').replace(/^::ffff:/,'');const parts=ip.split('.').map(Number);return parts.length===4&&parts.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&(parts[0]===10||parts[0]===127||(parts[0]===192&&parts[1]===168)||(parts[0]===172&&parts[1]>=16&&parts[1]<=31)||(parts[0]===169&&parts[1]===254)||(parts[0]===100&&parts[1]>=64&&parts[1]<=127));}
export function fingerprint(pem) { return createHash('sha256').update(new X509Certificate(pem).raw).digest('hex'); }
function keys() {
  const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  return {privateKey:forge.pki.privateKeyFromPem(pair.privateKey),publicKey:forge.pki.publicKeyFromPem(pair.publicKey)};
}
function certificate(pair,commonName,years) {
  const cert=forge.pki.createCertificate();cert.publicKey=pair.publicKey;cert.serialNumber='01'+randomBytes(15).toString('hex');
  cert.validity.notBefore=new Date(Date.now()-86400000);cert.validity.notAfter=new Date();cert.validity.notAfter.setFullYear(cert.validity.notAfter.getFullYear()+years);
  cert.setSubject([{name:'commonName',value:commonName},{name:'organizationName',value:'KH Studio'}]);return cert;
}
export function remoteIdentity(directory, addresses=lanAddresses()) {
  mkdirSync(directory,{recursive:true});
  const caFile=join(directory,'ca.pem'),caKeyFile=join(directory,'ca-key.pem'),certFile=join(directory,'server.pem'),keyFile=join(directory,'server-key.pem');
  let ca,caKey;
  if(existsSync(caFile)&&existsSync(caKeyFile)) {ca=forge.pki.certificateFromPem(readFileSync(caFile,'utf8'));caKey=forge.pki.privateKeyFromPem(readFileSync(caKeyFile,'utf8'));}
  else {
    const pair=keys();ca=certificate(pair,'KH Studio Remote Local CA',5);ca.setIssuer(ca.subject.attributes);
    ca.setExtensions([{name:'basicConstraints',cA:true,critical:true},{name:'keyUsage',keyCertSign:true,cRLSign:true,critical:true},{name:'subjectKeyIdentifier'}]);ca.sign(pair.privateKey,forge.md.sha256.create());caKey=pair.privateKey;
    writeFileSync(caFile,forge.pki.certificateToPem(ca),{mode:0o600});writeFileSync(caKeyFile,forge.pki.privateKeyToPem(caKey),{mode:0o600});
  }
  const ips=[...new Set(['127.0.0.1',...addresses])];let reuse=false;
  if(existsSync(certFile)&&existsSync(keyFile)) {
    const cert=forge.pki.certificateFromPem(readFileSync(certFile,'utf8'));
    const names=cert.getExtension('subjectAltName')?.altNames || [];
    reuse=cert.validity.notAfter.getTime()>Date.now()+30*86400000&&ips.every(ip=>names.some(x=>x.ip===ip));
  }
  if(!reuse) {
    const pair=keys(),cert=certificate(pair,'KH Studio Remote',2);cert.setIssuer(ca.subject.attributes);
    cert.setExtensions([{name:'basicConstraints',cA:false,critical:true},{name:'keyUsage',digitalSignature:true,keyEncipherment:true,critical:true},{name:'extKeyUsage',serverAuth:true},{name:'subjectAltName',altNames:[{type:2,value:'localhost'},...ips.map(ip=>({type:7,ip}))]}]);
    cert.sign(caKey,forge.md.sha256.create());writeFileSync(certFile,forge.pki.certificateToPem(cert),{mode:0o600});writeFileSync(keyFile,forge.pki.privateKeyToPem(pair.privateKey),{mode:0o600});
  }
  const caPem=readFileSync(caFile,'utf8'),cert=readFileSync(certFile,'utf8');
  return {key:readFileSync(keyFile,'utf8'),cert:cert+caPem,ca:caPem,fingerprint:fingerprint(cert),caFingerprint:fingerprint(caPem),caDer:new X509Certificate(caPem).raw};
}
