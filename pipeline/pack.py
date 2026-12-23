"""Pack daily surface currents and winds into small per-frame files for the browser.

Input:  cur/YYYYMMDD.npy  (component, depth, lat, lon) int16 mm/s, from fetch_currents.py
        wind/daily.npy    (day, component, 181, 360) m/s, from fetch_wind.py
Output: data/f000.bin ... one 5-day mean each: CDF 9/7 wavelet, step 0.05 m/s, deflated.
"""
import sys, json, zlib, datetime as D, numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], sys.argv[2]
FIRST, STEP, NF = D.date(2024, 12, 23), 5, 146
ROW0, NY, NX, LEV, Q, WQ = 20, 672, 1440, 4, .05, .2
A, B, G, DL, K = -1.586134342, -.05298011854, .8829110762, .4435068522, 1.149604398

def lift(x, inv=False):  # along axis 0, whole-sample symmetric
    n = len(x)
    def odd(e, k): return k * (e + np.concatenate([e[1:], e[-1:]]))
    def even(o, k): return k * (o + np.concatenate([o[:1], o[:-1]]))
    e, o = x[::2].copy(), x[1::2].copy()
    o += odd(e, A); e += even(o, B); o += odd(e, G); e += even(o, DL)
    return e * K, o / K

def lift_wrap(x):  # along axis 1, periodic in longitude
    e, o = x[:, ::2].copy(), x[:, 1::2].copy()
    o += A * (e + np.roll(e, -1, 1)); e += B * (o + np.roll(o, 1, 1))
    o += G * (e + np.roll(e, -1, 1)); e += DL * (o + np.roll(o, 1, 1))
    return e * K, o / K

def fill(a, m):  # smooth values under land so coasts cost nothing
    x, w = np.where(m, a, 0).astype('f4'), m.astype('f4'); pyr = [(x, w)]
    while min(x.shape) > 8:
        h, g = x.shape[0] // 2 * 2, x.shape[1] // 2 * 2
        x, w = [z[:h, :g].reshape(h // 2, 2, g // 2, 2).sum((1, 3)) for z in (x, w)]; pyr.append((x, w))
    c = pyr[-1][0] / np.maximum(pyr[-1][1], 1e-3)
    for x, w in pyr[-2::-1]:
        up = np.repeat(np.repeat(c, 2, 0), 2, 1)
        up = np.pad(up, ((0, x.shape[0] - up.shape[0]), (0, x.shape[1] - up.shape[1])), mode='edge')
        c = np.where(w > 0, x / np.maximum(w, 1e-3), up)
    return np.where(m, a, nd.gaussian_filter(c, 2, mode=('nearest', 'wrap')))

def frame(i):
    days = [FIRST + D.timedelta(i * STEP + k) for k in range(STEP)]
    a = []
    for d in days:
        try: a.append(np.load(f'{SRC}/cur/{d:%Y%m%d}.npy')[:, 0, ROW0:])
        except FileNotFoundError: print('missing', d)
    m = a[0][0] != -32768
    mean = np.mean([x.astype('f4') for x in a], 0) / 1000
    raw = []
    for c in (0, 1):
        x = fill(mean[c], m); bands = []
        for _ in range(LEV):
            lo, hi = lift(x); ll, lh = lift_wrap(lo); hl, hh = lift_wrap(hi); bands.append((lh, hl, hh)); x = ll
        ll = np.round(x / Q).astype('<i2').ravel()
        raw += [(ll & 255).astype('u1').tobytes(), (ll >> 8).astype('i1').tobytes()]
        for b in bands[::-1]: raw += [np.clip(np.trunc(z / Q), -127, 127).astype('i1').tobytes() for z in b]
    off = (FIRST - D.date(2024, 12, 21)).days + i * STEP
    w = np.load(f'{SRC}/wind/daily.npy', mmap_mode='r')[off:off + STEP].mean(0)[:, ::2, ::2]
    raw.append(np.clip(np.round(w / WQ), -127, 127).astype('i1').tobytes())
    z = zlib.compressobj(9, zlib.DEFLATED, -15); z = z.compress(b''.join(raw)) + z.flush()
    open(f'{OUT}/f{i:03d}.bin', 'wb').write(z)
    if i % 29 == 0: np.save(f'{SRC}/ref{i:03d}.npy', np.where(m, mean, np.nan))
    return len(z), m

if __name__ == '__main__':
    with ProcessPoolExecutor(4) as ex: r = list(ex.map(frame, range(NF)))
    m = r[0][1]; assert all((x[1] == m).all() for x in r)
    z = zlib.compressobj(9, zlib.DEFLATED, -15); open(f'{OUT}/mask.bin', 'wb').write(z.compress(np.packbits(m, axis=1, bitorder='little').tobytes()) + z.flush())
    json.dump(dict(first=str(FIRST), step=STEP, frames=NF, ny=NY, nx=NX, lat0=-83 + ROW0 * .25, res=.25, levels=LEV, q=Q, windQ=WQ), open(f'{OUT}/meta.json', 'w'))
    print('MB', sum(x[0] for x in r) / 1e6)
