import { LevelDef } from '../game/level';
import { parseMap } from '../sim/mapparse';
import { T } from '../sim/types';
import { hash2 } from '../util';

const cache = new Map<number, string>();
const COL: Record<number, string> = {
  [T.Grass]: '#70a84e', [T.Water]: '#3f7fb4', [T.Sand]: '#e2cc98', [T.Forest]: '#4c8040', [T.Mountain]: '#8c8478',
  [T.Field]: '#d8bc60', [T.Plaza]: '#c4baa8', [T.Park]: '#78b254',
};

/** Small isometric preview of a level map. */
export function thumbnail(def: LevelDef): string {
  const c0 = cache.get(def.id);
  if (c0) return c0;
  const m = parseMap(def.map);
  const tw = 6, th = 3;
  const w = (m.W + m.H) * (tw / 2) + 4, h = (m.W + m.H) * (th / 2) + 30;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a7fa8';
  g.fillRect(0, 0, w, h);
  const ox = m.H * (tw / 2) + 2, oy = 14;
  const iso = (x: number, y: number) => [ox + (x - y) * (tw / 2), oy + (x + y) * (th / 2)];
  for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) {
    const t = m.tiles[y * m.W + x];
    const [sx, sy] = iso(x, y);
    g.fillStyle = COL[t] ?? '#70a84e';
    const lift = t === T.Mountain ? 3 + Math.floor(hash2(x, y) * 3) : t === T.Water ? -1 : 0;
    g.beginPath();
    g.moveTo(sx, sy - lift); g.lineTo(sx + tw / 2, sy + th / 2 - lift); g.lineTo(sx, sy + th - lift); g.lineTo(sx - tw / 2, sy + th / 2 - lift);
    g.fill();
    if (t === T.Mountain) { g.fillStyle = '#6c665e'; g.fillRect(sx - 1, sy + th - lift, 2, lift + 1); }
  }
  for (const b of def.buildings) {
    const [kind, x, y, bw, bd] = b;
    const [sx, sy] = iso(x + bw / 2, y + bd / 2);
    const hgt = kind === 'tower' ? 14 : kind === 'office' ? 9 : kind === 'apartment' || kind === 'arena' ? 6 : 3;
    g.fillStyle = kind === 'office' || kind === 'tower' ? '#dfe6ee' : '#f2e2c4';
    g.fillRect(Math.round(sx - bw * 2), Math.round(sy - hgt), Math.max(3, bw * 4), hgt + 1);
    g.fillStyle = kind === 'arena' ? '#2fb28a' : kind === 'office' || kind === 'tower' ? '#8fa6bd' : '#c4584a';
    g.fillRect(Math.round(sx - bw * 2), Math.round(sy - hgt - 1), Math.max(3, bw * 4), 2);
  }
  const url = c.toDataURL();
  cache.set(def.id, url);
  return url;
}
