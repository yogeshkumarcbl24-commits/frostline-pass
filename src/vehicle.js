// Rapier rigid body + ray-cast suspension + combined-slip tyre model, stepped at SIM.hz.
import * as THREE from 'three';
import { CAR as C, TIRE as T, SURFACE as S, live } from './config.js';
import { clamp, lerp } from './noise.js';
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export const GROUND = 0x0001ffff, SOLID = 0x0002ffff, ONLY_GROUND = 0xffff0001, CARS = 0x0004ffff;

export class Vehicle {
  constructor(RAPIER, world, track) {
    this.world = world; this.track = track; this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false).setAngularDamping(.12).setAdditionalMassProperties(C.mass, { x: 0, y: 0, z: 0 }, C.inertia, { x: 0, y: 0, z: 0, w: 1 }));
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(.74, .16, 1.95, .1).setTranslation(0, .10, 0).setDensity(0).setCollisionGroups(CARS).setFriction(.12).setRestitution(.08), this.body);
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(.5, .12, .6, .1).setTranslation(0, .68, -.25).setDensity(0).setCollisionGroups(CARS).setFriction(.2), this.body);
    this.wheels = [[1,1],[-1,1],[1,0],[-1,0]].map(([sx, f]) => ({ x: sx * C.wheelX, z: f ? C.frontZ : C.rearZ, front: !!f, w: 0, spin: 0, len: C.restLength, pLen: C.restLength, prevLen: C.restLength, prevSpin: 0, N: 0, slip: 0, tan: 0, slipVel: 0, contact: false, p: V(), n: V(), q: {}, surf: { snow: 1, ice: 0, asphalt: 0, deep: 0 }, side: V(), fwd: V() }));
    this.pos = V(); this.rot = new THREE.Quaternion(); this.prevPos = V(); this.prevRot = new THREE.Quaternion(); this.vel = V(); this.ang = V();
    this.fwd = V(); this.up = V(); this.left = V(); this.input = { throttle: 0, brake: 0, steer: 0, hand: 0 };
    this.steer = 0; this.gear = 1; this.rpm = C.idle; this.shift = 0; this.speed = 0; this.vf = 0; this.beta = 0; this.impact = 0; this.crash = 0; this.lift = false; this.backfire = 0; this.t = [V(), V(), V(), V(), V()]; this.where = {};
  }
  place(s, lat = 0) {
    const p = this.track.at(s, lat), i = Math.floor(s / this.track.step) % this.track.n, a = Math.atan2(this.track.tx[i], this.track.tz[i]), q = new THREE.Quaternion().setFromAxisAngle(UP, a), b = this.body;
    p.y += C.comHeight + .05; b.setTranslation(p, true); b.setRotation(q, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.wheels) { w.w = 0; w.q = {}; } this.gear = 1; this.steer = 0; this.where = {}; this.read(); this.prevPos.copy(this.pos); this.prevRot.copy(this.rot);
  }
  read() { const b = this.body, p = b.translation(), r = b.rotation(), v = b.linvel(), a = b.angvel(); this.pos.set(p.x, p.y, p.z); this.rot.set(r.x, r.y, r.z, r.w); this.vel.set(v.x, v.y, v.z); this.ang.set(a.x, a.y, a.z);
    this.fwd.set(0, 0, 1).applyQuaternion(this.rot); this.up.set(0, 1, 0).applyQuaternion(this.rot); this.left.set(1, 0, 0).applyQuaternion(this.rot); this.speed = this.vel.length(); this.vf = this.vel.dot(this.fwd); }
  engineTorque(r) { const c = C.torque; if (r <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (r < c[i][0]) return lerp(c[i - 1][1], c[i][1], (r - c[i - 1][0]) / (c[i][0] - c[i - 1][0])); return 0; }
  controls(dt) {
    const I = this.input, v = Math.abs(this.vf), lim = lerp(C.steerMax, C.steerMin, clamp(v / C.steerFadeSpeed, 0, 1) ** .7);
    // counter-steer assist: point the front wheels part-way along the actual travel direction
    this.beta = this.vf > 4 ? Math.atan2(this.vel.dot(this.left), this.vf) : 0;
    let target = I.steer * lim + clamp(this.beta * C.counterSteer, -.42, .42) * clamp((v - 4) / 6, 0, 1); target = clamp(target, -C.steerMax, C.steerMax);
    const rate = (Math.abs(target) < Math.abs(this.steer) ? C.steerReturn : C.steerRate) * lerp(1, .55, clamp(v / 45, 0, 1)); this.steer += (target - this.steer) * (1 - Math.exp(-rate * dt));
    // brake pedal doubles as reverse at standstill
    let th = I.throttle, br = I.brake; if (this.gear > 0 && br > .1 && this.vf < 1 && th < .1) this.gear = -1; if (this.gear < 0) { if (th > .1 && this.vf > -1.5) this.gear = 1; else { const a = th; th = br; br = a; } }
    if (I.throttle < .05 && I.brake < .05 && this.speed < .8) br = Math.max(br, .5);
    // gearbox
    const ratio = (this.gear < 0 ? C.reverse : C.gears[this.gear - 1]) * C.final; let wa = 0; for (const w of this.wheels) wa += w.w * (w.front ? C.frontSplit : 1 - C.frontSplit) / 2;
    if (I.hand) wa = Math.max(Math.abs(wa), Math.abs(this.vf) / C.wheelRadius);
    const rw = Math.abs(wa) * ratio * 9.5493, tr = clamp(Math.max(rw, C.idle + th * 2300 * clamp(1 - v / 9, 0, 1)), C.idle, C.redline + 150); this.rpm += (tr - this.rpm) * (1 - Math.exp(-dt * 22));
    if (this.shift > 0) this.shift -= dt; else if (this.gear > 0) { const vr = Math.abs(this.vf) / C.wheelRadius * ratio * 9.5493; if (this.rpm > C.shiftUp && vr > C.shiftUp * .72 && this.gear < 5) { this.gear++; this.shift = C.shiftTime; if (th > .7) this.backfire = 1; } else if (this.rpm < C.shiftDown && this.gear > 1) { this.gear--; this.shift = C.shiftTime * .6; } }
    if (this.lastTh > .6 && th < .1 && this.rpm > 4600) this.backfire = 1; this.lastTh = th; this.th = th; this.br = br;
    const drive = this.shift > 0 || this.rpm > C.redline ? 0 : th * this.engineTorque(this.rpm) * ratio * C.efficiency * Math.sign(this.gear);
    return { drive, eb: th < .05 ? C.engineBrake * ratio / 4 : 0, br };
  }
  step(dt, advance = true) { // with several cars, only the last one advances the shared world
    this.prevPos.copy(this.pos); this.prevRot.copy(this.rot); this.read();
    const { drive, eb, br } = this.controls(dt), I = this.input, W = this.wheels, [o, r, vp, f, s] = this.t, b = this.body; let hits = 0;
    // suspension rays
    for (const w of W) { w.prevSpin = w.spin; w.prevLen = w.len; o.set(w.x, C.mountY, w.z).applyQuaternion(this.rot).add(this.pos); Object.assign(this.ray.origin, { x: o.x, y: o.y, z: o.z }); Object.assign(this.ray.dir, { x: -this.up.x, y: -this.up.y, z: -this.up.z });
      const h = this.world.castRayAndGetNormal(this.ray, C.restLength + C.wheelRadius, true, undefined, ONLY_GROUND, undefined, b); const last = w.contact; w.contact = !!h;
      if (h) { hits++; w.n.set(h.normal.x, h.normal.y, h.normal.z); if (w.n.y < 0) w.n.negate(); w.p.copy(o).addScaledVector(this.up, -h.timeOfImpact); const L = h.timeOfImpact - C.wheelRadius; w.raw = L; w.sv = last ? (w.pLen - L) / dt : clamp(-this.vel.dot(w.n), 0, 6); w.pLen = L; w.len = Math.max(L, C.minLength);
        const c = C.restLength - L; w.N = c * C.spring + clamp(w.sv, -4, 7) * C.damper * (w.sv < 0 ? 1.15 : .85) + Math.max(0, C.minLength - L) * C.bumpStop; if (w.sv > 1.1) this.impact = Math.max(this.impact, (w.sv - 1.1) * .4);
      } else { w.pLen = C.restLength; w.len += (C.restLength - w.len) * Math.min(1, dt * 12); w.N = 0; } }
    for (const k of [0, 2]) { const a = W[k], c = W[k + 1]; if (a.contact && c.contact) { const d = (c.pLen - a.pLen) * C.antiRoll; a.N += d; c.N -= d; } }
    const wAvgF = (W[0].w + W[1].w) / 2, wAvgR = (W[2].w + W[3].w) / 2; let drag = 0;
    for (let k = 0; k < 4; k++) { const w = W[k]; w.N = clamp(w.N, 0, 22000); const st = w.front ? this.steer : 0;
      // drive torque with limited-slip coupling left/right and front/rear
      const other = W[k ^ 1]; let tq = drive * (w.front ? C.frontSplit : 1 - C.frontSplit) / 2; if (I.hand && !w.front) tq = 0; tq *= 1 - C.tractionCut * clamp((Math.abs(w.slip) - C.tractionSlip) / .35, 0, 1);
      tq += clamp((other.w - w.w) * C.diffLock, -500, 500); if (!I.hand) tq += clamp(((w.front ? wAvgR : wAvgF) - w.w) * C.centreLock, -400, 400);
      let bt = br * C.brakeTorque * (w.front ? C.brakeFront : 1 - C.brakeFront) * (w.slip < -C.absSlip && this.vf > 3 ? C.absRelease : 1) + eb; if (I.hand && !w.front) bt += C.handbrakeTorque;
      if (w.contact) {
        const q = this.track.query(w.p.x, w.p.z, w.q), sf = this.track.surface(q.s, q.lat, w.surf), mix = p => sf.snow * S.snow[p] + sf.ice * S.ice[p] + sf.asphalt * S.asphalt[p] + sf.deep * S.deep[p];
        const mu = mix('mu') * lerp(live.grip, 1, sf.asphalt * .7) * (w.front ? 1 : T.rearBias) * clamp(1.08 - w.N / 60000, .8, 1.08); w.loose = mix('loose');
        f.copy(this.fwd).applyAxisAngle(this.up, st); f.addScaledVector(w.n, -f.dot(w.n)).normalize(); s.crossVectors(w.n, f).normalize(); w.fwd.copy(f); w.side.copy(s);
        r.copy(w.p).sub(this.pos); vp.crossVectors(this.ang, r).add(this.vel); const vx = vp.dot(f), vy = vp.dot(s), den = Math.max(Math.abs(vx), T.speedFloor);
        const force = om => { const sr = (om * C.wheelRadius - vx) / den, ta = vy / den, a = sr / T.peakSlip, c = ta / T.peakTan, rho = Math.hypot(a, c); const F = mu * w.N * Math.sin(T.C * Math.atan(T.B * rho)), g = rho > 1e-5 ? F / rho : mu * w.N * T.B * T.C; return [g / (T.peakSlip * den), g * c, sr, ta]; };
        let [kx, fy, sr, ta] = force(w.w); const R = C.wheelRadius, Iw = C.wheelInertia;
        // implicit wheel spin: stable even with very stiff tyres
        let nw = (w.w + dt / Iw * (tq + R * kx * vx)) / (1 + dt / Iw * R * R * kx); const bd = bt * dt / (Iw + dt * R * R * kx); nw = Math.abs(nw) <= bd ? 0 : nw - Math.sign(nw) * bd;
        let fx = kx * (nw * R - vx); const m = mu * w.N, tot = Math.hypot(fx, fy); if (tot > m) { fx *= m / tot; fy *= m / tot; } w.w = nw;
        w.slip = clamp((nw * R - vx) / den, -3, 3); w.tan = ta; w.slipVel = Math.hypot(nw * R - vx, vy); w.vx = vx;
        const rr = clamp(vx * 4, -1, 1) * w.N * mix('drag'); fx -= rr;
        r.copy(w.n).multiplyScalar(w.N * dt); b.applyImpulseAtPoint(r, w.p, true);
        r.copy(f).multiplyScalar(fx * dt).addScaledVector(s, -fy * dt); vp.copy(w.p).addScaledVector(this.up, .12); b.applyImpulseAtPoint(r, vp, true);
      } else { w.w += tq / C.wheelInertia * dt; const bd = bt / C.wheelInertia * dt; w.w = Math.abs(w.w) < bd ? 0 : w.w - Math.sign(w.w) * bd; w.w *= 1 - .3 * dt; w.slip = 0; w.slipVel = 0; w.loose = 0; }
      w.w = clamp(w.w, -260, 260); w.spin += w.w * dt; }
    // aero and stability
    r.copy(this.vel).multiplyScalar(-C.drag * this.speed * dt); b.applyImpulse(r, true); if (hits) { r.copy(this.up).multiplyScalar(-C.downforce * this.speed * this.speed * dt); b.applyImpulse(r, true); }
    const yaw = this.ang.dot(this.up); r.copy(this.up).multiplyScalar(-yaw * C.yawDamp * dt * (I.hand ? .65 : 1) * (hits ? 1 : .3)); b.applyTorqueImpulse(r, true);
    if (hits < 2) { r.crossVectors(this.up, UP).multiplyScalar(2600 * dt).addScaledVector(this.ang, -260 * dt); b.applyTorqueImpulse(r, true); }
    if (!advance) { this.track.query(this.pos.x, this.pos.z, this.where); return; }
    const before = this.speed; this.world.step(); this.read(); if (before - this.speed > .25) this.crash += before - this.speed; if (before - this.speed > .5) this.impact = Math.max(this.impact, (before - this.speed) * .5);
    this.track.query(this.pos.x, this.pos.z, this.where);
  }
  get slipRatio() { let m = 0; for (const w of this.wheels) if (Math.abs(w.slip) > Math.abs(m)) m = w.slip; return m; }
}

// Demo driver: pure pursuit with curvature-limited speed.
export function autopilot(v, tr, pace = 1, lane = 0) {
  const s = v.where.s ?? 0, look = 7 + v.speed * .55, p = tr.at(s + look, lane), dx = p.x - v.pos.x, dz = p.z - v.pos.z, a = Math.atan2(dx * v.left.x + dz * v.left.z, dx * v.fwd.x + dz * v.fwd.z);
  let vt = 40 * pace; for (let d = 0; d < 110; d += 4) { const k = Math.abs(tr.k[Math.floor((s + d) / tr.step) % tr.n]) + 1e-4, c = pace * Math.sqrt(3.6 * live.grip / k); vt = Math.min(vt, Math.sqrt(c * c + 2 * 2.4 * live.grip * Math.max(0, d - 6))); }
  const e = vt - v.vf; return { steer: clamp(a * 2.6, -1, 1), throttle: clamp(e * .4, 0, 1), brake: v.vf > 4 ? clamp(-e * .3 - .1, 0, 1) : 0, hand: 0 };
}
