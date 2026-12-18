import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:tls';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {remoteIdentity} from '../src/remote-tls.mjs';
import {AdminAuth} from '../src/admin-auth.mjs';
import {temporaryStore} from './helpers.mjs';
test('Nodemailer sends reset mail through verified TLS SMTP and rejects an untrusted server',async t=>{
  const store=temporaryStore(t),certificates=join(store.directory,'smtp-tls'),tls=remoteIdentity(certificates,[]),messages=[];
  const server=createServer({key:tls.key,cert:tls.cert},socket=>{
    socket.setEncoding('utf8');socket.write('220 localhost KH Studio SMTP fixture\r\n');let pending='',data=false,body='';
    socket.on('data',chunk=>{pending+=chunk;for(;;){const index=pending.indexOf('\r\n');if(index<0)break;const line=pending.slice(0,index);pending=pending.slice(index+2);
      if(data){if(line==='.'){messages.push(body);body='';data=false;socket.write('250 Message accepted\r\n');}else body+=line+'\n';}
      else if(/^EHLO|^HELO/.test(line))socket.write('250-localhost\r\n250 PIPELINING\r\n');
      else if(/^MAIL FROM|^RCPT TO|^RSET/.test(line))socket.write('250 OK\r\n');
      else if(line==='DATA'){data=true;socket.write('354 End with dot\r\n');}
      else if(line==='QUIT'){socket.end('221 Bye\r\n');}else socket.write('250 OK\r\n');
    }});socket.on('error',()=>{});
  });server.on('tlsClientError',()=>{});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const auth=new AdminAuth(store.directory);auth.configureRecovery({email:'recovery@example.com',from:'studio@example.com',host:'localhost',port:server.address().port,secure:true});
  const code=`import {AdminAuth} from ${JSON.stringify(pathToFileURL(join(process.cwd(),'src/admin-auth.mjs')).href)};const auth=new AdminAuth(${JSON.stringify(store.directory)});await auth.requestReset();`;
  const child=trusted=>new Promise((resolve,reject)=>{const env={...process.env};delete env.NODE_TLS_REJECT_UNAUTHORIZED;delete env.NODE_EXTRA_CA_CERTS;if(trusted)env.NODE_EXTRA_CA_CERTS=join(certificates,'ca.pem');const processChild=spawn(process.execPath,['--input-type=module','-e',code],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';processChild.stdout.on('data',d=>output+=d);processChild.stderr.on('data',d=>output+=d);processChild.on('error',reject);processChild.on('exit',status=>resolve({status,output}));});
  const valid=await child(true);assert.equal(valid.status,0,valid.output);assert.equal(messages.length,1);assert.match(messages[0],/To: recovery@example.com/);assert.match(messages[0],/\b\d{8}\b/);
  const invalid=await child(false);assert.notEqual(invalid.status,0);assert.match(invalid.output,/Email delivery failed/);assert.equal(messages.length,1);
});
