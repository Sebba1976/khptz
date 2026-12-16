import { createServer as httpsServer } from 'node:https';
import { createServer as httpServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';
import { remoteIdentity, lanAddresses, isLanAddress } from './remote-tls.mjs';
import { RemoteAuth } from './remote-auth.mjs';
import { NAMES } from './config.mjs';
import { RemoteDiscovery, DISCOVERY_PORT } from './remote-discovery.mjs';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png'};
export class RemoteServer {
  constructor({store,obs,getState,action,setPage,stopOwner,stopAll,cameraOnly,notify=()=>{},addresses=lanAddresses,identity=remoteIdentity,leaseMs=1500,discoveryPort=DISCOVERY_PORT}) {
    Object.assign(this,{store,obs,getState,action,setPage,stopOwner,stopAll,cameraOnly,notify,addresses,identity,leaseMs});
    this.auth=new RemoteAuth(store.directory);this.leases=new Map();this.released=new Map();this.frames=new Map();this.queues=new Map();this.server=null;
    this.discovery=new RemoteDiscovery({port:discoveryPort,describe:()=>this.info(),notify});this.discoveryError='';
  }
  info(){return {enabled:Boolean(this.server),pinConfigured:Boolean(this.auth.pin),discoveryAvailable:Boolean(this.discovery.socket),discoveryError:this.discoveryError,port:this.port||this.store.config.remotePort,urls:(this.ips||this.addresses()).map(ip=>`https://${ip}:${this.port||this.store.config.remotePort}/remote/`),certificateUrl:this.ips?.[0]?`http://${this.ips[0]}:${this.port+1}/kh-studio-ca.cer`:null,fingerprint:this.tls?.fingerprint,caFingerprint:this.tls?.caFingerprint,devices:this.auth.list(),fps:this.store.config.remoteFps,width:this.store.config.remoteWidth};}
  pairing() {
    if(!this.server)throw Error('Enable remote control first');
    const pair=this.auth.createPairing();return {...pair,links:(this.ips.length?this.ips:['127.0.0.1']).map(ip=>{
      const data={address:`https://${ip}:${this.port}`,code:pair.code,fingerprint:this.tls.fingerprint};
      const url=`${data.address}/remote/#connect=${Buffer.from(JSON.stringify(data)).toString('base64url')}`;
      const qr=qrcode(0,'M');qr.addData(url);qr.make();return {url,qr:qr.createDataURL(5,4)};
    })};
  }
  async body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>16000)throw Error('Request too large');}return text?JSON.parse(text):{};}
  json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
  async release(deviceId){for(const [id,lease]of this.leases)if(lease.deviceId===deviceId){this.leases.delete(id);this.released.set(id,Date.now());await this.stopOwner(lease.owner);}}
  async revoke(id){await this.release(id);this.auth.revoke(id);}
  async expire(){const now=Date.now();for(const [id,lease]of this.leases)if(lease.until<now){this.leases.delete(id);this.released.set(id,now);await this.stopOwner(lease.owner).catch(e=>this.notify(e.message));}for(const[id,time]of this.released)if(now-time>30000)this.released.delete(id);}
  async control(device,data) {
    if(!/^[0-4],[0-2]$/.test(data.slot||'')||!['down','up'].includes(data.event)||!/^[a-zA-Z0-9-]{1,80}$/.test(data.pressId||''))throw Error('Invalid key event');
    const id=`${device.id}:${data.pressId}`,deck=`remote-${device.id}`,owner=`${deck}:${data.pressId}`;
    if(data.event==='up'){this.released.set(id,Date.now());this.leases.delete(id);await this.stopOwner(owner);return;}
    if(this.released.has(id)||this.leases.has(id))return;
    const state=await this.getState(deck),key=state.keys[data.slot];
    if(['ptz','zoom'].includes(key.mode))this.leases.set(id,{deviceId:device.id,owner,until:Date.now()+this.leaseMs});
    try{await this.action({device:deck,slot:data.slot,event:'down',owner:data.pressId});}
    catch(error){this.leases.delete(id);throw error;}
  }
  async frame(source) {
    const key=source==='program'?'program':'camera',interval=1000/this.store.config.remoteFps,previous=this.frames.get(key);
    if(previous?.promise)return previous.promise;
    if(previous?.bytes&&Date.now()-previous.at<interval)return previous.bytes;
    const item={...previous};this.frames.set(key,item);
    item.promise=(async()=>{
      const state=await this.getState('remote-preview');
      if(!state.obs.connected||state.obs.collection!==NAMES.collection)throw Error('Camera preview unavailable — connect OBS and select KH Studio v1');
      const sourceName=key==='camera'?NAMES.camera:state.obs.scene;
      const result=await this.obs.call('GetSourceScreenshot',{sourceName,imageFormat:'jpg',imageWidth:this.store.config.remoteWidth,imageCompressionQuality:55});
      if(!/^data:image\/(?:jpeg|jpg);base64,/.test(result.imageData||''))throw Error('OBS did not return a preview frame');
      item.bytes=Buffer.from(result.imageData.split(',')[1],'base64');item.at=Date.now();return item.bytes;
    })().finally(()=>{item.promise=null;});return item.promise;
  }
  async handle(req,res) {
    if(!isLanAddress(req.socket.remoteAddress))return this.json(res,403,{error:'Local-network clients only'});
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; script-src 'self'; style-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'");
    const hosts=[...this.ips,'127.0.0.1','localhost'].map(ip=>`${ip}:${this.port}`);
    if(!hosts.includes(req.headers.host)||(req.headers.origin&&req.headers.origin!==`https://${req.headers.host}`))return this.json(res,403,{error:'Use the pairing address shown on the PC'});
    const url=new URL(req.url,`https://${req.headers.host}`);
    try {
      if(url.pathname.startsWith('/remote/api/')) {
        if(url.pathname==='/remote/api/pair'&&req.method==='POST'){const data=await this.body(req);return this.json(res,200,data.pin!==undefined?this.auth.pairPin(data.pin,data.name,req.socket.remoteAddress):this.auth.pair(data.code,data.name,req.socket.remoteAddress));}
        const device=this.auth.authenticate(req.headers.authorization);if(!device)return this.json(res,401,{error:'Pair this device with the PC first'});
        const deck=`remote-${device.id}`;
        if(req.method==='GET'&&url.pathname==='/remote/api/state') {
          const s=await this.getState(deck);return this.json(res,200,{app:s.app,version:s.version,page:s.page,keys:s.keys,obs:s.obs,status:s.status,busy:s.busy,preview:{fps:this.store.config.remoteFps,width:this.store.config.remoteWidth}});
        }
        if(req.method==='GET'&&url.pathname==='/remote/api/frame') {const bytes=await this.frame(url.searchParams.get('source'));res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-KH-Frame-Time':String(Date.now())});return res.end(bytes);}
        if(req.method!=='POST')return this.json(res,405,{error:'Method not allowed'});
        const data=await this.body(req);
        switch(url.pathname) {
          case '/remote/api/action':await this.control(device,data);break;
          case '/remote/api/page':if(!['A','B'].includes(data.page))throw Error('Invalid page');await this.release(device.id);await this.setPage(deck,data.page);break;
          case '/remote/api/heartbeat':for(const press of (Array.isArray(data.presses)?data.presses:[]).slice(0,10)){const lease=this.leases.get(`${device.id}:${press}`);if(lease)lease.until=Date.now()+this.leaseMs;}break;
          case '/remote/api/release':await this.release(device.id);break;
          case '/remote/api/stop':await this.stopAll();break;
          case '/remote/api/camera':await this.cameraOnly();break;
          default:return this.json(res,404,{error:'Remote operation not available'});
        }
        return this.json(res,200,{ok:true});
      }
      if(req.method!=='GET')return this.json(res,405,{error:'Method not allowed'});
      let file;
      if(url.pathname==='/remote/'||url.pathname==='/remote')file=join(root,'remote/index.html');
      else if(/^\/remote\/(remote\.js|remote\.css|sw\.js|manifest\.webmanifest)$/.test(url.pathname))file=join(root,'remote',url.pathname.split('/').at(-1));
      else if(/^\/remote\/icons\/[a-z0-9@-]+\.png$/.test(url.pathname))file=join(root,'icons',url.pathname.split('/').at(-1));
      if(!file)return this.json(res,404,{error:'Not found'});
      res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(readFileSync(file));
    }catch(error){this.json(res,400,{error:error.message});}
  }
  async start() {
    if(this.server)return this.info();
    this.ips=this.addresses();this.port=this.store.config.remotePort;this.tls=this.identity(join(this.store.directory,'remote-tls'),this.ips);
    this.server=httpsServer({key:this.tls.key,cert:this.tls.cert,minVersion:'TLSv1.2'},(req,res)=>this.handle(req,res));
    this.bootstrap=httpServer((req,res)=>{
      if(req.url==='/kh-studio-ca.cer'){res.writeHead(200,{'Content-Type':'application/x-x509-ca-cert','Content-Disposition':'attachment; filename="KH-Studio-Local-CA.cer"','Cache-Control':'no-store'});return res.end(this.tls.caDer);}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>KH Studio browser setup</title><h1>KH Studio Remote</h1><p>The Android APK uses the pairing QR directly. To install the browser PWA, first download this PC’s local CA certificate, install it as a trusted CA on your device, then scan the pairing QR from KH Studio.</p><p>Android: Settings → Security → Encryption & credentials → Install a certificate → CA certificate. Menu names vary.</p><p><a href="/kh-studio-ca.cer">Download this PC’s CA certificate</a></p><p>Compare its SHA-256 fingerprint with the one displayed on your PC:</p><code>'+this.tls.caFingerprint+'</code>');
    });
    try {
      await new Promise((resolve,reject)=>{this.server.once('error',reject);this.server.listen(this.port,'0.0.0.0',resolve);});
      await new Promise((resolve,reject)=>{this.bootstrap.once('error',reject);this.bootstrap.listen(this.port+1,'0.0.0.0',resolve);});
      this.discoveryError='';await this.discovery.start().catch(error=>{this.discoveryError=error.message;this.notify('PC discovery unavailable: '+error.message);});
      this.watchdog=setInterval(()=>this.expire().catch(e=>this.notify(e.message)),200);return this.info();
    }catch(error){await this.close();throw error;}
  }
  async close(){clearInterval(this.watchdog);await this.discovery.close();for(const device of this.auth.devices)await this.release(device.id).catch(()=>{});for(const server of [this.server,this.bootstrap])if(server){server.closeAllConnections();await new Promise(resolve=>server.close(()=>resolve()));}this.server=null;this.bootstrap=null;this.auth.pairing=null;this.frames.clear();}
}
