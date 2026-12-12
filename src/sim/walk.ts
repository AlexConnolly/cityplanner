import { World } from './world';
import { Plan } from './plan';
import { T, Pt, HW, NetEdge } from './types';
import { clamp } from '../util';

export const CELL = 0.5; // tiles per walk cell
export const WALK_SPEED = 0.38; // tiles per minute on open grass

const BLOCK = 0;

/** Walkability grid: per-cell speed factor (0 = blocked) and structure height. */
export class WalkGrid {
  gw: number;
  gh: number;
  speed: Float32Array;
  height: Float32Array;
  fields = new Map<string, Float32Array>();
  /** Cells on a bridge or ramp, mapped to the nearest point on its centre line so walkers stay on the deck. */
  deck = new Map<number, { e: NetEdge; i: number; d: number }>();
  /** 2 = deck over water, 1 = deck on land; walkers step onto water decks only from another deck cell. */
  private onDeck: Uint8Array;

  /** bike: cycleways are 3× faster than a footpath, for people riding. */
  constructor(public world: World, plan: Plan, bike = false) {
    const gw = (this.gw = Math.ceil(world.W / CELL));
    const gh = (this.gh = Math.ceil(world.H / CELL));
    this.speed = new Float32Array(gw * gh);
    this.height = new Float32Array(gw * gh);
    this.onDeck = new Uint8Array(gw * gh);
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
      const t = world.tile(x, y);
      let s = 1;
      switch (t) {
        case T.Water: case T.Mountain: s = BLOCK; break;
        case T.Forest: s = 0.7; break;
        case T.Sand: s = 0.85; break;
        case T.Field: s = 0.8; break;
        case T.Plaza: s = 1.15; break;
        case T.Park: s = 1.05; break;
      }
      if (world.buildingAt(x, y)) s = BLOCK;
      this.speed[cy * gw + cx] = s;
    }
    // building doors are always reachable
    for (const b of world.buildings) {
      const c = this.cellOf(b.door);
      if (c >= 0 && this.speed[c] === BLOCK) this.speed[c] = 1;
    }
    const edges = [...plan.net.edges.values()];
    // barriers first, then walkable structures on top
    for (const e of edges) {
      if (e.kind === 'highway' || e.kind === 'rail' || e.kind === 'intercity') this.stamp(e, (_i, h) => h < 0.3, HW[e.kind] * 0.9, () => BLOCK, false);
    }
    for (const e of edges) {
      if (e.kind === 'road') this.stamp(e, (_i, h) => h < 0.3, HW.road * 0.9, () => 1.1, true);
    }
    for (const e of edges) {
      if (e.kind === 'path') this.stamp(e, () => true, Math.max(HW.path, 0.3), () => 1.6, true);
      if (e.kind === 'cycle') this.stamp(e, () => true, 0.3, () => (bike ? 4.8 : 1.6), true);
    }
    for (const k of this.deck.keys()) this.onDeck[k] = this.world.tile(((k % gw) + 0.5) * CELL, (((k / gw) | 0) + 0.5) * CELL) === T.Water ? 2 : 1;
    // stations have platforms on both sides and a footbridge, so people can reach them from either side of the track
    for (const s of plan.stops.values()) {
      if (s.kind !== 'station' || s.h > 0.3) continue;
      const r = 1;
      for (let cy = Math.floor((s.y - r) / CELL); cy <= Math.floor((s.y + r) / CELL); cy++) for (let cx = Math.floor((s.x - r) / CELL); cx <= Math.floor((s.x + r) / CELL); cx++) {
        if (cx < 0 || cy < 0 || cx >= gw || cy >= gh) continue;
        const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
        if (Math.hypot(x - s.x, y - s.y) <= r && !world.buildingAt(x, y) && world.tile(x, y) !== T.Water) this.speed[cy * gw + cx] = Math.max(this.speed[cy * gw + cx], 1);
      }
    }
  }

  private stamp(e: NetEdge, use: (i: number, h: number) => boolean, r: number, val: (old: number) => number, setH: boolean) {
    const { gw, gh } = this;
    for (let i = 0; i < e.pts.length; i++) {
      const p = e.pts[i];
      if (!use(i, p.h)) continue;
      const c0x = Math.floor((p.x - r) / CELL), c1x = Math.floor((p.x + r) / CELL);
      const c0y = Math.floor((p.y - r) / CELL), c1y = Math.floor((p.y + r) / CELL);
      for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) {
        if (cx < 0 || cy < 0 || cx >= gw || cy >= gh) continue;
        const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
        if (Math.hypot(x - p.x, y - p.y) > r + CELL * 0.5) continue;
        const k = cy * gw + cx;
        if (this.world.buildingAt(x, y)) continue;
        this.speed[k] = val(this.speed[k]);
        if (setH) {
          this.height[k] = Math.max(this.height[k], p.h);
          if (p.h > 0.01 || this.nearWater(x, y)) {
            const d = Math.hypot(x - p.x, y - p.y), o = this.deck.get(k);
            if (!o || d < o.d) this.deck.set(k, { e, i, d });
          }
        }
      }
    }
  }

  private offDeck(a: number, b: number) {
    const x = this.onDeck[a], y = this.onDeck[b];
    return (x === 2 && !y) || (y === 2 && !x);
  }

  private nearWater(x: number, y: number) {
    for (const [dx, dy] of [[0, 0], [CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]]) if (this.world.tile(x + dx, y + dy) === T.Water) return true;
    return false;
  }

  cellOf(p: Pt) {
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
    if (cx < 0 || cy < 0 || cx >= this.gw || cy >= this.gh) return -1;
    return cy * this.gw + cx;
  }

  /** Nearest walkable cell to a point (for doors and stops that sit on blocked cells). */
  walkableNear(p: Pt): number {
    const c = this.cellOf(p);
    if (c >= 0 && this.speed[c] > 0) return c;
    let best = -1, bd = 1e9;
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
    for (let r = 1; r <= 4 && best < 0; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) continue;
        const k = y * this.gw + x;
        if (this.speed[k] <= 0) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = k; }
      }
    }
    return best;
  }

  /** Minutes of walking from every cell to the target (Dijkstra). */
  field(key: string, target: Pt): Float32Array {
    let f = this.fields.get(key);
    if (f) return f;
    const { gw, gh, speed } = this;
    const out = new Float32Array(gw * gh).fill(Infinity);
    f = new Float64Array(gw * gh).fill(Infinity) as unknown as Float32Array;
    const start = this.walkableNear(target);
    this.fields.set(key, out);
    if (start < 0) return out;
    const heap = new MinHeap();
    f[start] = 0;
    heap.push(start, 0);
    const D = Math.SQRT2;
    const base = CELL / WALK_SPEED;
    while (heap.size) {
      const [k, d] = heap.pop();
      if (d > f[k]) continue;
      const cx = k % gw, cy = (k / gw) | 0;
      for (let n = 0; n < 8; n++) {
        const dx = NX[n], dy = NY[n];
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const j = y * gw + x;
        if (speed[j] <= 0 || this.offDeck(k, j)) continue;
        if (dx && dy && (speed[cy * gw + x] <= 0 || speed[y * gw + cx] <= 0)) continue;
        const nd = d + base * (dx && dy ? D : 1) * 2 / (speed[k] + speed[j]);
        if (nd < f[j]) { f[j] = nd; heap.push(j, nd); }
      }
    }
    out.set(f);
    return out;
  }

  timeFrom(f: Float32Array, p: Pt) {
    const c = this.walkableNear(p);
    return c < 0 ? Infinity : f[c];
  }

  /** Polyline from p down the field to its target. */
  path(f: Float32Array, p: Pt, target: Pt): Pt[] | null {
    let c = this.walkableNear(p);
    if (c < 0 || !isFinite(f[c])) return null;
    const { gw, gh, speed } = this;
    const cells: number[] = [c];
    for (let guard = 0; guard < gw * gh && f[c] > 0; guard++) {
      const cx = c % gw, cy = (c / gw) | 0;
      let best = c, bv = f[c];
      for (let n = 0; n < 8; n++) {
        const x = cx + NX[n], y = cy + NY[n];
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const j = y * gw + x;
        if (NX[n] && NY[n] && (speed[cy * gw + x] <= 0 || speed[y * gw + cx] <= 0)) continue;
        if (this.offDeck(c, j)) continue;
        if (f[j] < bv) { bv = f[j]; best = j; }
      }
      if (best === c) break;
      c = best;
      cells.push(c);
    }
    const pts: Pt[] = [{ x: p.x, y: p.y }];
    let prev: { e: NetEdge; i: number } | undefined;
    for (const k of cells) {
      const d = this.deck.get(k);
      if (!d) { pts.push({ x: ((k % gw) + 0.5) * CELL, y: (((k / gw) | 0) + 0.5) * CELL }); prev = undefined; continue; }
      const from = prev?.e === d.e ? prev.i : d.i, step = d.i >= from ? 1 : -1;
      for (let i = from === d.i ? d.i : from + step; ; i += step) {
        const q = d.e.pts[i], last = pts[pts.length - 1];
        if (q.x !== last.x || q.y !== last.y) pts.push({ x: q.x, y: q.y });
        if (i === d.i) break;
      }
      prev = d;
    }
    pts.push({ x: target.x, y: target.y });
    return this.smoothPath(pts);
  }

  /** String-pull: drop points while the straight walk stays on cells of similar speed. */
  private smoothPath(pts: Pt[]): Pt[] {
    if (pts.length <= 2) return pts;
    const out: Pt[] = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 6);
      while (j > i + 1 && !this.clearLine(pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  private clearLine(a: Pt, b: Pt) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.ceil(d / (CELL * 0.5));
    const ca = this.cellOf(a);
    const sa = ca >= 0 ? this.speed[ca] : 1;
    for (let k = 1; k < n; k++) {
      const c = this.cellOf({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
      if (c < 0 || this.speed[c] <= 0 || this.deck.has(c)) return false;
      if (Math.abs(this.speed[c] - sa) > 0.35) return false;
    }
    return true;
  }

  speedAt(p: Pt) {
    const c = this.cellOf(p);
    return c < 0 ? 1 : clamp(this.speed[c], 0.5, 5);
  }
  heightAt(p: Pt) {
    const c = this.cellOf(p);
    return c < 0 ? 0 : this.height[c];
  }
}

const NX = [1, -1, 0, 0, 1, 1, -1, -1];
const NY = [0, 0, 1, -1, 1, -1, 1, -1];

export class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    const k = this.k, v = this.v;
    k.push(key); v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (v[p] <= v[i]) break;
      [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.k, v = this.v;
    const rk = k[0], rv = v[0];
    const lk = k.pop()!, lv = v.pop()!;
    if (k.length) {
      k[0] = lk; v[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < k.length && v[l] < v[m]) m = l;
        if (r < k.length && v[r] < v[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return [rk, rv];
  }
}
