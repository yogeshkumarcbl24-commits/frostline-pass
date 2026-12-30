export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const P = new Float32Array(65536); { const r = rng(7); for (let i = 0; i < 65536; i++) P[i] = r(); }
const at = (x, y) => P[((y & 255) << 8) | (x & 255)];
// Value noise. `per` makes it tile every `per` cells.
export function vnoise(x, y, per = 256) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  const m = a => ((a % per) + per) % per, x0 = m(xi), x1 = m(xi + 1), y0 = m(yi), y1 = m(yi + 1);
  return lerp(lerp(at(x0, y0), at(x1, y0), u), lerp(at(x0, y1), at(x1, y1), u), v);
}
export function fbm(x, y, oct = 5, per = 256) {
  let a = .5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x + i * 17, y + i * 31, per); n += a; a *= .5; x *= 2; y *= 2; per *= 2; }
  return s / n;
}
export function ridged(x, y, oct = 5) {
  let a = .5, s = 0, n = 0, w = 1;
  for (let i = 0; i < oct; i++) { let r = 1 - Math.abs(2 * vnoise(x + i * 13, y + i * 29) - 1); r *= r; s += a * r * w; w = clamp(r * 1.6, 0, 1); n += a; a *= .5; x *= 2.05; y *= 2.05; }
  return s / n;
}
// Distance to nearest cell edge (cracks), tiling.
export function cracks(x, y, per) {
  let a = 9, b = 9; const xi = Math.floor(x), yi = Math.floor(y), m = v => ((v % per) + per) % per;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const cx = xi + i, cy = yi + j, d = Math.hypot(cx + at(m(cx), m(cy)) - x, cy + at(m(cx) + 97, m(cy) + 41) - y);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  } return b - a;
}
