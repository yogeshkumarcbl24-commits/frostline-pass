// Centreline, terrain heightfield, surface mask and every mesh fixed to the mountain.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TRACK as T } from './config.js';
import { rng, fbm, ridged, vnoise, smooth, lerp, clamp } from './noise.js';
import { roadMaterial, terrainMaterial, pineMaterial } from './shaders.js';
import { canvasTexture } from './textures.js';

const LATS = [-13,-11.6,-10.4,-9.4,-8.5,-7.7,-6.9,-6.2,-5.5,-4.4,-3,-1.5,0,1.5,3,4.4,5.5,6.2,6.9,7.7,8.5,9.4,10.4,11.6,13];
const MW = 2048, MH = 64, G = 3, EXT = 600, GN = EXT * 2 / G + 1;

export class Track {
  constructor(tex) {
    this.tex = tex; this.group = new THREE.Group();
    this.centreline(); this.terrain(); this.sides(); this.mask();
    this.U = { tNoise: { value: tex.noise }, tSnow: { value: tex.snow }, tRock: { value: tex.rock }, tGravel: { value: tex.gravel }, tMask: { value: this.maskTex }, uLen: { value: this.length } };
    this.meshes();
  }
  centreline() {
    const pts = T.points.map(p => new THREE.Vector3(p[0], 0, p[1]));
    const c = new THREE.CatmullRomCurve3(pts, true, 'centripetal'); c.arcLengthDivisions = 4000;
    const L = this.length = c.getLength(), n = this.n = Math.round(L / T.sampleStep); this.step = L / n;
    const P = c.getSpacedPoints(n); this.x = new Float32Array(n); this.z = new Float32Array(n); this.y = new Float32Array(n);
    this.tx = new Float32Array(n); this.tz = new Float32Array(n); this.k = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.x[i] = P[i].x; this.z[i] = P[i].z; }
    const top = this.nearestGlobal(...T.points[T.summitPoint]);
    let h = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = 45; h[i] = i < top ? clamp((i - a) / (top - a), 0, 1) : clamp((n - 160 - i) / (n - 160 - top), 0, 1); }
    for (let pass = 0; pass < 3; pass++) { const o = new Float32Array(n), w = 22; for (let i = 0; i < n; i++) { let s = 0; for (let j = -w; j <= w; j++) s += h[(i + j + n) % n]; o[i] = s / (2 * w + 1); } h = o; }
    const cyc = q => Math.sin(Math.round(L / q) * 2 * Math.PI / n * 1) , w1 = Math.round(L / 118), w2 = Math.round(L / 47);
    for (let i = 0; i < n; i++) this.y[i] = h[i] * T.summit + .55 * Math.sin(i / n * 6.28318 * w1) + .1 * Math.sin(i / n * 6.28318 * w2);
    for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n, dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz); this.tx[i] = dx / l; this.tz[i] = dz / l; }
    for (let i = 0; i < n; i++) { const a = (i + n - 3) % n, b = (i + 3) % n; this.k[i] = (this.tz[a] * this.tx[b] - this.tx[a] * this.tz[b]) / (6 * this.step); } // + = left
  }
  nearestGlobal(x, z) { let b = 0, d = 1e9; for (let i = 0; i < this.n; i++) { const q = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (q < d) { d = q; b = i; } } this._d = d; return b; }
  // Nearest road point. `o.i` carries the last index so the search stays local.
  query(x, z, o = {}) {
    const n = this.n; let b = -1, d = 1e9;
    if (o.i !== undefined) { for (let j = -14; j <= 14; j++) { const i = (o.i + j + n) % n, q = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (q < d) { d = q; b = i; } } }
    if (b < 0 || d > 500) b = this.nearestGlobal(x, z);
    const dx = x - this.x[b], dz = z - this.z[b], al = dx * this.tx[b] + dz * this.tz[b];
    o.i = b; o.lat = dx * this.tz[b] - dz * this.tx[b]; o.s = ((b * this.step + al) % this.length + this.length) % this.length; return o;
  }
  at(s, lat = 0, v = new THREE.Vector3()) {
    const f = ((s / this.step) % this.n + this.n) % this.n, i = Math.floor(f), j = (i + 1) % this.n, t = f - i;
    const tx = lerp(this.tx[i], this.tx[j], t), tz = lerp(this.tz[i], this.tz[j], t);
    return v.set(lerp(this.x[i], this.x[j], t) + tz * lat, lerp(this.y[i], this.y[j], t), lerp(this.z[i], this.z[j], t) - tx * lat);
  }
  terrain() {
    const H = this.H = new Float32Array(GN * GN), D = this.D = new Float32Array(GN * GN), n = this.n, S = 2;
    // The road is benched into the slope: heights are blended from centres pushed uphill, so ground falls away on the valley side.
    const ux = new Float32Array(n), uz = new Float32Array(n); for (let i = 0; i < n; i++) { const e = smooth(210, 290, this.x[i]) * (1 - smooth(210, 285, this.z[i])), gx = -e, gz = -(1 - e), l = (gx * this.tz[i] - gz * this.tx[i]) * 9; ux[i] = this.x[i] + this.tz[i] * l; uz[i] = this.z[i] - this.tx[i] * l; }
    for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) {
      const x = c * G - EXT, z = r * G - EXT; let w = 0, h = 0, d = 1e9;
      for (let i = 0; i < n; i += S) { const q = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 + .5; if (q < d) d = q; const p = (ux[i] - x) ** 2 + (uz[i] - z) ** 2 + 1, k = 1 / (p * p * p); w += k; h += k * this.y[i]; }
      h /= w; d = Math.sqrt(d);
      const bx = Math.max(-212 - x, x - 326), bz = Math.max(-104 - z, z - 306), out = Math.max(bx, bz);
      const north = smooth(120, -170, z + x * .12);
      const rough = smooth(15, 50, d);
      const up = 34 * smooth(12, 60, d) + 230 * ridged(x * .0042 + 9, z * .0042 + 4, 5) * smooth(20, 330, d);
      const down = -46 * smooth(13, 62, d) - 50 * smooth(60, 300, d) + 26 * (fbm(x * .012, z * .012, 4) - .5);
      h += lerp(down, up, north) * smooth(-14, 40, out) * smooth(11, 26, d) + rough * ((fbm(x * .03, z * .03, 4) - .45) * 9 + (vnoise(x * .16, z * .16) - .5) * 1.8);
      if (d < 15) h = lerp(this.y[this.nearestGlobal(x, z)] , h, smooth(9, 15, d)); h -= 1.3 * (1 - smooth(10.5, 15, d));
      H[r * GN + c] = h; D[r * GN + c] = d;
    }
  }
  grid(A, x, z) { const u = clamp((x + EXT) / G, 0, GN - 1.001), v = clamp((z + EXT) / G, 0, GN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * GN + i;
    return lerp(lerp(A[k], A[k + 1], a), lerp(A[k + GN], A[k + GN + 1], a), b); }
  height(x, z) { return this.grid(this.H, x, z); }
  // Guardrail where the outside drops away; tall ploughed snowbank elsewhere.
  sides() {
    const n = this.n; this.rail = [0, 1].map(() => new Uint8Array(n)); this.bank = [0, 1].map(() => new Float32Array(n)); const v = new THREE.Vector3();
    for (const k of [0, 1]) { const sg = k ? 1 : -1, raw = new Uint8Array(n);
      for (let i = 0; i < n; i++) { this.at(i * this.step, sg * 23, v); const h = this.height(v.x, v.z); raw[i] = h < this.y[i] - 2 ? 1 : 0; }
      for (let i = 0; i < n; i++) { let s = 0; for (let j = -12; j <= 12; j++) s += raw[(i + j + n) % n]; this.rail[k][i] = s > 12 ? 1 : 0; }
      for (let i = 0; i < n; i++) { let s = 0; for (let j = -4; j <= 4; j++) s += this.rail[k][(i + j + n) % n]; const nz = vnoise(i * .16 + k * 90, 3.5, 256);
        this.bank[k][i] = lerp(1.25 + nz * .9, .42 + nz * .2, s / 9); } }
  }
  mask() {
    const d = this.maskData = new Uint8Array(MW * MH * 4), r = rng(21), L = this.length, ice = [];
    for (let i = 0; i < T.icePatches; i++) ice.push([((i + .2 + r() * .6) / T.icePatches) * L, (r() - .5) * 7, 7 + r() * 13, 1.5 + r() * 2.2]);
    this.ice = ice;
    for (let x = 0; x < MW; x++) { const s = x / MW * L;
      let near = ice.filter(p => Math.min(Math.abs(s - p[0]), L - Math.abs(s - p[0])) < p[2] * 1.5);
      const e = smooth(.42, .68, fbm(s * .012 + 5, 1.5, 3)) * smooth(0, 60, Math.min(s, L - s)) ;
      for (let y = 0; y < MH; y++) { const lat = (y + .5) / MH * 13 - 6.5, i = (y * MW + x) * 4; let ic = 0;
        for (const p of near) { const ds = Math.min(Math.abs(s - p[0]), L - Math.abs(s - p[0])); ic = Math.max(ic, 1 - smooth(.55, 1.25, Math.hypot(ds / p[2], (lat - p[1]) / p[3]))); }
        const wob = (fbm(s * .02, 7.5, 2) - .5) * 1.6, rut = c => 1 - smooth(.14, .60, Math.abs(lat - c - wob));
        d[i] = ic * 255; d[i + 1] = clamp(Math.max(rut(-3.1), rut(-1.45), rut(1.45), rut(3.1)) * (.30 + .55 * e) + .25 * e, 0, 1) * 255; d[i + 3] = 255; } }
    const t = this.maskTex = new THREE.DataTexture(d, MW, MH, THREE.RGBAFormat);
    t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  }
  surface(s, lat, o) { // returns weights used for grip; the shader reads the same texels
    const x = Math.floor(s / this.length * MW) % MW, y = clamp(Math.floor((lat / 13 + .5) * MH), 0, MH - 1), i = (y * MW + x) * 4;
    const dp = smooth(5.3, 6.4, Math.abs(lat)); o.deep = dp; o.ice = smooth(.40, .56, this.maskData[i] / 255) * (1 - dp);
    o.asphalt = smooth(.42, .66, this.maskData[i + 1] / 255) * (1 - o.ice) * (1 - dp); o.snow = Math.max(0, 1 - o.ice - o.asphalt - dp); return o;
  }
  meshes() {
    const g = this.group, n = this.n, W = LATS.length, v = new THREE.Vector3();
    // road + banks ribbon
    const pos = new Float32Array((n + 1) * W * 3), uv = new Float32Array((n + 1) * W * 2), idx = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j < W; j++) { const q = i % n, lat = LATS[j], a = Math.abs(lat), k = lat > 0 ? 1 : 0, b = this.bank[k][q], o = (i * W + j);
      const lump = (fbm(q * .31 + 40 * k, lat * .8 + 20, 3) - .5);
      const wob = a > 5.6 && a < 12 ? lump * .55 : 0; this.at(q * this.step, lat + Math.sign(lat) * wob, v);
      let y = v.y - .012 * Math.min(a, 5.5) + b * smooth(5.4, 8.6, a) * (1 + lump * .7) * (1 - smooth(9, 12.6, a)) - 1.25 * smooth(9.2, 13, a);
      pos.set([v.x, y, v.z], o * 3); uv.set([i / n, lat / 26 + .5], o * 2);
      if (i < n && j < W - 1) { const c = o, e = o + W; idx.push(c, e, c + 1, c + 1, e, e + 1); } }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals();
    { const N = rg.attributes.normal; for (let j = 0; j < W; j++) for (const c of ['X', 'Y', 'Z']) { const m = (N['get' + c](j) + N['get' + c](n * W + j)) / 2; N['set' + c](j, m); N['set' + c](n * W + j, m); } }
    this.roadGeo = rg; const road = new THREE.Mesh(rg, roadMaterial(this.U)); road.receiveShadow = true; road.castShadow = true; g.add(road);

    // terrain in tiles, so far ones are culled
    const tm = this.tm = terrainMaterial(this.U), N = 8, cells = (GN - 1) / N, colP = [], colI = [], cmap = new Map();
    const nrm = (r, c) => { const a = this.H[r * GN + Math.max(c - 1, 0)], b = this.H[r * GN + Math.min(c + 1, GN - 1)], d = this.H[Math.max(r - 1, 0) * GN + c], e = this.H[Math.min(r + 1, GN - 1) * GN + c]; return v.set(a - b, 2 * G, d - e).normalize(); };
    const cv = k => { let q = cmap.get(k); if (q === undefined) { q = colP.length / 3; cmap.set(k, q); colP.push((k % GN) * G - EXT, this.H[k], Math.floor(k / GN) * G - EXT); } return q; };
    for (let R = 0; R < N; R++) for (let C = 0; C < N; C++) { const m = cells + 1, p = new Float32Array(m * m * 3), nn = new Float32Array(m * m * 3), ix = [];
      for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) { const gr = R * cells + r, gc = C * cells + c, o = r * m + c, k = gr * GN + gc; p.set([gc * G - EXT, this.H[k], gr * G - EXT], o * 3); nrm(gr, gc).toArray(nn, o * 3);
        if (r < cells && c < cells) { const D = this.D; if (Math.max(D[k], D[k + 1], D[k + GN], D[k + GN + 1]) < 8.5) continue; ix.push(o, o + m, o + 1, o + 1, o + m, o + m + 1);
          if (D[k] < 60) colI.push(cv(k), cv(k + GN), cv(k + 1), cv(k + 1), cv(k + GN), cv(k + GN + 1)); } }
      const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(p, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); tg.setIndex(ix);
      const me = new THREE.Mesh(tg, tm); me.receiveShadow = true; me.castShadow = true; g.add(me); }
    this.col = { p: new Float32Array(colP), i: new Uint32Array(colI) };

    // distant ranges
    const A = 220, B = 26, fp = [], fi = [];
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const a = (i % A) / A * 6.28318, t = j / B, R = 540 + 4200 * t * t, x = Math.cos(a) * R, z = Math.sin(a) * R;
      const ring = smooth(0, .35, t) * (1 - .25 * smooth(.8, 1, t)); fp.push(x, -130 + ring * (1150 * Math.pow(ridged(x * .00075 + 20, z * .00075 + 11, 6), 1.35) + 60), z); if (i < A && j < B) { const o = j * (A + 1) + i; fi.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); } }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setIndex(fi); fg.computeVertexNormals();
    g.add(new THREE.Mesh(fg, terrainMaterial(this.U, 'far', .06)));
    this.props();
  }
  instanced(geo, mat, list, { chunk = 150, shadow = true } = {}) { // spatial chunks keep frustum culling effective
    const map = new Map(); for (const m of list) { const k = Math.floor(m.elements[12] / chunk) + ',' + Math.floor(m.elements[14] / chunk); (map.get(k) || map.set(k, []).get(k)).push(m); }
    for (const a of map.values()) { const im = new THREE.InstancedMesh(geo, mat, a.length); a.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); im.castShadow = shadow; im.receiveShadow = true; this.group.add(im); }
  }
  props() {
    const r = rng(99), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const mtx = (x, y, z, ry, sx, sy = sx, rx = 0, rz = 0) => new THREE.Matrix4().compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(sx, sy, sx));
    // villages: valley start, summit hut, clinic
    const cab = [], near = (x, z, R) => cab.some(m => Math.hypot(m.elements[12] - x, m.elements[14] - z) < R);
    for (const [s0, n] of [[30, 7], [1690, 2], [2690, 6]]) for (let i = 0; i < n; i++) for (let k = 0; k < 30; k++) { const s = s0 + (r() - .4) * (22 + n * 13), sg = r() < .5 ? -1 : 1, j = Math.floor(((s + this.length) % this.length) / this.step) % this.n; this.at(s, sg * (17 + r() * 15), v); const x = v.x, z = v.z, h = this.height(x, z), lo = Math.min(...[[4,0],[-4,0],[0,4],[0,-4]].map(([a, b]) => this.height(x + a, z + b))), d = this.grid(this.D, x, z); if (d < 15 || h - lo > 2.4 || near(x, z, 11)) continue; cab.push(mtx(x, lo + .1, z, Math.atan2(this.tx[j], this.tz[j]) + (sg > 0 ? -1 : 1) * Math.PI / 2 + (r() - .5) * .5, .95 + r() * .3)); break; }
    { const tint = (q, c) => { q = q.index ? q.toNonIndexed() : q; const n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; }, bx = (w, h, d, x, y, z, c, rz = 0) => tint(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), c), wood = [.115, .055, .028], dk = [.045, .024, .015], sn = [.80, .85, .92], G2 = [];
      const sh = new THREE.Shape([[-2.6, -1], [2.6, -1], [2.6, 2.7], [0, 4.7], [-2.6, 2.7]].map(a => new THREE.Vector2(...a))); G2.push(tint(new THREE.ExtrudeGeometry(sh, { depth: 6.4, bevelEnabled: false }).translate(0, 0, -3.2), wood));
      for (let y = .35; y < 2.7; y += .42) G2.push(bx(5.26, .05, 6.46, 0, y, 0, dk)); for (const g of [-1, 1]) { G2.push(bx(3.75, .12, 7.5, g * 1.52, 3.60, 0, dk, -g * .655), bx(3.7, .34, 7.4, g * 1.56, 3.83, 0, sn, -g * .655)); } G2.push(bx(.6, 1.6, .6, 1.3, 4.4, -1.6, [.10, .09, .09]), bx(.7, .16, .7, 1.3, 5.25, -1.6, sn), bx(1, 1.95, .1, -1.2, .95, 3.22, dk), bx(1.3, 1.1, .08, 1, 1.6, 3.21, dk));
      this.instanced(mergeGeometries(G2), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), cab); const W = [bx(1.1, .9, .06, 1, 1.6, 3.24, [1, 1, 1])]; for (const g of [-1, 1]) for (const z of [-1.5, 1.5]) W.push(bx(.06, .9, 1.1, g * 2.62, 1.6, z, [1, 1, 1])); this.instanced(mergeGeometries(W), new THREE.MeshStandardMaterial({ color: 0x40301c, emissive: 0xffa545, emissiveIntensity: 1.5, roughness: .3 }), cab, { shadow: false }); }
    // pines: two variants
    const pine = (seed, tiers = 7, S = 13) => { const R = rng(seed), P = [], C = [], I = [];
      const ring = (y, rad, col, jag) => { const b = P.length / 3; for (let i = 0; i <= S; i++) { const a = i / S * 6.28318, k = i === S ? 0 : i, z = 1 - jag * (k % 2) - jag * .35 * vnoise(k * 3.1 + seed, y * 5); P.push(Math.cos(a) * rad * z, y + (k % 2 ? .11 : -.07) * rad * (jag > 0 ? 1 : 0), Math.sin(a) * rad * z); C.push(...col); } return b; };
      const join = (a, b) => { for (let i = 0; i < S; i++) I.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1); };
      const tk = [.05, .03, .02]; join(ring(1.6, .10, tk, 0), ring(-.6, .19, tk, 0));
      for (let t = 0; t < tiers; t++) { const f = t / (tiers - 1), y0 = lerp(.9, 6.6, Math.pow(f, .9)), rad = lerp(1.75, .42, f) * (.88 + R() * .24), h = lerp(1.75, 1.35, f), g1 = [.012, .040, .024], g2 = [.03, .085, .045]; 
        const top = ring(y0 + h, .03, g1, 0), mid = ring(y0 + h * .42, rad * .5, g1, .16), bot = ring(y0, rad, g2, .30), un = ring(y0 + h * .3, .08, [.006, .055, .012], 0); join(top, mid); join(mid, bot); join(bot, un); }
      const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); ge.setIndex(I.reverse()); ge.computeVertexNormals(); return ge; };
    const pm = pineMaterial(this.U), A = [[], [], []], rocks = []; this.trees = [];
    let tries = 0; while (A[0].length + A[1].length + A[2].length < 3300 && tries++ < 90000) { const x = (r() - .5) * 1040 + 40, z = (r() - .5) * 960 + 60, d = this.grid(this.D, x, z); if (d < 13.8 || d > 330 || near(x, z, 7)) continue;
      const cl = fbm(x * .018 + 3, z * .018 + 8, 3); if (cl < .43 + r() * .11 + (d > 90 ? .05 : 0) && !(d < 24 && r() < .22)) continue;
      const h = this.height(x, z), sl = Math.hypot(this.height(x + 2, z) - h, this.height(x, z + 2) - h) / 2; if (sl > 1.0) continue;
      const s = .75 + r() * r() * 1.15; A[d > 75 ? 2 : r() < .5 ? 0 : 1].push(mtx(x, h - .35, z, r() * 6.28, s * (.85 + r() * .3), s * (1 + r() * .35), (r() - .5) * .07, (r() - .5) * .07)); if (d < 34) this.trees.push([x, h, z, .2 * s]); }
    this.instanced(pine(4), pm, A[0]); this.instanced(pine(17), pm, A[1]); this.instanced(pine(9, 5, 7), pm, A[2], { shadow: false });
    // rocks
    const rk = new THREE.IcosahedronGeometry(1, 2), rp = rk.attributes.position; for (let i = 0; i < rp.count; i++) { v.fromBufferAttribute(rp, i); const k = .68 + .55 * fbm(v.x * 1.4 + 9 + v.z, v.y * 1.6 + 5, 3) ; v.multiplyScalar(k); v.y *= .75; rp.setXYZ(i, v.x, v.y, v.z); } rk.computeVertexNormals();
    for (let i = 0; i < 9000 && rocks.length < 420; i++) { const x = (r() - .5) * 760 + 40, z = (r() - .5) * 640 + 80, d = this.grid(this.D, x, z); if (d < 14.5) continue; const h = this.height(x, z), sl = Math.hypot(this.height(x + 2, z) - h, this.height(x, z + 2) - h) / 2; if (sl < .42) continue; const s = .5 + r() * r() * 3; rocks.push(mtx(x, h, z, r() * 6, s, s, r() * .5, r() * .5)); }
    this.instanced(rk, terrainMaterial(this.U, 'rock', 3), rocks);

    // guardrails: W-beam extrusion + instanced posts, marker poles, chevrons
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, metalness: .85, roughness: .38, side: THREE.DoubleSide }), prof = [[.05,.80],[-.03,.76],[-.05,.69],[.04,.63],[-.05,.57],[-.03,.50],[.05,.46]];
    const RP = [], RI = [], posts = [], poles = [], chev = []; this.barriers = [];
    for (const k of [0, 1]) { const sg = k ? 1 : -1; let prev = -1;
      for (let i = 0; i <= this.n; i++) { const j = i % this.n, on = this.rail[k][j];
        if (on) { const b = RP.length / 3; for (const [o, y] of prof) { this.at(j * this.step, sg * (T.railLat + o), v); RP.push(v.x, v.y + y, v.z); } if (prev >= 0) for (let a = 0; a < 6; a++) RI.push(prev + a, b + a, prev + a + 1, prev + a + 1, b + a, b + a + 1); prev = b;
          if (i % 2 === 0 && i < this.n) { this.at(j * this.step, sg * (T.railLat + .13), v); posts.push(mtx(v.x, v.y + .25, v.z, Math.atan2(this.tx[j], this.tz[j]), 1)); } } else prev = -1;
        if (i < this.n && i % 3 === 0) { this.at((j + 1.5) * this.step, sg * (on ? T.railLat + .12 : T.bankLat + .3), v); this.barriers.push([v.x, v.y + 1, v.z, Math.atan2(this.tx[(j + 1) % this.n], this.tz[(j + 1) % this.n])]); }
        if (i < this.n && i % 14 === 0 && !on) { this.at(j * this.step, sg * 7.5, v); poles.push(mtx(v.x, v.y + this.bank[k][j] * .6, v.z, 0, 1)); }
        if (i < this.n && i % 5 === 0 && Math.abs(this.k[j]) > .02 && Math.sign(this.k[j]) !== sg) { this.at(j * this.step, sg * 7.9, v); chev.push(mtx(v.x, v.y + (on ? .9 : this.bank[k][j] + .75), v.z, Math.atan2(-this.tx[j], -this.tz[j]) + sg * .75, 1)); chev[chev.length - 1].left = sg < 0; } } }
    const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.Float32BufferAttribute(RP, 3)); rgeo.setIndex(RI); rgeo.computeVertexNormals(); const rm = new THREE.Mesh(rgeo, steel); rm.castShadow = rm.receiveShadow = true; this.group.add(rm);
    this.instanced(new THREE.BoxGeometry(.12, 1.1, .10), steel, posts);
    const band = (y, h, c) => { const q = new THREE.CylinderGeometry(.035, .035, h, 7).translate(0, y, 0), a = new Float32Array(q.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set(c, i); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; };
    const or = [.85, .13, .02], bk = [.02, .02, .025]; this.instanced(mergeGeometries([band(.3, 1.4, or), band(1.15, .3, bk), band(1.45, .3, or), band(1.7, .2, bk)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), poles);
    const sign = left => canvasTexture(128, 128, (c, w, h) => { c.fillStyle = '#c4161c'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4f6f8'; if (!left) { c.translate(w, 0); c.scale(-1, 1); } c.beginPath(); for (const p of [[20,64],[70,14],[108,14],[58,64],[108,114],[70,114]]) c.lineTo(...p); c.fill(); });
    for (const l of [true, false]) { const face = new THREE.MeshStandardMaterial({ map: sign(l), roughness: .45, side: THREE.DoubleSide }), sel = chev.filter(m => m.left === l); if (sel.length) this.instanced(new THREE.PlaneGeometry(.95, .95), face, sel); }
    this.instanced(new THREE.CylinderGeometry(.04, .04, 1.6, 6).translate(0, -.9, -.05), steel, chev);

    // start gantry
    const gt = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: .5, metalness: .4 });
    for (const x of [-6.7, 6.7]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.45, 6.4, .45), dark); p.position.set(x, 3, 0); gt.add(p); }
    const bt = canvasTexture(1024, 128, (c, w, h) => { c.fillStyle = '#d3200f'; c.fillRect(0, 0, w, h); for (let i = 0; i < 48; i++) { c.fillStyle = (i + (i / 24 | 0)) % 2 ? '#111' : '#fff'; c.fillRect((i % 24) * w / 24, i < 24 ? 0 : h - 14, w / 24, 14); } c.fillStyle = '#fff'; c.font = 'italic 800 72px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('FROSTLINE PASS', w / 2, h / 2 + 4); });
    const fm = new THREE.MeshStandardMaterial({ map: bt, roughness: .6 }), ban = new THREE.Mesh(new THREE.BoxGeometry(13.8, 1.5, .3), [dark, dark, dark, dark, fm, fm]); ban.position.y = 5.4; gt.add(ban);
    gt.traverse(o => { o.castShadow = true; }); this.at(T.startS + 9, 0, gt.position); const i = Math.round((T.startS + 9) / this.step); gt.rotation.y = Math.atan2(this.tx[i], this.tz[i]); this.group.add(gt);
  }
}
