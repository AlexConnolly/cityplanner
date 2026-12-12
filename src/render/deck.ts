import { NetEdge } from '../sim/types';
import { Proj, toScreen, toWorld, LAND_H } from './iso';
import { HW } from './ground';
import { makeCanvas } from './voxel';
import { hash2 } from '../util';

export interface DeckChunk {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  sx: number; // ground-cache px of top-left
  sy: number;
  key: number;
}

const THICK = 3; // px of girder below the deck surface

/** Bake elevated samples [i0, i1] of an edge into a sprite, in ground-cache pixel space. */
export function bakeDeck(e: NetEdge, i0: number, i1: number, P: Proj): DeckChunk | null {
  const hw = HW[e.kind] + (e.kind === 'path' || e.kind === 'cycle' ? 0.03 : 0.0);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, key = -Infinity;
  const lo = Math.max(0, i0 - 1), hi = Math.min(e.pts.length - 1, i1 + 1);
  for (let i = i0; i <= i1; i++) {
    const p = e.pts[i];
    const [sx, sy] = toScreen(P, p.x, p.y, LAND_H + p.h);
    minX = Math.min(minX, sx - hw * 24); maxX = Math.max(maxX, sx + hw * 24);
    minY = Math.min(minY, sy - hw * 12 - 2); maxY = Math.max(maxY, sy + hw * 12 + THICK + 3);
    key = Math.max(key, p.x + p.y);
  }
  const ox = Math.floor(minX), oy = Math.floor(minY);
  const w = Math.ceil(maxX) - ox + 1, h = Math.ceil(maxY) - oy + 1;
  if (w <= 0 || h <= 0) return null;
  const img = new ImageData(w, h);
  const sMin = e.cum[i0], sMax = e.cum[i1];
  const near = (x: number, y: number) => {
    let best = Infinity, bs = 0, bh = 0, bd = 0;
    for (let i = lo; i < hi; i++) {
      const a = e.pts[i], b = e.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L2 = dx * dx + dy * dy || 1e-9;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a.x + dx * t - x, qy = a.y + dy * t - y;
      const d2 = qx * qx + qy * qy;
      if (d2 < best) {
        best = d2;
        bs = e.cum[i] + t * Math.sqrt(L2);
        bh = a.h + (b.h - a.h) * t;
        bd = (dx * (y - a.y) - dy * (x - a.x)) >= 0 ? Math.sqrt(d2) : -Math.sqrt(d2);
      }
    }
    return { d: bd, s: bs, h: bh };
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const px = ox + i + 0.5, py = oy + j + 0.5;
      // solve for the deck height under this pixel
      let hh = e.pts[i0].h;
      let r = near(0, 0);
      let x = 0, y = 0;
      for (let it = 0; it < 3; it++) {
        [x, y] = toWorld(P, px, py, LAND_H + hh);
        r = near(x, y);
        hh = r.h;
      }
      let col: number[] | null = null;
      if (Math.abs(r.d) < hw && r.s >= sMin - 1e-6 && r.s <= sMax + 1e-6 && r.h > 0.02) {
        col = deckSurface(e, r.d, r.s, hw, px, py);
      } else {
        // girder side faces
        for (let k = 1; k <= THICK && !col; k++) {
          const [gx, gy] = toWorld(P, px, py, LAND_H + hh - k / 16);
          const g = near(gx, gy);
          if (Math.abs(g.d) < hw && g.s >= sMin && g.s <= sMax && g.h > 0.02) col = k === 1 ? [150, 146, 140] : [118, 114, 112];
        }
      }
      if (!col) continue;
      const o = (j * w + i) * 4;
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
    }
  }
  const canvas = makeCanvas(w, h);
  (canvas.getContext('2d') as CanvasRenderingContext2D).putImageData(img, 0, 0);
  return { canvas, sx: ox, sy: oy, key: key + 0.45 };
}

function deckSurface(e: NetEdge, d: number, s: number, hw: number, px: number, py: number): number[] {
  const ad = Math.abs(d);
  const n = hash2(Math.floor(px), Math.floor(py), 41);
  if (ad > hw - 0.05) return [206, 202, 194]; // parapet
  switch (e.kind) {
    case 'road':
      if (ad < 0.024 && (s % 0.5) < 0.26) return [236, 230, 210];
      return [84 + n * 8, 86 + n * 8, 94 + n * 8];
    case 'highway':
      if (ad < 0.035) return [150, 150, 156];
      if (ad > 0.22 && ad < 0.25 && (s % 0.6) < 0.32) return [232, 228, 214];
      return [84 + n * 8, 86 + n * 8, 94 + n * 8];
    case 'path': {
      const tile = (Math.floor(s * 6) + (d > 0 ? 1 : 0)) & 1;
      return tile ? [214, 196, 156] : [204, 184, 144];
    }
    case 'cycle':
      if (ad > hw - 0.1) return [236, 236, 226];
      return [62 + n * 8, 150 + n * 8, 96 + n * 6];
    case 'rail': case 'intercity': {
      const ic = e.kind === 'intercity';
      for (const tc of [-0.18, 0.18]) {
        const dt = d - tc;
        if (Math.abs(Math.abs(dt) - 0.06) < 0.018) return [196, 198, 206];
        if (Math.abs(dt) < 0.11 && (s % 0.16) < 0.06) return ic ? [184, 186, 190] : [108, 82, 62];
      }
      return ic ? [96 + n * 10, 100 + n * 10, 110 + n * 10] : [146 + n * 14, 136 + n * 12, 124 + n * 10];
    }
  }
}

/** Pillar sprite cache keyed by height in px. */
const pillarCache = new Map<number, HTMLCanvasElement | OffscreenCanvas>();
export function pillarSprite(hpx: number, water: boolean) {
  const k = hpx * 2 + (water ? 1 : 0);
  let c = pillarCache.get(k);
  if (c) return c;
  c = makeCanvas(5, hpx + 2);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#b4b0a8'; g.fillRect(0, 0, 3, hpx + 2);
  g.fillStyle = '#8c8882'; g.fillRect(3, 0, 2, hpx + 2);
  g.fillStyle = '#d0ccc4'; g.fillRect(0, 0, 1, hpx + 2);
  if (water) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, hpx, 5, 1); }
  pillarCache.set(k, c);
  return c;
}
