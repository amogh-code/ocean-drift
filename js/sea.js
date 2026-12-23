// The sea: unpacks real currents and carries things on them.
// Runs unchanged in the browser worker, in the tests and in the buoy check.

export const NX = 1440, NY = 672, LAT0 = -78, RES = 0.25, STEP = 5, FRAMES = 146;
export const T_MIN = 2.5, T_MAX = 2.5 + STEP * (FRAMES - 1);       // days since 2024-12-23
export const DAY0 = Date.UTC(2024, 11, 23);
export const EARTH = 6371;                                          // km
const LEV = 4, Q = 0.05, WQ = 0.2, WX = 180, WY = 91;
const A = -1.586134342, B = -0.05298011854, G = 0.8829110762, D = 0.4435068522, K = 1.149604398;

export async function inflate(buf) {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// Undo one level of the CDF 9/7 wavelet: columns wrap round the globe, rows mirror at the ends.
function unlift(a, h, w, tmp) {
  const h2 = h >> 1, w2 = w >> 1;
  const row = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const o = y * NX;
    for (let x = 0; x < w2; x++) { row[2 * x] = a[o + x] / K; row[2 * x + 1] = a[o + w2 + x] * K; }
    for (let x = 0; x < w; x += 2) row[x] -= D * (row[x + 1] + row[x ? x - 1 : w - 1]);
    for (let x = 1; x < w; x += 2) row[x] -= G * (row[x - 1] + row[x + 1 < w ? x + 1 : 0]);
    for (let x = 0; x < w; x += 2) row[x] -= B * (row[x + 1] + row[x ? x - 1 : w - 1]);
    for (let x = 1; x < w; x += 2) row[x] -= A * (row[x - 1] + row[x + 1 < w ? x + 1 : 0]);
    a.set(row, o);
  }
  for (let y = 0; y < h2; y++) for (let x = 0; x < w; x++) {
    tmp[2 * y * w + x] = a[y * NX + x] / K; tmp[(2 * y + 1) * w + x] = a[(y + h2) * NX + x] * K;
  }
  const step = (start, k) => {
    for (let y = start; y < h; y += 2) {
      const up = (y ? y - 1 : 1) * w, dn = (y + 1 < h ? y + 1 : h - 2) * w, o = y * w;
      for (let x = 0; x < w; x++) tmp[o + x] -= k * (tmp[up + x] + tmp[dn + x]);
    }
  };
  step(0, D); step(1, G); step(0, B); step(1, A);
  for (let y = 0; y < h; y++) a.set(tmp.subarray(y * w, y * w + w), y * NX);
}

// raw bytes -> { c: Int16 mm/s [u plane, v plane], w: Float32 wind m/s [u, v] on a 2 degree grid }
export function unpack(raw, mask) {
  const N = NX * NY, c = new Int16Array(2 * N), a = new Float32Array(N), tmp = new Float32Array(N);
  let p = 0; const s8 = new Int8Array(raw.buffer, raw.byteOffset, raw.length);
  for (let k = 0; k < 2; k++) {
    let h = NY >> LEV, w = NX >> LEV; const n = h * w;
    for (let i = 0; i < n; i++) a[((i / w) | 0) * NX + i % w] = (raw[p + i] | (s8[p + n + i] << 8)) * Q;
    p += 2 * n;
    for (let l = 0; l < LEV; l++) {
      for (const [dy, dx] of [[0, w], [h, 0], [h, w]]) for (let y = 0; y < h; y++) {
        const o = (y + dy) * NX + dx;
        for (let x = 0; x < w; x++) { const q = s8[p++]; a[o + x] = q ? (q + (q > 0 ? 0.35 : -0.35)) * Q : 0; }
      }
      h *= 2; w *= 2; unlift(a, h, w, tmp);
    }
    for (let i = 0; i < N; i++) c[k * N + i] = mask[i] ? Math.round(a[i] * 1000) : 0;
  }
  const w = new Float32Array(2 * WX * WY);
  for (let i = 0; i < w.length; i++) w[i] = s8[p + i] * WQ;
  return { c, w };
}

export function unpackMask(raw) {
  const m = new Uint8Array(NX * NY);
  for (let i = 0; i < m.length; i++) m[i] = (raw[i >> 3] >> (i & 7)) & 1;
  return m;
}

// What floats, and how hard the wind pushes it (share of wind speed).
// The bottle's number is fitted to buoys that lost their sea anchor; see check/.
export const THINGS = {
  bottle: { name: 'Glass bottle', wind: 0.0146 },
  duck: { name: 'Rubber duck', wind: 0.035 },
  deep: { name: 'Just the water', wind: 0 },
};
const TURN = 5 * Math.PI / 180, CT = Math.cos(TURN), ST = Math.sin(TURN);   // the push bends a little, right in the north

// Small random gusts the 25 km grid cannot see; size and memory fitted to the buoys.
export const NOISE = { size: 0.10, days: 4 };

export class Sea {
  constructor(mask) { this.mask = mask; this.frames = new Map(); this.out = new Float64Array(3); }

  // share of open water around a point, 0 on land to 1 at sea
  water(lat, lon) {
    const y = (lat - LAT0) / RES, x = (((lon % 360) + 360) % 360) / RES, j = Math.floor(y), i = Math.floor(x), fy = y - j, fx = x - i;
    if (j < 0 || j >= NY - 1) return j < 0 ? 0 : 1;
    const i1 = (i + 1) % NX, m = this.mask, a = j * NX, b = a + NX, i0 = i % NX;
    return (1 - fy) * ((1 - fx) * m[a + i0] + fx * m[a + i1]) + fy * ((1 - fx) * m[b + i0] + fx * m[b + i1]);
  }

  // current + wind push at a point, m/s. t in days. Needs the two frames around t.
  velocity(t, lat, lon, wind) {
    const o = this.out, N = NX * NY;
    const kt = Math.max(0, Math.min(FRAMES - 1, (t - T_MIN) / STEP)), k0 = Math.min(FRAMES - 2, Math.floor(kt)), f = kt - k0;
    const F0 = this.frames.get(k0), F1 = this.frames.get(k0 + 1);
    const y = Math.max(0, Math.min(NY - 1.001, (lat - LAT0) / RES)), lon3 = ((lon % 360) + 360) % 360, x = lon3 / RES;
    const j = Math.floor(y), i = Math.floor(x) % NX, i1 = (i + 1) % NX, fy = y - j, fx = x - Math.floor(x), a = j * NX, b = a + NX, m = this.mask;
    const w00 = (1 - fy) * (1 - fx) * m[a + i], w01 = (1 - fy) * fx * m[a + i1], w10 = fy * (1 - fx) * m[b + i], w11 = fy * fx * m[b + i1];
    const w = w00 + w01 + w10 + w11;
    let u = 0, v = 0;
    if (w > 1e-6) {
      const p = F0.c, q = F1.c, g = 1 - f, z = 0.001 / w;
      u = z * (g * (w00 * p[a + i] + w01 * p[a + i1] + w10 * p[b + i] + w11 * p[b + i1]) + f * (w00 * q[a + i] + w01 * q[a + i1] + w10 * q[b + i] + w11 * q[b + i1]));
      const c = N + a, d = N + b;
      v = z * (g * (w00 * p[c + i] + w01 * p[c + i1] + w10 * p[d + i] + w11 * p[d + i1]) + f * (w00 * q[c + i] + w01 * q[c + i1] + w10 * q[d + i] + w11 * q[d + i1]));
    }
    if (wind) {
      const wy = Math.min(WY - 1.001, (lat + 90) / 2), wx = lon3 / 2, J = Math.floor(wy), I = Math.floor(wx) % WX, I1 = (I + 1) % WX, gy = wy - J, gx = wx - Math.floor(wx);
      const e = J * WX, h = e + WX, M = WX * WY, p = F0.w, q = F1.w;
      const at = (r, s) => (1 - gy) * ((1 - gx) * r[s + e + I] + gx * r[s + e + I1]) + gy * ((1 - gx) * r[s + h + I] + gx * r[s + h + I1]);
      const U = (1 - f) * at(p, 0) + f * at(q, 0), V = (1 - f) * at(p, M) + f * at(q, M), s = lat > 0 ? -ST : ST;
      u += wind * (CT * U - s * V); v += wind * (s * U + CT * V);
    }
    o[0] = u; o[1] = v; o[2] = w; return o;
  }

  // Carry a flock from t0 to t1 (inside loaded frames). Stranded members stay where they are.
  carry(f, t0, t1, dt = 0.125) {
    const n = Math.max(1, Math.round((t1 - t0) / dt)), h = (t1 - t0) / n, S = 86.4 / EARTH * 180 / Math.PI, R = Math.PI / 180;
    const r = Math.exp(-Math.abs(h) / NOISE.days), q = Math.sqrt(1 - r * r) * NOISE.size;
    for (let i = 0; i < f.n; i++) {
      if (f.ashore[i] >= 0) continue;
      let la = f.lat[i], lo = f.lon[i], pu = f.pu[i], pv = f.pv[i], t = t0;
      for (let s = 0; s < n; s++, t += h) {
        let o = this.velocity(t, la, lo, f.wind), c = Math.cos(la * R);
        const lm = la + 0.5 * h * (o[1] + pv) * S, om = lo + 0.5 * h * (o[0] + pu) * S / c;
        o = this.velocity(t + h / 2, lm, om, f.wind); c = Math.cos(lm * R);
        const a = la + h * (o[1] + pv) * S, b = lo + h * (o[0] + pu) * S / c;
        if (this.water(a, b) < 0.4) { la = a; lo = b; f.ashore[i] = t + h; break; }
        la = Math.min(89.5, a); lo = b;
        if (i >= f.calm) { pu = r * pu + q * gauss(f); pv = r * pv + q * gauss(f); }
      }
      f.lat[i] = la; f.lon[i] = ((lo + 540) % 360) - 180; f.pu[i] = pu; f.pv[i] = pv;
    }
  }
}

// n copies of one thing. The first `calm` of them feel only the mapped currents and wind.
export function flock(n, lat, lon, wind, { calm = 1, seed = 1, spread = 0 } = {}) {
  const f = { n, calm, wind, seed: seed >>> 0, lat: new Float64Array(n).fill(lat), lon: new Float64Array(n).fill(lon), pu: new Float64Array(n), pv: new Float64Array(n), ashore: new Float32Array(n).fill(-1) };
  for (let i = calm; i < n; i++) {
    f.pu[i] = NOISE.size * gauss(f); f.pv[i] = NOISE.size * gauss(f);
    if (spread) { f.lat[i] += spread * gauss(f) / 111; f.lon[i] += spread * gauss(f) / 111 / Math.cos(lat * Math.PI / 180); }
  }
  return f;
}

function rnd(f) { f.seed = (f.seed + 0x6D2B79F5) >>> 0; let t = f.seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function gauss(f) { return Math.sqrt(-2 * Math.log(1 - rnd(f))) * Math.cos(2 * Math.PI * rnd(f)); }

export function km(a, b, c, d) {
  const R = Math.PI / 180, h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const frameOf = t => Math.max(0, Math.min(FRAMES - 2, Math.floor((t - T_MIN) / STEP)));
