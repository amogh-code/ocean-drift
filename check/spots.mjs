// Gather check/tmp/*.json into data/spots.json (a day per winning spot, 0 where it fails).
import { readFileSync, writeFileSync } from 'node:fs'; import { MISSIONS } from '../js/missions.js';
const rd = n => JSON.parse(readFileSync(new URL(`tmp/${n}.json`, import.meta.url))), out = {};
for (const m of MISSIONS) { const a = rd(m.months ? m.id + 0 : m.id); out[m.id] = { at: a.map(p => [p[0], p[1]]), day: m.months ? Array.from({ length: 12 }, (_, k) => rd(m.id + k).map(p => p[2])) : [a.map(p => p[2])] }; }
writeFileSync(new URL('../data/spots.json', import.meta.url), JSON.stringify(out));
