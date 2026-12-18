import {createSocket} from 'node:dgram';
import {networkInterfaces} from 'node:os';
import {randomUUID} from 'node:crypto';
import {isLanAddress} from './remote-tls.mjs';
import {limitedCameraText} from './camera.mjs';

export function cameraNetworks(){return Object.entries(networkInterfaces()).flatMap(([name,items])=>(items||[]).filter(item=>item.family==='IPv4'&&!item.internal&&isLanAddress(item.address)).map(item=>({name,address:item.address,netmask:item.netmask}))).sort((a,b)=>Number(/virtual|vpn|docker|wsl|vethernet|tailscale/i.test(a.name))-Number(/virtual|vpn|docker|wsl|vethernet|tailscale/i.test(b.name)));}
export function scanTargets(network){
  if(!isLanAddress(network.address)||network.address.startsWith('127.'))return [];
  const value=ip=>ip.split('.').reduce((sum,n)=>(sum*256+Number(n))>>>0,0),address=value(network.address),mask=value(network.netmask),prefix=(address&mask)>>>0;
  const broadcast=(prefix|~mask)>>>0,block=address&0xffffff00,targets=[];for(let i=1;i<255;i++){const candidate=(block+i)>>>0;if(((candidate&mask)>>>0)!==prefix||candidate===address||candidate===prefix||candidate===broadcast)continue;targets.push([candidate>>>24,(candidate>>>16)&255,(candidate>>>8)&255,candidate&255].join('.'));}return targets;
}
export function parseProbeReply(xml,peer){
  if(xml.length>32768||!isLanAddress(peer)||peer.startsWith('127.'))return [];
  const match=/<(?:[\w-]+:)?XAddrs\b[^>]*>([^<]+)<\/(?:[\w-]+:)?XAddrs>/i.exec(xml);if(!match||!/NetworkVideoTransmitter|PTZ|onvif/i.test(xml))return [];
  const scopes=/<(?:[\w-]+:)?Scopes\b[^>]*>([^<]+)</i.exec(xml)?.[1]||'';
  let name=/onvif:\/\/[^\s]+\/name\/([^\s]+)/i.exec(scopes)?.[1]||'ONVIF camera';try{name=decodeURIComponent(name);}catch{}
  return match[1].trim().split(/\s+/).flatMap(text=>{try{const url=new URL(text.replaceAll('&amp;','&'));if(!['http:','https:'].includes(url.protocol)||url.hostname!==peer||url.username||url.password)return [];return [{address:`http://${peer}`,name:name.slice(0,100),source:'ONVIF',compatibility:'Verify PTZOptics CGI support'}];}catch{return [];}});
}
async function onvifProbe(networks,duration=2500){
  const socket=createSocket('udp4'),results=new Map();
  const message=Buffer.from(`<?xml version="1.0"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"><s:Header><a:MessageID>uuid:${randomUUID()}</a:MessageID><a:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</a:To><a:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</a:Action></s:Header><s:Body><d:Probe/></s:Body></s:Envelope>`);
  socket.on('message',(bytes,peer)=>{for(const camera of parseProbeReply(bytes.toString('utf8'),peer.address))results.set(camera.address,camera);});socket.on('error',()=>{});
  try{await new Promise((resolve,reject)=>{socket.once('error',reject);socket.bind(0,'0.0.0.0',resolve);});for(const network of networks){try{socket.setMulticastInterface(network.address);socket.send(message,3702,'239.255.255.250');}catch{}}await new Promise(r=>setTimeout(r,duration));return [...results.values()];}finally{try{socket.close();}catch{}}
}
export async function scanCameras({networkAddress,networks=cameraNetworks(),fetchFn=fetch,probe=onvifProbe}={}){
  const selected=networkAddress?networks.filter(item=>item.address===networkAddress):networks.filter(item=>!/virtual|vpn|docker|wsl|vethernet|tailscale/i.test(item.name));
  if(!selected.length)throw Error('Select a connected local IPv4 network');
  const cameras=new Map(),targets=[...new Set(selected.flatMap(scanTargets))].slice(0,508);
  const onvif=probe(selected).then(items=>{for(const item of items)if(!cameras.has(item.address))cameras.set(item.address,item);});
  let index=0;await Promise.all(Array.from({length:24},async()=>{while(index<targets.length){const address='http://'+targets[index++];try{
    const response=await fetchFn(address+'/cgi-bin/param.cgi?get_device_conf',{signal:AbortSignal.timeout(900),redirect:'error'});if(!response.ok)continue;
    const text=await limitedCameraText(response);if(!/devname|devtype|device_model|ptzoptics/i.test(text))continue;
    let name='PTZ camera';try{const parsed=JSON.parse(text),device=parsed.data||parsed;name=device.devname||device.device_model||name;}catch{}
    cameras.set(address,{address,name:String(name).slice(0,100),source:'PTZOptics CGI',compatibility:'CGI device query responded'});
  }catch{}}}));await onvif;
  return {cameras:[...cameras.values()].sort((a,b)=>a.address.localeCompare(b.address)),networks,scanned:targets.length,message:'Discovery sends read-only queries. ONVIF must be enabled for ONVIF discovery; manual camera entry remains available.'};
}
