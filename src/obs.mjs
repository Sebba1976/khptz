import { createHash, randomUUID } from 'node:crypto';
const hash = text => createHash('sha256').update(text).digest('base64');

export class ObsWebSocket {
  constructor(settingsProvider) {
    this.settingsProvider = settingsProvider; this.socket = null; this.connecting = null;
    this.pending = new Map(); this.identified = false;
  }
  async connect() {
    if (this.identified && this.socket?.readyState === WebSocket.OPEN) return;
    if (this.connecting) return this.connecting;
    const cfg = { ...this.settingsProvider() };
    const ws = new WebSocket(cfg.obsUrl);
    this.socket = ws;
    this.connecting = new Promise((resolve, reject) => {
      let identified = false;
      const timer = setTimeout(() => { reject(Error('OBS connection timed out. Open OBS and enable WebSocket.')); ws.close(); }, 6000);
      ws.onmessage = event => {
        let m; try { m = JSON.parse(event.data); } catch { return; }
        if (m.op === 0) {
          const identify = { rpcVersion: 1, eventSubscriptions: 0 };
          if (m.d.authentication) {
            const { salt, challenge } = m.d.authentication;
            identify.authentication = hash(hash((cfg.obsPassword || '') + salt) + challenge);
          }
          ws.send(JSON.stringify({ op: 1, d: identify }));
        } else if (m.op === 2) {
          identified = true;
          if (this.socket === ws) this.identified = true;
          clearTimeout(timer); resolve();
        } else if (m.op === 7) {
          const item = this.pending.get(m.d.requestId); if (!item) return;
          clearTimeout(item.timer); this.pending.delete(m.d.requestId);
          if (m.d.requestStatus?.result) item.resolve(m.d.responseData || {});
          else { const err = Error(`${m.d.requestType}: ${m.d.requestStatus?.comment || 'OBS request failed'}`); err.code = m.d.requestStatus?.code; item.reject(err); }
        }
      };
      ws.onerror = () => { if (!identified) { clearTimeout(timer); reject(Error('Cannot reach OBS. Use Prepare / launch OBS.')); } };
      ws.onclose = event => {
        clearTimeout(timer);
        if (this.socket === ws) { this.identified = false; this.socket = null; }
        for (const [id, item] of this.pending) if (item.socket === ws) {
          clearTimeout(item.timer); item.reject(Error('OBS disconnected')); this.pending.delete(id);
        }
        if (!identified) reject(Error(event.code === 4009 ? 'OBS authentication failed. Rediscover local settings or enter the password.' : 'OBS closed before authentication'));
      };
    }).finally(() => { this.connecting = null; });
    return this.connecting;
  }
  async call(requestType, requestData = {}) {
    await this.connect(); const socket = this.socket;
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(Error(`OBS timeout: ${requestType}`)); }, 15000);
      this.pending.set(requestId, { resolve, reject, timer, socket });
      try { socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } })); }
      catch (error) { clearTimeout(timer); this.pending.delete(requestId); reject(error); }
    });
  }
  close() { this.identified = false; this.socket?.close(); }
}
