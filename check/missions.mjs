// Try every spot for every game, so the game can show afterwards where it would have worked.
// node check/missions.mjs <mission> [month]   prints the share of spots that win; writes check/tmp/*.json
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'; import { inflateRawSync } from 'node:zlib';
import { load, mask } from './load.mjs'; import { Sea, flock, km, THINGS, frameOf, T_MAX } from '../js/sea.js'; import { MISSIONS, TWIN } from '../js/missions.js'; import { World } from '../js/world.js';
const d = new URL('../data/', import.meta.url), W = new World(JSON.parse(readFileSync(new URL('names.json', d))), new Uint8Array(inflateRawSync(readFileSync(new URL('names.bin', d)))));
const M = MISSIONS.find(m => m.id === process.argv[2]), month = +(process.argv[3] || 0), sea = new Sea(mask), P = [];
const gap = M.id === 'monsoon' || M.id === 'europe' ? 1 : 2;
for (let la = -66; la <= 66; la += gap) for (let lo = -180; lo < 180; lo += gap) if (sea.water(la, lo) > .99 && M.zone(la, lo, W.sea(la, lo)) && !(M.away && km(la, lo, M.away[0].lat, M.away[0].lon) < M.away[1])) P.push([la, lo]);
const t0 = M.months ? (Date.UTC(2025, month, 1) - Date.UTC(2024, 11, 23)) / 864e5 : M.start, t1 = Math.min(T_MAX, t0 + M.days), kinds = M.duck ? ['bottle', 'duck'] : M.twins ? ['bottle', 'bottle'] : ['bottle'];
const F = kinds.map((k, i) => { const f = flock(P.length, 0, 0, THINGS[k].wind, { calm: P.length }); P.forEach(([a, b], j) => { f.lat[j] = a + (M.twins && i ? TWIN : 0); f.lon[j] = b; }); f.lap = new Float64Array(P.length); return f; });
const won = new Float32Array(P.length).fill(-1);
for (let t = t0; t < t1 - 1e-6;) {
  const k = frameOf(t + 1e-6), e = Math.min(t1, 2.5 + 5 * (k + 1)); for (const q of [k, k + 1]) if (!sea.frames.has(q)) sea.frames.set(q, load(q)); for (const q of sea.frames.keys()) if (q < k) sea.frames.delete(q);
  for (const f of F) { const old = f.lon.slice(); sea.carry(f, t, e, .125); for (let i = 0; i < f.n; i++) f.lap[i] += ((f.lon[i] - old[i] + 540) % 360) - 180; }
  t = e;
  for (let i = 0; i < P.length; i++) if (won[i] < 0) { const f = F[0], r = { lat: f.lat[i], lon: f.lon[i], day: t - t0, ashore: f.ashore[i] >= 0, continent: W.continent(f.lat[i], f.lon[i]), lap: f.lap[i], apart: F[1] ? km(f.lat[i], f.lon[i], F[1].lat[i], F[1].lon[i]) : 0, lands: new Set(F.filter(g => g.ashore[i] >= 0).map(g => W.country(g.lat[i], g.lon[i]))).size };
    if (M.won(r, km)) won[i] = t - t0; }
}
mkdirSync(new URL('tmp/', import.meta.url), { recursive: true });
const wins = won.reduce((a, v) => a + (v >= 0), 0); writeFileSync(new URL(`tmp/${M.id}${M.months ? month : ''}.json`, import.meta.url), JSON.stringify(P.map((p, i) => [...p, won[i] < 0 ? 0 : Math.round(won[i])])));
console.log(M.id, M.months ? month + 1 : '', `${wins}/${P.length} = ${(100 * wins / P.length).toFixed(1)}%`);
