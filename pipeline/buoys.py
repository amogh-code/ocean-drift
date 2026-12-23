"""Cut real buoy tracks (NOAA Global Drifter Program) that lost their sea anchor into check/buoys.json. Positions every 12 h."""
import sys, json, numpy as np
z = np.load(sys.argv[1]); T0 = 1734912000  # 2024-12-23
b, t, la, lo, d = z['b'], (z['time'] - T0) / 86400, z['lat'], z['lon'], z['drogue_status']; ids = z['id']
cut = np.flatnonzero(np.r_[True, (b[1:] != b[:-1]) | (np.abs(np.diff(t) - .25) > 1e-3) | (d[1:] != d[:-1]) | ~np.isfinite(la[1:])]); cut = np.r_[cut, len(b)]
out = []
for a, e in zip(cut[:-1], cut[1:]):
    if d[a]: continue
    k = np.arange(a, e); k = k[(t[k] >= 2.5) & (np.abs(t[k] * 2 - np.round(t[k] * 2)) < 1e-3) & np.isfinite(la[k])]
    if len(k) < 21: continue
    out.append(dict(id=str(ids[a]), test=int(b[a] % 2), t0=round(float(t[k[0]]), 2), lat=[round(float(x), 3) for x in la[k]], lon=[round(float((x + 180) % 360 - 180), 3) for x in lo[k]]))
json.dump(out, open('check/buoys.json', 'w'), separators=(',', ':')); print(len(out), 'tracks', sum(o['test'] for o in out), 'held out; longest days', max(len(o['lat']) for o in out) / 2)
