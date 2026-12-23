// Works off the main thread: fetches and unpacks the currents, then carries every flock through them.
import { Sea, inflate, unpack, unpackMask, flock, frameOf, NX, NY, STEP, FRAMES, T_MAX } from './sea.js';
const base = new URL('../data/', import.meta.url), packed = new Map(), jobs = new Map();
let sea, busy = false, wanted = [];
const grab = k => { if (!packed.has(k)) packed.set(k, fetch(new URL(`f${String(k).padStart(3, '0')}.bin`, base)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(e => { packed.delete(k); throw e; })); return packed.get(k); };
async function frame(k) {
  if (sea.frames.has(k)) { const f = sea.frames.get(k); sea.frames.delete(k); sea.frames.set(k, f); return f; }
  const f = unpack(await inflate(await grab(k)), sea.mask); sea.frames.set(k, f);
  while (sea.frames.size > 10) sea.frames.delete(sea.frames.keys().next().value);
  return f;
}
const ready = fetch(new URL('mask.bin', base)).then(r => r.arrayBuffer()).then(inflate).then(m => { sea = new Sea(unpackMask(m)); postMessage({ mask: sea.mask }); });

async function field(k) {                       // a lighter copy for drawing, half a degree
  const { c } = await frame(k), W = NX / 2, H = NY / 2, o = new Int16Array(W * H * 2), N = NX * NY;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = 2 * y * NX + 2 * x; o[2 * (y * W + x)] = c[a]; o[2 * (y * W + x) + 1] = c[N + a]; }
  postMessage({ field: k, data: o }, [o.buffer]);
}
async function turn() {
  if (busy) return; busy = true; await ready;
  for (;;) {
    try {
      if (wanted.length) { await field(wanted.shift()); continue; }
      let j = null; for (const q of jobs.values()) if (!j || q.t < j.t) j = q;
      if (!j) break;
      const k = frameOf(j.t + 1e-6), end = Math.min(j.t1, 2.5 + STEP * (k + 1));
      for (let a = 2; a < 8 && k + a < FRAMES; a++) grab(k + a).catch(() => {});
      await frame(k); await frame(k + 1); await frame(k);
      const n = Math.max(1, Math.round((end - j.t) * 2)), L = j.flocks.reduce((s, f) => s + f.n, 0), pos = new Float32Array(n * L * 2), t0 = j.t; let o = 0;
      for (let s = 0; s < n; s++) {
        const b = s === n - 1 ? end : j.t + 0.5;
        for (const f of j.flocks) { sea.carry(f, j.t, b); for (let i = 0; i < f.n; i++) { pos[o++] = f.lat[i]; pos[o++] = f.lon[i]; } }
        j.t = b;
      }
      const ashore = Float32Array.from(j.flocks.flatMap(f => [...f.ashore])), done = j.t >= j.t1 - 1e-6;
      if (done) jobs.delete(j.id);
      postMessage({ id: j.id, t0, steps: n, pos, ashore, done }, [pos.buffer, ashore.buffer]);
      await new Promise(r => setTimeout(r));
    } catch (e) { postMessage({ trouble: String(e) }); await new Promise(r => setTimeout(r, 1500)); }
  }
  busy = false;
}
onmessage = ({ data: m }) => {
  if (m.field) { wanted = m.field.slice(); }
  if (m.stop) for (const id of m.stop) jobs.delete(id);
  if (m.go) { const g = m.go; jobs.set(g.id, { id: g.id, t: g.t0, t1: Math.min(T_MAX, g.t1), flocks: g.drops.map((d, i) => flock(d.n, d.lat, d.lon, d.wind, { seed: 11 + i })) }); }
  turn();
};
