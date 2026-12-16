import { ensureService } from './app.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const args=Object.fromEntries(process.argv.slice(2).flatMap((v,i,a) => v.startsWith('-') && a[i+1] ? [[v,a[i+1]]] : []));
if(!args['-port']) throw Error('Run this entry point through Stream Deck');
await ensureService();
const visible=new Map(), icons=new Map(), contextQueues=new Map(); let deck, stopping=false;
const BASE=`http://127.0.0.1:${Number(process.env.KH_STUDIO_PORT) || 19101}`;
function send(event,data={}) { if(deck?.readyState===WebSocket.OPEN) deck.send(JSON.stringify({event,...data})); }
function log(message) { send('logMessage',{payload:{message:String(message)}}); }
async function getState(device) {
  const response=await fetch(`${BASE}/api/state?device=${encodeURIComponent(device)}`); if(!response.ok)throw Error('KH Studio is unavailable'); return response.json();
}
async function post(path,data,token) {
  const response=await fetch(`${BASE}/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json','X-KH-Token':token},body:JSON.stringify(data)});
  const result=await response.json(); if(!response.ok)throw Error(result.error || 'KH Studio request failed'); return result;
}
function image(key) {
  if(key.customIcon)return key.customIcon;
  const icon=/^[a-z0-9-]+$/.test(key.icon || '')?key.icon:'blank';
  if(!icons.has(icon))icons.set(icon,'data:image/png;base64,'+readFileSync(join(root,'icons',icon+'.png')).toString('base64'));
  return icons.get(icon);
}
async function render() {
  for(const device of new Set([...visible.values()].map(x=>x.device))) {
    const state=await getState(device);
    for(const [context,item] of visible) if(item.device===device) {
      const key=state.keys[item.slot] || {title:'',icon:'blank'};
      const signature=JSON.stringify(key);
      if(item.signature===signature)continue; item.signature=signature;
      send('setImage',{context,payload:{image:image(key),target:0}});
      send('setTitle',{context,payload:{title:key.title || '',target:0}});
    }
  }
}
async function release(item,context) {
  const state=await getState(item.device);
  await post('action',{device:item.device,slot:item.slot,event:'up',owner:context},state.token);
}
async function handle(m) {
  if(m.event==='willAppear') {
    const coords=m.payload?.coordinates; if(!coords)return;
    visible.set(m.context,{device:`deck-${m.device}`,slot:`${coords.column},${coords.row}`}); await render();
  } else if(m.event==='willDisappear') {
    const item=visible.get(m.context); visible.delete(m.context); if(item)await release(item,m.context);
  } else if(m.event==='keyDown' || m.event==='keyUp') {
    const item=visible.get(m.context); if(!item)return;
    const state=await getState(item.device);
    await post('action',{device:item.device,slot:item.slot,event:m.event==='keyDown'?'down':'up',owner:m.context},state.token);
    await render();
  } else if(m.event==='sendToPlugin' && m.payload?.command==='open') {
    const page=['A','B'].includes(m.payload.page)?m.payload.page:'B';
    const slot=/^[0-4],[0-2]$/.test(m.payload.slot || '')?m.payload.slot:'';
    send('openUrl',{payload:{url:`${BASE}/?page=${page}${slot?'&slot='+encodeURIComponent(slot):''}`}});
  }
}
function connect() {
  deck=new WebSocket(`ws://127.0.0.1:${args['-port']}`);
  deck.onopen=() => { send(args['-registerEvent'] || 'registerPlugin',{uuid:args['-pluginUUID']}); log('KH Studio connected'); };
  deck.onmessage=event => {
    let m;try{m=JSON.parse(event.data);}catch{return;}
    const result=(m.context ? (contextQueues.get(m.context) || Promise.resolve()).catch(()=>{}) : Promise.resolve()).then(()=>handle(m));
    if(m.context)contextQueues.set(m.context,result);
    result.catch(error => {log(error.message);if(m.context)send('showAlert',{context:m.context});});
  };
  deck.onclose=() => { for(const [context,item] of visible)release(item,context).catch(()=>{});visible.clear();if(!stopping)setTimeout(connect,2000); };
  deck.onerror=() => {};
}
connect(); let rendering=false;
setInterval(async () => {if(rendering)return;rendering=true;try{await render();}catch(error){log(error.message);}finally{rendering=false;}},1000);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async () => {stopping=true;for(const [context,item]of visible)await release(item,context).catch(()=>{});deck?.close();process.exit(0);});
