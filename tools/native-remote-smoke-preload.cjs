const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('KHNative',{
  discover:id=>ipcRenderer.send('kh-native-smoke','discover',id),
  configure:text=>ipcRenderer.send('kh-native-smoke','configure',text),
  request:(...args)=>ipcRenderer.send('kh-native-smoke','request',...args),
  rememberToken:()=>{},launchLink:()=>'',scan:()=>{}
});
