"""Held-out buoys with at least 40 days of track -> data/race.json, for the guessing game."""
import json
b = [x for x in json.load(open('check/buoys.json')) if x['test'] and len(x['lat']) > 80 and max(map(abs, x['lat'])) < 65]
json.dump([dict(id=x['id'], t0=x['t0'], lat=[round(v, 2) for v in x['lat'][:241]], lon=[round(v, 2) for v in x['lon'][:241]]) for x in b], open('data/race.json', 'w'), separators=(',', ':')); print(len(b))
