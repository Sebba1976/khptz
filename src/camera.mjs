import { createHash, randomBytes } from 'node:crypto';
/** CGI paths copied from the user's original js/index.js.
 * HTTP Digest challenge support is added because modern cameras may require it.
 */
export class CameraApi {
  constructor(settingsProvider, fetchFn = globalThis.fetch) {
    this.settingsProvider = settingsProvider;
    this.fetch = fetchFn;
  }
  settings() { return this.settingsProvider(); }
  cameraUrl(command, ...args) {
    const c = this.settings();
    let base = (c.cameraUrl || 'http://192.168.100.88').trim();
    if (!/^https?:\/\//i.test(base)) base = 'http://' + base;
    const u = new URL(base);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Camera URL must use HTTP(S)');
    u.pathname = '/cgi-bin/ptzctrl.cgi';
    u.search = '?ptzcmd&' + [command, ...args].map(encodeURIComponent).join('&');
    return u;
  }
  async request(command, ...args) {
    const url = this.cameraUrl(command, ...args);
    await this.authenticated(url);return true;
  }
  async authenticated(url) {
    const cfg = this.settings();
    const opts = { method: 'GET', signal: AbortSignal.timeout(3500), redirect: 'error' };
    let res = await this.fetch(url, opts);
    if (res.status === 401 && cfg.cameraUsername) {
      const challenge = res.headers.get('www-authenticate') || '';
      if (/digest/i.test(challenge)) {
        const values = {};
        for (const [, key, quoted, bare] of challenge.matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g)) values[key.toLowerCase()] = quoted ?? bare;
        const realm = values.realm, nonce = values.nonce;
        if (!realm || !nonce || (values.algorithm && !/^md5$/i.test(values.algorithm))) throw new Error('Unsupported HTTP Digest challenge');
        const md5 = s => createHash('md5').update(s).digest('hex');
        const cnonce = randomBytes(8).toString('hex');
        const nc = '00000001';
        const uri = url.pathname + url.search;
        const qop = values.qop?.split(',').map(v => v.trim()).find(v => v === 'auth');
        const ha1 = md5(`${cfg.cameraUsername}:${realm}:${cfg.cameraPassword}`);
        const ha2 = md5(`GET:${uri}`);
        const response = qop ? md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${nonce}:${ha2}`);
        const auth = [`username="${cfg.cameraUsername}"`, `realm="${realm}"`, `nonce="${nonce}"`, `uri="${uri}"`, `response="${response}"`];
        if (values.opaque) auth.push(`opaque="${values.opaque}"`);
        if (qop) auth.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
        res = await this.fetch(url, { ...opts, signal: AbortSignal.timeout(3500), headers: { Authorization: 'Digest ' + auth.join(', ') } });
      } else if (/basic/i.test(challenge)) {
        const encoded = Buffer.from(`${cfg.cameraUsername}:${cfg.cameraPassword}`).toString('base64');
        res = await this.fetch(url, { ...opts, signal: AbortSignal.timeout(3500), headers: { Authorization: 'Basic ' + encoded } });
      } else {
        throw new Error('Camera authentication required; supported modes: Basic, Digest MD5');
      }
    }
    if (!res.ok) throw new Error(`Camera HTTP ${res.status}`);
    return res;
  }
  async query(kind='image'){
    const query=({image:'get_image_conf',device:'get_device_conf'})[kind];if(!query)throw Error('Unsupported camera query');
    const url=this.cameraUrl('');url.pathname='/cgi-bin/param.cgi';url.search='?'+query;
    const response=await this.authenticated(url),text=await limitedCameraText(response);
    try{const parsed=JSON.parse(text);return parsed.data||parsed;}catch{}
    const values={};for(const [,key,value]of text.matchAll(/([a-zA-Z][a-zA-Z0-9_]*)\s*=\s*"?([^"\r\n;]*)/g))values[key]=value.trim();
    if(!Object.keys(values).length)throw Error('This camera does not provide the requested CGI settings');return values;
  }
  async setting(name,value){
    const rule=CAMERA_SETTINGS[name];if(!rule)throw Error('Unsupported camera setting');const number=Number(value);
    if(!Number.isInteger(number)||(rule.values?!rule.values.includes(number):number<rule.min||number>rule.max))throw Error('Camera setting value is out of range');
    const url=this.cameraUrl('');url.search='?post_image_value&'+name+'&'+number;
    const response=await this.authenticated(url),text=await limitedCameraText(response);
    if(/(?:not supported|failed|invalid|error)/i.test(text))throw Error('The camera rejected this setting. Check model compatibility.');
    return {name,value:number};
  }
  async savePreset(number){const n=Number(number);if(!Number.isInteger(n)||n<1||n>254||(n>=90&&n<=99))throw Error('Use preset 1–89 or 100–254; 90–99 are reserved');const response=await this.authenticated(this.cameraUrl('posset',n)),text=await limitedCameraText(response);if(/(?:not supported|failed|invalid|error)/i.test(text))throw Error('The camera rejected the preset save');return true;}
  preset(number) {
    const n = Number(number);
    if (!Number.isInteger(n) || n < 1 || n > 255) throw new Error('Invalid preset number');
    return this.request('poscall', n);
  }
  panTilt(direction) {
    const c = this.settings();
    const valid = new Set(['up','down','left','right','leftup','rightup','leftdown','rightdown','home','ptzstop']);
    if (!valid.has(direction)) throw new Error('Invalid PTZ direction');
    const pan = Math.max(1, Math.min(20, Number(c.panSpeed) || 8));
    const tilt = Math.max(1, Math.min(15, Number(c.tiltSpeed) || 8));
    return this.request(direction, pan, tilt);
  }
  zoom(direction) {
    if (!['zoomin','zoomout','zoomstop'].includes(direction)) throw new Error('Invalid zoom command');
    const speed = Number(this.settings().zoomSpeed ?? 5);
    return this.request(direction, Math.max(0, Math.min(7, Number.isFinite(speed) ? speed : 5)));
  }
}
export const CAMERA_SETTINGS=Object.freeze({
  luminance:{label:'Brightness / luminance',min:0,max:14},contrast:{label:'Contrast',min:0,max:14},saturation:{label:'Saturation',min:0,max:14},
  focusmode:{label:'Focus mode',values:[1,2,3],labels:['Auto','One shot','Manual']},
  wbmode:{label:'White balance',values:[0,1,2,3,5,32],labels:['Auto','Indoor','Outdoor','One push','Manual','Variable']},
  aemode:{label:'Exposure',values:[0,3,10,11],labels:['Auto','Manual','Shutter priority','Aperture priority']}
});
export async function limitedCameraText(response){
  if(!response.body?.getReader)return response.text?response.text():'';
  const reader=response.body.getReader();let size=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('Camera response is too large');chunks.push(value);}return Buffer.concat(chunks).toString('utf8');}finally{await reader.cancel().catch(()=>{});}
}
