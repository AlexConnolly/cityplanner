import { vnoise } from '../../util';
import { BSpec } from '../level';
import { BuildingKind } from '../../sim/types';

type Pt = [number, number];

/** Paints a level map with soft, organic shapes and returns the map rows. */
export class MapB {
  g: string[][];
  constructor(public W: number, public H: number, public seed = 1, fill = '.') {
    this.g = Array.from({ length: H }, () => Array.from({ length: W }, () => fill));
  }
  set(x: number, y: number, c: string) {
    if (x >= 0 && y >= 0 && x < this.W && y < this.H) this.g[y][x] = c;
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: string) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(x, y, c);
    return this;
  }
  /** Thick wobbly polyline: rivers, ridges, forest belts. */
  line(pts: Pt[], width: number, c: string, wobble = 0.6) {
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
      const px = x + 0.5, py = y + 0.5;
      let d = Infinity;
      for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segD(px, py, pts[i], pts[i + 1]));
      const n = (vnoise(px * 0.35, py * 0.35, this.seed) - 0.5) * 2 * wobble;
      if (d < width / 2 + n) this.set(x, y, c);
    }
    return this;
  }
  /** Noisy ellipse: lakes, mountains, woods, islands. */
  blob(cx: number, cy: number, rx: number, ry: number, c: string, wobble = 0.25) {
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      const n = (vnoise(x * 0.4, y * 0.4, this.seed + 7) - 0.5) * 2 * wobble;
      if (dx * dx + dy * dy < 1 + n) this.set(x, y, c);
    }
    return this;
  }
  rows() {
    return this.g.map((r) => r.join(''));
  }
}

function segD(px: number, py: number, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L2));
  return Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py);
}

/** A grid of identical homes: `cols` x `rows` starting at (x, y), spaced by (sx, sy). */
export function homes(kind: BuildingKind, x: number, y: number, cols: number, rows: number, sx: number, sy: number, people: number, w = 1, d = 1): BSpec[] {
  const out: BSpec[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push([kind, x + i * sx, y + j * sy, w, d, people]);
  return out;
}

/** Homes facing both sides of a horizontal street at height y, `n` per side from x, every `sx` tiles. */
export function street(kind: BuildingKind, x: number, y: number, n: number, sx: number, people: number, w = 1, d = 1, sides: 'both' | 'top' | 'bottom' = 'both'): BSpec[] {
  const out: BSpec[] = [];
  for (let i = 0; i < n; i++) {
    if (sides !== 'bottom') out.push([kind, x + i * sx, y - 0.8 - d, w, d, people]);
    if (sides !== 'top') out.push([kind, x + i * sx, y + 0.8, w, d, people]);
  }
  return out;
}

/** Homes facing both sides of a vertical street at x. */
export function avenue(kind: BuildingKind, x: number, y: number, n: number, sy: number, people: number, w = 1, d = 1, sides: 'both' | 'left' | 'right' = 'both'): BSpec[] {
  const out: BSpec[] = [];
  for (let i = 0; i < n; i++) {
    if (sides !== 'right') out.push([kind, x - 0.8 - w, y + i * sy, w, d, people]);
    if (sides !== 'left') out.push([kind, x + 0.8, y + i * sy, w, d, people]);
  }
  return out;
}
