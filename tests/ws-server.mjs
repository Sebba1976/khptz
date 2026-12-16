// Minimal test-only RFC6455 endpoint, exercising the production native WebSocket client.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
export async function socketServer(onConnection) {
  const server=createServer(),sockets=new Set();
  function frame(value,op=1) {
    const data=Buffer.from(typeof value==='string'?value:JSON.stringify(value));
    const header=Buffer.alloc(data.length<126?2:4);header[0]=0x80|op;
    if(data.length<126)header[1]=data.length;else{header[1]=126;header.writeUInt16BE(data.length,2);}
    return Buffer.concat([header,data]);
  }
  server.on('upgrade',(req,socket)=>{
    const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.add(socket);let buffer=Buffer.alloc(0),handler=()=>{};
    const peer={send:value=>socket.write(frame(value)),onMessage:fn=>handler=fn,close:()=>socket.destroy()};
    socket.on('data',data=>{
      buffer=Buffer.concat([buffer,data]);
      while(buffer.length>=2) {
        const op=buffer[0]&15,masked=Boolean(buffer[1]&128);let size=buffer[1]&127,offset=2;
        if(size===126){if(buffer.length<4)return;size=buffer.readUInt16BE(2);offset=4;}
        else if(size===127){if(buffer.length<10)return;size=Number(buffer.readBigUInt64BE(2));offset=10;}
        if(buffer.length<offset+(masked?4:0)+size)return;
        const mask=masked?buffer.subarray(offset,offset+4):null;if(masked)offset+=4;
        const payload=Buffer.from(buffer.subarray(offset,offset+size));buffer=buffer.subarray(offset+size);
        if(masked)for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4];
        if(op===8){socket.end(frame('',8));return;}if(op===9){socket.write(frame(payload.toString(),10));continue;}
        if(op===1)handler(JSON.parse(payload.toString()));
      }
    });
    socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));onConnection(peer);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {port:server.address().port,close:async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));}};
}
export async function until(predicate,timeout=5000) {
  const deadline=Date.now()+timeout;while(Date.now()<deadline){if(await predicate())return;await new Promise(r=>setTimeout(r,20));}throw Error('Timed out waiting for integration event');
}
