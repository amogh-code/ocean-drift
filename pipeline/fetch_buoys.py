import zarr,numpy as np
from concurrent.futures import ThreadPoolExecutor
z=zarr.open_group('https://noaa-oar-hourly-gdp-pds.s3.amazonaws.com/experimental/gdp6h_ragged_may25.zarr',mode='r')
rs=z['rowsize'][:]; end=np.cumsum(rs); beg=end-rs; t0=1734739200
with ThreadPoolExecutor(6) as ex: o=dict(zip(('lat','lon','time','drogue_status','ve','vn'),ex.map(lambda k:z[k][:],('lat','lon','time','drogue_status','ve','vn'))))
bid=np.repeat(np.arange(len(rs)),rs); rows=o['time']>=t0
ed=z['end_date'][:]; dl=z['drogue_lost_date'][:]; ids=z['id'][:]
np.savez_compressed('gdp/d.npz',b=bid[rows],id=ids[bid[rows]],**{k:v[rows] for k,v in o.items()})
u=np.unique(bid[rows]); print(rows.sum(),len(u),'nan end',np.isnan(ed[u]).sum(),'drogued',o['drogue_status'][rows].mean())
t=o['time'][rows]; h,_=np.histogram(t,np.arange(t0,t0+180*86400,15*86400)); print(h)
