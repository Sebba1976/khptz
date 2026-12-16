import { createSocket } from 'node:dgram';
import { hostname } from 'node:os';
import { isLanAddress } from './remote-tls.mjs';

export const DISCOVERY_PORT=19104;
// Discovery contains no credentials. Replies go back to the querying phone,
// which pins this certificate before sending the PIN over HTTPS.
export class RemoteDiscovery {
  constructor({describe,port=DISCOVERY_PORT,notify=()=>{}}){Object.assign(this,{describe,port,notify});this.replies=new Map();}
  async start(){
    if(this.socket)return;
    const socket=createSocket('udp4');this.socket=socket;
    socket.on('message',(bytes,peer)=>{
      if(bytes.length>512||!isLanAddress(peer.address))return;
      let query;try{query=JSON.parse(bytes.toString());}catch{return;}
      if(query.service!=='kh-studio'||query.version!==1||!/^[-a-zA-Z0-9]{16,64}$/.test(query.nonce||''))return;
      const now=Date.now();for(const [ip,at]of this.replies)if(now-at>1000)this.replies.delete(ip);
      if(this.replies.has(peer.address)||this.replies.size>=50)return;this.replies.set(peer.address,now);
      const info=this.describe();
      const response=Buffer.from(JSON.stringify({service:'kh-studio',version:1,nonce:query.nonce,name:`KH Studio — ${hostname()}`,port:info.port,fingerprint:info.fingerprint,pinConfigured:info.pinConfigured}));
      socket.send(response,peer.port,peer.address,error=>{if(error)this.notify('Remote discovery: '+error.message);});
    });
    try{
      await new Promise((resolve,reject)=>{socket.once('error',reject);socket.bind(this.port,'0.0.0.0',()=>{socket.removeListener('error',reject);resolve();});});
      socket.on('error',error=>this.notify('Remote discovery: '+error.message));this.port=socket.address().port;
    }catch(error){await this.close();throw error;}
  }
  async close(){const socket=this.socket;this.socket=null;if(socket)await new Promise(resolve=>{try{socket.close(resolve);}catch{resolve();}});this.replies.clear();}
}
