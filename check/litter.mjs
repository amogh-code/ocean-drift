// Release bottles evenly over the whole ocean and let the same two years of currents repeat three times.
// Writes data/litter.bin: snapshots every 20 days, Int16 lat*400 then lon*180, as deltas in split bytes.
import { fork } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { deflateRawSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { load, mask } from './load.mjs'; import { Sea, flock, THINGS } from '../js/sea.js';
const PARTS = 4, LOOPS = 3, EVERY = 4, SEEDS = 8200, part = process.argv[2];
if (part === undefined) {
  const got = await Promise.all([0, 1, 2, 3].map(p => new Promise(ok => fork(fileURLToPath(import.meta.url), [p]).on('message', ok))));
  const T = got[0].snaps.length, n = got.reduce((a, g) => a + g.snaps[0].length / 2, 0), a = new Int16Array(T * n * 2); let o = 0;
  for (let t = 0; t < T; t++) for (const c of [0, 1]) for (const g of got) { const m = g.snaps[t].length / 2; for (let i = 0; i < m; i++) a[o++] = Math.round(g.snaps[t][c * m + i] * (c ? 180 : 400)); }
  const b = new Uint8Array(a.length * 2), L = 2 * n; for (let i = 0; i < a.length; i++) { const v = i < L ? a[i] : a[i] - a[i - L]; b[i] = v & 255; b[a.length + i] = (v >> 8) & 255; }
  const z = deflateRawSync(b, { level: 9 }); writeFileSync(new URL('../data/litter.bin', import.meta.url), Buffer.concat([Buffer.from(new Uint32Array([T, n]).buffer), z])); console.log(T, 'snapshots', n, 'bottles', (z.length / 1e6).toFixed(2), 'MB');
} else {
  const P = []; for (let i = 0; i < SEEDS; i++) { const la = Math.asin(1 - 2 * (i + .5) / SEEDS) * 180 / Math.PI, lo = ((i * 137.50776) % 360) - 180, s = new Sea(mask); if (Math.abs(la) < 66 && s.water(la, lo) > .9 && i % PARTS == part) P.push([la, lo]); }
  const sea = new Sea(mask), f = flock(P.length, 0, 0, THINGS.bottle.wind, { calm: 0, seed: 77 + +part }); P.forEach(([a, b], i) => { f.lat[i] = a; f.lon[i] = b; });
  const snaps = [[...f.lat, ...f.lon]]; let n = 0;
  for (let l = 0; l < LOOPS; l++) { for (let k = 0; k < 145; k++) { for (const q of [k, k + 1]) if (!sea.frames.has(q)) sea.frames.set(q, load(q)); sea.carry(f, 2.5 + 5 * k, 7.5 + 5 * k, .25); sea.frames.delete(k); if (++n % EVERY == 0) snaps.push([...f.lat, ...f.lon]); } sea.frames.clear(); }
  process.send({ snaps }, () => process.exit());
}
