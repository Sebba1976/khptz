import test from 'node:test';
import assert from 'node:assert/strict';
import {CameraApi,limitedCameraText} from '../src/camera.mjs';
import {scanTargets,parseProbeReply,scanCameras} from '../src/camera-discovery.mjs';
test('Admin camera controls use documented CGI commands and reject unsupported values before sending',async()=>{
  const requests=[],camera=new CameraApi(()=>({cameraUrl:'http://192.168.1.88'}),async url=>{requests.push(String(url));return new Response('OK');});
  await camera.setting('contrast',6);assert.match(requests[0],/ptzctrl.cgi\?post_image_value&contrast&6$/);await camera.savePreset(2);assert.match(requests[1],/ptzcmd&posset&2$/);
  for(const [name,value]of [['contrast',15],['focusmode',0],['wbmode',4],['aemode',13],['unknown',1]])await assert.rejects(()=>camera.setting(name,value));
  for(const value of [0,90,99,255,1.5])await assert.rejects(()=>camera.savePreset(value));assert.equal(requests.length,2);
});
test('camera queries parse JSON and key/value settings and detect model rejection',async()=>{
  let body='contrast="7"\nluminance="6"';const camera=new CameraApi(()=>({cameraUrl:'http://192.168.1.88'}),async()=>new Response(body));
  assert.deepEqual(await camera.query('image'),{contrast:'7',luminance:'6'});body='{"data":{"devname":"PTZ"}}';assert.deepEqual(await camera.query('device'),{devname:'PTZ'});
  body='unsupported HTML';await assert.rejects(()=>camera.query('image'),/does not provide/);body='error: invalid command';await assert.rejects(()=>camera.setting('contrast',1),/rejected/);
  await assert.rejects(()=>limitedCameraText(new Response('x'.repeat(65537))),/too large/);
});
test('network discovery confines probes to local subnet and never sends movement commands',async()=>{
  const network={name:'Ethernet',address:'192.168.2.130',netmask:'255.255.255.128'},targets=scanTargets(network);assert.equal(targets.length,125);assert.ok(!targets.includes('192.168.2.128'));assert.ok(!targets.includes('192.168.2.255'));assert.ok(!targets.includes(network.address));assert.deepEqual(scanTargets({address:'8.8.8.8',netmask:'255.255.255.0'}),[]);
  const xml='<d:Types>dn:NetworkVideoTransmitter</d:Types><d:Scopes>onvif://www.onvif.org/name/PTZ%20Optics</d:Scopes><d:XAddrs>http://192.168.2.140/onvif/device_service http://evil.example/</d:XAddrs>';
  assert.equal(parseProbeReply(xml,'192.168.2.140')[0].name,'PTZ Optics');assert.equal(parseProbeReply(xml,'8.8.8.8').length,0);
  const requests=[];const result=await scanCameras({networks:[network],probe:async()=>parseProbeReply(xml,'192.168.2.140'),fetchFn:async(url,options)=>{requests.push(url);assert.equal(options.redirect,'error');return new Response(url.includes('192.168.2.141/')?'devname="CGI Camera"':'not a camera');}});
  assert.equal(result.cameras.length,2);assert.ok(requests.every(url=>url.endsWith('/cgi-bin/param.cgi?get_device_conf')));assert.equal(result.scanned,125);
});
