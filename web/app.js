import { initializeRemoteManager } from './remote-setup.js';
import { initializeAdmin } from './admin.js';
const $ = id => document.getElementById(id);
let state, editSlot, editPage, customIcon, showingPreview = true, previewBusy = false, toastTimer;
let editIcon,editOriginalMode,editOriginalDirection,editOriginalPreset;
let suppressClickUntil=0;
const audioStatus=document.createElement('p');audioStatus.id='audioRouteStatus';audioStatus.className='hint';$('outputDescription').after(audioStatus);
const pressed = new Map();
const configFields = ['cameraUrl','obsUrl','cameraUsername','transitionMode','presetHoldMs','fadeBlackMs','fadeReturnMs','shareFadeMs','panSpeed','tiltSpeed','zoomSpeed','autoVirtualCam'];
function toast(message, error = false) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.toggle('error',error); $('toast').hidden = false; toastTimer = setTimeout(() => $('toast').hidden = true, error ? 12000 : 6000); }
async function api(path, data) {
  const response = await fetch(`/api/${path}`, data === undefined ? {} : { method:'POST', headers:{'Content-Type':'application/json','X-KH-Token':state?.token || ''}, body:JSON.stringify(data) });
  const result = await response.json(); if (!response.ok) throw Error(result.error || 'Connection failed'); return result;
}
async function run(operation, message) {
  try { const result = await operation(); if (message || result?.message) toast(result?.message || message); await refresh(); return result; }
  catch(error) { toast(error.message,true); }
}
const admin=initializeAdmin({api,notify:toast,getState:()=>state,refresh,populateSetup,onLock:()=>{$('editMode').checked=false;$('editor').close();$('setupPanel').hidden=true;const remote=document.getElementById('remotePanel');if(remote)remote.hidden=true;for(const id of ['cameraPassword','obsPassword'])$(id).value='';if(state)render();}});
initializeRemoteManager({api,notify:toast,ensureAdmin:admin.ensure});
function setConnection(id,text,online) { $(id).textContent = `${online ? '●' : '○'} ${text}`; $(id).classList.toggle('online',online); }
let renderFingerprint = '';
function render() {
  $('versionBadge').textContent = `V${state.version}`;
  setConnection('obsStatus',state.obs.connected ? 'OBS connected' : 'OBS offline',state.obs.connected);
  setConnection('deckStatus','Stream Deck',state.deckConnected);
  const installed=state.streamDeck?.current;
  $('deckHelp').textContent=!installed||installed.version!==`${state.version}.0`||state.config.deckApprovedSchema!==3 ? 'Open Stream Deck → Auto Install / Update Plugin / Profile to preview the two-page profile, or keep your current setup.' : 'Use the KH Studio profile: Presets is page 1, PTZ is page 2. Switch changes pages. In Edit buttons, drag one key onto another to swap them.';
  setConnection('virtualStatus',state.obs.virtualCamera ? 'Virtual Camera on' : 'Virtual Camera off',state.obs.virtualCamera);
  $('operation').textContent = state.status;
  audioStatus.textContent=state.audio?.enabled?(state.obs.connected?state.audio.message:'OBS audio is offline. Reconnect OBS.'):'For OBS audio in Zoom, open Admin → OBS audio → Zoom.';
  $('currentScene').textContent = state.obs.scene?.replace('KH Studio - ','') || 'Waiting for OBS';
  $('outputDescription').textContent = state.lastError || (state.obs.connected ? (state.obs.collection === 'KH Studio v1' ? 'OBS Program → OBS Virtual Camera → Zoom' : `Active collection: ${state.obs.collection}. Select KH Studio v1 to use the controller.`) : 'Open setup to connect OBS.');
  $('pageTitle').textContent = state.page === 'B' ? 'Presets & presentation' : 'Find your frame';
  $('pageSubtitle').textContent = state.page === 'B' ? 'A clear picture. A quiet change.' : 'Hold to move. Release to stop.';
  $('presetsTab').classList.toggle('active',state.page === 'B'); $('ptzTab').classList.toggle('active',state.page === 'A');
  const fingerprint = JSON.stringify([state.page,state.keys,$('editMode').checked]);
  if (renderFingerprint !== fingerprint) {
    renderFingerprint = fingerprint; $('deck').replaceChildren();
    for (let row=0;row<3;row++) for(let col=0;col<5;col++) {
      const slot = `${col},${row}`, key = state.keys[slot]; const button = document.createElement('button');
      button.className = `key${key.mode === 'noop' ? ' blank' : ''}${$('editMode').checked ? ' editable' : ''}`;
      button.type = 'button'; button.title = key.title || ''; button.setAttribute('aria-label',key.label || key.title || `Unused button ${col+1}, ${row+1}`);
      const img = document.createElement('img'); img.src = key.customIcon || `/icons/${key.icon || 'blank'}.png`; img.alt=''; button.append(img);
      img.draggable=false;button.draggable=$('editMode').checked;
      button.addEventListener('dragstart',event=>{if(!$('editMode').checked){event.preventDefault();return;}releaseAll();event.dataTransfer.setData('application/x-kh-button',JSON.stringify({page:state.page,slot}));event.dataTransfer.effectAllowed='move';button.classList.add('dragging');});
      button.addEventListener('dragover',event=>{if($('editMode').checked&&event.dataTransfer.types.includes('application/x-kh-button')){event.preventDefault();event.dataTransfer.dropEffect='move';button.classList.add('drop-target');}});
      button.addEventListener('dragleave',()=>button.classList.remove('drop-target'));
      button.addEventListener('dragend',()=>{button.classList.remove('dragging');document.querySelectorAll('.drop-target').forEach(item=>item.classList.remove('drop-target'));suppressClickUntil=performance.now()+300;});
      button.addEventListener('drop',event=>{event.preventDefault();button.classList.remove('drop-target');suppressClickUntil=performance.now()+300;if(!$('editMode').checked)return;let source;try{source=JSON.parse(event.dataTransfer.getData('application/x-kh-button'));}catch{return;}const page=state.page;if(source.page!==page||source.slot===slot)return;run(async()=>{if(!await admin.ensure())return;releaseAll();await api('buttons/swap',{page,from:source.slot,to:slot});$('editMode').checked=true;},'Buttons swapped, including actions and images.');});
      const title = document.createElement('span'); title.textContent = key.title || ''; button.append(title);
      button.addEventListener('pointerdown',event => {
        if (event.button !== 0 || $('editMode').checked) return;
        event.preventDefault(); button.setPointerCapture(event.pointerId);
        const owner = `pointer-${event.pointerId}`; pressed.set(owner,{slot,button}); button.classList.add('held');
        run(() => api('action',{slot,event:'down',owner}));
      });
      const release = event => releaseOwner(`pointer-${event.pointerId}`);
      button.addEventListener('pointerup',release); button.addEventListener('pointercancel',release); button.addEventListener('lostpointercapture',release);
      button.addEventListener('click',event => { if(performance.now()<suppressClickUntil)return;if ($('editMode').checked) openEditor(slot); else if (event.detail === 0) {
        if (['ptz','zoom'].includes(key.mode)) { toast('Use pointer press and hold for movement'); return; }
        run(() => api('action',{slot}));
      } });
      $('deck').append(button);
    }
  }
  $('activity').replaceChildren(...state.messages.slice().reverse().slice(0,12).map(entry => { const li=document.createElement('li'); li.textContent=`${new Date(entry.at).toLocaleTimeString()} · ${entry.message}`; return li; }));
}
async function releaseOwner(owner) {
  const entry = pressed.get(owner); if (!entry) return; pressed.delete(owner); entry.button.classList.remove('held');
  await run(() => api('action',{slot:entry.slot,event:'up',owner}));
}
function releaseAll() { for (const owner of [...pressed.keys()]) releaseOwner(owner); }
window.addEventListener('blur',releaseAll); document.addEventListener('visibilitychange',() => { if(document.hidden) releaseAll(); });
window.addEventListener('pagehide',() => { for (const [owner,{slot}] of pressed) fetch('/api/action',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-KH-Token':state.token},body:JSON.stringify({slot,owner,event:'up'})}); });
async function refresh() { state = await api('state'); render(); }
function populateSetup() {
  for (const field of configFields) { if($(field).type === 'checkbox') $(field).checked=state.config[field]; else $(field).value=state.config[field] ?? ''; }
  $('obsPassword').value=''; $('cameraPassword').value='';
  $('obsPassword').placeholder=state.hasObsPassword ? 'Saved — leave blank to keep' : 'OBS WebSocket password';
  $('cameraPassword').placeholder=state.hasCameraPassword ? 'Saved — leave blank to keep' : 'Camera password, if required';
  populateDevices(state.devices);
}
function populateDevices(devices) {
  for (const [id,items,label,selected] of [['usbDevice',devices?.cameras,'Automatic camera selection',state.config.usbDevice],['displayId',devices?.displays,'Highest numbered display (automatic)',state.config.displayId]]) {
    const select=$(id); select.replaceChildren(new Option(label,''));
    for(const item of items || []) select.add(new Option(item.itemName,String(item.itemValue)));
    if(selected && ![...select.options].some(x => x.value === selected)) select.add(new Option(`Saved selection — rediscover to verify`,selected));
    select.value=selected || '';
  }
}
function readConfig() {
  const config = {}; for(const field of configFields) config[field] = $(field).type === 'checkbox' ? $(field).checked : $(field).type === 'number' ? Number($(field).value) : $(field).value;
  for(const field of ['obsPassword','cameraPassword']) if($(field).value) config[field]=$(field).value;
  return config;
}
$('setupToggle').onclick=() => run(async() => {if(!await admin.ensure())return;$('setupPanel').hidden=!$('setupPanel').hidden; if(!$('setupPanel').hidden) populateSetup();});
$('setupClose').onclick=() => $('setupPanel').hidden=true;
$('prepareObs').onclick=() => run(() => api('prepare-obs',{}));
$('discoverObs').onclick=() => run(async () => { const r=await api('discover-obs',{}); await refresh(); populateSetup(); return r; });
$('discoverDevices').onclick=() => run(async () => { const r=await api('discover',{}); populateDevices(r); },'Devices discovered. Choose your camera and display below.');
$('saveConnections').onclick=() => run(() => api('config',readConfig()),'Settings saved');
$('setupForm').onsubmit=event => { event.preventDefault(); const choices={usbDevice:$('usbDevice').value,displayId:$('displayId').value}; run(async () => { await api('config',readConfig()); return api('setup',choices); }); };
for(const id of ['startVirtual','virtualQuick']) $(id).onclick=() => run(() => api('virtual',{}),'Virtual Camera running. Select OBS Virtual Camera in Zoom.');
$('stop').onclick=() => { releaseAll(); run(() => api('stop',{}),'Stop commands sent'); };
$('cameraReturn').onclick=() => run(async () => {
  // A dedicated operation uses the same serialized switching engine as deck keys.
  return api('camera',{});
});
async function changePage(target) { if(state.page !== target) await run(() => api('page',{page:target})); }
$('presetsTab').onclick=() => changePage('B'); $('ptzTab').onclick=() => changePage('A');
$('editMode').onchange=() => run(async() => { releaseAll();const requested=$('editMode').checked;$('editMode').checked=requested&&await admin.ensure();render(); });
async function openEditor(slot) {
  if(!await admin.ensure())return;
  editSlot=slot; editPage=state.page; const key=state.keys[slot]; customIcon=key.customIcon || '';
  editIcon=key.icon;editOriginalMode=key.mode;editOriginalDirection=key.direction||'up';editOriginalPreset=key.preset||1;
  $('editorPosition').textContent=`EDIT ${state.page === 'B' ? 'PRESETS' : 'PTZ'} · COLUMN ${Number(slot[0])+1}, ROW ${Number(slot[2])+1}`;
  $('keyMode').value=key.mode; $('keyTitle').value=key.title || ''; $('keyPreset').value=key.preset || 1;
  $('keyHold').value=key.holdMs || ''; $('keyTransition').value=key.transitionMode || ''; $('keyDirection').value=key.direction || 'up';
  $('keyImage').value=''; $('keyImagePreview').src=customIcon || `/icons/${key.icon || 'blank'}.png`; $('editor').showModal();
}
$('cancelEdit').onclick=() => $('editor').close();
$('clearImage').onclick=() => { customIcon='';editIcon=undefined; $('keyImagePreview').src=`/icons/${state.layouts[editPage][editSlot].icon}.png`; };
$('keyImage').onchange=async event => {
  const file=event.target.files[0]; if(!file)return;
  if(file.size>8*1024*1024)return toast('Use an image smaller than 8 MB',true);
  try {
    const bitmap=await createImageBitmap(file); const canvas=document.createElement('canvas'); canvas.width=canvas.height=144;
    const ctx=canvas.getContext('2d'); const scale=Math.min(144/bitmap.width,144/bitmap.height); const w=bitmap.width*scale,h=bitmap.height*scale;
    ctx.fillStyle='#102031'; ctx.fillRect(0,0,144,144); ctx.drawImage(bitmap,(144-w)/2,(144-h)/2,w,h); bitmap.close();
    customIcon=canvas.toDataURL('image/png'); $('keyImagePreview').src=customIcon;
  } catch { toast('This image could not be read',true); }
};
$('keyForm').onsubmit=event => {
  event.preventDefault(); const value={mode:$('keyMode').value,title:$('keyTitle').value,preset:Number($('keyPreset').value),direction:$('keyDirection').value,
    ...($('keyHold').value?{holdMs:Number($('keyHold').value)}:{}),...($('keyTransition').value?{transitionMode:$('keyTransition').value}:{}),...(customIcon?{customIcon}:{}),...(editIcon&&$('keyMode').value===editOriginalMode&&$('keyDirection').value===editOriginalDirection&&Number($('keyPreset').value)===editOriginalPreset?{icon:editIcon}:{})};
  run(async () => { await api('button',{page:editPage,slot:editSlot,value}); $('editor').close(); },'Button saved');
};
$('resetButton').onclick=() => run(async () => { await api('button',{page:editPage,slot:editSlot,value:null}); $('editor').close(); },'Button restored');
$('export').onclick=()=>admin.open();
$('import').onchange=event => { const file=event.target.files[0]; if(file) run(async () => {if(await admin.ensure())return api('import',JSON.parse(await file.text()));},'Button backup imported'); event.target.value=''; };
$('previewToggle').onclick=() => { showingPreview=!showingPreview; $('preview').hidden=!showingPreview || !$('preview').src; $('previewPlaceholder').hidden=showingPreview && !!$('preview').src; $('previewToggle').textContent=showingPreview?'Hide preview':'Show preview'; if(showingPreview) preview(); };
async function preview() {
  if(!showingPreview || previewBusy || document.hidden)return;
  if(!state?.obs.connected){$('previewStatus').textContent=state?.lastError || 'Waiting for OBS connection';$('preview').hidden=true;$('previewPlaceholder').hidden=false;return;}
  previewBusy=true;
  let pending;
  try {
    const response=await fetch('/api/preview',{signal:AbortSignal.timeout(12000)});
    if(!response.ok){const result=await response.json();throw Error(result.error || 'OBS preview unavailable');}
    pending=URL.createObjectURL(await response.blob());
    const frame=new Image();await new Promise((resolve,reject)=>{frame.onload=resolve;frame.onerror=()=>reject(Error('OBS image could not be displayed'));frame.src=pending;});
    const old=$('preview').src;$('preview').src=pending;pending=null;
    $('preview').hidden=!showingPreview;$('previewPlaceholder').hidden=showingPreview;
    if(old.startsWith('blob:'))URL.revokeObjectURL(old);
    $('previewStatus').textContent=`Live OBS Program · ${decodeURIComponent(response.headers.get('X-KH-Program-Scene') || '')}`;
  } catch(error) {
    $('previewStatus').textContent=`Preview unavailable: ${error.message}. Check the OBS connection in Setup.`;
    $('preview').hidden=true;$('previewPlaceholder').hidden=false;
  }
  finally { previewBusy=false; }
  if(pending)URL.revokeObjectURL(pending);
}
try {
  await refresh(); populateSetup();
  preview();
  const query=new URLSearchParams(location.search);
  if(['A','B'].includes(query.get('page'))) { await api('page',{page:query.get('page')}); await refresh(); }
  if(query.has('admin')){await admin.open();if(query.get('admin')==='update')await admin.reviewDeck();}
  else if(/^[0-4],[0-2]$/.test(query.get('slot') || '')) { if(await admin.ensure()){$('editMode').checked=true; render(); await openEditor(query.get('slot'));} }
  // Keep page loading and the tray startup independent of waiting for a person.
  else if(!state.config.setupComplete)admin.startWizard().catch(error=>toast(error.message,true));
}
catch(error) { toast(`Cannot connect to KH Studio: ${error.message}`,true); }
let refreshing=false;
setInterval(async () => { if(refreshing || document.hidden)return; refreshing=true; try { await refresh(); } catch {} finally { refreshing=false; } },1000);
setInterval(() => preview().catch(() => {}),1600);
