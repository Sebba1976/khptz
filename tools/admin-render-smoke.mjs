import {app,BrowserWindow} from 'electron';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {createApplication} from '../src/app.mjs';
import {AdminAuth} from '../src/admin-auth.mjs';
import {ConfigStore} from '../src/config.mjs';
import {FakeOBS} from '../tests/helpers.mjs';
const directory=process.env.KH_ADMIN_SMOKE_DATA;if(!directory)throw Error('Run through smoke-admin.mjs');let service,window,result=0;
app.setPath('userData',join(directory,'electron'));
app.whenReady().then(async()=>{
  try{
    const store=new ConfigStore(directory),mails=[],admin=new AdminAuth(directory,{sendMail:async mail=>mails.push(mail)}),obs=new FakeOBS();store.update({obsPassword:'fixture'});
    let audioDevice='',audioRestarts=0;const originalCall=obs.call.bind(obs);obs.call=async(type,data={})=>{if(type==='SetProfileParameter'&&data.parameterName==='MonitoringDeviceId')audioDevice=data.parameterValue;if(type==='GetProfileParameter')return {parameterValue:audioDevice};return originalCall(type,data);};
    service=createApplication({store,obs,admin,port:19147,audioOptions:{enumerate:async()=>[{id:'fixture-cable-in',name:'CABLE Input (VB-Audio Virtual Cable)',flow:'render'},{id:'fixture-cable-out',name:'CABLE Output (VB-Audio Virtual Cable)',flow:'capture'},{id:'fixture-mic',name:'Fixture USB mixer',flow:'capture'}],restart:async()=>{audioRestarts++;},persist:async()=>{}},camera:{query:async()=>({devname:'Fixture PTZ',contrast:7}),setting:async()=>{},savePreset:async()=>{}},scan:async()=>({cameras:[{name:'Fixture PTZ',address:'http://192.168.1.88',source:'CGI'}],message:'Read-only fixture discovery'})});await service.start();
    let deckApplied=0;service.server.on('streamdeck-apply',done=>{deckApplied++;done();});
    window=new BrowserWindow({show:false,width:1440,height:1000,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}});
    window.webContents.on('console-message',event=>{if(event.level==='error')console.error('Renderer:',event.message);});
    const js=code=>window.webContents.executeJavaScript(code),until=async code=>{const started=Date.now();while(Date.now()-started<12000){if(await js(code))return;await new Promise(r=>setTimeout(r,60));}throw Error('Timed out: '+code);};
    const click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),fill=(id,value)=>js(`document.getElementById(${JSON.stringify(id)}).value=${JSON.stringify(value)}`),submit=id=>js(`document.getElementById(${JSON.stringify(id)}).requestSubmit()`);
    await window.loadURL('http://127.0.0.1:19147');await until("document.querySelector('#adminGate')?.open");
    await fill('unlockPin','1111');await submit('unlockForm');await until("document.querySelector('#unlockError').textContent.includes('Incorrect')");
    await fill('unlockPin','0000');await submit('unlockForm');await until("document.querySelector('#setupGuide').open");
    await click('guideScan');await until("document.querySelector('#guideCameras').options.length===2");await js("document.querySelector('#guideCameras').value='http://192.168.1.88';document.querySelector('#guideCameras').dispatchEvent(new Event('change'))");
    await click('guideTest');await until("document.querySelector('#guideScanStatus').textContent.includes('responded')");await click('guideNext');await until("!document.querySelector('#guideObs').hidden");
    await click('guideDiscover');await until("document.querySelector('#guideUsb').options.length===2");await click('guideBuild');await until("document.querySelector('#guideError').textContent.includes('ready')");
    await click('guideNext');await until("!document.querySelector('#guideFinish').hidden");await click('guideVirtual');await until("document.querySelector('#guideError').textContent.includes('confirms')");await click('guideNext');await until("!document.querySelector('#setupGuide').open");
    assert.equal(store.config.setupComplete,true);assert.equal(store.config.cameraUrl,'http://192.168.1.88');assert.equal(obs.virtual,true);
    await click('editMode');await until("document.querySelector('#editMode').checked");await js("document.querySelector('#deck .key').click()");await until("document.querySelector('#editor').open");await fill('keyTitle','Protected edit');await submit('keyForm');await until("!document.querySelector('#editor').open");assert.equal(store.data.buttons['B:0,0'].title,'Protected edit');
    await js("(()=>{const keys=document.querySelectorAll('#deck .key'),data=new DataTransfer();keys[0].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:data}));keys[1].dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data}));keys[1].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));})()");await until("document.querySelector('#toast').textContent.includes('Buttons swapped')");assert.equal(store.data.buttons['B:1,0'].title,'Protected edit');
    await click('adminToggle');await until("!document.querySelector('#adminPanel').hidden");
    await click('deckReview');await until("document.querySelector('#deckProposal').open&&document.querySelectorAll('.deck-preview>div').length===30");await click('deckKeep');await until("!document.querySelector('#deckProposal').open");assert.equal(deckApplied,0);assert.equal(store.config.deckApprovedSchema,0);
    await click('deckReview');await until("document.querySelector('#deckProposal').open");await click('deckConfirm');await until("!document.querySelector('#deckProposal').open");assert.equal(deckApplied,1);assert.equal(store.config.deckApprovedSchema,3);
    await click('audioScan');await until("document.querySelector('#audioCable').textContent.includes('are active')");assert.equal(await js("document.querySelector('#audioMicrophone').value"),'fixture-mic');await click('audioApply');await until("document.querySelector('#audioResult').textContent.includes('Select that microphone once in Zoom')");assert.equal(audioRestarts,1);assert.equal(store.config.audioEnabled,true);assert.equal(store.config.audioMicrophoneId,'fixture-mic');
    await fill('recoveryEmail','admin@example.com');await fill('recoveryFrom','studio@example.com');await fill('smtpHost','smtp.example.com');await submit('recoveryForm');await until("document.querySelector('#toast').textContent.includes('Recovery settings saved')");await click('testEmail');await until("document.querySelector('#toast').textContent.includes('Test email sent')");
    await fill('oldPin','0000');await fill('newPin','0042');await fill('confirmPin','0042');await submit('pinChange');await until("document.querySelector('#adminToggle').textContent.includes('locked')&&!document.querySelector('#editMode').checked");
    await click('setupToggle');await until("document.querySelector('#adminGate').open");await click('forgotPin');await until("!document.querySelector('#sendReset').disabled");await click('sendReset');await until("document.querySelector('#resetHelp').textContent.includes('was sent')");const code=mails.at(-1).text.match(/\b\d{8}\b/)[0];
    await fill('resetCode',code);await fill('resetNew','1234');await fill('resetConfirm','1234');await submit('resetForm');await until("!document.querySelector('#unlockForm').hidden");await fill('unlockPin','1234');await submit('unlockForm');await until("!document.querySelector('#adminGate').open");assert.ok(admin.checkPin('1234'));
    await click('adminToggle');await until("!document.querySelector('#adminPanel').hidden");await click('cameraRead');await until("document.querySelector('#cameraControls input')!==null");
    console.log('PASS Admin UI: PIN/recovery, guided setup, protected edits, profile preview/keep/confirm, audio device scan/mixer selection/configuration and camera settings');
  }catch(error){console.error(error);if(window)console.error(await window.webContents.executeJavaScript("({guide:document.querySelector('#guideError')?.textContent,toast:document.querySelector('#toast')?.textContent,resetHelp:document.querySelector('#resetHelp')?.textContent,resetError:document.querySelector('#resetError')?.textContent})").catch(()=>null));result=1;}
  finally{window?.destroy();await service?.close();app.exit(result);}
});
