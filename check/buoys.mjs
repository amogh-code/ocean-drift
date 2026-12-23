// Drop a bottle beside every held-out real buoy and measure how far apart they end up.
// These buoys were never used to set the wind push or the size of the ink cloud.
import { readFileSync, writeFileSync } from 'node:fs';
import { openSea } from './load.mjs';
import { flock, km, THINGS } from '../js/sea.js';
const all = JSON.parse(readFileSync(new URL('buoys.json', import.meta.url))).filter(b => b.test), sea = openSea(0, 36);
const q = (a, p) => { a = [...a].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const rows = [];
for (const [days, step] of [[5, 10], [10, 15], [20, 20], [30, 20], [60, 30]]) {
  const miss = [], stay = [], who = new Set(); let in50 = 0, in90 = 0;
  for (const b of all) for (let s = 0; s + days * 2 < b.lat.length; s += step * 2) {
    if (Math.abs(b.lat[s]) > 70) continue;                       // sea ice: not modelled
    const t = b.t0 + s / 2, f = flock(101, b.lat[s], b.lon[s], THINGS.bottle.wind, { seed: miss.length + 1 });
    sea.carry(f, t, t + days, 0.25);
    const e = s + days * 2, d = km(f.lat[0], f.lon[0], b.lat[e], b.lon[e]); let c = 0;
    for (let i = 1; i < 101; i++) if (km(f.lat[0], f.lon[0], f.lat[i], f.lon[i]) < d) c++;
    if (c < 50) in50++; if (c < 90) in90++;
    miss.push(d); stay.push(km(b.lat[s], b.lon[s], b.lat[e], b.lon[e])); who.add(b.id);
  }
  const n = miss.length;
  rows.push({ days, drops: n, buoys: who.size, miss: Math.round(q(miss, .5)), best25: Math.round(q(miss, .25)), worst25: Math.round(q(miss, .75)), moved: Math.round(q(stay, .5)), closer: Math.round(100 * miss.filter((m, i) => m < stay[i]).length / n), in50: Math.round(100 * in50 / n), in90: Math.round(100 * in90 / n) });
  console.log(rows.at(-1));
}
writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(rows, null, 1));
