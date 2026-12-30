// Pooled GPU particles, snowfall volume, tyre tracks, contact shadow.
import * as THREE from 'three';
import { FX, live, CAR } from './config.js';
import { rng, clamp } from './noise.js';

export class Spray { // ring buffer: the CPU only writes at birth, the vertex shader integrates motion
  constructor(scene) {
    const n = this.n = FX.sprayMax, g = this.g = new THREE.BufferGeometry(); this.head = 0; this.lo = n; this.hi = 0;
    this.a = { position: 3, vel: 3, t: 4, col: 4 }; for (const k in this.a) { const at = new THREE.BufferAttribute(new Float32Array(n * this.a[k]), this.a[k]); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); this.a[k] = at; } this.a.t.array.fill(-99);
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: { value: 0 }, uH: { value: 800 }, uL: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec3 vel; attribute vec4 t; attribute vec4 col; uniform float uT,uH; varying vec4 vC; varying float vS;
      void main(){ float a=uT-t.x, l=t.y; if(a<0.||a>l){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;} float k=a/l, dr=t.w; vec3 p=position+vel*(1.-exp(-dr*a))/dr; p.y-=(dr<2.?4.2:.25)*a*a; p+=vec3(.9,.05,.35)*a*a*.5*min(dr,2.);
       vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(260.,t.z*(dr<2.?1.+k:1.+4.*sqrt(k))*uH/max(-m.z,.3)); vC=col; vC.a*=(1.-k)*(1.-k)*smoothstep(0.,.06,k+.02)*smoothstep(.4,1.8,-m.z); vS=fract(t.x*91.7+position.x*7.3); }`,
      fragmentShader: `varying vec4 vC; varying float vS; uniform vec3 uL; void main(){ vec2 q=gl_PointCoord-.5; float an=vS*6.28; vec2 r=mat2(cos(an),-sin(an),sin(an),cos(an))*q; float d=length(q)*2.; float n=.5+.5*sin(r.x*17.+sin(r.y*13.)*2.); float a=smoothstep(1.,.1,d)*(.65+.35*n); a*=vC.a; float add=step(1.5,vC.r); vec3 c=vC.rgb*mix(uL*(.88+.24*(.5-q.y)),vec3(1.),add); gl_FragColor=vec4(c*a,a*(1.-add)); }` });
    const p = new THREE.Points(g, this.m); p.frustumCulled = false; p.renderOrder = 5; scene.add(p);
  }
  emit(p, vx, vy, vz, life, size, drag, r, g, b, al) { const i = this.head; this.head = (i + 1) % this.n; this.a.position.array.set([p.x, p.y, p.z], i * 3); this.a.vel.array.set([vx, vy, vz], i * 3); this.a.t.array.set([this.m.uniforms.uT.value, life, size, drag], i * 4); this.a.col.array.set([r, g, b, al], i * 4); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); }
  flush() { if (this.hi < this.lo) return; for (const k in this.a) { const a = this.a[k]; a.clearUpdateRanges(); a.addUpdateRange(this.lo * a.itemSize, (this.hi - this.lo + 1) * a.itemSize); a.needsUpdate = true; } this.lo = this.n; this.hi = 0; }
}
export class Snowfall {
  constructor(scene) { const n = FX.flakes, r = rng(8), B = FX.flakeBox, p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([r() * B, r() * B, r() * B], i * 3); s[i] = r(); } const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uH: { value: 800 } }, vertexShader: `attribute float s; uniform float uT,uH; uniform vec3 uC; varying float a; void main(){ float B=${B.toFixed(1)}; vec3 p=position+vec3(2.6,-1.5-s*1.1,1.1)*uT; p.x+=sin(uT*1.3+s*40.)*.35; p.z+=cos(uT*1.1+s*60.)*.35; p=mod(p-uC,B)-B*.5+uC; vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; float d=-m.z; gl_PointSize=clamp((.022+.03*s)*uH/max(d,.2),1.2,16.); a=smoothstep(.8,3.,d)*(1.-smoothstep(B*.32,B*.5,d))*.8; }`,
      fragmentShader: `varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.05,1.08,1.12),a*smoothstep(1.,.2,d)); }` });
    const q = new THREE.Points(g, this.m); q.frustumCulled = false; q.renderOrder = 6; scene.add(q); }
  update(t, cam) { this.m.uniforms.uT.value = t % 4600; this.m.uniforms.uC.value.copy(cam); this.g.setDrawRange(0, Math.floor(FX.flakes * live.snowfall)); }
}
export class TyreTracks {
  constructor(scene) { const n = this.n = FX.trackSegments, g = new THREE.BufferGeometry(), I = new Uint32Array(n * 6), N = new Float32Array(n * 12); for (let i = 0; i < n; i++) I.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6); for (let i = 1; i < N.length; i += 3) N[i] = 1;
    this.p = new THREE.BufferAttribute(new Float32Array(n * 12), 3); this.c = new THREE.BufferAttribute(new Float32Array(n * 16), 4); this.u = new THREE.BufferAttribute(new Float32Array(n * 8), 2); g.setAttribute('position', this.p); g.setAttribute('color', this.c); g.setAttribute('uv', this.u); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide }); m.defines = { ...m.defines, USE_UV: '' }; m.customProgramCacheKey = () => 'tracks';
    m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n { float e=abs(vUv.x-.5)*2.; float tr=step(.5,fract(vUv.y*9.+step(.5,vUv.x)*.5))*.35; diffuseColor.a*=smoothstep(1.,.72,e)*(.65+tr); diffuseColor.rgb*=1.-.35*smoothstep(.5,.95,e); }`); };
    const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.receiveShadow = true; me.renderOrder = 1; scene.add(me); this.head = 0; this.last = [0, 1, 2, 3].map(() => null); this.v = new THREE.Vector3(); }
  stamp(k, w) { if (!w.contact || w.N < 200) { this.last[k] = null; return; } const L = this.last[k], hw = .105, p = w.p, sl = clamp(w.slipVel / 5, 0, 1), sf = w.surf; if (L && p.distanceToSquared(L.p) < FX.trackStep ** 2) return;
    const wide = hw * (1 + sl * .5), a = this.v.copy(w.side).multiplyScalar(wide), E = [p.x + a.x, p.y + a.y + .012, p.z + a.z, p.x - a.x, p.y - a.y + .012, p.z - a.z], al = sf.ice * .25 * sl + sf.asphalt * .18 + (sf.snow + sf.deep) * (.42 + .45 * sl), ic = sf.ice > .5, col = ic ? [.6, .68, .75] : sl > .75 && sf.snow > .5 ? [.30, .35, .42] : [.42, .49, .58];
    if (L && p.distanceToSquared(L.p) < 4) { const i = this.head; this.head = (i + 1) % this.n; this.p.array.set(L.e, i * 12); this.p.array.set(E, i * 12 + 6); this.c.array.set([...L.c, L.a, ...L.c, L.a, ...col, al, ...col, al], i * 16); const v1 = L.v + p.distanceTo(L.p); this.u.array.set([0, L.v, 1, L.v, 0, v1, 1, v1], i * 8); for (const b of [this.p, this.c, this.u]) { b.addUpdateRange(i * b.itemSize * 4, b.itemSize * 4); b.needsUpdate = true; } this.last[k] = { p: p.clone(), e: E, a: al, c: col, v: v1 % 100 }; } else this.last[k] = { p: p.clone(), e: E, a: 0, c: col, v: 0 }; }
  cut() { this.last.fill(null); }
}
export class ContactShadow {
  constructor(scene) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), d = x.createImageData(128, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const u = Math.max(0, Math.abs(i / 63.5 - 1) - .52) / .48, v = Math.max(0, Math.abs(j / 63.5 - 1) - .68) / .32, a = 1 - Math.min(1, Math.hypot(u, v)); d.data[(j * 128 + i) * 4 + 3] = 215 * a * a * (3 - 2 * a); } x.putImageData(d, 0, 0);
    this.o = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0x05080f, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); this.o.renderOrder = 2; scene.add(this.o); this.n = new THREE.Vector3(); this.f = new THREE.Vector3(); this.l = new THREE.Vector3(); this.m = new THREE.Matrix4(); }
  update(v, pos, fwd) { const c = v.wheels.filter(w => w.contact); this.o.visible = c.length > 1; if (!c.length) return; this.n.set(0, 0, 0); let g = 0; for (const w of c) { this.n.add(w.n); g += this.f.copy(pos).sub(w.p).dot(w.n); } this.n.normalize(); g /= c.length; this.f.copy(fwd).addScaledVector(this.n, -fwd.dot(this.n)).normalize(); this.l.crossVectors(this.n, this.f); this.m.makeBasis(this.l, this.n, this.f); this.o.quaternion.setFromRotationMatrix(this.m); this.o.position.copy(pos).addScaledVector(this.n, -g + .025); this.o.material.opacity = clamp(1.25 - (g - CAR.comHeight) * 1.6, .1, .9); }
}
const q = new THREE.Vector3();
export function wheelSpray(sp, v, dt) {
  for (const w of v.wheels) { if (!w.contact || !w.loose) continue; const spin = Math.abs(w.w * CAR.wheelRadius), e = w.slipVel * 1.0 + Math.max(0, spin - 5) * .16, rate = clamp(e * 26 * w.loose, 0, 300); w.acc = (w.acc || 0) + rate * dt; const lat = -w.tan * Math.min(Math.abs(w.vx), 25), dir = Math.sign(w.w || 1);
    while (w.acc > 1) { w.acc--; const R = Math.random, back = Math.min(spin, 26) * (.18 + .3 * R()) * dir, sd = (R() - .5) * 2.4 - lat * (.25 + .35 * R()), upv = .5 + R() * (1 + Math.min(e, 14) * .24); q.copy(w.p).addScaledVector(w.side, (R() - .5) * .22).addScaledVector(w.fwd, -.2 * dir); q.y += .05;
      const vx = v.vel.x * .45 - w.fwd.x * back + w.side.x * sd, vz = v.vel.z * .45 - w.fwd.z * back + w.side.z * sd, vy = v.vel.y * .4 + upv;
      if (R() < .42) sp.emit(q, vx, vy * 1.35, vz, .5 + R() * .5, .022 + R() * .035, .9, 1.02, 1.05, 1.1, .95); else sp.emit(q, vx, vy * .9, vz, .7 + R() * 1.1, .16 + R() * .2, 2.4, 1.0, 1.05, 1.12, clamp(.10 + e * .016, 0, .34)); } }
}
export function exhaust(sp, v, p, dt, st) { st.a = (st.a || 0) + dt * (12 + v.th * 22) * clamp(1.4 - v.speed / 22, .15, 1); while (st.a > 1) { st.a--; const R = Math.random; sp.emit(p, v.vel.x * .75 - v.fwd.x * (1 + R()), .25 + R() * .3 + v.vel.y, v.vel.z * .75 - v.fwd.z * (1 + R()), .7 + R() * .9, .07 + R() * .05, 2.2, .86, .9, .96, .16); }
  if (v.backfire) { v.backfire = 0; for (let i = 0; i < 12; i++) { const R = Math.random, k = 2 + R() * 6; sp.emit(p, v.vel.x - v.fwd.x * k, v.vel.y + (R() - .5), v.vel.z - v.fwd.z * k, .06 + R() * .12, .07 + R() * .08, 2.5, 9, 3 + R() * 2, .6, .8); } } }
