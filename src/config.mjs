import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { EventEmitter } from 'node:events';
import { settingsDirectory } from './machine-settings.mjs';
import {buttonKey,buttonIcons} from './button-layout.mjs';

export const NAMES = Object.freeze({
  collection: 'KH Studio v1', camera: 'KH Studio - Camera', share: 'KH Studio - Share',
  black: 'KH Studio - Black', freeze: 'KH Studio - Hold',
  usb: 'KH Studio - USB Camera', display: 'KH Studio - Display', still: 'KH Studio - Still', microphone:'KH Studio - Microphone'
});
export const DEFAULTS = Object.freeze({
  obsUrl: 'ws://127.0.0.1:4455', obsPassword: '', cameraUrl: 'http://192.168.100.88',
  cameraUsername: '', cameraPassword: '', panSpeed: 8, tiltSpeed: 8, zoomSpeed: 5,
  transitionMode: 'freeze', presetHoldMs: 3000, fadeBlackMs: 250,
  fadeReturnMs: 400, shareFadeMs: 250, usbDevice: '', displayId: '',
  autoVirtualCam: true, setupComplete: false, pendingObsRestore: false,
  remoteEnabled: false, remotePort: 19102, remoteFps: 2, remoteWidth: 640,
  deckAutoInstall:true,deckApprovedSchema:0,
  audioEnabled:false,audioMicrophoneId:'',audioCableId:'',audioManagedInputs:[]
});
const modes = new Set(['noop', 'preset', 'ptz', 'zoom', 'home', 'share', 'black', 'camera', 'layout', 'stop', 'startvirtual']);
const directions = new Set(['up', 'down', 'left', 'right', 'leftup', 'rightup', 'leftdown', 'rightdown', 'zoomin', 'zoomout']);
export function validateKey(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid button');
  const out = {};
  if (!modes.has(value.mode)) throw Error('Choose a valid button action');
  out.mode = value.mode;
  out.title = String(value.title ?? '').slice(0, 40);
  if(value.icon!==undefined){if(typeof value.icon!=='string'||!buttonIcons.has(value.icon))throw Error('Invalid button icon');out.icon=value.icon;}
  if (value.direction !== undefined) {
    if (!directions.has(value.direction)) throw Error('Invalid movement direction');
    out.direction = value.direction;
  }
  if (value.preset !== undefined) {
    if (!Number.isInteger(Number(value.preset)) || Number(value.preset) < 1 || Number(value.preset) > 255) throw Error('Preset must be 1–255');
    out.preset = Number(value.preset);
  }
  if (value.holdMs !== undefined && value.holdMs !== '') {
    const n = Number(value.holdMs);
    if (!Number.isFinite(n) || n < 250 || n > 60000) throw Error('Preset wait must be 250–60000 ms');
    out.holdMs = n;
  }
  if (value.transitionMode) {
    if (!['freeze', 'black'].includes(value.transitionMode)) throw Error('Invalid transition mode');
    out.transitionMode = value.transitionMode;
  }
  if (value.customIcon) {
    if (typeof value.customIcon !== 'string' || value.customIcon.length > 350000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value.customIcon)) throw Error('Use a PNG image under 250 KB');
    out.customIcon = value.customIcon;
  }
  return out;
}
export function validateConfig(patch) {
  const out = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULTS)) continue;
    if(key==='audioManagedInputs'){if(!Array.isArray(value)||value.length>100||value.some(name=>typeof name!=='string'||!name||name.length>256))throw Error('Invalid managed audio inputs');out[key]=[...new Set(value)];continue;}
    if (['setupComplete', 'autoVirtualCam', 'remoteEnabled', 'pendingObsRestore','deckAutoInstall','audioEnabled'].includes(key)) { out[key] = Boolean(value); continue; }
    if(key==='deckApprovedSchema'){if(![0,3].includes(value))throw Error('Invalid Stream Deck profile approval');out[key]=value;continue;}
    if (typeof DEFAULTS[key] === 'number') {
      const n = Number(value);
      const limits = { panSpeed: [1,20], tiltSpeed: [1,15], zoomSpeed: [0,7], presetHoldMs: [250,60000], remotePort:[1024,65534], remoteFps:[0.5,5], remoteWidth:[320,1280] }[key] || [50,10000];
      if (!Number.isFinite(n) || n < limits[0] || n > limits[1]) throw Error(`${key} must be ${limits[0]}–${limits[1]}`);
      out[key] = n;
    } else out[key] = String(value).slice(0, 2048);
  }
  if (out.remotePort !== undefined && (!Number.isInteger(out.remotePort) || out.remotePort === 19101 || out.remotePort === 19100)) throw Error('Choose an unused integer remote port (default 19102)');
  if (out.obsUrl) {
    const url = new URL(out.obsUrl);
    if (!['ws:', 'wss:'].includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw Error('OBS must run on this PC (localhost WebSocket)');
  }
  if (out.cameraUrl) {
    const url = new URL(/^https?:\/\//i.test(out.cameraUrl) ? out.cameraUrl : `http://${out.cameraUrl}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error('Enter an HTTP camera address; use the separate password fields');
    out.cameraUrl = url.origin;
  }
  if (out.transitionMode && !['freeze','black'].includes(out.transitionMode)) throw Error('Invalid transition mode');
  return out;
}
export class ConfigStore extends EventEmitter {
  constructor(directory = settingsDirectory()) {
    super(); this.directory = directory; mkdirSync(directory, { recursive: true });
    this.file = join(directory, 'settings.json');
    this.data = { version: 2, config: { ...DEFAULTS }, buttons: {} };
    if (existsSync(this.file)) {
      const saved = JSON.parse(readFileSync(this.file, 'utf8'));
      this.data.config = { ...DEFAULTS, ...validateConfig(saved.config || {}) };
      // v1 shipped with automatic Virtual Camera disabled, including saved installs.
      if((saved.version||1)<2)this.data.config.autoVirtualCam=true;
      for (const [key, value] of Object.entries(saved.buttons || {})) {
        if (/^[AB]:[0-4],[0-2]$/.test(key)) this.data.buttons[key] = validateKey(value);
      }
      if((saved.version||1)<2)this.save();
    }
  }
  get config() { return this.data.config; }
  save() {
    writeFileSync(this.file + '.tmp', JSON.stringify(this.data, null, 2), { mode: 0o600 });
    renameSync(this.file + '.tmp', this.file); this.emit('change');
  }
  update(patch) { Object.assign(this.config, validateConfig(patch)); this.save(); }
  button(page, slot, value) {
    const key = `${page}:${slot}`;
    if (!/^[AB]:[0-4],[0-2]$/.test(key)) throw Error('Invalid button slot');
    if (value === null) delete this.data.buttons[key]; else this.data.buttons[key] = validateKey(value);
    this.save();
  }
  swapButtons(page,from,to){
    if(!['A','B'].includes(page)||![from,to].every(slot=>/^[0-4],[0-2]$/.test(slot||'')))throw Error('Invalid button position');
    if(from===to)return;
    const first=validateKey(buttonKey(page,from,this.data.buttons)),second=validateKey(buttonKey(page,to,this.data.buttons));
    this.data.buttons[`${page}:${from}`]=second;this.data.buttons[`${page}:${to}`]=first;this.save();
  }
  publicData() {
    const { obsPassword, cameraPassword, ...config } = this.config;
    return { config, buttons: this.data.buttons, hasObsPassword: Boolean(obsPassword), hasCameraPassword: Boolean(cameraPassword) };
  }
}
