import datetime as D,numpy as np,requests,eccodes as ec,os,re
from concurrent.futures import ThreadPoolExecutor
B='https://noaa-gfs-bdp-pds.s3.amazonaws.com/'; S=requests.Session()
S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=64))
def grab(day,h):
    u=f'{B}gfs.{day:%Y%m%d}/{h:02d}/atmos/gfs.t{h:02d}z.pgrb2.1p00.f000'
    for t in range(4):
        try:
            i=S.get(u+'.idx',timeout=40)
            if i.status_code!=200: return None
            L=i.text.splitlines(); n=[k for k,l in enumerate(L) if ':10 m above ground:' in l and 'GRD' in l]
            a=int(L[n[0]].split(':')[1]); b=int(L[n[1]+1].split(':')[1])
            r=S.get(u,headers={'Range':f'bytes={a}-{b-1}'},timeout=40).content; out=[]
            while r:
                g=ec.codes_new_from_message(r); ln=ec.codes_get(g,'totalLength'); out.append(ec.codes_get_values(g).reshape(181,360)); ec.codes_release(g); r=r[ln:]
            return np.stack(out).astype('f4')[:,::-1]
        except Exception as e: err=e
    print('fail',day,h,err); return None
def one(day):
    x=[grab(day,h) for h in(0,6,12,18)]; x=[k for k in x if k is not None]
    return (np.mean(x,0) if x else np.full((2,181,360),np.nan,'f4')),len(x)
d0=D.date(2024,12,21); N=732
with ThreadPoolExecutor(20) as ex: R=list(ex.map(one,[d0+D.timedelta(i) for i in range(N)]))
np.save('wind/daily.npy',np.stack([r[0] for r in R])); c=[r[1] for r in R]; print('samples/day',np.bincount(c))
