import { readFileSync } from 'node:fs'; import { inflateRawSync } from 'node:zlib';
import { Sea, unpack, unpackMask } from '../js/sea.js';
const dir = new URL('../data/', import.meta.url), raw = n => new Uint8Array(inflateRawSync(readFileSync(new URL(n, dir))));
export const mask = unpackMask(raw('mask.bin'));
export const load = k => unpack(raw(`f${String(k).padStart(3, '0')}.bin`), mask);
export function openSea(a, b) { const s = new Sea(mask); for (let k = a; k <= b; k++) s.frames.set(k, load(k)); return s; }
