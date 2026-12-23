import sys,io,datetime as D,numpy as np,h5py,requests,os
from concurrent.futures import ProcessPoolExecutor,ThreadPoolExecutor
B='https://met-office-global-ocean-model-data.s3.eu-west-2.amazonaws.com/'
S=requests.Session()
def get(day):
    out=f'cur/{day:%Y%m%d}.npy'
    if os.path.exists(out): return 'have'
    for lag in (2,1,0,3):
        b=day+D.timedelta(lag)
        k=f'global-ocean-ORCA025/{b:%Y/%m/%d}/T0000Z/level1_coupled_orca025_GL4_CUR_b{b:%Y%m%d}_dm{day:%Y%m%d}.nc'
        for t in range(4):
            try: r=S.get(B+k,timeout=90)
            except Exception: continue
            if r.status_code!=503: break
        else: continue
        if r.status_code!=200: continue
        f=h5py.File(io.BytesIO(r.content))
        a=np.stack([f[v][0,[0,3]] for v in('uo','vo')]) # comp, depth(0,15 m), lat, lon
        np.save(out+'.tmp.npy',a); os.rename(out+'.tmp.npy',out); return f'lag{lag}'
    return 'MISSING '+str(day)
if __name__=='__main__':
    d0=D.date(2024,12,21); d1=D.date(2026,12,22); days=[d0+D.timedelta(i) for i in range((d1-d0).days+1)]
    from collections import Counter; c=Counter()
    with ProcessPoolExecutor(24) as ex:
        for i,r in enumerate(ex.map(get,days)):
            c[r]+=1
            if i%40==0: print(i,dict(c),flush=True)
    print('done',c)
