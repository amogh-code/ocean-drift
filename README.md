# Ocean Drift

Drop a bottle anywhere in the sea. Two years of real currents carry it.

**Play:** https://amogh-code.github.io/ocean-drift/

Built by Amogh Sai Krishnan. Part of [All my cool projects](https://amogh-code.github.io/).

## How far off is it?

Checked against real drifting buoys that were never used to tune it (`npm run check`, about a minute):

| After | Typical miss | How far the buoy had gone | Buoy inside 90% of the ink |
|---|---|---|---|
| 5 days | 45 km | 74 km | 82% |
| 10 days | 73 km | 129 km | 86% |
| 20 days | 128 km | 234 km | 87% |
| 30 days | 218 km | 351 km | 85% |
| 60 days | 377 km | 701 km | 78% |

So a two-year voyage is a likely story, not a forecast.

## Run it

No build step. `npm start`, then open http://localhost:8080.

- `npm test`: the engine against known answers (steady stream, spinning sea, wind push, spread, time step).
- `node test/browser.mjs http://localhost:8080/`: plays every game in a browser. Needs Playwright.

## Inside

| File | Job |
|---|---|
| `js/sea.js` | unpacks the currents and moves things on them; the same code runs in the page, the tests and the check |
| `js/worker.js` | streams the data and runs journeys off the main thread |
| `js/globe.js` | WebGL 2 globe and flowing ink |
| `js/missions.js` | the games and what counts as winning |
| `js/app.js` | the page |
| `check/` | the buoy check, the map of winning spots, the whole-ocean release |
| `pipeline/` | turns public data into `data/` |

A bottle moves with the surface current plus 1.46% of the 10 m wind, turned 5 degrees. That share was fitted to half of the buoys that had lost their sea anchor. The currents are five-day means on a 0.25 degree grid, packed with a CDF 9/7 wavelet at a 5 cm/s step (error about 1.5 cm/s), 28 MB for two years.

## Limits

No tides, harbours, surf, very small islands or sea ice. A bottle is ashore when it touches a coast on the 25 km grid. The buoy check covers December 2024 to June 2025. The duck's 3.5% wind push is an estimate. "Litter the ocean" repeats the same two years three times.

## Data and licence

- Currents: contains Met Office data, British Crown copyright, the Met Office, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). From the [Met Office Global Ocean model](https://registry.opendata.aws/met-office-global-ocean/). Changed: surface only, five-day means, compressed. The files in `data/` are shared under the same licence.
- Wind: [NOAA GFS](https://registry.opendata.aws/noaa-gfs-bdp-pds/). Buoys: [NOAA Global Drifter Program](https://registry.opendata.aws/noaa-oar-hourly-gdp/).
- Coasts and names: [Natural Earth](https://www.naturalearthdata.com/), public domain. Fonts: Zen Antique and Zen Kaku Gothic New, SIL Open Font License.
