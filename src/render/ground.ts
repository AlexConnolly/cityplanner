import { T, NetEdge, NetNode, LineKind, HW, Pt } from '../sim/types';
import { SegIndex, Near, nearest } from '../sim/segindex';
export { HW, SegIndex, nearest };
export type { Near };
import { Proj, toWorld, toScreen, LAND_H, SHADOW_DX, SHADOW_DY } from './iso';
import { hash2, vnoise } from '../util';

export interface GroundScene {
  W: number;
  H: number;
  tiles: Uint8Array;
  seed: number;
  nodes: Map<number, NetNode>;
  edges: NetEdge[];
  shadowBoxes: { x0: number; y0: number; x1: number; y1: number; h: number }[];
  shadowBlobs: { x: number; y: number; r: number; h: number }[];
}

export const EDGE_DEPTH = 26; // px of earth below the map edge (diorama slab)

export function groundSize(W: number, H: number) {
  return { w: (W + H) * 16 + 2, h: (W + H) * 8 + EDGE_DEPTH + 8 };
}
export function groundProj(_W: number, H: number): Proj {
  return { ox: H * 16 + 1, oy: 4 };
}

// ---- colour helpers -------------------------------------------------------------
type C3 = [number, number, number];
const GRASS: C3 = [112, 168, 78];
const GRASS_D: C3 = [101, 157, 71];
const FOREST: C3 = [76, 128, 60];
const SAND: C3 = [226, 204, 152];
const FIELD_A: C3 = [222, 192, 96];
const BAYER = [0, 0.5, 0.125, 0.625, 0.75, 0.25, 0.875, 0.375, 0.1875, 0.6875, 0.0625, 0.5625, 0.9375, 0.4375, 0.8125, 0.3125];
const FIELD_B: C3 = [128, 168, 70];
const PLAZA: C3 = [196, 186, 168];
const PARK: C3 = [120, 178, 84];
const ROCK: C3 = [146, 136, 124];
const WATER_DEEP: C3 = [52, 108, 160];
const WATER_SHALLOW: C3 = [84, 156, 192];
const FOAM: C3 = [196, 228, 236];
const CLIFF: C3 = [132, 96, 66];
const CLIFF_D: C3 = [104, 74, 52];

export class Terrain {
  snow = false;
  constructor(public W: number, public H: number, public tiles: Uint8Array, public seed: number) {}
  tile(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.W || yi >= this.H) return -1;
    return this.tiles[yi * this.W + xi];
  }
  isLandTile(xi: number, yi: number) {
    xi = Math.max(0, Math.min(this.W - 1, xi));
    yi = Math.max(0, Math.min(this.H - 1, yi));
    return this.tiles[yi * this.W + xi] !== T.Water ? 1 : 0;
  }
  /** Smooth land field: >0.5 is land. Tile centres agree with the grid. */
  land(x: number, y: number) {
    const fx = x - 0.5, fy = y - 0.5;
    const xi = Math.floor(fx), yi = Math.floor(fy);
    const tx = fx - xi, ty = fy - yi;
    const a = this.isLandTile(xi, yi), b = this.isLandTile(xi + 1, yi), c = this.isLandTile(xi, yi + 1), d = this.isLandTile(xi + 1, yi + 1);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const v = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    return v + (vnoise(x * 1.7, y * 1.7, this.seed) - 0.5) * 0.3;
  }
  /** Tile type with noisy borders. */
  typeAt(x: number, y: number) {
    const jx = (vnoise(x * 2.1, y * 2.1, this.seed + 7) - 0.5) * 0.7;
    const jy = (vnoise(x * 2.1 + 50, y * 2.1, this.seed + 9) - 0.5) * 0.7;
    const t = this.tile(x + jx, y + jy);
    return t < 0 ? this.tile(x, y) : t;
  }
}

function inShadow(sc: GroundScene, x: number, y: number) {
  for (const b of sc.shadowBoxes) {
    // is (x,y) - t*(dx,dy) inside the box for some t in [0, h]?
    let t0 = 0, t1 = b.h;
    const ax = [b.x0, b.x1], ay = [b.y0, b.y1];
    // x - t*dx in [x0,x1]
    for (const [p, d, lo, hi] of [[x, SHADOW_DX, ax[0], ax[1]], [y, SHADOW_DY, ay[0], ay[1]]] as const) {
      if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) { t0 = 1; t1 = 0; } continue; }
      let ta = (p - hi) / d, tb = (p - lo) / d;
      if (ta > tb) { const s = ta; ta = tb; tb = s; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    }
    if (t0 <= t1) return true;
  }
  for (const s of sc.shadowBlobs) {
    const cx = s.x + SHADOW_DX * s.h * 0.6, cy = s.y + SHADOW_DY * s.h * 0.6;
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy < s.r * s.r) return true;
  }
  return false;
}

/**
 * Renders terrain into an RGBA buffer of the ground cache size, within [rx0,rx1)x[ry0,ry1).
 * Buildings' and trees' shadows are baked in. Roads are drawn separately by drawGroundLines.
 */
export function renderTerrain(sc: GroundScene, terr: Terrain, buf: ImageData, rx0 = 0, ry0 = 0, rx1 = buf.width, ry1 = buf.height) {
  const P = groundProj(sc.W, sc.H);
  const { W, H } = sc;
  const data = buf.data, bw = buf.width;
  const shadowFilter = (sc.shadowBoxes.length + sc.shadowBlobs.length) > 0;
  // bucket shadow casters per tile row for speed
  const boxesNear = (x: number, y: number) => sc.shadowBoxes.filter((b) => x > b.x0 - 0.2 && x < b.x1 + b.h * 1.4 && y > b.y0 - b.h * 1.2 && y < b.y1 + 0.2);
  const blobsByCell = new Map<number, GroundScene['shadowBlobs']>();
  for (const s of sc.shadowBlobs) {
    const cx = s.x + SHADOW_DX * s.h * 0.6, cy = s.y + SHADOW_DY * s.h * 0.6;
    for (let yy = Math.floor(cy - s.r); yy <= Math.floor(cy + s.r); yy++) for (let xx = Math.floor(cx - s.r); xx <= Math.floor(cx + s.r); xx++) {
      const k = yy * 4096 + xx;
      let l = blobsByCell.get(k);
      if (!l) blobsByCell.set(k, (l = []));
      l.push(s);
    }
  }
  const boxCache = new Map<number, GroundScene['shadowBoxes']>();
  const sub: GroundScene = { ...sc, shadowBoxes: [], shadowBlobs: [] };
  for (let py = ry0; py < ry1; py++) {
    for (let px = rx0; px < rx1; px++) {
      const o = (py * bw + px) * 4;
      let col: C3 | null = null;
      let [x, y] = toWorld(P, px + 0.5, py + 0.5, LAND_H);
      const inMap = x >= 0 && y >= 0 && x < W && y < H;
      if (inMap && terr.land(x, y) > 0.5) {
        col = landColor(terr, x, y, px, py);
        if (shadowFilter) {
          const ck = Math.floor(y) * 4096 + Math.floor(x);
          let bx = boxCache.get(ck);
          if (!bx) boxCache.set(ck, (bx = boxesNear(x, y)));
          sub.shadowBoxes = bx;
          sub.shadowBlobs = blobsByCell.get(ck) || [];
          if (inShadow(sub, x, y)) col = [col[0] * 0.72, col[1] * 0.74, col[2] * 0.86];
        }
      } else {
        // cliff faces below the land lip
        for (let k = 1; k <= 3 && !col; k++) {
          const z = LAND_H - k / 16;
          const [cx, cy] = toWorld(P, px + 0.5, py + 0.5, z);
          if (cx >= 0 && cy >= 0 && cx < W && cy < H && terr.land(cx, cy) > 0.5) col = k === 1 ? [92, 140, 64] : (k & 1 ? CLIFF : CLIFF_D);
        }
        if (!col) {
          [x, y] = toWorld(P, px + 0.5, py + 0.5, 0);
          if (x >= 0 && y >= 0 && x < W && y < H) {
            const lv = terr.land(x, y);
            const sh = Math.max(0, Math.min(1, (lv - 0.1) / 0.4));
            const n = vnoise(x * 3, y * 3, 5) * 0.5 + vnoise(x * 0.7, y * 0.7, 6) * 0.5;
            const tt = Math.min(1, sh * 0.85 + n * 0.25);
            col = [WATER_DEEP[0] + (WATER_SHALLOW[0] - WATER_DEEP[0]) * tt, WATER_DEEP[1] + (WATER_SHALLOW[1] - WATER_DEEP[1]) * tt, WATER_DEEP[2] + (WATER_SHALLOW[2] - WATER_DEEP[2]) * tt];
            if (lv > 0.42) col = FOAM;
            else if (lv > 0.36 && ((px + py) & 1)) col = [col[0] + 30, col[1] + 30, col[2] + 20];
          }
        }
      }
      if (!col) {
        // diorama slab below the map edge
        col = slabColor(sc, terr, P, px, py);
        if (!col) { data[o + 3] = 0; continue; }
      }
      data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2]; data[o + 3] = 255;
    }
  }
}

function slabColor(sc: GroundScene, terr: Terrain, P: Proj, px: number, py: number): C3 | null {
  // walk upward to find the map edge this pixel hangs below
  for (let k = 0; k <= EDGE_DEPTH; k++) {
    const [x, y] = toWorld(P, px + 0.5, py + 0.5 - k, 0);
    if (x >= 0 && y >= 0 && x < sc.W && y < sc.H) {
      const water = terr.land(x, y) <= 0.5;
      const right = x >= sc.W - 0.08 || (y < sc.H - 0.08 && false);
      const dark = right ? 0.82 : 1;
      if (water) {
        const c: C3 = k < 3 ? [70, 130, 176] : [44, 88, 130];
        return [c[0] * dark, c[1] * dark, c[2] * dark];
      }
      let c: C3;
      if (k < 3) c = [96, 146, 66];
      else if (k < 12) c = (hash2(px, py, 3) < 0.15 ? CLIFF_D : CLIFF);
      else if (k < 20) c = [112, 84, 62];
      else c = hash2(px >> 1, py >> 1, 4) < 0.3 ? [96, 92, 90] : [118, 112, 106];
      // gentle bottom fade
      const f = k > EDGE_DEPTH - 4 ? 0.85 : 1;
      return [c[0] * dark * f, c[1] * dark * f, c[2] * dark * f];
    }
  }
  return null;
}

function landColor(terr: Terrain, x: number, y: number, px: number, py: number): C3 {
  const t = terr.typeAt(x, y);
  const n1 = vnoise(x * 0.9, y * 0.9, terr.seed + 1);
  const n2 = hash2(px, py, 11);
  const lv = terr.land(x, y);
  let c: C3;
  switch (t) {
    case T.Sand: c = SAND; break;
    case T.Forest: c = FOREST; break;
    case T.Field: {
      const fx = Math.floor(x / 3), fy = Math.floor(y / 3);
      const kind = Math.floor(hash2(fx, fy, 21) * 3);
      const along = hash2(fx, fy, 22) < 0.5 ? x : y;
      const row = (along * 5) % 1 < 0.35;
      const edge = (x % 3) < 0.07 || (y % 3) < 0.07;
      if (edge) return [78, 124, 58];
      c = kind === 0 ? (row ? [176, 140, 64] : FIELD_A) : kind === 1 ? (row ? [104, 82, 58] : FIELD_B) : (row ? [118, 92, 64] : [168, 190, 92]);
      return [c[0] * (0.97 + n2 * 0.06), c[1] * (0.97 + n2 * 0.06), c[2]];
    }
    case T.Plaza: {
      const gx = (x * 4) % 1, gy = (y * 4) % 1;
      c = gx < 0.1 || gy < 0.1 ? [176, 166, 150] : PLAZA;
      break;
    }
    case T.Park: c = PARK; break;
    default: {
      // two-tone grass with ordered dithering across the noise boundary
      const v = vnoise(x * 0.55, y * 0.55, terr.seed + 1) * 0.7 + vnoise(x * 2.3, y * 2.3, terr.seed + 2) * 0.3;
      const th = BAYER[(py & 3) * 4 + (px & 3)];
      c = v > 0.5 + (th - 0.5) * 0.12 ? GRASS_D : GRASS;
    }
  }
  // beach strip on sandy coasts and gentle shore darkening elsewhere
  if (lv < 0.62 && t !== T.Plaza) c = t === T.Sand || t === T.Field ? SAND : [c[0] * 0.92, c[1] * 0.95, c[2] * 0.9];
  let f = 0.95 + n1 * 0.1;
  if (n2 < 0.06) f *= 0.88;
  else if (n2 > 0.97) f *= 1.08;
  if (t === T.Park && n2 > 0.985) return hash2(px, py, 12) < 0.5 ? [236, 140, 170] : [244, 222, 100];
  if (t === T.Grass && n2 > 0.996) return [240, 236, 200];
  if ((t === T.Grass || t === T.Park) && n2 > 0.93 && hash2(px, py + 1, 11) > 0.93) return [c[0] * 1.12, c[1] * 1.1, c[2] * 0.95];
  if (terr.snow && t !== T.Plaza) {
    // patchy snow cover: grass shows through where the drift is thin
    const v = vnoise(x * 0.7, y * 0.7, terr.seed + 5) * 0.75 + n2 * 0.25;
    if (v > 0.2 + BAYER[(py & 3) * 4 + (px & 3)] * 0.08) {
      const k = 0.94 + n1 * 0.08;
      return [232 * k, 238 * k, 246 * k];
    }
  }
  return [c[0] * f, c[1] * f, c[2] * f];
}

// ---- ground-level transport lines --------------------------------------------------

export interface LineStyleCtx {
  junctionNodes: NetNode[]; // degree >= 3 road junctions
  shadowIdx: SegIndex | null; // raised decks casting shadows
}

/** Shade a world point covered by ground lines. Returns null when no line covers it. */
export function lineColor(near: Map<LineKind, Near>, x: number, y: number, px: number, py: number, ctx: LineStyleCtx): C3 | null {
  const road = near.get('road'), hwy = near.get('highway'), rail = near.get('rail') ?? near.get('intercity'), path = near.get('path'), cyc = near.get('cycle');
  const n = hash2(px, py, 31);
  // asphalt first: highways then roads
  let best: { kind: 'road' | 'highway'; nr: Near } | null = null;
  if (hwy && Math.abs(hwy.d) < 0.5) best = { kind: 'highway', nr: hwy };
  if (road && Math.abs(road.d) < 0.29 && (!best || Math.abs(road.d) < Math.abs(best.nr.d))) best = { kind: 'road', nr: road };
  if (best) {
    const { d, s, e } = best.nr;
    const ad = Math.abs(d);
    let c: C3 = [80 + n * 8, 82 + n * 8, 90 + n * 8];
    const nearJ = junctionNear(ctx, x, y);
    if (best.kind === 'road') {
      if (nearJ > 0.62 && ad < 0.024 && (s % 0.5) < 0.26 && s > 0.3 && e.len - s > 0.3) c = [236, 230, 210];
      else if (nearJ > 0.4 && nearJ < 0.62 && ad < 0.24 && (Math.floor(ad / 0.055) & 1) === 0) c = [222, 220, 210];
    } else {
      if (ad < 0.035) c = [150, 150, 156]; // central barrier
      else if (ad > 0.44 && ad < 0.47) c = [232, 228, 214];
      else if (ad > 0.22 && ad < 0.25 && (s % 0.6) < 0.32 && nearJ > 0.7) c = [232, 228, 214];
    }
    return c;
  }
  if (road && Math.abs(road.d) < HW.road) {
    const ad = Math.abs(road.d);
    if (ad < 0.31) return [208, 202, 190];
    const joint = (road.s % 0.25) < 0.03;
    const c: C3 = joint ? [158, 152, 144] : [180 + n * 8, 174 + n * 8, 164 + n * 8];
    return ad > 0.405 ? [140, 136, 128] : c;
  }
  if (hwy && Math.abs(hwy.d) < HW.highway) return Math.abs(hwy.d) > 0.55 ? [120, 124, 130] : [176, 176, 180];
  if (cyc && Math.abs(cyc.d) < HW.cycle) {
    const ad = Math.abs(cyc.d);
    if (ad > HW.cycle - 0.035) return [236, 236, 226];
    if (ad < 0.012 && (cyc.s % 0.5) < 0.25) return [214, 236, 200];
    return [62 + n * 8, 150 + n * 8, 96 + n * 6];
  }
  if (path && Math.abs(path.d) < HW.path) {
    const ad = Math.abs(path.d);
    if (ad > 0.13) return [150, 128, 96];
    const tile = (Math.floor(path.s * 6) + (path.d > 0 ? 1 : 0)) & 1;
    return tile ? [214, 196, 156] : [204, 184, 144];
  }
  if (rail && Math.abs(rail.d) < HW.rail) {
    const ad = Math.abs(rail.d), ic = !near.get('rail');
    for (const tc of [-0.18, 0.18]) {
      const dt = rail.d - tc;
      if (Math.abs(Math.abs(dt) - 0.06) < 0.018) return [196, 198, 206];
      if (Math.abs(dt) < 0.11 && (rail.s % 0.16) < 0.06) return ic ? [184, 186, 190] : [108, 82, 62];
    }
    if (ad > 0.4) return ic ? [70, 76, 88] : [112, 104, 96];
    return ic ? [96 + n * 10, 100 + n * 10, 110 + n * 10] : [146 + n * 14, 136 + n * 12, 124 + n * 10];
  }
  return null;
}

function junctionNear(ctx: LineStyleCtx, x: number, y: number) {
  let m = 99;
  for (const j of ctx.junctionNodes) {
    const dx = j.x - x, dy = j.y - y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
    m = Math.min(m, Math.sqrt(dx * dx + dy * dy));
  }
  return m;
}

/** Paint asphalt driveways onto bare ground only, so roads and paths drawn earlier stay on top. */
export function drawDriveways(sc: GroundScene, terrainBuf: ImageData, buf: ImageData, drives: { a: Pt; b: Pt }[]) {
  const P = groundProj(sc.W, sc.H);
  const bw = buf.width, src = terrainBuf.data, dst = buf.data;
  for (const { a, b } of drives) {
    const [ax, ay] = toScreen(P, a.x, a.y, LAND_H), [bx, by] = toScreen(P, b.x, b.y, LAND_H);
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx)) - 6), x1 = Math.min(bw, Math.ceil(Math.max(ax, bx)) + 6);
    const y0 = Math.max(0, Math.floor(Math.min(ay, by)) - 4), y1 = Math.min(buf.height, Math.ceil(Math.max(ay, by)) + 4);
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const o = (py * bw + px) * 4;
        if (!src[o + 3] || dst[o] !== src[o] || dst[o + 1] !== src[o + 1] || dst[o + 2] !== src[o + 2]) continue;
        const [x, y] = toWorld(P, px + 0.5, py + 0.5, LAND_H);
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2));
        const d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
        if (d > 0.2) continue;
        const n = hash2(px, py, 31);
        const c: C3 = d > 0.15 ? [140, 136, 128] : [80 + n * 8, 82 + n * 8, 90 + n * 8];
        dst[o] = c[0]; dst[o + 1] = c[1]; dst[o + 2] = c[2];
      }
    }
  }
}

/** Overlay ground-level lines (and raised-deck shadows) onto a terrain buffer region. */
export function drawGroundLines(sc: GroundScene, terrainBuf: ImageData, buf: ImageData, idx: SegIndex, ctx: LineStyleCtx, rx0: number, ry0: number, rx1: number, ry1: number) {
  const P = groundProj(sc.W, sc.H);
  const near = new Map<LineKind, Near>();
  const nearS = new Map<LineKind, Near>();
  const bw = buf.width;
  const src = terrainBuf.data, dst = buf.data;
  for (let py = ry0; py < ry1; py++) {
    for (let px = rx0; px < rx1; px++) {
      const o = (py * bw + px) * 4;
      dst[o] = src[o]; dst[o + 1] = src[o + 1]; dst[o + 2] = src[o + 2]; dst[o + 3] = src[o + 3];
      if (!src[o + 3]) continue;
      const [x, y] = toWorld(P, px + 0.5, py + 0.5, LAND_H);
      if (x < 0 || y < 0 || x >= sc.W || y >= sc.H) continue;
      nearest(idx, x, y, near);
      let col: C3 | null = near.size ? lineColor(near, x, y, px, py, ctx) : null;
      if (ctx.shadowIdx) {
        const sx = x - SHADOW_DX * 0.8, sy = y - SHADOW_DY * 0.8;
        nearest(ctx.shadowIdx, sx, sy, nearS);
        let shadow = false;
        for (const [k, nr] of nearS) if (Math.abs(nr.d) < HW[k] * 0.85 && nr.h > 0.4) shadow = true;
        if (shadow) {
          const base: C3 = col ?? [src[o], src[o + 1], src[o + 2]];
          col = [base[0] * 0.7, base[1] * 0.72, base[2] * 0.85];
        }
      }
      if (col) { dst[o] = col[0]; dst[o + 1] = col[1]; dst[o + 2] = col[2]; dst[o + 3] = 255; }
    }
  }
}
