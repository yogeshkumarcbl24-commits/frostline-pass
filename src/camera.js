import * as THREE from 'three';
import { CAMERA as K, CAR } from './config.js';
import { clamp, lerp, vnoise } from './noise.js';
export class ChaseCam {
  constructor(cam, track) { this.c = cam; this.track = track; this.mode = 0; this.yaw = 0; this.yv = 0; this.y = 0; this.vy = 0; this.d = K.dist; this.sh = 0; this.p = new THREE.Vector3(); this.l = new THREE.Vector3(); this.q = {}; this.init = false; }
  update(v, pos, rot, fwd, dt, t) {
    const c = this.c, sp = v.speed, k = clamp(sp / K.fovSpeed, 0, 1); let h = Math.atan2(fwd.x, fwd.z);
    if (v.vf > 6) { const d = Math.atan2(v.vel.x, v.vel.z) - h, w = Math.atan2(Math.sin(d), Math.cos(d)); h += clamp(w, -.7, .7) * .45; }
    if (!this.init) { this.yaw = h; this.y = pos.y; this.yv = this.vy = 0; this.init = true; }
    dt = Math.min(dt, .05); for (let i = 0; i < 2; i++) { const s = dt / 2, w = K.yawFreq * 6.283, e = Math.atan2(Math.sin(h - this.yaw), Math.cos(h - this.yaw)); this.yv += (w * w * e - 2 * K.yawZeta * w * this.yv) * s; this.yaw += this.yv * s; const u = K.posFreq * 6.283; this.vy += (u * u * (pos.y - this.y) - 2 * K.posZeta * u * (this.vy - v.vel.y)) * s; this.y += this.vy * s; }
    this.y = clamp(this.y, pos.y - .8, pos.y + .8);
    this.sh = Math.max(this.sh * Math.exp(-dt * 6), Math.min(v.impact, 2)); v.impact = 0; const a = K.shake * (this.sh + k * k * .18), n = o => (vnoise(t * 19 + o, o * 3.3) - .5) * 2 * a;
    const f = lerp(K.fovMin, K.fovMax, k * k * (3 - 2 * k)); c.fov += (f - c.fov) * (1 - Math.exp(-dt * 4));
    if (this.cine) { // slow orbit behind menus and briefings
      const a = t * .11 + 2.2, wide = c.aspect > 1.1 && this.cine === 'menu'; c.fov = 44; this.p.set(pos.x + Math.sin(a) * 6.6, pos.y + 1.0, pos.z + Math.cos(a) * 6.6); const q = this.track.query(this.p.x, this.p.z, {}); this.p.y = Math.max(this.p.y, (Math.abs(q.lat) < 6 ? this.track.y[q.i] : Math.max(this.track.height(this.p.x, this.p.z), this.track.y[q.i] + this.track.bank[q.lat > 0 ? 1 : 0][q.i])) + .7);
      c.position.copy(this.p); c.up.set(0, 1, 0); const k2 = wide ? 1.9 : 0; this.l.set(pos.x - Math.cos(a) * k2, pos.y + (wide ? .25 : -.4), pos.z + Math.sin(a) * k2); c.lookAt(this.l); c.updateProjectionMatrix(); this.init = false; return; }
    if (this.mode === 0) { this.d += (K.dist - .5 * k - this.d) * (1 - Math.exp(-dt * 3)); this.p.set(pos.x - Math.sin(this.yaw) * this.d, this.y - CAR.comHeight + K.height, pos.z - Math.cos(this.yaw) * this.d); const q = this.track.query(this.p.x, this.p.z, this.q), g = Math.abs(q.lat) < 6 ? this.track.y[q.i] : Math.max(this.track.height(this.p.x, this.p.z), Math.abs(q.lat) < 11 ? this.track.y[q.i] + this.track.bank[q.lat > 0 ? 1 : 0][q.i] : -1e9); this.p.y = Math.max(this.p.y, g + .7);
      c.position.copy(this.p); this.l.set(pos.x + Math.sin(this.yaw) * 2.2, this.y - CAR.comHeight + K.look, pos.z + Math.cos(this.yaw) * 2.2); c.up.set(0, 1, 0); c.lookAt(this.l); }
    else { this.p.set(0, (this.mode === 1 ? 1.34 : .62) - CAR.comHeight, this.mode === 1 ? .55 : 2.3).applyQuaternion(rot).add(pos); c.position.copy(this.p); this.l.set(0, (this.mode === 1 ? 1.0 : .5) - CAR.comHeight, 14).applyQuaternion(rot).add(pos); c.up.set(0, 1, 0).applyQuaternion(rot); c.lookAt(this.l); }
    c.position.x += n(1); c.position.y += n(7); c.rotateZ(n(13) * .35); c.updateProjectionMatrix();
  }
}
