"""Land shapes, country and sea names, coastal towns (all Natural Earth, public domain) -> data/land.bin, data/names.json, data/names.bin"""
import sys, json, zlib, numpy as np, mapbox_earcut as earcut
from shapely.geometry import shape, Polygon, box
from shapely.ops import unary_union
from PIL import Image, ImageDraw
from scipy import ndimage as nd
G, OUT = sys.argv[1], 'data'
rd = lambda n: json.load(open(f'{G}/{n}.geojson'))['features']
polys = lambda g: [g] if g.geom_type == 'Polygon' else list(getattr(g, 'geoms', []))
V, I = [], []; idx = {}
def vid(p):
    k = (round(p[0] * 182), round(p[1] * 182))
    if k not in idx: idx[k] = len(V); V.append(k)
    return idx[k]
def split(a, b, c, n=0):                      # keep triangles small enough to hug the globe
    e = [(np.hypot(p[0] - q[0], p[1] - q[1]), k) for k, (p, q) in enumerate(((a, b), (b, c), (c, a)))]; m = max(e)
    if m[0] <= 5 or n > 12: I.extend((vid(a), vid(b), vid(c))); return
    if m[1] == 1: a, b, c = b, c, a
    elif m[1] == 2: a, b, c = c, a, b
    h = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); split(a, h, c, n + 1); split(h, b, c, n + 1)
for f in rd('ne_50m_land'):
    for p in polys(shape(f['geometry']).buffer(0)):
        if p.area < .01: continue
        p = p.simplify(.02)
        # cut wide land into 5 degree tiles so the split edges always line up
        x0, y0, x1, y1 = p.bounds; tiles = [p] if max(x1 - x0, y1 - y0) < 5 else [t for x in range(int(x0 // 5) * 5, int(x1) + 5, 5) for y in range(int(y0 // 5) * 5, int(y1) + 5, 5) for t in polys(p.intersection(box(x, y, x + 5, y + 5))) if t.geom_type == 'Polygon' and t.area > 1e-6]
        for t in tiles:
            rings = [np.array(t.exterior.coords)[:-1]] + [np.array(r.coords)[:-1] for r in t.interiors]
            v = np.vstack(rings).astype('f8'); T = earcut.triangulate_float64(v[:, :2], np.cumsum([len(r) for r in rings]).astype('u4'))
            for a, b, c in T.reshape(-1, 3): split(*(tuple(v[k][:2]) for k in (a, b, c)))
v, i = np.array(V, '<i2'), np.array(I, '<u4')
pack = lambda b: (lambda z: z.compress(b) + z.flush())(zlib.compressobj(9, zlib.DEFLATED, -15))
open(f'{OUT}/land.bin', 'wb').write(pack(np.array([len(v), len(i)], '<u4').tobytes() + v.tobytes() + i.tobytes())); print('land', len(v), len(i) // 3)

def nearest(feats, name, W=1440):             # name index of the closest shape, on a half degree grid
    im = Image.new('I', (W, W // 2), 0); d = ImageDraw.Draw(im); names = ['']
    for f in feats:
        n = name(f['properties']);
        if n not in names: names.append(n)
        for p in polys(shape(f['geometry'])):
            d.polygon([((x + 180) * W / 360, (90 - y) * W / 360) for x, y in np.array(p.exterior.coords)[:, :2]], fill=names.index(n), outline=names.index(n))
    a = np.array(im); a3 = np.hstack([a, a, a]); j = nd.distance_transform_edt(a3 == 0, return_distances=False, return_indices=True)
    return names, a3[tuple(j)][:, W:2 * W][::2, ::2].astype('u1')
short = {'United States of America': 'the United States', 'United Kingdom': 'the United Kingdom', 'Philippines': 'the Philippines', 'Bahamas': 'the Bahamas', 'The Bahamas': 'the Bahamas', 'Netherlands': 'the Netherlands', 'Maldives': 'the Maldives', 'Fr. S. Antarctic Lands': 'the Kerguelen Islands', 'Solomon Is.': 'the Solomon Islands', 'Marshall Is.': 'the Marshall Islands', 'Falkland Is.': 'the Falkland Islands', 'Somaliland': 'Somalia', 'Dominican Rep.': 'the Dominican Republic', 'Eq. Guinea': 'Equatorial Guinea', 'S. Geo. and the Is.': 'South Georgia', 'Cayman Is.': 'the Cayman Islands', 'Faeroe Is.': 'the Faroe Islands', 'Cook Is.': 'the Cook Islands', 'United Arab Emirates': 'the United Arab Emirates', 'Dem. Rep. Congo': 'DR Congo', 'Fr. Polynesia': 'French Polynesia', 'W. Sahara': 'Western Sahara'}
C = rd('ne_50m_admin_0_countries'); cn, cg = nearest(C, lambda p: short.get(p['NAME'], p['NAME']))
cont = {short.get(f['properties']['NAME'], f['properties']['NAME']): f['properties']['CONTINENT'] for f in C}
S = [f for f in rd('ne_50m_geography_marine_polys') if f['properties'].get('name')]; S.sort(key=lambda f: -shape(f['geometry']).area)
def sea(p):
    n = p['name']; return n.title().replace(' Of ', ' of ') if n.isupper() else n
sn, sg = nearest(S, sea)
mask = np.unpackbits(np.frombuffer(zlib.decompress(open(f'{OUT}/mask.bin', 'rb').read(), -15), 'u1').reshape(672, 180), axis=1, bitorder='little').astype(bool)
near = nd.distance_transform_edt(~nd.binary_dilation(mask, iterations=2)) == 0
towns = []
for f in rd('ne_10m_populated_places_simple'):
    p = f['properties']; la, lo = f['geometry']['coordinates'][1], f['geometry']['coordinates'][0]; j, i = int(round((la + 78) * 4)), int(round((lo % 360) * 4)) % 1440
    if 0 <= j < 672 and near[j, i]: towns.append([p['name'], round(la, 2), round(lo, 2)])
json.dump(dict(countries=cn, continents=[cont.get(n, '') for n in cn], seas=sn, towns=towns), open(f'{OUT}/names.json', 'w'), ensure_ascii=False, separators=(',', ':'))
open(f'{OUT}/names.bin', 'wb').write(pack(cg.tobytes() + sg.tobytes())); print(len(cn), len(sn), len(towns), cg.shape)
