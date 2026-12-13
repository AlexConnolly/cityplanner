import { World } from './world';
import { Plan, Stop, StopKind } from './plan';
import { LineKind, RAIL, Pt, Pt3, T, HW, RAISED_H, BRIDGE_H, RAMP_LEN, NetEdge, Zone } from './types';
import { simplify, splineResample, resample, segX, cumulative, dist, SAMPLE } from './geom';
import { SegIndex } from './segindex';
import { clamp, smooth } from '../util';

export const BASE_COST: Record<LineKind, number> = { road: 800, highway: 2000, rail: 2500, intercity: 4000, path: 200, cycle: 600 };
export const HIRE_COST = 15000;
export const RAISED_MULT = 2.5;
export const BRIDGE_MULT = 3;
export const STOP_COST: Record<StopKind, number> = { bus: 1500, station: 6000, pier: 5000, airport: 40000, dock: 3000, solar: 25000, wind: 40000, roundabout: 3000 };
/** kg of CO₂ each offset cancels per rush hour. */
export const OFFSET_KG: Partial<Record<StopKind, number>> = { solar: 600, wind: 1200 };
export const planOffset = (plan: Plan) => [...plan.stops.values()].reduce((a, s) => a + (OFFSET_KG[s.kind] ?? 0), 0);

/** Ridges and coast: a tile with water or mountain within a tile and a half. Wind turbines stand only here. */
export function windy(world: World, xi: number, yi: number) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const t = world.tile(xi + dx, yi + dy);
    if (t === T.Water || t === T.Mountain) return true;
  }
  return false;
}

export interface BuildRules {
  zones: Zone[];
}

export type Snap = { type: 'node'; id: number; x: number; y: number; h: number } | { type: 'edge'; id: number; s: number; x: number; y: number; h: number };

export interface Crossing {
  i: number; // new segment index
  t: number;
  sNew: number;
  edge: number;
  sOld: number;
  x: number;
  y: number;
  type: 'junction' | 'flyover' | 'cross' | 'conflict';
}

export interface BuildPlan {
  kind: LineKind;
  raised: boolean;
  pts: Pt3[];
  bad: boolean[];
  reasons: string[];
  start: Snap | null;
  end: Snap | null;
  crossings: Crossing[];
  cost: number;
  natureTrees: number;
  valid: boolean;
  len: number;
}

const COMPAT: Record<LineKind, LineKind[]> = { road: ['road', 'highway'], highway: ['road', 'highway'], rail: ['rail', 'intercity'], intercity: ['rail', 'intercity'], path: ['path', 'cycle'], cycle: ['cycle', 'path'] };
// at-grade crossings that are allowed without a junction (pedestrians cross roads)
const FOOT = (k: LineKind) => k === 'path' || k === 'cycle';
const CROSSABLE = (a: LineKind, b: LineKind) => (FOOT(a) && b === 'road') || (a === 'road' && FOOT(b));

export function zoneAt(zones: Zone[], x: number, y: number, rule: Zone['rule']) {
  for (const z of zones) if (z.rule === rule && x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1) return z;
  return null;
}

export function snapPoint(plan: Plan, kind: LineKind, p: Pt, h: number | null): Snap | null {
  const compat = COMPAT[kind];
  const net = plan.net;
  let best: Snap | null = null, bd = 0.75;
  for (const n of net.nodes.values()) {
    if (h !== null && Math.abs(n.h - h) > 0.3) continue;
    const kinds = [...net.adj.get(n.id)!].map((id) => net.edges.get(id)!.kind);
    if (!kinds.some((k) => compat.includes(k))) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bd) { bd = d; best = { type: 'node', id: n.id, x: n.x, y: n.y, h: n.h }; }
  }
  if (best) return best;
  bd = 0.6;
  for (const e of net.edges.values()) {
    if (!compat.includes(e.kind)) continue;
    for (let i = 0; i < e.pts.length - 1; i++) {
      const a = e.pts[i], b = e.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1);
      const qx = a.x + dx * t, qy = a.y + dy * t, qh = a.h + (b.h - a.h) * t;
      if (h !== null && Math.abs(qh - h) > 0.3) continue;
      if (Math.abs(qh - RAISED_H) > 0.05 && qh > 0.05) continue; // no joins on ramps/bridges
      const d = Math.hypot(qx - p.x, qy - p.y);
      const s = e.cum[i] + t * Math.sqrt(L2);
      if (d < bd && s > 0.4 && s < e.len - 0.4) { bd = d; best = { type: 'edge', id: e.id, s, x: qx, y: qy, h: qh }; }
    }
  }
  return best;
}

/** Turn a raw stroke into a validated build plan. */
/** Add a pointer position to a stroke being drawn. Coming back near an earlier part of it trims the stroke there instead. */
export function extendStroke(stroke: Pt[], p: Pt) {
  const last = stroke[stroke.length - 1];
  if (dist(p, last) <= 0.12) return;
  let walked = 0;
  for (let i = stroke.length - 2; i >= 0; i--) {
    walked += dist(stroke[i], stroke[i + 1]);
    const d = dist(stroke[i], p);
    if (d < 0.35 && walked > d + 0.6) { stroke.length = i + 1; return; }
  }
  stroke.push(p);
}

/** The longest start of a stroke that can be built: the whole line when it is fine, else cut back to before its first problem. */
export function buildablePrefix(raw: Pt[], make: (raw: Pt[]) => BuildPlan, ok: (bp: BuildPlan) => boolean, full = make(raw)): BuildPlan | null {
  if (!full.pts.length) return null;
  if (full.valid && ok(full)) return full;
  const rc = cumulative(raw), rawLen = rc[rc.length - 1];
  const firstBad = full.bad.indexOf(true);
  let s = firstBad > 0 ? cumulative(full.pts)[firstBad] - SAMPLE : firstBad === 0 ? 0 : full.len;
  for (let k = 0; k < 24 && s > 0.6; k++, s -= Math.max(0.4, s / 12)) {
    const bp = make(cutStroke(raw, rc, (s / full.len) * rawLen));
    if (bp.valid && ok(bp)) return bp;
  }
  return null;
}

function cutStroke(raw: Pt[], cum: number[], s: number): Pt[] {
  let i = 1;
  while (i < raw.length - 1 && cum[i] < s) i++;
  const t = clamp((s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), 0, 1);
  return [...raw.slice(0, i), { x: raw[i - 1].x + (raw[i].x - raw[i - 1].x) * t, y: raw[i - 1].y + (raw[i].y - raw[i - 1].y) * t }];
}

/** Even out a hand-drawn polyline so corners become curves of about a tile radius; keeps both ends. */
function roundCorners(p: Pt[]): Pt[] {
  const q = resample(p, SAMPLE);
  for (let k = 0; k < 24; k++) {
    for (let i = 1; i < q.length - 1; i++) {
      q[i] = { x: (q[i - 1].x + q[i].x * 2 + q[i + 1].x) / 4, y: (q[i - 1].y + q[i].y * 2 + q[i + 1].y) / 4 };
    }
  }
  return q;
}

/** round: smooth the corners of a hand-drawn stroke. holdEnd: a raised line keeps its free end up, for the next click to carry on from. */
export function planLine(world: World, plan: Plan, rules: BuildRules, kind: LineKind, raised: boolean, raw: Pt[], round = false, holdEnd = false): BuildPlan {
  const H = raised ? RAISED_H : 0;
  const reasons = new Set<string>();
  let ctrl = simplify(raw, 0.3);
  const start = snapPoint(plan, kind, raw[0], null);
  let end = raw.length > 1 ? snapPoint(plan, kind, raw[raw.length - 1], null) : null;
  if (end && start && end.type === 'node' && start.type === 'node' && end.id === start.id) end = null;
  if (start) ctrl[0] = { x: start.x, y: start.y };
  if (end) ctrl[ctrl.length - 1] = { x: end.x, y: end.y };
  if (ctrl.length < 2 || dist(ctrl[0], ctrl[ctrl.length - 1]) < 0.3 && ctrl.length < 3) {
    return emptyPlan(kind, raised);
  }
  ctrl = dedupe(ctrl);
  if (round) ctrl = roundCorners(ctrl);
  const p2 = splineResample(ctrl, SAMPLE);
  const cum = cumulative(p2);
  const L = cum[cum.length - 1];
  const n = p2.length;
  const bad = new Array<boolean>(n).fill(false);
  // --- height profile
  // free ends of raised lines ramp down to the ground so a single stroke makes a usable flyover
  const hs = start ? start.h : 0, he = end ? end.h : holdEnd ? H : 0;
  const hBase = cum.map((s) => {
    let h = H;
    if (Math.abs(hs - H) > 0.01 && s < RAMP_LEN) h = hs + (H - hs) * smooth(s / RAMP_LEN);
    if (Math.abs(he - H) > 0.01 && s > L - RAMP_LEN) {
      const h2 = he + (H - he) * smooth((L - s) / RAMP_LEN);
      h = Math.abs(hs - H) > 0.01 && s < RAMP_LEN ? (h + h2) / 2 : h2;
    }
    return h;
  });
  const needRamps = (Math.abs(hs - H) > 0.01 ? 1 : 0) + (Math.abs(he - H) > 0.01 ? 1 : 0);
  if (needRamps && L < RAMP_LEN * needRamps * 0.8) { reasons.add('Too steep: draw a longer ramp'); bad.fill(true); }
  // water -> bridges for ground lines
  const water = p2.map((p) => world.tile(p.x, p.y) === T.Water);
  const dWater = new Array<number>(n).fill(99);
  for (let i = 0; i < n; i++) if (water[i]) dWater[i] = 0;
  for (let i = 1; i < n; i++) dWater[i] = Math.min(dWater[i], dWater[i - 1] + (cum[i] - cum[i - 1]));
  for (let i = n - 2; i >= 0; i--) dWater[i] = Math.min(dWater[i], dWater[i + 1] + (cum[i + 1] - cum[i]));
  const pts: Pt3[] = p2.map((p, i) => {
    const bridge = BRIDGE_H * smooth(clamp(1 - dWater[i] / 0.9, 0, 1));
    // bridges never lift a fixed endpoint
    const endFix = Math.min(cum[i], L - cum[i]) < 0.01 ? 0 : 1;
    return { x: p.x, y: p.y, h: Math.max(hBase[i], bridge * endFix) };
  });
  // --- terrain, buildings, zones
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (p.x < 0.3 || p.y < 0.3 || p.x > world.W - 0.3 || p.y > world.H - 0.3) { bad[i] = true; reasons.add('Outside the map'); continue; }
    const t = world.tile(p.x, p.y);
    if (t === T.Mountain) { bad[i] = true; reasons.add('Mountains block the way'); }
    if (hitsBuilding(world, p.x, p.y, HW[kind] * 0.8)) { bad[i] = true; reasons.add('Blocked by a building'); }
    if (zoneAt(rules.zones, p.x, p.y, 'noBuild')) { bad[i] = true; reasons.add('Construction is not allowed here'); }
    if (p.h > 0.35 && zoneAt(rules.zones, p.x, p.y, 'noRaised')) { bad[i] = true; reasons.add('No raised structures in this area'); }
    if (p.h < 0.35 && zoneAt(rules.zones, p.x, p.y, 'nature')) { bad[i] = true; reasons.add('Protected nature: cross it raised'); }
  }
  // --- crossings with existing lines
  const edges = [...plan.net.edges.values()];
  const idx = new SegIndex(edges, () => true, 0.1);
  const crossings: Crossing[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const cand = new Set<{ e: NetEdge; i: number }>();
    for (const c of [a, b, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }]) idx.at(c.x, c.y)?.forEach((r) => cand.add(r));
    for (const r of cand) {
      const key = `${i}:${r.e.id}:${r.i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const c = r.e.pts[r.i], d = r.e.pts[r.i + 1];
      let x = segX(a, b, c, d);
      // a line drawn just past the end of another line meets it there, as long as that end can be a junction
      let nearEnd = false;
      if (!x && (r.i === 0 || r.i === r.e.pts.length - 2)) {
        const sl = Math.hypot(d.x - c.x, d.y - c.y) || 1e-9, ext = (HW[kind] + HW[r.e.kind]) / sl;
        const c2 = r.i === 0 ? { x: c.x - (d.x - c.x) * ext, y: c.y - (d.y - c.y) * ext } : c;
        const d2 = r.i === r.e.pts.length - 2 ? { x: d.x + (d.x - c.x) * ext, y: d.y + (d.y - c.y) * ext } : d;
        const xe = segX(a, b, c2, d2);
        if (xe) {
          const u = (xe[1] * (1 + (r.i === 0 ? ext : 0) + (d2 !== d ? ext : 0)) - (r.i === 0 ? ext : 0));
          if (u < 0 || u > 1) { x = [xe[0], clamp(u, 0, 1)]; nearEnd = true; }
        }
      }
      if (!x) continue;
      const [t, u] = x;
      const sNew = cum[i] + t * (cum[i + 1] - cum[i]);
      const sOld = r.e.cum[r.i] + u * (r.e.cum[r.i + 1] - r.e.cum[r.i]);
      // ignore the joins at our own snapped endpoints
      if (start && sNew < 0.35 && touchesSnap(start, r.e, sOld)) continue;
      if (end && sNew > L - 0.35 && touchesSnap(end, r.e, sOld)) continue;
      if (crossings.some((k) => k.edge === r.e.id && Math.abs(k.sNew - sNew) < 0.05)) continue;
      const hn = a.h + (b.h - a.h) * t, ho = c.h + (d.h - c.h) * u;
      let type: Crossing['type'];
      const dh = Math.abs(hn - ho);
      if (dh < 0.15) type = COMPAT[kind].includes(r.e.kind) ? 'junction' : CROSSABLE(kind, r.e.kind) ? 'cross' : 'conflict';
      else if (dh >= 0.55) type = 'flyover';
      else type = 'conflict';
      if (type === 'junction' && (hn > 0.05 && Math.abs(hn - RAISED_H) > 0.05)) type = 'conflict'; // no junctions on ramps
      if (nearEnd && type !== 'junction') continue;
      const px = nearEnd ? (u === 0 ? c.x : d.x) : a.x + (b.x - a.x) * t, py = nearEnd ? (u === 0 ? c.y : d.y) : a.y + (b.y - a.y) * t;
      // two lines meeting at one node are one junction, not two
      if (type === 'junction' && crossings.some((k) => k.type === 'junction' && Math.abs(k.sNew - sNew) < 0.3 && Math.hypot(k.x - px, k.y - py) < 0.3)) continue;
      crossings.push({ i, t, sNew, edge: r.e.id, sOld, x: px, y: py, type });
    }
  }
  crossings.sort((p, q) => p.sNew - q.sNew);
  for (const c of crossings) {
    if (c.type === 'conflict') {
      bad[c.i] = bad[c.i + 1] = true;
      const other = plan.net.edges.get(c.edge)!.kind;
      reasons.add(RAIL(other) || RAIL(kind) ? 'Rail can only cross other lines by bridge: raise one of them' : FOOT(kind) && other === 'highway' ? 'People cannot cross a highway: build a footbridge' : 'Not enough clearance: raise one line higher');
    }
  }
  for (let k = 1; k < crossings.length; k++) {
    const a = crossings[k - 1], b = crossings[k];
    if (a.type === 'junction' && b.type === 'junction' && b.sNew - a.sNew < 0.7) { bad[b.i] = true; reasons.add('Junctions too close together'); }
  }
  // --- running too close alongside another line on the same level
  const keepClear = (s: number) => crossings.some((c) => Math.abs(c.sNew - s) < 1.1) || (start && s < 1.1) || (end && s > L - 1.1);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (keepClear(cum[i])) continue;
    const l = idx.at(p.x, p.y);
    if (!l) continue;
    for (const r of l) {
      const a = r.e.pts[r.i], b = r.e.pts[r.i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1);
      const dd = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
      const oh = a.h + (b.h - a.h) * t;
      if (Math.abs(oh - p.h) < 0.55 && dd < (HW[kind] + HW[r.e.kind]) * 0.85) { bad[i] = true; reasons.add('Too close to another line'); break; }
    }
  }
  // self overlap
  for (let i = 0; i < n; i += 2) for (let j = i + 8; j < n; j += 2) {
    if (Math.abs(pts[i].h - pts[j].h) < 0.55 && dist(pts[i], pts[j]) < HW[kind] * 1.5) { bad[i] = bad[j] = true; reasons.add('A line cannot cross itself'); }
  }
  const cost = lineCost(kind, pts, world);
  const natureTrees = countNatureTrees(world, pts, kind);
  const valid = !bad.some(Boolean);
  return { kind, raised, pts, bad, reasons: [...reasons], start, end, crossings, cost, natureTrees, valid, len: L };
}

function emptyPlan(kind: LineKind, raised: boolean): BuildPlan {
  return { kind, raised, pts: [], bad: [], reasons: [], start: null, end: null, crossings: [], cost: 0, natureTrees: 0, valid: false, len: 0 };
}

function dedupe(p: Pt[]) {
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length; i++) if (dist(p[i], out[out.length - 1]) > 0.2) out.push(p[i]);
  if (out.length === 1) out.push(p[p.length - 1]);
  else out[out.length - 1] = p[p.length - 1];
  return out;
}

function touchesSnap(sn: Snap, e: NetEdge, sOld: number) {
  if (sn.type === 'edge') return sn.id === e.id && Math.abs(sn.s - sOld) < 0.5;
  return (e.a === sn.id && sOld < 0.5) || (e.b === sn.id && sOld > e.len - 0.5);
}

export function hitsBuilding(world: World, x: number, y: number, r: number) {
  for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const b = world.buildingAt(x + dx, y + dy);
    if (b) {
      // buildings occupy their footprint minus a small margin
      const m = 0.08;
      const px = x + dx, py = y + dy;
      if (px > b.x + m && px < b.x + b.w - m && py > b.y + m && py < b.y + b.d - m) return b;
    }
  }
  return null;
}

export function lineCost(kind: LineKind, pts: Pt3[], world: World) {
  let c = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const h = (a.h + b.h) / 2;
    let m = 1;
    if (h > 0.4) m = RAISED_MULT;
    else if (h > 0.05 && world.tile((a.x + b.x) / 2, (a.y + b.y) / 2) === T.Water) m = BRIDGE_MULT;
    c += len * BASE_COST[kind] * m;
  }
  return Math.round(c / 10) * 10;
}

export function edgeCost(world: World, e: NetEdge) {
  return lineCost(e.kind, e.pts, world);
}

function countNatureTrees(world: World, pts: Pt3[], kind: LineKind) {
  let c = 0;
  const r = HW[kind] + 0.2;
  for (const t of world.trees) {
    if (!t.nature) continue;
    for (let i = 0; i < pts.length; i += 1) {
      if (Math.abs(pts[i].x - t.x) < r && Math.abs(pts[i].y - t.y) < r && Math.hypot(pts[i].x - t.x, pts[i].y - t.y) < r) { c++; break; }
    }
  }
  return c;
}

/** Apply a valid plan to the network. Returns the new edge ids. */
export function commitLine(plan: Plan, bp: BuildPlan): number[] {
  const net = plan.net;
  const { pts } = bp;
  const cum = cumulative(pts);
  // resolve endpoints
  const endpointNode = (sn: Snap | null, p: Pt3) => {
    if (!sn) return net.addNode(p.x, p.y, p.h).id;
    if (sn.type === 'node') return sn.id;
    return net.splitEdge(sn.id, sn.s).id;
  };
  // split points along the new line: junctions
  const cuts: { s: number; node: number }[] = [];
  // edges may be split by earlier junctions; locate by position instead of id
  for (const c of bp.crossings) {
    if (c.type !== 'junction') continue;
    const hit = locateOnEdges(plan, c.x, c.y, bp.kind);
    if (!hit) continue;
    let nodeId: number;
    if (hit.s < 0.3) nodeId = hit.e.a;
    else if (hit.s > hit.e.len - 0.3) nodeId = hit.e.b;
    else nodeId = net.splitEdge(hit.e.id, hit.s).id;
    cuts.push({ s: c.sNew, node: nodeId });
  }
  const a = endpointNode(bp.start, pts[0]);
  const b = endpointNode(bp.end, pts[pts.length - 1]);
  const ids: number[] = [];
  let prevNode = a, prevI = 0;
  const pieces: { from: number; to: number; i0: number; i1: number; snapPt?: Pt3 }[] = [];
  for (const cut of cuts) {
    // index of the sample nearest to the cut
    let ci = 0;
    while (ci < cum.length - 1 && cum[ci + 1] <= cut.s) ci++;
    if (cum[ci + 1] !== undefined && cut.s - cum[ci] > cum[ci + 1] - cut.s) ci++;
    if (ci <= prevI || ci >= pts.length - 1) continue;
    pieces.push({ from: prevNode, to: cut.node, i0: prevI, i1: ci });
    prevNode = cut.node;
    prevI = ci;
  }
  pieces.push({ from: prevNode, to: b, i0: prevI, i1: pts.length - 1 });
  for (const pc of pieces) {
    const seg = pts.slice(pc.i0, pc.i1 + 1).map((p) => ({ ...p }));
    const fa = net.nodes.get(pc.from)!, fb = net.nodes.get(pc.to)!;
    seg[0] = { x: fa.x, y: fa.y, h: fa.h };
    seg[seg.length - 1] = { x: fb.x, y: fb.y, h: fb.h };
    if (seg.length < 2 || pc.from === pc.to) continue;
    ids.push(net.addEdge(bp.kind, seg, pc.from, pc.to).id);
  }
  return ids;
}

function locateOnEdges(plan: Plan, x: number, y: number, kind: LineKind) {
  let best: { e: NetEdge; s: number } | null = null, bd = 0.2;
  for (const e of plan.net.edges.values()) {
    if (!COMPAT[kind].includes(e.kind)) continue;
    for (let i = 0; i < e.pts.length - 1; i++) {
      const a = e.pts[i], b = e.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / L2, 0, 1);
      const d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
      if (d < bd) { bd = d; best = { e, s: e.cum[i] + t * Math.sqrt(L2) }; }
    }
  }
  return best;
}

/** Erase all line pieces within r of (x, y). Returns refund. */
/** Erase stops and track near (x, y). With top set, only the highest layer goes: a stop over its track, a raised line over the ground. */
export function eraseAt(world: World, plan: Plan, x: number, y: number, r: number, top = false): number {
  const net = plan.net;
  let refund = 0;
  const stops = [...plan.stops.values()].filter((s) => Math.hypot(s.x - x, s.y - y) < r + 0.15);
  for (const s of stops) refund += removeStop(plan, s.id);
  if (top && stops.length) { tidy(world, plan); return Math.max(0, Math.round(refund / 10) * 10); }
  const hits: { e: NetEdge; s0: number; s1: number; h: number }[] = [];
  for (const e of [...net.edges.values()]) {
    if (e.locked) continue;
    let s0 = Infinity, s1 = -Infinity, h = 0;
    for (let i = 0; i < e.pts.length; i++) {
      if (Math.hypot(e.pts[i].x - x, e.pts[i].y - y) < r + HW[e.kind] * 0.5) { s0 = Math.min(s0, e.cum[i]); s1 = Math.max(s1, e.cum[i]); h = Math.max(h, e.pts[i].h); }
    }
    if (s0 <= s1) hits.push({ e, s0, s1, h });
  }
  // the top layer: the highest track, and of those at that height the kind built last
  const topH = Math.max(0, ...hits.map((t) => t.h));
  const level = hits.filter((t) => t.h >= topH - 0.3);
  const topKind = level.reduce((a, t) => (t.e.id > a.e.id ? t : a), level[0])?.e.kind;
  for (let { e, s0, s1, h } of hits) {
    if (top && (h < topH - 0.3 || e.kind !== topKind)) continue;
    s0 = Math.max(0, s0 - SAMPLE);
    s1 = Math.min(e.len, s1 + SAMPLE);
    refund += edgeCost(world, e);
    const na = net.nodes.get(e.a)!, nb = net.nodes.get(e.b)!;
    net.removeEdge(e.id);
    for (const [from, to, node, fromStart] of [[0, s0, na, true], [s1, e.len, nb, false]] as const) {
      if (to - from < 0.5) continue;
      const piece = slice(e, from, to);
      net.ensureNode(node);
      const free = net.addNode(fromStart ? piece[piece.length - 1].x : piece[0].x, fromStart ? piece[piece.length - 1].y : piece[0].y, fromStart ? piece[piece.length - 1].h : piece[0].h);
      const ne = fromStart ? net.addEdge(e.kind, piece, node.id, free.id) : net.addEdge(e.kind, piece, free.id, node.id);
      refund -= edgeCost(world, ne);
    }
  }
  tidy(world, plan);
  return Math.max(0, Math.round(refund / 10) * 10);
}

function slice(e: NetEdge, s0: number, s1: number): Pt3[] {
  const out: Pt3[] = [];
  const at = (s: number): Pt3 => {
    let i = 0;
    while (i < e.cum.length - 2 && e.cum[i + 1] < s) i++;
    const t = clamp((s - e.cum[i]) / (e.cum[i + 1] - e.cum[i] || 1), 0, 1);
    const a = e.pts[i], b = e.pts[i + 1];
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t };
  };
  out.push(at(s0));
  for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > s0 + 0.02 && e.cum[i] < s1 - 0.02) out.push({ ...e.pts[i] });
  out.push(at(s1));
  return out;
}

/** Remove tiny stubs, merge straight-through degree-2 nodes, re-attach stops. */
export function tidy(world: World, plan: Plan) {
  const net = plan.net;
  for (const e of [...net.edges.values()]) {
    if (e.len < 0.45 && (net.degree(e.a) === 1 || net.degree(e.b) === 1)) net.removeEdge(e.id);
  }
  let merged = true;
  while (merged) {
    merged = false;
    for (const n of net.nodes.values()) {
      const adj = [...(net.adj.get(n.id) ?? [])];
      if (adj.length !== 2) continue;
      const e1 = net.edges.get(adj[0])!, e2 = net.edges.get(adj[1])!;
      if (e1.kind !== e2.kind || e1.id === e2.id || !!e1.locked !== !!e2.locked) continue;
      if (stopNear(plan, n.x, n.y)) continue;
      const p1 = e1.b === n.id ? e1.pts : e1.pts.slice().reverse();
      const p2 = e2.a === n.id ? e2.pts : e2.pts.slice().reverse();
      const from = e1.b === n.id ? e1.a : e1.b;
      const to = e2.a === n.id ? e2.b : e2.a;
      if (from === to) continue;
      const pts = [...p1, ...p2.slice(1)];
      const kind = e1.kind;
      const locked = e1.locked;
      net.removeEdge(e1.id);
      net.removeEdge(e2.id);
      if (!net.nodes.has(from) || !net.nodes.has(to)) {
        // removing edges dropped an orphaned endpoint: restore it
        for (const [id, p] of [[from, pts[0]], [to, pts[pts.length - 1]]] as const) if (!net.nodes.has(id)) { net.nodes.set(id, { id, x: p.x, y: p.y, h: p.h }); net.adj.set(id, new Set()); }
      }
      net.addEdge(kind, pts, from, to).locked = locked;
      merged = true;
      break;
    }
  }
  reattachStops(world, plan);
}

function stopNear(plan: Plan, x: number, y: number) {
  for (const s of plan.stops.values()) if (Math.hypot(s.x - x, s.y - y) < 0.3) return true;
  return false;
}

export function removeStop(plan: Plan, id: number) {
  const s = plan.stops.get(id);
  if (!s || s.locked) return 0;
  plan.stops.delete(id);
  for (const l of [...plan.lines.values()]) {
    l.stops = l.stops.filter((x, i, a) => x !== id && (i === 0 || a[i - 1] !== x));
    if (l.stops.length < 2) plan.lines.delete(l.id);
  }
  return STOP_COST[s.kind];
}

const STOP_EDGE: Partial<Record<StopKind, LineKind>> = { bus: 'road', station: 'rail', dock: 'cycle' };

/** Nearest valid anchor for a stop of this kind near (x,y). */
export function stopAnchor(world: World, plan: Plan, kind: StopKind, x: number, y: number): { x: number; y: number; h: number; ang: number } | null {
  const ek = STOP_EDGE[kind];
  if (ek) {
    let best: { x: number; y: number; h: number; ang: number } | null = null, bd = 0.7;
    for (const e of plan.net.edges.values()) {
      if (e.kind !== ek && !(ek === 'rail' && RAIL(e.kind))) continue;
      for (let i = 0; i < e.pts.length - 1; i++) {
        const a = e.pts[i], b = e.pts[i + 1];
        if ((kind === 'bus' || kind === 'dock') && (a.h > 0.05 || b.h > 0.05)) continue;
        if (kind === 'station' && Math.abs(a.h - b.h) > 0.02) continue;
        const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
        const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / L2, 0, 1);
        const qx = a.x + dx * t, qy = a.y + dy * t;
        const d = Math.hypot(qx - x, qy - y);
        if (d < bd) { bd = d; best = { x: qx, y: qy, h: a.h + (b.h - a.h) * t, ang: Math.atan2(dy, dx) }; }
      }
    }
    return best;
  }
  if (kind === 'pier') {
    // a land tile touching water
    const xi = Math.floor(x), yi = Math.floor(y);
    if (world.tile(xi, yi) === T.Water || world.tile(xi, yi) === T.Mountain || world.tile(xi, yi) < 0) return null;
    if (world.tileTaken(xi, yi)) return null;
    let wd: [number, number] | null = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (world.tile(xi + dx, yi + dy) === T.Water) { wd = [dx, dy]; break; }
    if (!wd) return null;
    return { x: xi + 0.5, y: yi + 0.5, h: 0, ang: Math.atan2(wd[1], wd[0]) };
  }
  if (kind === 'roundabout') {
    // the nearest ground junction where three or more roads meet
    let best: { x: number; y: number; h: number; ang: number } | null = null, bd = 1.2;
    for (const [id, es] of plan.net.adj) {
      const n = plan.net.nodes.get(id)!;
      const roads = [...es].filter((e) => plan.net.edges.get(e)!.kind === 'road').length;
      const d = Math.hypot(n.x - x, n.y - y);
      if (roads >= 3 && n.h < 0.05 && d < bd) { bd = d; best = { x: n.x, y: n.y, h: 0, ang: 0 }; }
    }
    return best;
  }
  if (kind === 'wind') {
    const xi = Math.floor(x), yi = Math.floor(y), t = world.tile(xi, yi);
    if (t < 0 || t === T.Water || t === T.Mountain || world.tileTaken(xi, yi) || !windy(world, xi, yi)) return null;
    return { x: xi + 0.5, y: yi + 0.5, h: 0, ang: 0 };
  }
  if (kind === 'airport' || kind === 'solar') {
    // 3x2 tile footprint of flat, free land with the min corner at (xi, yi)
    const xi = Math.floor(x - 1), yi = Math.floor(y - 0.5);
    for (let yy = yi; yy < yi + 2; yy++) for (let xx = xi; xx < xi + 3; xx++) {
      const t = world.tile(xx, yy);
      if (t < 0 || t === T.Water || t === T.Mountain || world.tileTaken(xx, yy)) return null;
    }
    return { x: xi + 1.5, y: yi + 1, h: 0, ang: 0 };
  }
  return null;
}

export function canPlaceStop(world: World, plan: Plan, rules: BuildRules, kind: StopKind, x: number, y: number): { ok: boolean; reason?: string; at?: { x: number; y: number; h: number; ang: number } } {
  const at = stopAnchor(world, plan, kind, x, y);
  if (!at) return { ok: false, reason: kind === 'bus' ? 'Place bus stops on a ground road' : kind === 'dock' ? 'Place bike docks on a ground cycleway' : kind === 'wind' ? 'Wind turbines need windy ground: the coast or a ridge' : kind === 'roundabout' ? 'Place roundabouts where three or more roads meet' : kind === 'solar' ? 'Solar farms need a clear 3×2 area' : kind === 'station' ? 'Place stations on a level rail line' : kind === 'pier' ? 'Place piers on the shore' : 'Airports need a clear 3×2 area' };
  const minGap = kind === 'roundabout' ? 2.5 : kind === 'wind' ? 1 : kind === 'solar' ? 3 : kind === 'bus' || kind === 'dock' ? 1.5 : kind === 'station' ? 3 : kind === 'pier' ? 1.5 : 4;
  for (const s of plan.stops.values()) if (Math.hypot(s.x - at.x, s.y - at.y) < minGap) return { ok: false, reason: 'Too close to another stop', at };
  if (zoneAt(rules.zones, at.x, at.y, 'noBuild')) return { ok: false, reason: 'Construction is not allowed here', at };
  if (kind === 'airport' || kind === 'solar') {
    for (const e of plan.net.edges.values()) for (const p of e.pts) if (p.x > at.x - 1.6 && p.x < at.x + 1.6 && p.y > at.y - 1.1 && p.y < at.y + 1.1 && p.h < 0.5) return { ok: false, reason: kind === 'solar' ? 'Solar farms need a clear 3×2 area' : 'Airports need a clear 3×2 area', at };
  }
  if (kind === 'wind') {
    for (const e of plan.net.edges.values()) for (const p of e.pts) if (Math.abs(p.x - at.x) < 0.6 && Math.abs(p.y - at.y) < 0.6 && p.h < 0.5) return { ok: false, reason: 'Turbines need a clear tile', at };
  }
  return { ok: true, at };
}

export function placeStop(plan: Plan, kind: StopKind, at: { x: number; y: number; h: number; ang: number }): Stop {
  const s: Stop = { id: plan.nextId++, kind, ...at };
  plan.stops.set(s.id, s);
  return s;
}

function reattachStops(world: World, plan: Plan) {
  for (const s of [...plan.stops.values()]) {
    if (s.kind !== 'bus' && s.kind !== 'station' && s.kind !== 'dock' && s.kind !== 'roundabout') continue;
    const at = stopAnchor(world, plan, s.kind, s.x, s.y);
    if (!at || Math.hypot(at.x - s.x, at.y - s.y) > 0.4) removeStop(plan, s.id);
    else Object.assign(s, at);
  }
}

export function planCost(world: World, plan: Plan, vehicleCost: (mode: string) => number) {
  let c = 0;
  for (const e of plan.net.edges.values()) if (!e.locked) c += edgeCost(world, e);
  for (const s of plan.stops.values()) if (!s.locked) c += STOP_COST[s.kind];
  for (const l of plan.lines.values()) c += l.vehicles * vehicleCost(l.mode);
  if (plan.hire) c += HIRE_COST;
  return c;
}

/** Indices of trees removed by construction (anything within an edge's half width). */
/** Trees and props removed by construction: along lines, and on the 3×2 footprint of each airport in `pads`. */
export function clearedTrees(world: World, edges: NetEdge[], pads: Pt[] = []): Set<number> {
  const out = new Set<number>();
  const idx = new SegIndex(edges, () => true, 1);
  world.trees.forEach((t, i) => {
    if (pads.some((p) => Math.abs(t.x - p.x) < 1.6 && Math.abs(t.y - p.y) < 1.1)) { out.add(i); return; }
    const l = idx.at(t.x, t.y);
    if (!l) return;
    for (const { e, i: si } of l) {
      const a = e.pts[si], b = e.pts[si + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
      const tt = clamp(((t.x - a.x) * dx + (t.y - a.y) * dy) / L2, 0, 1);
      if (Math.hypot(a.x + dx * tt - t.x, a.y + dy * tt - t.y) < HW[e.kind] + 0.2) { out.add(i); break; }
    }
  });
  return out;
}

export const airportPads = (plan: Plan, locked?: boolean): Pt[] => [...plan.stops.values()].filter((s) => (s.kind === 'airport' || s.kind === 'solar') && (!locked || s.locked));

export function natureTreesCut(world: World, plan: Plan) {
  let n = 0;
  for (const i of clearedTrees(world, [...plan.net.edges.values()], airportPads(plan))) if (world.trees[i].nature) n++;
  return n;
}
