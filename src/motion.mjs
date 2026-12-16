// Each axis has one owner; stale releases cannot stop a newer key's movement.
export class MotionController {
  constructor(camera, { timeout = 10000, notify = () => {} } = {}) {
    this.camera = camera; this.timeout = timeout; this.notify = notify;
    this.active = new Map(); this.chains = new Map();
  }
  serial(axis, operation) {
    const result = (this.chains.get(axis) || Promise.resolve()).catch(() => {}).then(operation);
    this.chains.set(axis, result); return result;
  }
  async start(owner, axis, direction) {
    if (!['ptz','zoom'].includes(axis)) throw Error('Invalid motion axis');
    const record = { owner, timer: null };
    const old = this.active.get(axis); if (old) clearTimeout(old.timer);
    this.active.set(axis, record);
    record.timer = setTimeout(() => this.stop(owner).catch(e => this.notify(e.message)), this.timeout);
    return this.serial(axis, async () => {
      if (this.active.get(axis) !== record) return;
      try {
        if (old) await this.sendStop(axis);
        return await (axis === 'ptz' ? this.camera.panTilt(direction) : this.camera.zoom(direction));
      } catch (error) {
        // A timed-out HTTP response may still have started the motor.
        await this.sendStop(axis).catch(stopError => this.notify(stopError.message));
        if (this.active.get(axis) === record) { clearTimeout(record.timer); this.active.delete(axis); }
        throw error;
      }
    });
  }
  async sendStop(axis) {
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await (axis === 'ptz' ? this.camera.panTilt('ptzstop') : this.camera.zoom('zoomstop')); }
      catch (failure) { error = failure; if (attempt < 2) await new Promise(resolve => setTimeout(resolve,150)); }
    }
    throw error;
  }
  async stop(owner) {
    const operations = [];
    for (const [axis, record] of this.active) if (record.owner === owner || owner === '*') {
      clearTimeout(record.timer); this.active.delete(axis);
      operations.push(this.serial(axis, () => this.sendStop(axis)));
    }
    const results = await Promise.allSettled(operations);
    const failed = results.find(x => x.status === 'rejected'); if (failed) throw failed.reason;
  }
  async stopAll() {
    await this.stop('*');
    const results = await Promise.allSettled(['ptz','zoom'].map(axis => this.serial(axis, () => this.sendStop(axis))));
    const failed = results.find(x => x.status === 'rejected'); if (failed) throw failed.reason;
  }
}
