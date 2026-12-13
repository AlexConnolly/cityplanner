import { LevelDef, BSpec, SolStep, makeWorld, applySteps } from './level';
import { Plan } from '../sim/plan';
import { LEVELS } from './levels';
import { BuildingKind } from '../sim/types';
import { hash2, vnoise } from '../util';

/**
 * A career region: one chapter as a cluster of islands in the sea. A calm road runs across them, bridging the straits,
 * with every level a stop on it and the chapter's kind of town built along both sides.
 */
export const ISLE_W = 46, ISLE_H = 30;

export interface CareerNode { id: number; x: number; y: number; below: boolean }
export interface Region { def: LevelDef; nodes: CareerNode[] }

/** Ground inland (by distance from the road), the buildings lining the road, and the spacing between them. */
const LOOK: { ground: (d: number, x: number, y: number) => string; row: BuildingKind[]; gap: number; back?: boolean }[] = [
  { ground: (d, x, y) => (d > 4 && hash2(x >> 1, y >> 1, 1) < 0.45 ? 'f' : '.'), row: ['house'], gap: 1, back: true },
  { ground: (d, x) => (d > 3.5 ? ((x >> 2) % 2 ? 'p' : ',') : '.'), row: ['terrace', 'house'], gap: 2 },
  { ground: (d) => (d < 5 ? '#' : '.'), row: ['apartment', 'office'], gap: 1, back: true },
  { ground: (d, x, y) => (d > 4.5 && hash2(x >> 1, y >> 1, 5) < 0.4 ? 'f' : '.'), row: ['shop', 'apartment', 'house'], gap: 1, back: true },
  { ground: (d, x, y) => (d > 3.2 && hash2(x, y, 6) < 0.9 ? '^' : '.'), row: ['house'], gap: 4 },
  { ground: (d, x, y) => (d > 4 && hash2(x >> 1, y >> 1, 7) < 0.3 ? 'f' : '.'), row: ['house', 'terrace'], gap: 3 },
  { ground: (d) => (d < 5.5 ? '#' : '.'), row: ['tower', 'apartment', 'office'], gap: 1, back: true },
  { ground: (d) => (d > 2.5 ? ',' : '.'), row: ['house'], gap: 6 },
  { ground: () => '#', row: ['tower', 'apartment'], gap: 1, back: true },
];
const SIZE: Partial<Record<BuildingKind, [number, number]>> = { tower: [2, 2], office: [2, 2], apartment: [2, 2], terrace: [3, 1] };

export function buildRegion(chapter: number): Region {
  const W = ISLE_W, H = ISLE_H, look = LOOK[(chapter - 1) % LOOK.length];
  const ls = LEVELS.filter((l) => l.chapter === chapter);
  const nodes: CareerNode[] = ls.map((l, k) => {
    const t = ls.length === 1 ? 0.5 : k / (ls.length - 1);
    return { id: l.id, x: Math.round((7 + t * (W - 14)) * 2) / 2, y: Math.round((H / 2 + Math.sin(t * Math.PI * 1.6 + chapter) * 4) * 2) / 2, below: k % 2 === 1 };
  });
  const road: [number, number][] = [[3, nodes[0].y], ...nodes.map((n) => [n.x, n.y] as [number, number]), [W - 3, nodes[nodes.length - 1].y]];
  const dRoad = (x: number, y: number) => {
    let best = Infinity;
    for (let i = 1; i < road.length; i++) {
      const [ax, ay] = road[i - 1], [bx, by] = road[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
      best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
    }
    return best;
  };
  // straits between groups of about four stops, crossed by the road on a bridge
  const groups = Math.max(2, Math.round(ls.length / 4));
  const straits = Array.from({ length: groups - 1 }, (_, g) => { const k = Math.round(((g + 1) * ls.length) / groups); return (nodes[k - 1].x + nodes[k].x) / 2; });
  const rows: string[] = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) {
      const d = dRoad(x + 0.5, y + 0.5), shore = 6.5 + vnoise(x * 0.18, y * 0.18, chapter * 17) * 4;
      const inStrait = straits.some((sx) => Math.abs(x + 0.5 - sx) < 1.3);
      const islet = vnoise(x * 0.25, y * 0.25, chapter * 31 + 5) > 0.72 && d > shore + 2.5;
      const land = (d < shore && !inStrait && x > 1 && x < W - 2 && y > 1 && y < H - 2) || (islet && x > 2 && y > 2 && x < W - 3 && y < H - 3);
      row += !land ? '~' : d > shore - 1.2 && !islet ? 's' : d <= 1.2 ? '.' : look.ground(d, x, y);
    }
    rows.push(row);
  }
  const roadStep: SolStep = { draw: 'road', pts: road };
  const bare: LevelDef = { id: 9000 + chapter, chapter, name: 'Career', blurb: '', map: rows, buildings: [], budget: 0, star2: 0, star3: 0, tools: ['road'], carShare: 1, departSpread: 25, solution: [roadStep], seed: 4242 + chapter };
  const plan = new Plan();
  applySteps(makeWorld(bare), plan, bare, [roadStep]);
  const rp = [...plan.net.edges.values()].flatMap((e) => e.pts);
  const fromRoad = (x: number, y: number, w: number, d: number) => {
    let best = Infinity;
    for (const p of rp) best = Math.min(best, Math.hypot(Math.max(x - p.x, 0, p.x - (x + w)), Math.max(y - p.y, 0, p.y - (y + d))));
    return best;
  };
  const occ = new Uint8Array(W * H);
  const buildings: BSpec[] = [];
  let homes = 0, n = 0;
  const put = (kind: BuildingKind, x: number, y: number, front: boolean) => {
    const [w, d] = SIZE[kind] ?? [1, 1];
    for (let yy = y - 1; yy <= y + d; yy++) for (let xx = x - 1; xx <= x + w; xx++) if (occ[yy * W + xx]) return 0;
    for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) if (!'.#,p'.includes(rows[yy]?.[xx] ?? '~')) return 0;
    const dist = fromRoad(x, y, w, d);
    if (dist < 0.75 || (front && dist > 1.3)) return 0;
    for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) occ[yy * W + xx] = 1;
    const work = kind === 'office' || kind === 'tower';
    // only a few homes hold people: each costs the sim a walk field
    const home = !work && front && homes < 3;
    if (home) homes++;
    buildings.push([kind, x, y, w, d, work ? (front ? 8 : 0) : home ? 12 : 0]);
    return w;
  };
  // every region needs somewhere to commute to, or its road stays empty
  for (const n of [nodes[0], nodes[nodes.length - 1]]) {
    let ok = 0;
    for (let r = 1; r < 6 && !ok; r++) for (const [dx, dy] of [[-r, -3], [-r, 1], [r, -3], [r, 1]]) if (!ok) ok = put('office', Math.floor(n.x) + dx, Math.floor(n.y) + dy, true);
  }
  // street rows: walk along the road and set a building on each side, then a row behind in the towns
  for (const off of look.back ? [-2, 1, -4, 3] : [-2, 1]) {
    for (let x = 3; x < W - 4; ) {
      const kind = look.row[n++ % look.row.length], [, d] = SIZE[kind] ?? [1, 1];
      const ry = road.reduce((best, p, i) => (i && road[i - 1][0] <= x && p[0] >= x ? road[i - 1][1] + ((p[1] - road[i - 1][1]) * (x - road[i - 1][0])) / (p[0] - road[i - 1][0] || 1) : best), H / 2);
      const y = Math.round(off < 0 ? ry + off - d + 1 : ry + off);
      x += (put(kind, x, y, Math.abs(off) <= 2) || 1) + look.gap;
    }
  }
  return { def: { ...bare, buildings }, nodes };
}
