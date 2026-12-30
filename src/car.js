// Procedural rally coupe. Local frame: +Z forward, +X left, y = 0 at ground.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR as C } from './config.js';
import { smooth, lerp, clamp } from './noise.js';
import { flakeTexture, canvasTexture } from './textures.js';

const curve = k => z => { // monotone-ish smooth key interpolation
  if (z <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (z <= k[i][0]) { const a = k[Math.max(i - 2, 0)], b = k[i - 1], c = k[i], d = k[Math.min(i + 1, k.length - 1)], t = (z - b[0]) / (c[0] - b[0]), w = c[0] - b[0];
    const m0 = i > 1 ? (c[1] - a[1]) / (c[0] - a[0]) * w : c[1] - b[1], m1 = i < k.length - 1 ? (d[1] - b[1]) / (d[0] - b[0]) * w : c[1] - b[1], t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[1] + (t3 - t2) * m1; } return k[k.length - 1][1]; };
const topY = curve([[-2.12,.70],[-2.06,.92],[-1.9,.985],[-1.4,.99],[-.6,.95],[.4,.93],[.95,.93],[1.4,.86],[1.85,.75],[2.08,.63],[2.17,.52]]);
const halfW = curve([[-2.12,.74],[-1.98,.83],[-1.3,.925],[-.55,.862],[.5,.862],[1.28,.918],[1.75,.86],[2.05,.70],[2.17,.56]]);
const roofY = curve([[-1.62,.965],[-1.3,1.12],[-.9,1.285],[-.45,1.365],[-.05,1.38],[.28,1.335],[.65,1.13],[1.0,.92]]);
const botY = z => { let b = lerp(.21, .30, smooth(-1.6, -2.1, z)); for (const w of [C.frontZ, C.rearZ]) { const d = Math.abs(z - w), R = .405; if (d < R) b = Math.max(b, C.wheelRadius + .01 + Math.sqrt(R * R - d * d)); } return b; };

function loft(zs, nT, sect, group, caps) {
  const P = [], UV = [], buckets = {}, p = [0, 0];
  for (const z of zs) for (let j = 0; j <= nT; j++) { sect(z, j, p); P.push(p[0], p[1], z); UV.push(z * .5, (p[0] + p[1]) * .5); }
  const q = (a, b, c, d, m) => (buckets[m] ||= []).push(a, b, c, c, b, d);
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < nT; j++) { const a = i * (nT + 1) + j; q(a, a + 1, a + nT + 1, a + nT + 2, group((zs[i] + zs[i + 1]) / 2, j)); }
  if (caps) for (const e of [0, zs.length - 1]) { const b = P.length / 3, o = e * (nT + 1); let y = 0; for (let j = 0; j <= nT; j++) { P.push(P[(o + j) * 3], P[(o + j) * 3 + 1], zs[e]); UV.push(0, 0); y += P[(o + j) * 3 + 1]; } P.push(0, y / (nT + 1), zs[e]); UV.push(0, 0);
    for (let j = 0; j < nT; j++) (buckets[0] ||= []).push(...(e ? [b + j, b + nT + 1, b + j + 1].reverse() : [b + j, b + nT + 1, b + j + 1])); }
  const g = new THREE.BufferGeometry(), I = []; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  for (const m in buckets) { g.addGroup(I.length, buckets[m].length, +m); for (const i of buckets[m]) I.push(i); } g.setIndex(I); g.computeVertexNormals(); return g;
}
// Collapse static parts into one mesh per material (about 130 draws down to 12, times every shadow pass).
function bake(g) { const by = new Map(); for (const m of [...g.children]) { if (!m.isMesh || Array.isArray(m.material) && m.material.length > 1 || m.material.isShaderMaterial) continue; const mat = [m.material].flat()[0]; m.updateMatrix(); let q = m.geometry.clone().applyMatrix4(m.matrix); if (q.index) q = q.toNonIndexed(); q.clearGroups(); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); (by.get(mat) || by.set(mat, []).get(mat)).push(q); g.remove(m); }
  for (const [mat, l] of by) { const m = new THREE.Mesh(mergeGeometries(l), mat); m.castShadow = !mat.transparent; m.receiveShadow = true; g.add(m); } }
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

export function buildCar({ color = 0xb8140a, number = '27', lamps = true } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.position.y = -C.comHeight;
  const fl = flakeTexture();
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: .55, roughness: .42, normalMap: fl, normalScale: new THREE.Vector2(.35, .35), clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.5, side: THREE.DoubleSide });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x0b0c0e, roughness: .38, metalness: .2, clearcoat: .6, clearcoatRoughness: .25 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: .78, side: THREE.DoubleSide });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a1116, roughness: .03, metalness: 0, ior: 1.52, transparent: true, opacity: .62, envMapIntensity: 2.0, clearcoat: 1, clearcoatRoughness: .02, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 1, roughness: .25 });
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  const box = (w, h, d, r = .02) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

  // lower shell: 0..S side, corner, across, mirrored
  const S = 9, K = 6, X = 8, half = S + K + X, nT = half * 2;
  const zs = [...new Set([...range(-2.12, 2.17, 90), ...[C.frontZ, C.rearZ].flatMap(w => [w - .405, w - .39, w - .36, w + .36, w + .39, w + .405])])].sort((a, b) => a - b);
  const lower = (z, j, o) => { const sg = j <= half ? 1 : -1, t = j <= half ? j : nT - j, w = halfW(z), top = topY(z), b = Math.min(botY(z), top - .06), r = Math.min(.13, (top - b) * .55), ys = top - r;
    let x, y; if (t <= S) { const f = t / S; y = lerp(b, ys, f); const q = (y - .62) / .4; x = w * (1 - .055 * q * q) - .014 * Math.exp(-(((y - .56) / .03) ** 2)); }
    else if (t <= S + K) { const a = (t - S) / K * Math.PI / 2, q = (ys - .62) / .4, w0 = w * (1 - .055 * q * q), rx = .20; x = w0 - rx + rx * Math.cos(a); y = ys + r * Math.sin(a); }
    else { const f = (t - S - K) / X, q = (ys - .62) / .4; const w1 = w * (1 - .055 * q * q) - .20; x = w1 * (1 - f); y = top + .035 * (1 - (1 - f) ** 2) * smooth(2.17, 1.6, z) + (z > .95 ? .018 * smooth(.35, .5, 1 - f) * smooth(.78, .62, 1 - f) * smooth(.95, 1.2, z) * smooth(2.0, 1.7, z) : 0); }
    o[0] = x * sg; o[1] = y; };
  add(loft(zs, nT, lower, () => 0, true), [paint]);

  // greenhouse
  const gs = range(-1.62, 1.0, 52), GS = 6, GK = 4, GX = 8, gh = GS + GK + GX, gT = gh * 2;
  const green = (z, j, o) => { const sg = j <= gh ? 1 : -1, t = j <= gh ? j : gT - j, h = Math.max(roofY(z), topY(z) - .03), b = topY(z) - .05, k = clamp((h - .95) / .43, 0, 1), wb = .755 * lerp(.93, 1, smooth(-1.62, -.9, z)), wt = lerp(wb, .565, k), r = Math.min(.07, (h - b) * .4);
    let x, y; if (t <= GS) { const f = t / GS; y = lerp(b, h - r, f); x = lerp(wb, wt, f * .97) + .012 * Math.sin(f * 3.14); } else if (t <= GS + GK) { const a = (t - GS) / GK * 1.5708; x = wt - .1 + .1 * Math.cos(a) + (1 - k) * 0; y = h - r + r * Math.sin(a); } else { const f = (t - GS - GK) / GX; x = (wt - .1) * (1 - f); y = h + .022 * (1 - (1 - f) ** 2) * k; } o[0] = x * sg; o[1] = y; };
  add(loft(gs, gT, green, (z, j) => { const t = j < gh ? j : gT - 1 - j;
    if (t < GS) return z < .72 && z > -1.18 && t > 0 && t < GS - 0 && Math.abs(z + .32) > .045 ? 1 : 2;
    if (t < GS + GK) return (z > .32 || z < -.86) ? 2 : 0;
    if (z > .34 && z < .97) return 1; if (z < -.88 && z > -1.52) return 1; return z > .30 || z < -.84 ? 2 : 0; }, false), [paint, glass, black]);

  // cabin silhouette behind the glass
  add(box(1.36, .5, 2.0, .1), plastic, 0, .72, -.25);
  for (const x of [-.34, .34]) { add(box(.42, .56, .14, .06), plastic, x, 1.02, -.42, -.16); add(box(.24, .16, .1, .04), plastic, x, 1.25, -.47); }
  add(new THREE.SphereGeometry(.135, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0xe9ecef, clearcoat: 1, roughness: .3 }), .34, 1.17, -.27);
  add(new THREE.TorusGeometry(.16, .016, 8, 24), black, .34, .98, .24, -.35);
  for (const x of [-.5, .5]) add(new THREE.CylinderGeometry(.02, .02, .46, 8), metal, x, 1.12, -.7);

  // floor, wells, skirts, bumpers
  add(box(1.5, .1, 3.9, .03), plastic, 0, .27, 0);
  for (const z of [C.frontZ, C.rearZ]) add(new THREE.CylinderGeometry(.402, .402, 1.62, 28, 1, true), plastic, 0, C.wheelRadius + .01, z, 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) { add(box(.09, .09, 1.66, .03), black, sx * .85, .215, 0);
    for (const z of [C.frontZ, C.rearZ]) { const a = new THREE.TorusGeometry(.418, .028, 8, 30, Math.PI * .98); add(a, plastic, sx * (halfW(z) - .012), C.wheelRadius + .01, z, 0, Math.PI / 2, 0); add(box(.24, .26, .012, .004), plastic, sx * .79, .27, z - .45, .12); }
    add(box(.2, .12, .13, .045), paint, sx * .93, 1.0, .60, 0, sx * .12); add(box(.17, .09, .01, .004), metal, sx * .93, 1.0, .532, 0, sx * .12); add(box(.14, .025, .05, .01), black, sx * .82, .965, .61);
    add(box(.02, .022, .15, .008), black, sx * .868, .80, -.12);
    add(box(.003, .5, .006, .001), plastic, sx * .866, .60, .56); add(box(.003, .5, .006, .001), plastic, sx * .866, .60, -.42);
    add(box(.2, .012, .28, .005), black, sx * .34, .925, 1.12, .17); }
  add(box(1.24, .03, .26, .012), black, 0, .2, 2.04); add(box(1.2, .13, .10, .03), black, 0, .33, 2.135); add(box(.92, .085, .06, .02), black, 0, .49, 2.155);
  for (let i = 0; i < 4; i++) add(box(1.12, .008, .11, .003), metal, 0, .285 + i * .03, 2.14).material = plastic;
  add(box(1.42, .2, .12, .04), black, 0, .37, -2.09); for (let i = -2; i <= 2; i++) add(box(.014, .15, .24, .005), black, i * .2, .29, -2.08);
  for (const x of [.42, .54]) { add(new THREE.CylinderGeometry(.045, .045, .2, 18, 1, true), metal, x, .33, -2.14, Math.PI / 2).material = Object.assign(metal.clone(), { side: THREE.DoubleSide, roughness: .4 }); }

  // wing, scoop, vents
  add(box(1.5, .03, .30, .014), black, 0, 1.30, -1.92, .12); for (const x of [-.75, .75]) add(box(.018, .2, .36, .008), black, x, 1.27, -1.92); for (const x of [-.46, .46]) add(box(.022, .34, .13, .008), black, x, 1.13, -1.9, .1);
  add(box(.42, .075, .34, .03), black, 0, 1.40, .02, -.05); 

  // decals
  const num = canvasTexture(256, 256, (c, w) => { c.fillStyle = '#f5f7f9'; c.fillRect(0, 0, w, w); c.fillStyle = '#101418'; c.font = 'italic 800 190px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(number, w / 2 - 6, w / 2 + 12); c.fillStyle = '#101418'; c.fillRect(0, 0, w, 26); });
  const dm = new THREE.MeshPhysicalMaterial({ map: num, roughness: .4, clearcoat: 1, clearcoatRoughness: .1 });
  add(new THREE.PlaneGeometry(.38, .36), dm, .874, .70, .1, 0, Math.PI / 2, 0); add(new THREE.PlaneGeometry(.38, .36), dm, -.874, .70, .1, 0, -Math.PI / 2, 0);
  const white = new THREE.MeshPhysicalMaterial({ color: 0xe8ecef, roughness: .4, clearcoat: 1, clearcoatRoughness: .1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  { const zz = range(.98, 2.06, 24), st = (z, j, o) => { o[0] = lerp(.17, -.17, j / 4); o[1] = topY(z) + .04 * smooth(2.17, 1.6, z) + .004; }; add(loft(zz, 4, st, () => 0), [white]);
    const zr = range(-.8, .28, 16), sr = (z, j, o) => { o[0] = lerp(.17, -.17, j / 4); o[1] = roofY(z) + .026; }; add(loft(zr, 4, sr, () => 0), [white]);
    const zt = range(-2.04, -1.66, 8), str = (z, j, o) => { o[0] = lerp(.17, -.17, j / 4); o[1] = topY(z) + .039; }; add(loft(zt, 4, str, () => 0), [white]); }

  // lamps
  const lampM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf2ff, emissiveIntensity: 5 }), lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .22, roughness: .02, envMapIntensity: 2.5 });
  const brakeM = new THREE.MeshStandardMaterial({ color: 0x3a0204, emissive: 0xff0a06, emissiveIntensity: 1, roughness: .25 });
  for (const sx of [-1, 1]) { const hx = sx * .60, hz = 1.985; add(box(.30, .115, .16, .04), black, hx, .625, hz - .02, -.28, sx * .42); for (const d of [-.07, .07]) add(new THREE.SphereGeometry(.036, 16, 10), lampM, hx + d, .628, hz + .055 - sx * d * .45); add(box(.31, .12, .17, .045), lens, hx, .626, hz - .012, -.28, sx * .42);
    add(box(.38, .085, .05, .02), black, sx * .56, .80, -2.11, 0, sx * .12); add(box(.34, .03, .05, .012), brakeM, sx * .56, .815, -2.122, 0, sx * .12); add(box(.34, .018, .05, .008), brakeM, sx * .56, .775, -2.122, 0, sx * .12); }
  add(box(.3, .02, .02, .006), brakeM, 0, 1.262, -2.05); add(box(.74, .075, .05, .015), black, 0, .80, -2.115); add(box(.46, .11, .02, .008), white, 0, .56, -2.128);
  for (const x of [-.36, -.13, .13, .36]) { const p = add(new THREE.CylinderGeometry(.092, .07, .09, 22), black, x, .80, 2.03, Math.PI / 2); add(new THREE.CircleGeometry(.08, 22), lampM, x, .80, 2.077); p.castShadow = false; } add(box(.95, .03, .05, .01), black, 0, .70, 2.02);

  // spotlights with shadows + faint beam cones
  const spots = [], beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: .05 } },
    vertexShader: 'varying vec2 u; varying float f; void main(){u=uv; vec4 m=modelViewMatrix*vec4(position,1.); f=abs(dot(normalize(normalMatrix*normal),normalize(-m.xyz))); gl_Position=projectionMatrix*m;}',
    fragmentShader: 'uniform float k; varying vec2 u; varying float f; void main(){ gl_FragColor=vec4(vec3(.85,.93,1.)*k*u.y*u.y*u.y*f*f,1.);}' });
  if (lamps) for (const sx of [-1, 1]) { const s = new THREE.SpotLight(0xe6efff, 260, 75, .42, .7, 1.5); s.position.set(sx * .6, .66, 2.15); s.target.position.set(sx * 1.1, -.5, 20); s.castShadow = true; s.shadow.mapSize.set(512, 512); s.shadow.bias = -.0006; s.shadow.normalBias = .03; s.shadow.camera.near = .4; s.shadow.camera.far = 60; body.add(s, s.target); spots.push(s);
    const b = new THREE.Mesh(new THREE.ConeGeometry(1.7, 9, 28, 1, true), beamM); b.rotation.x = -Math.PI / 2 + .03; b.position.set(sx * .62, .55, 2.1 + 4.5); body.add(b); }

  // wheels
  const tread = canvasTexture(128, 128, (c, w) => { c.fillStyle = '#777'; c.fillRect(0, 0, w, w); c.fillStyle = '#222'; for (let y = 0; y < 128; y += 16) { c.fillRect(0, y, 54, 5); c.fillRect(74, y + 8, 54, 5); } c.fillRect(30, 0, 5, 128); c.fillRect(93, 0, 5, 128); c.fillRect(62, 0, 5, 128); }); tread.colorSpace = THREE.NoColorSpace; tread.wrapS = tread.wrapT = THREE.RepeatWrapping; tread.repeat.set(1, 10);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: .9, bumpMap: tread, bumpScale: 3 }), rimM = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, metalness: .6, roughness: .3 }), disc = new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 1, roughness: .35 }), cal = new THREE.MeshStandardMaterial({ color: 0xd8a400, roughness: .4 });
  const R = C.wheelRadius, tp = [[.215,-.10],[.29,-.115],[.318,-.108],[R,-.085],[R,-.04],[R,.04],[R,.085],[.318,.108],[.29,.115],[.215,.10]].map(a => new THREE.Vector2(...a)), tyre = new THREE.LatheGeometry(tp, 44).rotateZ(-Math.PI / 2), rim = new THREE.LatheGeometry([[.10,.02],[.19,.03],[.205,.075],[.222,.10],[.222,-.10],[.2,-.08]].map(a => new THREE.Vector2(...a)), 36).rotateZ(-Math.PI / 2);
  const wheels = [[1,C.frontZ],[-1,C.frontZ],[1,C.rearZ],[-1,C.rearZ]].map(([sx, z]) => { const hub = new THREE.Group(), spin = new THREE.Group(); root.add(hub); hub.add(spin); const rm2 = Object.assign(rimM.clone(), { side: THREE.DoubleSide });
    add(tyre, rubber, 0, 0, 0, 0, 0, 0, spin); add(rim, rm2, 0, 0, 0, 0, sx > 0 ? 0 : Math.PI, 0, spin); for (let i = 0; i < 7; i++) { const s = add(box(.03, .165, .042, .01), rimM, sx * .055, 0, 0, 0, 0, 0, spin), a = i / 7 * 6.28318; s.position.y = Math.cos(a) * .118; s.position.z = Math.sin(a) * .118; s.rotation.x = a; }
    add(new THREE.CylinderGeometry(.045, .05, .06, 18), rimM, sx * .06, 0, 0, 0, 0, Math.PI / 2, spin); add(new THREE.CylinderGeometry(.155, .155, .022, 30), disc, -sx * .01, 0, 0, 0, 0, Math.PI / 2, spin); add(box(.06, .13, .07, .015), cal, -sx * .01, .06, z > 0 ? -.125 : .125, z > 0 ? -.5 : .5, 0, 0, hub); return { hub, spin, x: sx * C.wheelX, z }; });
  bake(body); for (const w of wheels) { bake(w.spin); bake(w.hub); }
  return { root, body, wheels, spots, lampM, brakeM, beamM, paint, exhaust: new THREE.Vector3(.48, .33 - C.comHeight, -2.28) };
}
