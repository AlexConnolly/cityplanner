import { Network } from './network';
import { NetEdge, LineKind, Zone } from './types';
import { MinHeap } from './walk';

export type VehType = 'car' | 'bus' | 'train' | 'intercity' | 'ferry' | 'plane';

export interface Veh {
  id: number;
  type: VehType;
  link: Link | null;
  lane: number;
  p: number;
  v: number;
  vmax: number;
  len: number;
  route: Link[];
  ri: number;
  endP: number;
  waitJ: number; // minutes spent waiting at a junction
  enterT?: number; // when it entered its current link; a closure that starts later lets it finish the link
  dwell: number;
  color: number;
  /** What is holding it up this step, as a cause key (0 when moving freely). */
  cause?: number;
  /** The last thing that held it up; a queue keeps the cause that formed it. */
  held?: number;
  // render state
  x: number;
  y: number;
  h: number;
  ang: number;
  alive: boolean;
}

export interface Link {
  id: number;
  e: NetEdge;
  dir: 1 | -1;
  from: number;
  to: number;
  len: number;
  vmax: number;
  kind: LineKind;
  lanes: Veh[][];
  carBan: boolean;
  closure: { from: number; to: number; s0: number; s1: number } | null; // s0..s1: closed stretch along this link
  slow: { s0: number; s1: number } | null; // stretch through a slow zone, where cars go at SLOW_F of full speed
  // congestion estimate
  tt: number;
  vSum: number;
  vN: number;
}

export const SLOW_F = 0.5;

/** Minutes to drive a link with the road empty. */
export function freeTime(l: Link) {
  return (l.len + (l.slow ? (l.slow.s1 - l.slow.s0) * (1 / SLOW_F - 1) : 0)) / l.vmax;
}

export const SPEED = { road: 3.6, highway: 6.5, rail: 7, intercity: 7, path: 0, cycle: 0 };

export class LinkGraph {
  links: Link[] = [];
  out = new Map<number, Link[]>(); // node -> outgoing links
  byEdge = new Map<number, Link[]>();
  junction = new Set<number>(); // nodes needing right-of-way control

  constructor(public net: Network, kinds: LineKind[], zones: Zone[]) {
    let id = 0;
    for (const e of net.edges.values()) {
      if (!kinds.includes(e.kind)) continue;
      const lanes = e.kind === 'highway' ? 2 : 1;
      const carBan = zones.some((z) => z.rule === 'noCars' && e.pts.some((p) => p.x >= z.x0 && p.x < z.x1 && p.y >= z.y0 && p.y < z.y1));
      const cz = zones.find((z) => z.rule === 'closure' && e.pts.some((p) => p.x >= z.x0 && p.x < z.x1 && p.y >= z.y0 && p.y < z.y1));
      let a = Infinity, b = -Infinity;
      if (cz) e.pts.forEach((p, i) => { if (p.x >= cz.x0 && p.x < cz.x1 && p.y >= cz.y0 && p.y < cz.y1) { a = Math.min(a, e.cum[i]); b = Math.max(b, e.cum[i]); } });
      let sa = Infinity, sb = -Infinity;
      if (e.kind === 'road') e.pts.forEach((p, i) => { if (zones.some((z) => z.rule === 'slow' && p.x >= z.x0 && p.x < z.x1 && p.y >= z.y0 && p.y < z.y1)) { sa = Math.min(sa, e.cum[i]); sb = Math.max(sb, e.cum[i]); } });
      const mk = (dir: 1 | -1): Link => ({
        closure: cz ? { from: cz.from ?? 0, to: cz.to ?? 999, s0: dir === 1 ? a : e.len - b, s1: dir === 1 ? b : e.len - a } : null,
        id: id++, e, dir, from: dir === 1 ? e.a : e.b, to: dir === 1 ? e.b : e.a, len: e.len, vmax: SPEED[e.kind], kind: e.kind,
        slow: sb > sa ? { s0: dir === 1 ? sa : e.len - sb, s1: dir === 1 ? sb : e.len - sa } : null,
        lanes: Array.from({ length: lanes }, () => []), carBan, tt: 0, vSum: 0, vN: 0,
      });
      const pair = [mk(1), mk(-1)];
      for (const l of pair) {
        l.tt = freeTime(l);
        this.links.push(l);
        if (!this.out.has(l.from)) this.out.set(l.from, []);
        this.out.get(l.from)!.push(l);
      }
      this.byEdge.set(e.id, pair);
    }
    for (const [n, ls] of this.out) if (new Set(ls.map((l) => l.e.id)).size >= 3) this.junction.add(n);
  }

  closed(l: Link, t: number) {
    return !!l.closure && t >= l.closure.from && t < l.closure.to;
  }
}

export interface EdgePos {
  e: NetEdge;
  s: number;
}

export interface Route {
  links: Link[];
  startP: number;
  endP: number;
  time: number;
}

/** Shortest route between two points on edges, by estimated travel time. */
export function route(g: LinkGraph, from: EdgePos, to: EdgePos, allow: (l: Link) => boolean, cost: (l: Link) => number = (l) => l.tt): Route | null {
  const fromLinks = g.byEdge.get(from.e.id), toLinks = g.byEdge.get(to.e.id);
  if (!fromLinks || !toLinks) return null;
  let best: Route | null = null;
  // same edge, direct
  if (from.e.id === to.e.id) {
    for (const l of fromLinks) {
      if (!allow(l)) continue;
      const sp = l.dir === 1 ? from.s : l.len - from.s, ep = l.dir === 1 ? to.s : l.len - to.s;
      if (ep >= sp) {
        const t = ((ep - sp) / l.len) * cost(l);
        if (!best || t < best.time) best = { links: [l], startP: sp, endP: ep, time: t };
      }
    }
  }
  const dist = new Map<number, number>();
  const prev = new Map<number, Link>();
  const heap = new MinHeap();
  const startLinkOf = new Map<number, Link>();
  for (const l of fromLinks) {
    if (!allow(l)) continue;
    const sp = l.dir === 1 ? from.s : l.len - from.s;
    const t = ((l.len - sp) / l.len) * cost(l);
    if (t < (dist.get(l.to) ?? Infinity)) {
      dist.set(l.to, t);
      startLinkOf.set(l.to, l);
      heap.push(l.to, t);
    }
  }
  const targets = new Map<number, Link[]>();
  for (const l of toLinks) if (allow(l)) {
    if (!targets.has(l.from)) targets.set(l.from, []);
    targets.get(l.from)!.push(l);
  }
  let bestEnd: { node: number; link: Link; t: number } | null = null;
  while (heap.size) {
    const [n, d] = heap.pop();
    if (d > (dist.get(n) ?? Infinity)) continue;
    if (bestEnd && d >= bestEnd.t) break;
    if (best && d >= best.time) break;
    const tl = targets.get(n);
    if (tl) for (const l of tl) {
      const ep = l.dir === 1 ? to.s : l.len - to.s;
      const t = d + (ep / l.len) * cost(l) + junctionCost(g, n);
      if (!bestEnd || t < bestEnd.t) bestEnd = { node: n, link: l, t };
    }
    for (const l of g.out.get(n) ?? []) {
      if (!allow(l)) continue;
      // no immediate U-turns back along the same edge
      const pl = prev.get(n) ?? startLinkOf.get(n);
      if (pl && pl.e.id === l.e.id && g.out.get(n)!.length > 1) continue;
      const nd = d + cost(l) + junctionCost(g, n);
      if (nd < (dist.get(l.to) ?? Infinity)) {
        dist.set(l.to, nd);
        prev.set(l.to, l);
        startLinkOf.delete(l.to);
        heap.push(l.to, nd);
      }
    }
  }
  if (bestEnd && (!best || bestEnd.t < best.time)) {
    const links: Link[] = [bestEnd.link];
    let n = bestEnd.node;
    let guard = 0;
    while (guard++ < 10000) {
      const pl = prev.get(n);
      if (!pl) {
        links.push(startLinkOf.get(n)!);
        break;
      }
      links.push(pl);
      n = pl.from;
    }
    links.reverse();
    const first = links[0];
    const sp = first.dir === 1 ? from.s : first.len - from.s;
    const last = links[links.length - 1];
    const ep = last.dir === 1 ? to.s : last.len - to.s;
    best = { links, startP: sp, endP: ep, time: bestEnd.t };
  }
  return best;
}

/** Minutes a vehicle crossing a junction keeps conflicting traffic waiting; also what drivers expect to lose at one. */
export const JUNCTION_CLEAR = 0.3;

function junctionCost(g: LinkGraph, n: number) {
  return g.junction.has(n) ? JUNCTION_CLEAR : 0;
}

/** Nearest point on an allowed edge to p within r. */
export function nearestEdgePos(net: Network, x: number, y: number, r: number, ok: (e: NetEdge, i: number) => boolean): EdgePos | null {
  let best: EdgePos | null = null, bd = r;
  for (const e of net.edges.values()) {
    for (let i = 0; i < e.pts.length - 1; i++) {
      if (!ok(e, i)) continue;
      const a = e.pts[i], b = e.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
      if (d < bd) { bd = d; best = { e, s: e.cum[i] + t * Math.sqrt(L2) }; }
    }
  }
  return best;
}
