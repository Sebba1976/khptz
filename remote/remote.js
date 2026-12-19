const $=id=>document.getElementById(id);
const native=window.KHNative;
let saved;try{saved=JSON.parse(localStorage.getItem('kh-remote')||'null');}catch{}
let connection=saved,state,online=false,signature='',lastFrame=0,frameBusy=false,requestId=0,noticeTimer,installPrompt;
const pending=new Map(),pressed=new Map();
window.khNativeResult=(id,ok,text)=>{const call=pending.get(String(id));if(!call)return;pending.delete(String(id));clearTimeout(call.timer);if(ok){try{call.resolve(JSON.parse(text));}catch{call.reject(Error('Invalid server reply'));}}else call.reject(Error(text));};
function notice(text){clearTimeout(noticeTimer);$('message').textContent=text;$('message').hidden=false;noticeTimer=setTimeout(()=>$('message').hidden=true,8000);}
function nativeRequest(path,data,frame=false){return new Promise((resolve,reject)=>{const id=String(++requestId),timer=setTimeout(()=>{pending.delete(id);reject(Error('PC is not responding'));},path==='action'?95000:15000);pending.set(id,{resolve,reject,timer});native.request(id,path,data===undefined?'GET':'POST',JSON.stringify(data||{}),connection?.token||'',frame);});}
async function request(path,data) {
  if(native)return nativeRequest(path,data);
  const response=await fetch(`/remote/api/${path}`,{method:data===undefined?'GET':'POST',headers:{...(connection?.token?{Authorization:`Bearer ${connection.token}`} : {}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)}),cache:'no-store',signal:AbortSignal.timeout(path==='action'?90000:10000)});
  const result=await response.json();if(!response.ok){if(response.status===401)disconnect(false);throw Error(result.error||'Connection failed');}return result;
}
function parseLink(text) {
  const url=new URL(text.trim());const payload=new URLSearchParams(url.hash.slice(1)).get('connect')||url.searchParams.get('connect');
  if(!payload)throw Error('Paste or scan the complete QR pairing link');
  const data=JSON.parse(atob(payload.replace(/-/g,'+').replace(/_/g,'/')));
  const address=new URL(data.address);if(address.protocol!=='https:'||!/^\d{8}$/.test(String(data.code))||!/^[a-f0-9]{64}$/i.test(data.fingerprint||''))throw Error('Invalid pairing link');
  if(!native&&address.origin!==location.origin)throw Error('Open the pairing link in this browser to connect to that PC');return data;
}
function bindNative(data){if(native)native.configure(JSON.stringify({address:data.address,fingerprint:data.fingerprint}));}
async function finishPair(result){connection={...connection,token:result.token};localStorage.setItem('kh-remote',JSON.stringify(connection));if(native)native.rememberToken(connection.token);history.replaceState(null,'',location.pathname);$('pairLink').value='';$('pairPin').value='';await refresh();}
async function pair(){try{const data=parseLink($('pairLink').value);releaseAll();connection={address:data.address,fingerprint:data.fingerprint};bindNative(connection);await finishPair(await request('pair',{code:data.code,name:$('deviceName').value}));}catch(error){notice(error.message);}}
let selectedPC,searching=false;
function selectPC(pc){disconnect(false);selectedPC=pc;connection={address:pc.address,fingerprint:pc.fingerprint};bindNative(connection);$('selectedPC').textContent=`${pc.name} · ${pc.host}`;$('pinForm').hidden=false;$('pairPin').value='';$('pairPin').focus();$('pairPinButton').disabled=!pc.pinConfigured;if(!pc.pinConfigured)notice('Set a four-digit PIN in Remote control on this PC, then search again.');for(const button of $('instances').children)button.classList.toggle('selected',button.dataset.address===pc.address);}
async function findPCs(){
  if(!native||searching)return;searching=true;$('find').disabled=true;$('discoveryStatus').textContent='Searching your local network…';$('instances').replaceChildren();
  try{
    const result=await new Promise((resolve,reject)=>{const id=String(++requestId),timer=setTimeout(()=>{pending.delete(id);reject(Error('Search timed out. Try again.'));},12000);pending.set(id,{resolve,reject,timer});native.discover(id);});
    for(const pc of result.instances||[]){const button=document.createElement('button');button.type='button';button.dataset.address=pc.address;const title=document.createElement('b');title.textContent=pc.name;const detail=document.createElement('small');detail.textContent=pc.host+(pc.pinConfigured?'':' · Set a PIN on the PC first');button.append(title,detail);button.onclick=()=>selectPC(pc);$('instances').append(button);}
    $('discoveryStatus').textContent=$('instances').children.length?'Select your PC, then enter its PIN.':'No PCs found. Enable Remote control in KH Studio and check that both devices use the same network. Windows must allow KH Studio on your private network.';
  }catch(error){$('discoveryStatus').textContent=error.message;}finally{searching=false;$('find').disabled=false;}
}
$('find').onclick=findPCs;
$('pinForm').onsubmit=async event=>{event.preventDefault();const pin=$('pairPin').value;if(!/^[0-9]{4}$/.test(pin))return notice('Enter the four-digit PIN set on your PC.');if(native&&!selectedPC)return notice('Find and select your PC first.');$('pairPinButton').disabled=true;try{await finishPair(await request('pair',{pin,name:$('deviceName').value}));}catch(error){notice(error.message);}finally{$('pairPin').value='';$('pairPinButton').disabled=false;}};
if(native){$('discoveryPanel').hidden=false;$('pinForm').hidden=true;}else{$('pairHint').textContent='Enter the PIN set in Remote control on this PC. The browser PWA needs this PC’s local CA certificate installed first.';}

function disconnect(forget=true){releaseAll();online=false;$('console').hidden=true;$('pairPanel').hidden=false;$('connection').textContent='Pair with PC';if(forget){connection=null;localStorage.removeItem('kh-remote');if(native)native.rememberToken('');}}
function setOnline(value){online=value;$('connection').textContent=value?'● Connected':'○ Reconnecting';$('connection').classList.toggle('connected',value);for(const button of $('deck').querySelectorAll('button'))button.disabled=!value;}
async function refresh(){if(!connection?.token)return;try{state=await request('state');setOnline(true);$('console').hidden=false;$('pairPanel').hidden=true;$('forget').hidden=false;$('version').textContent=`v${state.version}`;$('fps').textContent=`· ${state.preview.fps} FPS`;$('program').textContent=state.obs.connected?`Program: ${state.obs.scene?.replace('KH Studio - ','')}`:'OBS offline';$('operation').textContent=state.status;$('presets').classList.toggle('selected',state.page==='B');$('ptz').classList.toggle('selected',state.page==='A');renderDeck();}catch{setOnline(false);}}
function icon(key){return key.customIcon||`${native?'icons/':'/remote/icons/'}${key.icon||'blank'}.png`;}
function renderDeck(){const next=JSON.stringify([state.page,state.keys]);if(next===signature)return;signature=next;releaseAll();$('deck').replaceChildren();for(let row=0;row<3;row++)for(let col=0;col<5;col++){
  const slot=`${col},${row}`,key=state.keys[slot],button=document.createElement('button');button.type='button';button.className=`key${key.mode==='noop'?' blank':''}`;button.setAttribute('aria-label',key.label||key.title||'Unused key');
  const image=document.createElement('img');image.src=icon(key);image.alt='';const label=document.createElement('span');label.textContent=key.title||'';button.append(image,label);
  button.addEventListener('contextmenu',e=>e.preventDefault());button.addEventListener('pointerdown',e=>{if(!online||e.button!==0||key.mode==='noop')return;e.preventDefault();button.setPointerCapture(e.pointerId);const id=crypto.randomUUID();pressed.set(e.pointerId,{id,slot,button,motion:['ptz','zoom'].includes(key.mode)});button.classList.add('held');request('action',{slot,event:'down',pressId:id}).catch(error=>notice(error.message));});
  const up=e=>release(e.pointerId);for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,up);
  button.addEventListener('click',e=>{if(e.detail===0&&!['ptz','zoom','noop'].includes(key.mode)&&online){request('action',{slot,event:'down',pressId:crypto.randomUUID()}).catch(error=>notice(error.message));}});$('deck').append(button);
}}
function release(pointer){const entry=pressed.get(pointer);if(!entry)return;pressed.delete(pointer);entry.button.classList.remove('held');request('action',{slot:entry.slot,event:'up',pressId:entry.id}).catch(()=>{});}
function releaseAll(){for(const pointer of [...pressed.keys()])release(pointer);}
window.khReleaseAll=releaseAll;
function stale(){const old=Date.now()-lastFrame>3500;$('frame').parentElement.classList.toggle('stale',old);$('frameStatus').textContent=old?'Preview unavailable / stale':'LIVE · low bandwidth';if(old){$('noFrame').hidden=false;$('noFrame').textContent=online?'Waiting for camera':'Connection lost — controls stopped';}}
async function preview(){if(!connection?.token||!online||document.hidden||frameBusy)return;frameBusy=true;try{
  let source;
  if(native){const result=await nativeRequest(`frame?source=${$('previewSource').value}`,undefined,true);source=result.image;}
  else {const response=await fetch(`/remote/api/frame?source=${$('previewSource').value}`,{headers:{Authorization:`Bearer ${connection.token}`},cache:'no-store',signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('No camera frame');source=URL.createObjectURL(await response.blob());}
  const previous=$('frame').src;$('frame').src=source;if(previous.startsWith('blob:'))URL.revokeObjectURL(previous);$('frame').hidden=false;$('noFrame').hidden=true;lastFrame=Date.now();stale();
}catch{}finally{frameBusy=false;}}
async function frameLoop(){await preview();setTimeout(frameLoop,1000/(state?.preview.fps||2));}
$('pair').onclick=pair;$('forget').onclick=()=>disconnect();$('settings').onclick=()=>{$('pairPanel').hidden=!$('pairPanel').hidden;$('forget').hidden=!connection?.token;if(native&&!$('pairPanel').hidden)findPCs();};
$('presets').onclick=()=>request('page',{page:'B'}).then(refresh).catch(e=>notice(e.message));$('ptz').onclick=()=>request('page',{page:'A'}).then(refresh).catch(e=>notice(e.message));
$('returnCamera').onclick=()=>request('camera',{}).catch(e=>notice(e.message));$('stop').onclick=()=>{releaseAll();request('stop',{}).catch(e=>notice(e.message));};
$('scan').hidden=!native;$('scan').onclick=()=>native.scan();window.addEventListener('kh-qr',event=>{$('pairLink').value=event.detail;pair();});
window.addEventListener('blur',releaseAll);document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseAll();if(connection?.token&&!native)fetch('/remote/api/release',{method:'POST',headers:{Authorization:`Bearer ${connection.token}`,'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('install').hidden=false;});$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}};
if(!native&&'serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
if(native&&connection)bindNative(connection);
const supplied=new URLSearchParams(location.hash.slice(1)).get('connect');if(supplied){$('pairLink').value=location.href;pair();}
if(native){const launch=native.launchLink();if(launch){$('pairLink').value=launch;pair();}}
let refreshing=false;setInterval(async()=>{if(refreshing||document.hidden)return;refreshing=true;try{await refresh();}finally{refreshing=false;}},1000);
setInterval(()=>{if(online&&pressed.size)request('heartbeat',{presses:[...pressed.values()].filter(p=>p.motion).map(p=>p.id)}).catch(()=>{});},350);
setInterval(stale,500);refresh();frameLoop();if(native&&!connection?.token)findPCs();
