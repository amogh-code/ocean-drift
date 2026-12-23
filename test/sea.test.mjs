import test from 'node:test'; import assert from 'node:assert/strict';
import { Sea, flock, km, NX, NY, THINGS, NOISE, EARTH } from '../js/sea.js';
import { openSea, mask } from '../check/load.mjs';
const N = NX * NY, open = new Uint8Array(N).fill(1);
const made = (fn, wind = [0, 0]) => { const c = new Int16Array(2 * N); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const [u, v] = fn(-78 + j / 4, i / 4); c[j * NX + i] = Math.round(u * 1000); c[N + j * NX + i] = Math.round(v * 1000); }
  const w = new Float32Array(2 * 180 * 91); w.fill(wind[0], 0, 180 * 91); w.fill(wind[1], 180 * 91); const s = new Sea(open); s.frames.set(0, { c, w }); s.frames.set(1, { c, w }); return s; };
test('a steady 0.5 m/s eastward stream moves 43.2 km a day', () => {
  const s = made(() => [0.5, 0]), f = flock(1, 0, 179, 0); s.carry(f, 2.5, 7.5);
  assert.ok(Math.abs(km(0, 179, f.lat[0], f.lon[0]) - 216) < 0.5); assert.ok(f.lon[0] < -178, 'crosses the date line');
});
test('one lap of a spinning sea comes back to where it started', () => {
  const w = 2 * Math.PI / (5 * 86400), R = Math.PI / 180, a = 3 * R; // rigid turn about 20N 40E
  const s = made((la, lo) => [w * EARTH * 1000 * (la - 20) * R * -1, w * EARTH * 1000 * (lo - 40) * R * Math.cos(20 * R)].map(v => Math.max(-30, Math.min(30, v))));
  const f = flock(1, 22, 40, 0); s.carry(f, 2.5, 7.5, 0.05); assert.ok(km(22, 40, f.lat[0], f.lon[0]) < 12, `${km(22, 40, f.lat[0], f.lon[0])} km`);
});
test('wind alone pushes a bottle at its share of the wind speed, bent right in the north and left in the south', () => {
  for (const la of [30, -30]) { const s = made(() => [0, 0], [10, 0]), f = flock(1, la, 10, THINGS.bottle.wind); s.carry(f, 2.5, 7.5);
    assert.ok(Math.abs(km(la, 10, f.lat[0], f.lon[0]) - 0.146 * 86.4 * 5) < 1); assert.ok((f.lat[0] - la) * Math.sign(la) < 0); }
});
test('the random part spreads as its size and memory say', () => {
  const s = made(() => [0, 0]), f = flock(4000, 0, 0, 0, { calm: 0 }); s.carry(f, 2.5, 7.5, 0.25);
  const sd = Math.sqrt(f.lat.reduce((a, v) => a + v * v, 0) / 4000) * 111.2, T = NOISE.days, L = 5, want = 86.4 * NOISE.size * Math.sqrt(2 * T * (L - T * (1 - Math.exp(-L / T))));
  assert.ok(Math.abs(sd / want - 1) < 0.05, `${sd} vs ${want}`);
});
test('same drop, same seed, same journey', () => { const s = openSea(0, 1), go = () => { const f = flock(20, 10, 65, 0.0146, { seed: 9 }); s.carry(f, 2.5, 7.5); return [...f.lat, ...f.lon]; }; assert.deepEqual(go(), go()); });
test('halving the time step barely changes a month in the Gulf Stream', () => { const s = openSea(0, 7), go = d => { const f = flock(1, 36, -72, 0.0146); s.carry(f, 2.5, 32.5, d); return f; }; const a = go(.125), b = go(.03125); assert.ok(km(a.lat[0], a.lon[0], b.lat[0], b.lon[0]) < 25, String(km(a.lat[0], a.lon[0], b.lat[0], b.lon[0]))); });
test('known currents run the right way', () => { const s = openSea(0, 1); const u = (la, lo) => [...s.velocity(5, la, lo, 0)];
  assert.ok(Math.max(...[36, 36.5, 37, 37.5, 38].map(y => u(y, -70)[0])) > 0.6, 'Gulf Stream east'); assert.ok(u(-56, 150)[0] > 0, 'Southern Ocean east'); assert.ok(Math.max(...[34, 34.5, 35, 35.5].map(y => u(y, 143)[0])) > 0.5, 'Kuroshio east'); });
test('land and water are where they should be', () => { const s = new Sea(mask); for (const [la, lo] of [[20, 78], [48, 2], [-25, 133], [40, -100]]) assert.equal(s.water(la, lo), 0); for (const [la, lo] of [[0, -30], [15, 65], [-50, 100], [40, -180], [40, 180]]) assert.equal(s.water(la, lo), 1); });
