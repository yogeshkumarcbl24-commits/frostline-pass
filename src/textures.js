import * as THREE from 'three';
import { vnoise, fbm, cracks, clamp, rng } from './noise.js';

function tex(data, w, h, aniso = 8) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
// Packed PBR tile: RG = tangent normal, B = height (drives albedo), A = roughness variation.
function packed(n, strength, height) {
  const H = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = height(x / n, y / n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const g = (a, b) => H[((b + n) % n) * n + (a + n) % n], i = (y * n + x) * 4;
    const dx = (g(x - 1, y) - g(x + 1, y)) * strength, dy = (g(x, y - 1) - g(x, y + 1)) * strength, l = Math.hypot(dx, dy, 1);
    d[i] = (dx / l * .5 + .5) * 255; d[i + 1] = (dy / l * .5 + .5) * 255;
    d[i + 2] = clamp(H[y * n + x], 0, 1) * 255; d[i + 3] = vnoise(x / n * 64, y / n * 64, 64) * 255;
  }
  return tex(d, n, n);
}
export function makeTextures() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4;
    d[i] = clamp((fbm(u * 4, v * 4, 5, 4) - .5) * 1.7 + .5, 0, 1) * 255; d[i + 1] = fbm(u * 24, v * 24, 3, 24) * 255;
    d[i + 2] = clamp(cracks(u * 7 + .3 * fbm(u * 8, v * 8, 3, 8), v * 7, 7) * 6, 0, 1) * 255; d[i + 3] = r() * 255;
  }
  return {
    noise: tex(d, n, n),
    snow: packed(512, 9, (u, v) => .55 * fbm(u * 8, v * 8, 4, 8) + .3 * fbm(u * 40, v * 40, 3, 40) + .15 * vnoise(u * 150, v * 150, 150)),
    rock: packed(512, 15, (u, v) => { const w = fbm(u * 6, v * 6, 4, 6); const a = 1 - Math.abs(2 * fbm(u * 4 + w * .8, v * 12 + w * 2, 5, 12) - 1); return clamp(.62 * Math.pow(a, 2.2) + .26 * fbm(u * 10, v * 30, 4, 30) + .12 * fbm(u * 60, v * 60, 2, 60), 0, 1); }),
    gravel: packed(512, 11, (u, v) => .22 * clamp(cracks(u * 70, v * 70, 70) * 1.6, 0, 1) + .45 * fbm(u * 90, v * 90, 2, 90) + .33 * fbm(u * 10, v * 10, 4, 10))
  };
}
export function flakeTexture() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(5);
  for (let i = 0; i < n * n; i++) { d[i * 4] = 127 + (r() - .5) * 56; d[i * 4 + 1] = 127 + (r() - .5) * 56; d[i * 4 + 2] = 250; d[i * 4 + 3] = 255; }
  const t = tex(d, n, n); t.repeat.set(5, 5); return t;
}
export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
