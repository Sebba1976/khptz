import { ensureService } from './app.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_NAME,PROFILE_SCHEMA } from './deck-profile.mjs';
import { checkServiceOwner } from './service-owner.mjs';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const args=Object.fromEntries(process.argv.slice(2).flatMap((v,i,a)=>v.startsWith('-')&&a[i+1]?[[v,a[i+1]]]:[]));
if(!args['-port'])throw Error('Run this entry point through Stream Deck');
let registration={};try{registration=JSON.parse(args['-info']||'{}');}catch{}
const visible=new Map(),icons=new Map(),contextQueues=new Map();
let deck,stopping=false,ownedService,starting,rendering=false,renderAgain=false,globalSettings={},lastError='',lastErrorAt=0;
const BASE=`http://127.0.0.1:${Number(process.env.KH_STUDIO_PORT)||19101}`;
function send(event,data={}){if(deck?.readyState!==WebSocket.OPEN)return false;deck.send(JSON.stringify({event,...data}));return true;}
function log(message){send('logMessage',{payload:{message:String(message)}});}
function report(error){if(error.message!==lastError||Date.now()-lastErrorAt>10000){log(error.message);lastError=error.message;lastErrorAt=Date.now();}}
async function getState(device,layout){
  let response;
  try{response=await fetch(`${BASE}/api/state?device=${encodeURIComponent(device)}${layout?'&layout='+layout:''}`,{signal:AbortSignal.timeout(3500)});}
  catch{
    if(!starting)starting=ensureService(undefined,{client:true}).then(app=>{if(app)ownedService=app;}).finally(()=>starting=null);
    await starting;response=await fetch(`${BASE}/api/state?device=${encodeURIComponent(device)}${layout?'&layout='+layout:''}`);
  }
  if(!response.ok)throw Error('KH Studio is unavailable');const state=await response.json();
  checkServiceOwner(state);
  if(state.serviceProtocol!==2)throw Error('Quit the older KH Studio background controller and open the updated app.');
  return state;
}
async function post(path,data,token){const response=await fetch(`${BASE}/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json','X-KH-Token':token},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw Error(result.error||'KH Studio request failed');return result;}
function image(key){if(key.customIcon)return key.customIcon;const icon=/^[a-z0-9-]+$/.test(key.icon||'')?key.icon:'blank';if(!icons.has(icon))icons.set(icon,'data:image/png;base64,'+readFileSync(join(root,'icons',icon+'.png')).toString('base64'));return icons.get(icon);}
function switchPage(rawDevice,layout){send('switchToProfile',{context:args['-pluginUUID'],device:rawDevice,payload:{profile:PROFILE_NAME,page:layout==='B'?0:1}});}
function markProfilesReady(){if(globalSettings.profileSchema===PROFILE_SCHEMA)return;globalSettings={...globalSettings,profileSchema:PROFILE_SCHEMA};send('setGlobalSettings',{context:args['-pluginUUID'],payload:globalSettings});}
async function render(){
  if(rendering){renderAgain=true;return;}
  rendering=true;
  try{do{
    renderAgain=false;const groups=new Map();
    for(const item of visible.values())groups.set(`${item.device}:${item.layout||''}`,item);
    for(const item of groups.values()){
      const state=await getState(item.device,item.layout);
      for(const[context,current]of visible){
        if(current.device!==item.device||current.layout!==item.layout)continue;
        const key=state.keys[current.slot]||{title:'',icon:'blank'},signature=JSON.stringify([state.page,key]);
        if(current.signature===signature)continue;
        if(send('setImage',{context,payload:{image:image(key),target:0}})&&send('setTitle',{context,payload:{title:key.title||'',target:0}}))current.signature=signature;
      }
    }
  }while(renderAgain);}finally{rendering=false;}
}
async function release(item,context){const state=await getState(item.device,item.layout);await post('action',{device:item.device,layout:item.layout,slot:item.slot,event:'up',owner:context},state.token);}
async function handle(m){
  if(m.event==='didReceiveGlobalSettings'){
    globalSettings=m.payload?.settings||{};
  }else if(m.event==='willAppear'){
    const coords=m.payload?.coordinates;if(!coords)return;
    const settings=m.payload?.settings||{},layout=['A','B'].includes(settings.layout)?settings.layout:undefined;
    const item={device:`deck-${m.device}`,rawDevice:m.device,slot:`${coords.column},${coords.row}`,layout,profileSchema:settings.profileSchema};visible.set(m.context,item);
    if(layout){markProfilesReady();const state=await getState(item.device,layout);await post('page',{device:item.device,page:layout},state.token);}
    await render();
  }else if(m.event==='willDisappear'){
    const item=visible.get(m.context);visible.delete(m.context);if(item)await release(item,m.context);
  }else if(m.event==='didReceiveSettings'){
    const item=visible.get(m.context);if(item){const settings=m.payload?.settings||{},layout=settings.layout;item.layout=['A','B'].includes(layout)?layout:undefined;item.profileSchema=settings.profileSchema;item.signature=null;await render();}
  }else if(m.event==='titleParametersDidChange'||m.event==='systemDidWakeUp'){
    for(const item of visible.values())item.signature=null;await render();
  }else if(m.event==='keyDown'||m.event==='keyUp'){
    const item=visible.get(m.context);if(!item)return;
    const state=await getState(item.device,item.layout);
    if(m.event==='keyDown'&&state.keys[item.slot]?.mode==='layout'){
      const target=state.page==='B'?'A':'B';await release(item,m.context);await post('page',{device:item.device,page:target},state.token);
      if(item.profileSchema===PROFILE_SCHEMA)switchPage(item.rawDevice,target);
      else for(const current of visible.values())if(current.device===item.device){current.layout=target;current.signature=null;}
    }else await post('action',{device:item.device,layout:item.layout,slot:item.slot,event:m.event==='keyDown'?'down':'up',owner:m.context},state.token);
    await render();
  }else if(m.event==='sendToPlugin'&&m.payload?.command==='open'){
    const item=visible.get(m.context),layout=item?.layout||(['A','B'].includes(m.payload.page)?m.payload.page:'B');
    const slot=/^[0-4],[0-2]$/.test(m.payload.slot||'')?m.payload.slot:'';
    send('openUrl',{payload:{url:`${BASE}/?page=${layout}${slot?'&slot='+encodeURIComponent(slot):''}`}});
  }
}
function connect(){
  deck=new WebSocket(`ws://127.0.0.1:${args['-port']}`);
  deck.onopen=()=>{send(args['-registerEvent']||'registerPlugin',{uuid:args['-pluginUUID']});send('getGlobalSettings',{context:args['-pluginUUID']});log('KH Studio single-profile / two-page bridge connected');};
  deck.onmessage=event=>{let m;try{m=JSON.parse(event.data);}catch{return;}const result=(m.context?(contextQueues.get(m.context)||Promise.resolve()).catch(()=>{}):Promise.resolve()).then(()=>handle(m));if(m.context)contextQueues.set(m.context,result);result.catch(error=>{report(error);if(m.context)send('showAlert',{context:m.context});});};
  deck.onclose=()=>{for(const[context,item]of visible)release(item,context).catch(()=>{});visible.clear();if(!stopping)setTimeout(connect,2000);};deck.onerror=()=>{};
}
connect();setInterval(()=>render().catch(report),500);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{stopping=true;for(const[context,item]of visible)await release(item,context).catch(()=>{});await ownedService?.close();deck?.close();process.exit(0);});
