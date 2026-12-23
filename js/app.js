import { Globe, v3 } from './globe.js';
import { inflate, km, THINGS, DAY0, T_MIN, T_MAX } from './sea.js';
import { World } from './world.js';
import { MISSIONS, TWIN } from './missions.js';

const $ = s => document.querySelector(s), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const over = $('#over'), ctx = over.getContext('2d'), big = $('#big'), small = $('#small'), acts = $('#acts'), fate = $('#fate');
const INKS = ['#b80f46', '#0b7a75', '#6b2fa0', '#a06a00'], DUCK = '#c79400', SEA = '#9db3b0';
const LAND_INKS = ['#b80f46', '#6b2fa0', '#0b7a75', '#a06a00', '#111'];
const data = (f, how) => fetch(new URL('../data/' + f, import.meta.url)).then(r => { if (!r.ok) throw new Error(f); return how === 'json' ? r.json() : r.arrayBuffer(); });

let globe, world, t = T_MIN, playing = false, rate = 8, mode = 'home', drops = [], nextId = 1, mission = null, misses = 0, reveal = null, rings = [], race = null, litter = null, spots = null, month = 10, note = '', hover = null, stuck = false;
let follow = null, goal = { lat: 8, lon: 72, zoom: 1 }, spin = true, lastTouch = 0;
const won = new Set(JSON.parse(localStorage.getItem('drift-won') || '[]'));

// ---------- start ----------
try { globe = new Globe($('#globe')); } catch { big.textContent = 'This needs WebGL 2.'; small.textContent = 'Try a newer browser.'; throw new Error('no webgl2'); }
globe.lat = goal.lat; globe.lon = goal.lon; globe.axes();
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let maskReady; const masked = new Promise(r => maskReady = r);
worker.onmessage = ({ data: m }) => {
  if (m.mask) { globe.setMask(m.mask); maskReady(); }
  else if (m.field !== undefined) { globe.fields.set(m.field, m.data); for (const k of globe.fields.keys()) if (globe.fields.size > 6 && Math.abs(k - frameNow()) > 3) globe.fields.delete(k); stuck = false; }
  else if (m.trouble) stuck = true;
  else if (m.id) take(m);
};
const frameNow = () => Math.max(0, Math.min(144, Math.floor((t - T_MIN) / 5)));
let asked = -1; function fields() { const k = frameNow(); if (k === asked) return; asked = k; const w = [k, k + 1, k + 2].filter(q => q < 146 && !globe.fields.has(q)); if (w.length) worker.postMessage({ field: w }); }
const got = Promise.all([data('land.bin').then(inflate).then(b => globe.setLand(b)), Promise.all([data('names.json', 'json'), data('names.bin').then(inflate)]).then(([n, g]) => { world = new World(n, g); }), masked]);
got.then(() => { thumbs(); fromLink(); }).catch(() => { small.textContent = 'The sea did not load. Check the connection and reload.'; });

// ---------- words ----------
const when = d => new Date(DAY0 + d * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const num = n => Math.round(n).toLocaleString('en-US'), theSea = s => /^(The|Bay|Gulf|Strait|Sea |Golf|R|Gran)/.test(s) || /(Ocean|Sea|Passage|Strait|Channel|Bight|Bay|Reef|Sound)$/.test(s) ? 'the ' + s.replace(/^The /, '') : s;
function say(a, b = '', buttons = []) {
  if (big.textContent !== a) big.textContent = a; small.textContent = b; acts.replaceChildren(...buttons.map(([txt, fn, quiet]) => { const e = document.createElement('button'); e.dataset.touch = ''; e.textContent = txt; if (quiet) e.className = 'quiet'; e.onclick = fn; return e; }));
}
const place = (la, lo) => { const c = world.country(la, lo), n = world.town(la, lo, 120); return n ? `near ${n.name}, ${c}` : c === 'Antarctica' ? 'on Antarctica' : `on an empty coast of ${c}`; };

// ---------- drops ----------
function drop(la, lo, kind = 'bottle', o = {}) {
  const set = o.set || [{ kind, lat: la, lon: lo, n: 1 + (o.ink ?? 300) }], t0 = o.t0 ?? t, id = nextId++;
  const d = { id, t0, set, L: set.reduce((s, q) => s + q.n, 0), S: [], done: false, color: INKS[(id - 1) % INKS.length], lap: [0], way: [0], from: [la, lo] };
  drops.push(d); worker.postMessage({ go: { id, t0, t1: t0 + (o.days || 800), drops: set.map(q => ({ lat: q.lat, lon: q.lon, n: q.n, wind: THINGS[q.kind].wind })) } });
  rings.push({ la, lo, at: performance.now(), color: d.color }); lastTouch = performance.now(); return d;
}
function take(m) {
  const d = drops.find(q => q.id === m.id); if (!d) return; const w = d.L * 2; for (let i = 0; i < m.steps; i++) d.S.push(m.pos.subarray(i * w, i * w + w)); d.ashore = m.ashore; d.done = m.done;
  while (d.lap.length <= d.S.length) { const i = d.lap.length, a = i > 1 ? d.S[i - 2] : null, b = d.S[i - 1], la = a ? a[0] : d.from[0], lo = a ? a[1] : d.from[1]; d.lap.push(d.lap[i - 1] + ((b[1] - lo + 540) % 360) - 180); d.way.push(d.way[i - 1] + km(la, lo, b[0], b[1])); }
}
const upTo = d => d.t0 + d.S.length / 2;
function at(d, i, time = t) {                    // where member i was at a time
  if (!d.S.length || time <= d.t0) { let k = i; for (const q of d.set) { if (k < q.n) return [q.lat, q.lon]; k -= q.n; } }
  const s = Math.min(d.S.length, (time - d.t0) * 2), a = Math.floor(s), f = s - a, B = d.S[Math.min(d.S.length - 1, a)], b1 = B[2 * i], b2 = B[2 * i + 1]; let a1, a2;
  if (a === 0) { let k = i; for (const q of d.set) { if (k < q.n) { a1 = q.lat; a2 = q.lon; break; } k -= q.n; } } else { a1 = d.S[a - 1][2 * i]; a2 = d.S[a - 1][2 * i + 1]; }
  return [a1 + (b1 - a1) * f, a2 + (((b2 - a2 + 540) % 360) - 180) * f];
}
const landed = (d, i) => d.ashore && d.ashore[i] >= 0 && d.ashore[i] <= t;
const head = d => { let k = 0; return d.set.map(q => { const i = k; k += q.n; return i; }); };
function clear() { if (drops.length) worker.postMessage({ stop: drops.map(d => d.id) }); drops = []; follow = null; reveal = null; race = null; fate.hidden = true; $('#note').hidden = true; $('#months').hidden = true; document.querySelectorAll('.letter').forEach(e => e.remove()); }
function setMode(m) { mode = m; document.body.dataset.mode = m; $('#home').hidden = m === 'home'; $('#time').style.visibility = m === 'litter' ? 'hidden' : ''; if (window.Amogh) Amogh.tuck(innerWidth <= 760 && m !== 'home'); }
function home() { clear(); litter && (litter.on = false); mission = null; note = ''; globe.setZone(null); playing = false; t = T_MIN; setMode('home'); say('Drop a bottle.', 'Real currents take it from there.', [['Drop one for me', demo]]); goal = { lat: 8, lon: globe.lon, zoom: 1 }; spin = true; marks(); }

function freeDrop(la, lo, kind) {
  if (!globe.wet(la, lo)) return dry(la, lo);
  if (drops.length > 3) { worker.postMessage({ stop: [drops[0].id] }); drops.shift(); }
  if (t > T_MAX - 60) t = T_MIN;
  document.querySelectorAll('.letter').forEach(e => e.remove()); $('#note').hidden = true;
  const d = drop(la, lo, kind, { ink: drops.length ? 100 : 300 }); d.kind = kind; follow = d; setMode('voyage'); playing = true; rate = 8; spin = false; d.free = true;
}
function dry(la, lo) { rings.push({ la, lo, at: performance.now(), dry: true }); if (!mission) small.textContent = 'That is land. Aim for the pale part.'; else small.textContent = 'That is land.'; }
function demo() { t = (Date.UTC(2025, 10, 1) - DAY0) / 864e5; freeDrop(19, 68, 'bottle'); }

// ---------- games ----------
const EXTRA = [{ id: 'race', say: 'Beat the sea.', view: [20, -40] }, { id: 'litter', say: 'Litter the ocean.', view: [30, -150] }];
function start(id) {
  if (!world) return; clear(); litter && (litter.on = false); globe.setZone(null); note = ''; spin = false; playing = false; misses = mission && mission.id === id ? misses : 0;
  if (id === 'race') return newRace(); if (id === 'litter') return newLitter();
  mission = MISSIONS.find(m => m.id === id); setMode('game'); ready(); goal = { lat: mission.view[0], lon: mission.view[1], zoom: mission.id === 'monsoon' ? 2 : 1.05 };
  const z = mission.zone, M = mission; if (!['twins', 'duck'].includes(id)) globe.setZone((la, lo) => globe.wet(la, lo) && z(la, lo, world.sea(la, lo)) && !(M.away && km(la, lo, M.away[0].lat, M.away[0].lon) < M.away[1])); marks();
}
function ready() { clear(); playing = false; const m = mission; t = m.months ? monthDay(month) : m.start; say(m.say, m.from, misses > 1 ? [['Show me where', show, true]] : []); $('#months').hidden = !m.months; if (m.months) monthRow(); goal = { lat: m.view[0], lon: m.view[1], zoom: m.id === 'monsoon' ? 2 : 1.05 }; }
const monthDay = k => (Date.UTC(2025, k, 1) - DAY0) / 864e5;
function monthRow() { $('#months').replaceChildren(...'JFMAMJJASOND'.split('').map((c, k) => { const b = document.createElement('button'); b.textContent = c; b.ariaLabel = new Date(Date.UTC(2025, k, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }); b.ariaPressed = String(k === month); b.onclick = () => { month = k; clear(); ready(); }; return b; })); }
function gameDrop(la, lo) {
  const m = mission; if (drops.length && !drops[0].over) return; if (drops.length) ready();
  if (!globe.wet(la, lo)) return dry(la, lo);
  if (!m.zone(la, lo, world.sea(la, lo)) || (m.away && km(la, lo, m.away[0].lat, m.away[0].lon) < m.away[1])) { small.textContent = 'Not from there. Use the bright water.'; return; }
  const one = k => ({ kind: k, lat: la, lon: lo, n: 1 }), set = m.twins ? [one('bottle'), { ...one('bottle'), lat: la + TWIN }] : m.duck ? [one('bottle'), one('duck')] : [{ ...one('bottle'), n: 201 }];
  follow = drop(la, lo, 'bottle', { set, days: m.days }); playing = true; rate = m.days > 600 ? 20 : 13; say(m.say, m.from); $('#months').hidden = true;
}
function judge(d) {
  const m = mission, h = head(d), p = at(d, h[0]), q = h[1] ? at(d, h[1]) : null, s = Math.min(d.lap.length - 1, Math.floor((t - d.t0) * 2)), day = t - d.t0;
  const r = { lat: p[0], lon: p[1], day, ashore: landed(d, h[0]), continent: world.continent(...p), lap: d.lap[s], apart: q ? km(...p, ...q) : 0, lands: new Set(h.filter(i => landed(d, i)).map(i => world.country(...at(d, i)))).size };
  if (m.won(r, km)) return over_(d, true, r); if (day >= m.days - .5 || t >= T_MAX - .01 || h.every(i => landed(d, i))) return over_(d, false, r);
  small.textContent = m.id === 'lap' ? `Day ${num(day)}. ${num(Math.max(0, r.lap))} of 180 degrees.` : q && m.twins ? `Day ${num(day)}. ${num(r.apart)} km apart.` : `Day ${num(day)}. ${cap(world.sea(...p))}.`;
}
const cap = s => s[0].toUpperCase() + s.slice(1);
function over_(d, yes, r) {
  d.over = true; playing = false;
  if (yes) { won.add(mission.id); localStorage.setItem('drift-won', JSON.stringify([...won])); marks(); misses = 0; const i = MISSIONS.indexOf(mission), n = MISSIONS[i + 1] || EXTRA[0]; say(`Day ${num(r.day)}. You did it.`, mission.know, [['Next', () => start(n.id)], ['Again', ready, true]]); show(); burst(d); }
  else { misses++; const p = [r.lat, r.lon]; say(r.ashore && !mission.duck ? cap(world.country(...p)) + '.' : 'Not this time.', r.ashore && !mission.duck ? `Ashore on day ${num(r.day)}, ${place(...p)}.` : mission.twins ? `They ended ${num(r.apart)} km apart.` : mission.id === 'lap' ? `${num(Math.max(0, r.lap))} of 180 degrees.` : `Last seen in ${theSea(world.sea(...p))}.`, [['Try again', ready], ...(misses > 1 ? [['Show me where', show, true]] : [])]); if (mission.months) { $('#months').hidden = false; monthRow(); } }
}
async function show() { spots ||= data('spots.json', 'json'); const m = mission, s = (await spots)[m.id]; if (mission !== m) return; const day = s.day[m.months ? month : 0]; reveal = s.at.map((p, i) => [...p, day[i]]); const n = day.filter(Boolean).length; reveal.text = n ? `Blue spots work: ${n} of ${day.length}.` : 'Nowhere works this month.'; if (!drops.length || misses) goal = { lat: m.view[0], lon: m.view[1], zoom: m.id === 'monsoon' ? 2 : 1.05 }; follow = null; if (!small.textContent.includes(reveal.text)) small.textContent += ' ' + reveal.text; }
function burst(d) { for (const i of head(d)) { const p = at(d, i); for (let k = 0; k < 3; k++) rings.push({ la: p[0], lo: p[1], at: performance.now() + k * 260, color: k % 2 ? '#12215c' : d.color, size: 1.8 }); } }

// ---------- guess against a real buoy ----------
let buoys, tally = JSON.parse(sessionStorage.getItem('drift-tally') || '[0,0]');
async function newRace() {
  mission = null; setMode('race'); say('Beat the sea.', 'Fetching a real buoy.'); marks(); buoys ||= data('race.json', 'json'); const all = await buoys; if (mode !== 'race') return;
  const b = all[Math.floor(Math.random() * all.length)], room = b.lat.length - 61, s = Math.floor(Math.random() * room);
  race = { b, s, t0: b.t0 + s / 2, days: 30, step: 'guess' }; t = race.t0; goal = { lat: b.lat[s], lon: b.lon[s], zoom: 3.4 }; say('Beat the sea.', 'A real buoy is here. Click where it will be in 30 days.');
}
function guess(la, lo) {
  race.guess = [la, lo]; race.step = 'run'; const { b, s } = race; follow = drop(b.lat[s], b.lon[s], 'bottle', { t0: race.t0, days: 30, ink: 200 }); playing = true; rate = 6; small.textContent = 'Black is the real buoy. Red is our bottle.';
}
function raceAt(time) { const x = Math.min(race.s + 60, race.s + Math.max(0, time - race.t0) * 2), i = Math.floor(x), f = x - i, b = race.b, j = Math.min(i + 1, race.s + 60); return [b.lat[i] + (b.lat[j] - b.lat[i]) * f, b.lon[i] + (((b.lon[j] - b.lon[i] + 540) % 360) - 180) * f]; }
function raceEnd() {
  playing = false; race.step = 'end'; const e = raceAt(1e9), you = km(...race.guess, ...e), sea = km(...at(follow, 0), ...e); tally[you < sea ? 0 : 1]++; sessionStorage.setItem('drift-tally', JSON.stringify(tally)); if (tally[0]) { won.add('race'); localStorage.setItem('drift-won', JSON.stringify([...won])); marks(); }
  say(you < sea ? 'You beat it.' : 'The sea wins.', `You missed by ${num(you)} km, the currents by ${num(sea)} km. Score: you ${tally[0]}, currents ${tally[1]}.`, [['Another buoy', () => start('race')], ['How we know', panel, true]]);
}

// ---------- the whole ocean ----------
const WHEELS = [[33, -146, 'North Pacific'], [31, -42, 'North Atlantic'], [-29, -104, 'South Pacific'], [-31, -8, 'South Atlantic'], [-30, 74, 'Indian Ocean']];
async function newLitter() {
  mission = null; setMode('litter'); marks(); say('Litter the ocean.', 'Filling 5,372 bottles.'); goal = { lat: 10, lon: -150, zoom: 1.02 };
  if (!litter) { const b = await data('litter.bin'), [T, n] = new Uint32Array(b.slice(0, 8)), z = await inflate(b.slice(8)), N = T * n * 2, a = new Int16Array(N), L = 2 * n; for (let i = 0; i < N; i++) a[i] = ((z[i] | (z[N + i] << 8)) << 16 >> 16) + (i < L ? 0 : a[i - L]); litter = { T, n, a }; }
  if (mode !== 'litter') return; litter.on = true; litter.day = 0; litter.end = false; small.textContent = 'One bottle in every patch of sea.'; playing = true;
}
function litterStep(dt) {
  if (litter.end) return; litter.day += dt * 62; const D = (litter.T - 1) * 20; globe.lonGoalSpin = 1; goal.lon -= dt * 4.5;
  if (litter.day >= D) { litter.day = D; litter.end = true; won.add('litter'); localStorage.setItem('drift-won', JSON.stringify([...won])); marks(); goal = { lat: 25, lon: -140, zoom: 1.02 }; say('Garbage patches.', 'Nobody drew these heaps. The currents did. Drag the globe to find all five.', [['Again', () => start('litter')], ['Find one yourself', () => start('patch'), true]]); }
  else say(`Year ${Math.floor(litter.day / 365) + 1}.`, litter.day < 300 ? 'One bottle in every patch of sea.' : litter.day < 1000 ? 'Many wash up. The rest begin to gather.' : 'The wheels sweep them inwards.');
  t = T_MIN + (litter.day % 725);
}

// ---------- what became of the ink ----------
let fated = 0;
function drawFate(d) {
  if (performance.now() - fated < 400) return; fated = performance.now(); if (d.set.length > 1 || d.L < 60 || !d.S.length) { fate.hidden = true; return; } fate.hidden = false;
  const by = new Map(); let sea = 0; for (let i = 1; i < d.L; i++) { if (landed(d, i)) { const c = world.country(...at(d, i)); by.set(c, (by.get(c) || 0) + 1); } else sea++; }
  const top = [...by].sort((a, b) => b[1] - a[1]), list = top.slice(0, 4), rest = top.slice(4).reduce((s, x) => s + x[1], 0); if (rest) list.push([top.length === 5 ? top[4][0] : `${top.length - 4} more`, rest]);
  const n = d.L - 1, dots = []; list.forEach(([, c], k) => { for (let i = 0; i < c; i++) dots.push(LAND_INKS[k]); }); while (dots.length < n) dots.push(SEA);
  const key = list.map(x => x.join()).join() + sea; if (d.key === key && fate.dataset.of == d.id) return; d.key = key; fate.dataset.of = d.id;
  fate.innerHTML = `<p>${n} more from the same spot</p><div class="dots">${dots.map(c => `<i style="background:${c}"></i>`).join('')}</div>`; const u = document.createElement('ul');
  for (const [c, k, col] of [...list.map((x, i) => [cap(x[0]), x[1], LAND_INKS[i]]), ['Still at sea', sea, SEA]]) { const l = document.createElement('li'), i = document.createElement('i'); i.style.background = col; l.append(i, `${c} ${k}`); u.append(l); } fate.append(u);
}
function voyage(d) {
  const p = at(d, 0), day = Math.max(0, t - d.t0), w = d.way[Math.min(d.way.length - 1, Math.floor(day * 2))]; drawFate(d);
  if (landed(d, 0) && !d.told) { d.told = true; playing = false; ended(d, `Ashore. Day ${num(d.ashore[0] - d.t0)}.`, `${cap(place(...p))}, after ${num(w)} km.`); burst(d); goal.zoom = 3; return; }
  if (t >= T_MAX - .01 && !d.told) { d.told = true; playing = false; return ended(d, 'Still at sea.', `Day ${num(day)}, in ${theSea(world.sea(...p))}, after ${num(w)} km.`); }
  if (!d.told) { big.textContent = `Day ${num(day)}`; small.textContent = `${cap(theSea(world.sea(...p)).replace(/^the /, ''))}. ${num(w)} km so far.`; acts.replaceChildren(); }
}
function ended(d, a, b) {
  say(a, b, [['Drop another', () => { clear(); t = T_MIN; home(); }], ['Send this bottle', () => { $('#note').hidden = false; $('#words').focus(); }, true]]);
  if (note) { const q = document.createElement('blockquote'); q.className = 'letter'; q.textContent = note; fate.before(q); }
}
$('#note').onsubmit = async e => { e.preventDefault(); const d = follow || drops.at(-1); if (!d) return; const h = new URLSearchParams({ b: [d.from[0].toFixed(2), d.from[1].toFixed(2), d.t0.toFixed(1), d.kind || 'bottle'].join(',') }), w = $('#words').value.trim(); if (w) h.set('n', w); const u = location.href.split('#')[0] + '#' + h, b = $('#note button'); try { await navigator.clipboard.writeText(u); b.textContent = 'Copied'; } catch { $('#words').value = u; $('#words').select(); b.textContent = 'Copy it'; } setTimeout(() => b.textContent = 'Copy link', 2500); };
function fromLink() {
  const h = new URLSearchParams(location.hash.slice(1)), b = (h.get('b') || '').split(','), [la, lo, d] = b.map(Number); if (b.length < 3 || ![la, lo, d].every(Number.isFinite) || Math.abs(la) > 85 || Math.abs(lo) > 180 || d < T_MIN || d > T_MAX - 10 || !globe.wet(la, lo)) return;
  note = (h.get('n') || '').slice(0, 120); goal = { lat: la, lon: lo, zoom: 1.4 }; spin = false; say('A bottle for you.', note ? 'There is a note inside. Follow it to the end.' : 'Follow it to the end.', [['Open the sea', () => { const n = note; t = d; freeDrop(la, lo, THINGS[b[3]] && b[3] !== 'deep' ? b[3] : 'bottle'); note = n; }]]);
}

// ---------- hands ----------
let hold = null, fling = [0, 0]; const touch = new Map(); let pinch = 0;
over.addEventListener('pointerdown', e => { over.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); lastTouch = performance.now(); fling = [0, 0]; if (touch.size === 1) hold = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false }; else { pinch = spanOf(); hold && (hold.moved = true); } });
const spanOf = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
over.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') hover = [e.clientX, e.clientY]; if (!touch.has(e.pointerId)) return; touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size > 1) { const s = spanOf(); zoomBy(s / (pinch || s)); pinch = s; return; } if (!hold) return;
  if (!hold.moved && Math.hypot(e.clientX - hold.sx, e.clientY - hold.sy) > 6) { hold.moved = true; over.classList.add('grab'); follow = null; spin = false; }
  if (hold.moved) { const k = 57.3 / globe.radius, dx = -(e.clientX - hold.x) * k / Math.max(.35, Math.cos(globe.lat / 57.3)), dy = (e.clientY - hold.y) * k; goal.lat = Math.max(-88, Math.min(88, goal.lat + dy)); goal.lon += dx; fling = [dx, dy]; } hold.x = e.clientX; hold.y = e.clientY;
});
const up = e => { touch.delete(e.pointerId); over.classList.remove('grab'); if (hold && !hold.moved && e.type === 'pointerup') tap(e.clientX, e.clientY); if (hold && hold.moved) { goal.lat = Math.max(-88, Math.min(88, goal.lat + fling[1] * 5)); goal.lon += fling[0] * 5; } if (!touch.size) hold = null; };
over.addEventListener('pointerup', up); over.addEventListener('pointercancel', up); over.addEventListener('pointerleave', () => hover = null);
const zoomBy = f => { goal.zoom = Math.max(.8, Math.min(9, goal.zoom * f)); if (follow) follow.zoomed = true; };
over.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * .0016)); }, { passive: false });
function tap(x, y, kind = 'bottle') { const g = globe.unproject(x, y); if (!g || !world) return; if (mode === 'game') gameDrop(...g); else if (mode === 'race') { if (race && race.step === 'guess') guess(...g); } else if (mode !== 'litter') freeDrop(...g, kind); }
addEventListener('keydown', e => {
  if (e.target.matches('input')) return; const k = e.key; if (k === 'Escape' && !$('#panel').hidden) return shut(); if (!$('#panel').hidden) return;
  if (e.target === over) { const s = 8 / goal.zoom, m = { ArrowLeft: [0, -s], ArrowRight: [0, s], ArrowUp: [s, 0], ArrowDown: [-s, 0] }[k]; if (m) { goal.lat = Math.max(-85, Math.min(85, goal.lat + m[0])); goal.lon += m[1]; follow = null; spin = false; e.preventDefault(); } if (k === 'Enter') tap(...globe.mid); if (k === '+' || k === '=') zoomBy(1.25); if (k === '-') zoomBy(.8); }
  if (k === ' ' && !e.target.matches('button,summary,a')) { e.preventDefault(); toggle(); }
});
// pull the bottle off its string and let go over the sea; it swings behind the hand
document.querySelectorAll('.hung').forEach(b => {
  let c = null, id = 0, x = 0, y = 0, vx = 0, vy = 0, a = 0, va = 0, tx = 0, ty = 0;
  const run = () => { const ax = (tx - x) * .16, ay = (ty - y) * .16; vx = (vx + ax) * .68; vy = (vy + ay) * .68; x += vx; y += vy; va = (va + (-vx * 1.1 - a) * .12) * .86; a += va; c.style.transform = `translate(${x - 26}px,${y - 14}px) rotate(${a}deg)`; id = requestAnimationFrame(run); };
  b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); const r = b.querySelector('svg').getBoundingClientRect(); x = tx = r.left + r.width / 2; y = ty = r.top + 14; c = b.querySelector('svg').cloneNode(true); c.id = 'carried'; if (b.dataset.kind === 'duck') c.style.height = '50px'; document.body.append(c); b.classList.add('out'); b.from = [e.clientX, e.clientY]; run(); });
  b.addEventListener('pointermove', e => { if (c) { tx = e.clientX; ty = e.clientY; hover = [e.clientX, e.clientY + 40]; } });
  const end = e => { if (!c) return; cancelAnimationFrame(id); c.remove(); c = null; b.classList.remove('out'); hover = null; if (e.type !== 'pointerup') return; if (Math.hypot(e.clientX - b.from[0], e.clientY - b.from[1]) < 12) { small.textContent = 'Drag it into the sea.'; return; } const g = globe.unproject(e.clientX, e.clientY + 30); if (g) tap(e.clientX, e.clientY + 30, b.dataset.kind); };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('keydown', e => { if (e.key === 'Enter') tap(...globe.mid, b.dataset.kind); });
});
$('#home').onclick = home; $('#demo').onclick = demo;
function toggle() { if (mode === 'home') return demo(); if (mode === 'game' && !drops.length) return; if (t >= T_MAX - .01 && drops[0]) t = drops[0].t0; playing = !playing; if (playing && mode === 'voyage') rate = 8; } $('#play').onclick = toggle;
// the line of time: before a drop it sets the date, after a drop it winds the journey back and forth
const line = $('#line'); $('#ticks').innerHTML = Array.from({ length: 24 }, (_, k) => { const d = (Date.UTC(2025, k, 1) - DAY0) / 864e5; return `<i ${k % 12 ? '' : `data-y="${2025 + k / 12}"`} style="left:${(d - T_MIN) / (T_MAX - T_MIN) * 100}%"></i>`; }).join('');
const seek = x => { const r = line.getBoundingClientRect(); setT(T_MIN + (T_MAX - T_MIN) * Math.max(0, Math.min(1, (x - r.left) / r.width))); };
function setT(v) { if (mode === 'game' && !drops.length || mode === 'race' && race && race.step === 'guess') return; const d = drops.length ? drops : null; if (d) { v = Math.max(d[0].t0, Math.min(v, Math.max(...d.map(upTo)))); } t = Math.max(T_MIN, Math.min(T_MAX, v)); playing = false; if (mode === 'home') small.textContent = `Drop it on ${when(t)}.`; }
line.addEventListener('pointerdown', e => { line.setPointerCapture(e.pointerId); line.on = true; seek(e.clientX); }); line.addEventListener('pointermove', e => line.on && seek(e.clientX)); line.addEventListener('pointerup', () => line.on = false); line.addEventListener('pointercancel', () => line.on = false);
line.addEventListener('keydown', e => { const s = { ArrowLeft: -5, ArrowRight: 5, PageUp: 30, PageDown: -30 }[e.key]; if (s) { e.preventDefault(); setT(t + s); } });

// ---------- drawing ----------
const shapes = {}; for (const k of ['bottle', 'duck']) { const s = $('#' + k), v = s.getAttribute('viewBox').split(' '), i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${v[2] * 3}" height="${v[3] * 3}" viewBox="${s.getAttribute('viewBox')}">${s.innerHTML}</svg>`); shapes[k] = { i, w: +v[2], h: +v[3] }; }
function float(k, la, lo, phase = 0, big_ = 1) { const p = globe.project(la, lo); if (p[2] < .02) return; const s = shapes[k], h = (k === 'duck' ? 30 : 42) * big_, w = h * s.w / s.h, n = performance.now() / 1000 + phase; ctx.save(); ctx.translate(p[0], p[1] - (calm ? 0 : Math.sin(n * 2.1) * 2)); ctx.rotate((k === 'duck' ? .05 : .5) + (calm ? 0 : Math.sin(n * 1.6) * .14)); ctx.drawImage(s.i, -w / 2, -h * .62, w, h); ctx.restore(); }
function path(points, color, w, dash) { ctx.beginPath(); let pen = false; for (const q of points) { const p = globe.project(q[0], q[1]); if (p[2] < 0) { pen = false; continue; } pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = true; } ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]); }
const circle = (la, lo, r) => { const a = v3(la, lo), z = Math.abs(a[2]) > .9 ? [1, 0, 0] : [0, 0, 1], u = nrm(crs(z, a)), v = crs(a, u), c = Math.cos(r / 6371), s = Math.sin(r / 6371); return Array.from({ length: 65 }, (_, i) => { const q = i / 64 * 6.2832, g = [0, 1, 2].map(k => a[k] * c + s * (u[k] * Math.cos(q) + v[k] * Math.sin(q))); return [Math.asin(g[2]) * 57.29578, Math.atan2(g[1], g[0]) * 57.29578]; }); };
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
function track(d, i) { const s = Math.min(d.S.length, Math.floor((t - d.t0) * 2)), out = [at(d, i, d.t0)], j = s > 700 ? 2 : 1; for (let k = 0; k < s; k += j) out.push([d.S[k][2 * i], d.S[k][2 * i + 1]]); out.push(at(d, i)); return out; }
function label(text, x, y) { ctx.font = '700 15px "Zen Kaku",sans-serif'; const w = ctx.measureText(text).width; x = Math.max(8, Math.min(globe.w - w - 18, x)); ctx.fillStyle = '#ecede7'; ctx.fillRect(x - 5, y - 15, w + 10, 21); ctx.fillStyle = '#0e0f11'; ctx.fillText(text, x, y); }
function paint() {
  const D = globe.dpr; ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, globe.w, globe.h); ctx.save(); ctx.beginPath(); ctx.arc(...globe.mid, globe.lens, 0, 7); ctx.clip();
  if (reveal) for (const [la, lo, day] of reveal) { const p = globe.project(la, lo); if (p[2] < .08) continue; ctx.beginPath(); ctx.arc(p[0], p[1], day ? Math.max(2.6, 3.2 * Math.sqrt(globe.zoom)) : 1, 0, 7); ctx.fillStyle = day ? '#1d4fd8' : '#7d8f8c'; ctx.fill(); }
  if (mission && mission.ring) { const r = mission.ring; path(circle(r.lat, r.lon, r.km), '#b80f46', 3, [9, 8]); }
  if (litter && litter.on) {
    const x = litter.day / 20, a = Math.min(litter.T - 2, Math.floor(x)), f = x - a, n = litter.n, A = a * 2 * n, B = A + 2 * n, q = litter.a; ctx.fillStyle = '#b80f46'; ctx.globalAlpha = .85; const z = globe.w < 700 ? 1.3 : 1.9; ctx.beginPath();
    for (let i = 0; i < n; i++) { const la = q[A + i] / 400, l0 = q[A + n + i] / 180, l1 = q[B + n + i] / 180, p = globe.project(la + (q[B + i] / 400 - la) * f, l0 + (((l1 - l0 + 540) % 360) - 180) * f); if (p[2] > .02) { ctx.moveTo(p[0] + z, p[1]); ctx.arc(p[0], p[1], z, 0, 6.3); } } ctx.fill(); ctx.globalAlpha = 1;
    if (litter.end) for (const [la, lo, name] of WHEELS) { path(circle(la, lo, 1750), '#0e0f11', 2.5); const p = globe.project(la, lo); if (p[2] > .3) label(name, p[0] - 40, p[1] + globe.radius * .27 + 20); }
  }
  for (const d of drops) {
    const h = head(d); if (d.L > 10) { ctx.fillStyle = d.color; const z = 1.5 + Math.min(1.6, globe.zoom * .4); for (let i = 1; i < d.L; i++) { const p = globe.project(...at(d, i)); if (p[2] < .02) continue; const l = landed(d, i); ctx.globalAlpha = l ? .95 : .42; ctx.beginPath(); ctx.arc(p[0], p[1], z, 0, 6.3); ctx.fill(); if (l) { ctx.strokeStyle = '#fff'; ctx.lineWidth = .8; ctx.stroke(); } } ctx.globalAlpha = 1; }
    h.forEach((i, k) => { const c = d.set[k].kind === 'duck' ? DUCK : k ? '#0b7a75' : d.color, T = track(d, i); path(T, '#ecede7', 5.5); path(T, c, 3); });
    h.forEach((i, k) => float(d.set[k].kind, ...at(d, i), k * 2 + d.id));
  }
  if (race) { const p = raceAt(race.step === 'guess' ? race.t0 : t), g = race.guess; if (race.step !== 'guess') { const T = []; for (let q = race.t0; q < Math.min(t, race.t0 + 30); q += .5) T.push(raceAt(q)); T.push(p); path(T, '#ecede7', 6); path(T, '#0e0f11', 3.2); } const s = globe.project(...p); ctx.beginPath(); ctx.arc(s[0], s[1], 8, 0, 7); ctx.fillStyle = '#0e0f11'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ecede7'; ctx.stroke();
    if (g) { const q = globe.project(...g); ctx.lineWidth = 4; ctx.strokeStyle = '#1d4fd8'; ctx.beginPath(); ctx.moveTo(q[0] - 9, q[1] - 9); ctx.lineTo(q[0] + 9, q[1] + 9); ctx.moveTo(q[0] + 9, q[1] - 9); ctx.lineTo(q[0] - 9, q[1] + 9); ctx.stroke(); label('You', q[0] + 14, q[1] + 6); if (race.step === 'end') { path([g, p], '#1d4fd8', 2, [4, 6]); path([at(follow || drops[0], 0), p], '#b80f46', 2, [4, 6]); label('Real buoy', s[0] + 14, s[1] - 10); } } }
  const now = performance.now(); rings = rings.filter(r => now - r.at < 1700); for (const r of rings) { if (now < r.at) continue; const p = globe.project(r.la, r.lo); if (p[2] < 0) continue; const q = (now - r.at) / 1700; for (let k = 0; k < (r.dry ? 1 : 4); k++) { const a = q * 1.5 - k * .16; if (a <= 0 || a > 1) continue; ctx.globalAlpha = 1 - a; ctx.beginPath(); ctx.ellipse(p[0], p[1], 90 * a * (r.size || 1) * (r.dry ? .3 : 1), 90 * a * (r.size || 1) * (r.dry ? .3 : Math.max(.35, p[2])), 0, 0, 7); ctx.lineWidth = 4 * (1 - a) + .5; ctx.strokeStyle = r.dry ? '#fff' : r.color; ctx.stroke(); } ctx.globalAlpha = 1; }
  ctx.restore();
  if (hover && world && !hold && (mode === 'home' || mode === 'game' && !drops.length)) { const g = globe.unproject(...hover); if (g && globe.wet(...g)) { const s = globe.speed(...g); if (s) { const v = Math.hypot(...s), a = Math.atan2(-s[1], s[0]), n = 14 + Math.min(60, v * 60); ctx.save(); ctx.translate(...hover); ctx.rotate(a); ctx.lineWidth = 4; ctx.strokeStyle = ctx.fillStyle = '#b80f46'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(n + 8, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(n + 18, 0); ctx.lineTo(n + 5, -8); ctx.lineTo(n + 5, 8); ctx.fill(); ctx.restore(); label(`${num(v * 86.4)} km a day`, hover[0] + 16, hover[1] + 34); } } }
}
let last = 0, slow = 0;
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; if (!$('#panel').hidden) return;
  let sea = .11; const wait = playing && drops.length && drops.some(d => !d.done && upTo(d) < t + dt * rate);
  if (playing && litter && litter.on) { litterStep(dt); sea = .35; }
  else if (playing && drops.length && !wait) { let e = T_MAX; for (const d of drops) if (d.done && d.t0 + 0 > 0) e = Math.max(...drops.map(upTo)); const step = dt * rate * (calm ? .7 : 1); t = Math.min(e, t + step); sea = step * .8; }
  $('#time').classList.toggle('wait', !!wait || stuck);
  if (world && drops.length) { if (mode === 'game') { if (!drops[0].over) judge(drops[0]); } else if (mode === 'race') { if (race.step === 'run' && t >= race.t0 + 29.99) raceEnd(); } else if (follow || drops.at(-1)) voyage(follow || drops.at(-1)); }
  if (follow && !hold) { const h = head(follow), a = at(follow, h[0]); if (h[1]) { const b = at(follow, h[1]), g = v3(...a).map((x, i) => x + v3(...b)[i]), l = Math.hypot(...g); if (l > .05) { goal.lat = Math.asin(g[2] / l) * 57.3; goal.lon = Math.atan2(g[1], g[0]) * 57.3; } if (!follow.zoomed) goal.zoom = Math.max(1, Math.min(2.6, 9000 / (km(...a, ...b) + 1500))); } else { goal.lat = a[0]; goal.lon = a[1]; if (!follow.zoomed && !follow.told && mode !== 'race') goal.zoom = mode === 'game' ? (mission.id === 'monsoon' ? 2 : 1.5) : 2.1; } }
  else if (spin && !calm && now - lastTouch > 1500 && !document.querySelector('.hung.out') && !hover) goal.lon += dt * 2.2;
  if (globe.landVao || 1) { const k = 1 - Math.exp(-dt * (hold ? 16 : 3.2)), dl = ((goal.lon - globe.lon + 540) % 360 + 360) % 360 - 180; globe.lat += (goal.lat - globe.lat) * k; globe.lon += dl * k; globe.lon = ((globe.lon + 540) % 360 + 360) % 360 - 180; globe.zoom += (goal.zoom - globe.zoom) * k; }
  const wide = !globe.tall; globe.shift[0] += ((wide ? globe.w * .05 : 0) - globe.shift[0]) * .1; globe.shift[1] += ((wide ? -20 : mode === 'home' ? -6 : globe.w > 760 ? 70 : 40) - globe.shift[1]) * .1;
  globe.day = t; fields(); globe.axes(); globe.flow += ((drops.length ? .55 : litter && litter.on ? .5 : 1) - globe.flow) * .05; globe.drift(Math.min(.26, calm ? sea * .4 : sea) / Math.sqrt(globe.zoom)); globe.draw(); paint();
  const x = (t - T_MIN) / (T_MAX - T_MIN) * 100, a0 = drops[0] ? (drops[0].t0 - T_MIN) / (T_MAX - T_MIN) * 100 : x; $('#knob').style.left = x + '%'; $('#date').style.left = Math.max(8, Math.min(92, x)) + '%'; const w = when(t); if ($('#date').textContent !== w) { $('#date').textContent = w; line.ariaValueNow = Math.round(t); line.ariaValueText = w; } $('#had').style.left = a0 + '%'; $('#had').style.width = Math.max(0, x - a0) + '%';
  const ic = playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'; if ($('#playicon').getAttribute('d') !== ic) $('#playicon').setAttribute('d', ic);
}
addEventListener('resize', fit); function fit() { globe.resize(); over.width = globe.w * globe.dpr; over.height = globe.h * globe.dpr; } fit(); requestAnimationFrame(tick);

// ---------- little globes for the games ----------
function thumbs() {
  const nav = $('#games'), S = 132; for (const m of [...MISSIONS, ...EXTRA]) {
    const b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span'); b.dataset.id = m.id; s.textContent = m.say.replace('.', ''); c.width = c.height = S; const g = c.getContext('2d'), im = g.createImageData(S, S), k = Math.PI / 180, sa = Math.sin(m.view[0] * k), ca = Math.cos(m.view[0] * k);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = (x - S / 2 + .5) / (S / 2), Y = -(y - S / 2 + .5) / (S / 2), q = X * X + Y * Y; if (q > 1) continue; const Z = Math.sqrt(1 - q), la = Math.asin(Y * ca + Z * sa), lo = m.view[1] * k + Math.atan2(X, Z * ca - Y * sa), wet = globe.wet(la / k, ((lo / k + 540) % 360) - 180), o = 4 * (y * S + x); im.data.set(wet ? [189, 209, 204, 255] : [14, 15, 17, 255], o); if (q > .97) im.data[o + 3] = 255 * (1 - (q - .97) / .03); }
    g.putImageData(im, 0, 0); mark(g, m.id, S); b.append(s, c); b.onclick = () => start(m.id); nav.append(b); } marks();
}
function mark(g, id, S) {                        // one small picture for each game
  g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#e0245e'; const arc = (x, y, r, a, b) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); }, arrow = (x1, y1, cx, cy, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); const a = Math.atan2(y2 - cy, x2 - cx); g.moveTo(x2 - 20 * Math.cos(a - .6), y2 - 20 * Math.sin(a - .6)); g.lineTo(x2, y2); g.lineTo(x2 - 20 * Math.cos(a + .6), y2 - 20 * Math.sin(a + .6)); g.stroke(); };
  if (id === 'europe') arrow(38, 78, 62, 74, 94, 46); if (id === 'monsoon') arrow(84, 60, 62, 82, 36, 76); if (id === 'lap') arrow(22, 84, 66, 122, 110, 84); if (id === 'patch') { g.setLineDash([12, 13]); arc(78, 60, 28, 0, 7); g.setLineDash([]); } if (id === 'twins') { arrow(66, 98, 62, 60, 30, 40); arrow(66, 98, 72, 60, 104, 40); }
  if (id === 'duck' && shapes.duck.i.complete) g.drawImage(shapes.duck.i, 36, 38, 60, 56); if (id === 'race') { g.fillStyle = '#e0245e'; g.beginPath(); g.arc(66, 66, 15, 0, 7); g.fill(); g.lineWidth = 6; arc(66, 66, 33, 0, 7); } if (id === 'litter') for (let i = 0; i < 70; i++) { const r = 56 * Math.sqrt((i + .5) / 70), a = i * 2.39996; g.beginPath(); g.arc(66 + r * Math.cos(a), 66 + r * Math.sin(a), 3.6, 0, 7); g.fill(); }
}
function marks() { const on = mode === 'game' ? mission && mission.id : mode; document.querySelectorAll('#games button').forEach(b => { b.classList.toggle('on', b.dataset.id === on); b.classList.toggle('won', won.has(b.dataset.id)); }); }

// ---------- how we know ----------
let filled = false;
async function panel() {
  $('#panel').hidden = false; $('#shut').focus(); if (filled) return; filled = true; const R = await fetch(new URL('../check/results.json', import.meta.url)).then(r => r.json()), W = 860, max = R.at(-1).moved, k = 118 / max; let x = 30, s = '';
  for (const r of R) { const a = r.moved * k, b = r.miss * k, w = Math.max(a * 2, 96), c = x + w / 2; s += `<circle cx="${c}" cy="${250 - a}" r="${a}" fill="none" stroke="#0e0f11" stroke-width="2.5"/><circle cx="${c}" cy="${250 - b}" r="${b}" fill="#b80f46"/><text x="${c}" y="288" text-anchor="middle" class="n">${r.miss} km</text><text x="${c}" y="312" text-anchor="middle">${r.days} days</text>`; x += w + 34; }
  $('#miss').innerHTML = `<svg viewBox="0 0 ${Math.max(W, x)} 324" role="img" aria-label="${R.map(r => `After ${r.days} days ours missed by ${r.miss} km while the buoy travelled ${r.moved} km`).join('. ')}">${s}</svg>`; $('#nb').textContent = R[0].buoys; const t10 = R.find(r => r.days === 10), t30 = R.find(r => r.days === 30);
  $('#inked').textContent = `The buoy ended inside nine tenths of our ink ${t10.in90}% of the time after 10 days and ${t30.in90}% after 30. Perfect would be 90%.`;
}
const shut = () => { $('#panel').hidden = true; $('#how').focus(); }; $('#how').onclick = panel; $('#shut').onclick = shut; $('#race2').onclick = () => { shut(); start('race'); };

window.drift = { start, demo, home, panel, tap, get state() { return { t, mode, playing, drops, race, litter, globe, mission, world, goal }; }, jump(v) { t = v; }, set rate(v) { rate = v; } };
