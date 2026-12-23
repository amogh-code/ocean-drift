// Where am I? Names for seas, coasts and towns.
import { km } from './sea.js';
export class World {
  constructor(names, grids) { Object.assign(this, names); this.grids = grids; }
  cell(lat, lon) { return Math.max(0, Math.min(359, Math.floor((90 - lat) * 2))) * 720 + Math.max(0, Math.min(719, Math.floor((((lon + 540) % 360)) * 2))); }
  country(lat, lon) { return this.countries[this.grids[this.cell(lat, lon)]]; }
  continent(lat, lon) { return this.continents[this.grids[this.cell(lat, lon)]]; }
  sea(lat, lon) { return this.seas[this.grids[259200 + this.cell(lat, lon)]]; }
  town(lat, lon, reach = 150) { let best = null, d = reach; for (const t of this.towns) { if (Math.abs(t[1] - lat) > 2) continue; const k = km(lat, lon, t[1], t[2]); if (k < d) { d = k; best = t; } } return best && { name: best[0], km: d }; }
}
