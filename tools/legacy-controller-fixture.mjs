// Test-only legacy backend: compatible protocol, deliberately no backgroundStartup flag.
import {createServer} from 'node:http';
const port=Number(process.env.KH_STUDIO_PORT);
createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url==='/api/state'?{app:'KH Studio',version:'0.1.7',serviceProtocol:2,capabilities:{remotePin:1},token:'fixture',busy:false}:{ok:true}));}).listen(port,'127.0.0.1');
