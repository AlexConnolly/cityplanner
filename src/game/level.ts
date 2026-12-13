import { World } from '../sim/world';
import { Plan, LineMode, StopKind } from '../sim/plan';
import { parseMap } from '../sim/mapparse';
import { BuildingKind, LineKind, Zone, Pt3 } from '../sim/types';
import type { Weather, Forecast, SimConfig } from '../sim/sim';
import { BuildRules, commitLine, planLine, tidy, planCost, clearedTrees, canPlaceStop, placeStop, airportPads, planOffset } from '../sim/build';
import { SHOW_TIME } from '../sim/sim';
import type { Sim, LostCause, Person } from '../sim/sim';
import { fmtCo2, fmtTime } from '../util';

/** Toolbar groups, one per way of travelling: what you draw for it, then its stop. */
export const TOOL_GROUPS: { label: string; col: string; tools: ToolId[] }[] = [
  { label: 'Road', col: '#c98a12', tools: ['road', 'highway', 'roundabout', 'bus'] },
  { label: 'Rail', col: '#e0534a', tools: ['rail', 'intercity', 'station'] },
  { label: 'Walk & bike', col: '#26a37a', tools: ['path', 'cycle', 'dock'] },
  { label: 'Water', col: '#3b82f6', tools: ['pier'] },
  { label: 'Air', col: '#8b5cf6', tools: ['airport'] },
  { label: 'Clean power', col: '#c98a12', tools: ['solar', 'wind'] },
  { label: 'Tools', col: '#5b6b84', tools: ['line', 'erase'] },
];
export const NUMBERED_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools).filter((t) => t !== 'line' && t !== 'erase');

export type ToolId = 'road' | 'highway' | 'roundabout' | 'rail' | 'intercity' | 'path' | 'cycle' | 'dock' | 'solar' | 'wind' | 'bus' | 'station' | 'pier' | 'airport' | 'line' | 'erase';
export type Feature = 'raised';

export type BSpec =
  | [kind: BuildingKind, x: number, y: number, w: number, d: number, people: number]
  | [kind: BuildingKind, x: number, y: number, w: number, d: number, people: number, seed: number];

export interface PlanJSON {
  edges: { kind: LineKind; pts: number[][]; locked?: boolean }[];
  stops: { id: number; kind: StopKind; x: number; y: number; h: number; ang: number; locked?: boolean }[];
  lines: { mode: LineMode; stops: number[]; vehicles: number; color: number; locked?: boolean }[];
  hire?: boolean;
}

/** A reference solution expressed as build actions, replayed through the real builder. */
export type SolStep =
  | { draw: LineKind; pts: [number, number][]; raised?: boolean }
  | { stop: StopKind; at: [number, number] }
  | { line: LineMode; stops: [number, number][]; vehicles: number }
  | { incentive: 'hire' };

export interface LevelDef {
  id: number;
  chapter: number;
  name: string;
  blurb: string;
  map: string[];
  buildings: BSpec[];
  budget: number;
  star2: number;
  star3: number;
  tools: ToolId[];
  features?: Feature[];
  limits?: { stops?: number; lines?: number; vehicles?: number; tiles?: Partial<Record<LineKind, number>> };
  carShare: number;
  /** Drivers leave the car for a quicker walk or ride (eco levels). */
  carChoice?: boolean;
  weather?: Weather;
  /** Weather that changes during the run; overrides `weather`. Clear and rain only: snow changes the ground art. */
  forecast?: Forecast;
  /** Share of people without a car who own a bike, shown in the briefing. */
  bikeShare?: number;
  /** City incentives the player may buy before Start. */
  incentives?: 'hire'[];
  /** Share of the rest who rent from a dock (default 0.4). The cheap-hire incentive doubles it and weights hired rides by HIRE_FEEL. */
  rentShare?: number;
  departSpread?: number;
  zones?: Zone[];
  maxTrees?: number;
  maxCo2?: number;
  events?: { at: number; office: number; workers: number }[];
  fans?: number; // people who drive from the homes to the arena, due at 6:00
  fanSpread?: number;
  showTime?: number; // minutes after 5pm; transit levels give fans until 6:30
  prebuilt?: SolStep[];
  solution: SolStep[];
  /** Naive designs that must fail: proof the level asks for the new idea. Never shown to players. */
  traps?: SolStep[][];
  /** What each trap's results should blame first, in the same order as traps. */
  trapWhy?: LostCause['kind'][];
  hints?: string[];
  newThings?: string[]; // shown with a NEW tag in the briefing
  seed?: number;
}

export function makeWorld(def: LevelDef): World {
  const m = parseMap(def.map);
  const w = new World(m.W, m.H, m.tiles, def.seed ?? def.id * 101 + 7);
  w.zones = def.zones ?? [];
  def.buildings.forEach((b, i) => {
    const [kind, x, y, bw, bd, people, seed] = b;
    const isWork = kind === 'office' || kind === 'tower';
    // doors face the viewer (+y side)
    w.addBuilding({ kind, x, y, w: bw, d: bd, seed: seed ?? i * 7 + def.id * 13, workers: isWork ? people : 0, residents: isWork ? 0 : people, door: { x: x + bw / 2, y: y + bd + 0.25 } });
  });
  w.generateDecor();
  return w;
}

export function rulesOf(def: LevelDef): BuildRules {
  return { zones: def.zones ?? [] };
}

/** Car share used for road join points: none where the player has no road tool to act on them. */
export function joinShare(def: LevelDef) {
  return def.tools.includes('road') ? def.carShare : 0;
}

export function simConfig(def: LevelDef, seed = 1): SimConfig {
  return { carShare: def.carShare, carChoice: def.carChoice, weather: def.weather ?? 'clear', forecast: def.forecast, seed: seed + def.id * 977, departSpread: def.departSpread ?? 12, events: def.events, fans: def.fans, fanSpread: def.fanSpread, showTime: def.showTime, bikeShare: def.bikeShare, rentShare: !def.tools.includes('dock') ? 0 : def.rentShare ?? 0.4 };
}

export const VEHICLE_COST: Record<LineMode, number> = { bus: 4000, train: 15000, intercity: 30000, ferry: 8000, air: 35000 };

/** Replay build steps through the same code path the player uses. Throws on any invalid step. */
export function applySteps(world: World, plan: Plan, def: LevelDef, steps: SolStep[], locked = false) {
  const rules = rulesOf(def);
  for (const st of steps) {
    if ('draw' in st) {
      const bp = planLine(world, plan, rules, st.draw, !!st.raised, st.pts.map(([x, y]) => ({ x, y })));
      if (!bp.valid) throw new Error(`Level ${def.id}: invalid ${st.draw} ${JSON.stringify(st.pts)}: ${bp.reasons.join('; ')}`);
      const ids = commitLine(plan, bp);
      if (locked) for (const id of ids) { const e = plan.net.edges.get(id); if (e) e.locked = true; }
    } else if ('stop' in st) {
      const s = placeStopAt(world, plan, def, st.stop, st.at[0], st.at[1]);
      if (s && locked) s.locked = true;
      if (!s) throw new Error(`Level ${def.id}: cannot place ${st.stop} at ${st.at}`);
    } else if ('incentive' in st) {
      plan.hire = true;
    } else {
      const ids = st.stops.map(([x, y]) => {
        let best = -1, bd = 1.2;
        for (const s of plan.stops.values()) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s.id; } }
        if (best < 0) throw new Error(`Level ${def.id}: no stop near ${x},${y}`);
        return best;
      });
      const id = plan.nextId++;
      plan.lines.set(id, { id, mode: st.line, stops: ids, vehicles: st.vehicles, color: plan.lines.size % 8, locked });
    }
  }
  tidy(world, plan);
}

function placeStopAt(world: World, plan: Plan, def: LevelDef, kind: StopKind, x: number, y: number) {
  const r = canPlaceStop(world, plan, rulesOf(def), kind, x, y);
  if (!r.ok || !r.at) return null;
  return placeStop(plan, kind, r.at);
}

export function planFromJSON(j: PlanJSON): Plan {
  const p = new Plan();
  const net = p.net;
  const nodeAt = (x: number, y: number, h: number) => net.findNode(x, y, h, 0.02) ?? net.addNode(x, y, h);
  for (const e of j.edges) {
    const pts: Pt3[] = e.pts.map(([x, y, h]) => ({ x, y, h }));
    const a = nodeAt(pts[0].x, pts[0].y, pts[0].h), b = nodeAt(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[pts.length - 1].h);
    const ne = net.addEdge(e.kind, pts, a.id, b.id);
    if (e.locked) ne.locked = true;
  }
  for (const s of j.stops) { p.stops.set(s.id, { ...s }); p.nextId = Math.max(p.nextId, s.id + 1); }
  for (const l of j.lines) { const id = p.nextId++; p.lines.set(id, { id, ...l, stops: l.stops.slice() }); }
  p.hire = !!j.hire;
  return p;
}

export interface RunResult {
  success: boolean;
  onTime: number; // workers
  total: number;
  fans: { onTime: number; total: number };
  late: number;
  stuck: number;
  cost: number;
  stars: number;
  trees: number;
  co2: number;
  /** kg cancelled by solar farms and wind turbines. */
  offset: number;
  avgTrip: number;
  byMode: { walk: number; car: number; transit: number; bike: number };
  failReasons: string[];
  causes: LostCause[];
}

export const levelCost = (world: World, plan: Plan) => planCost(world, plan, (m) => VEHICLE_COST[m as LineMode]);

/** Protected trees cut by the player's own (unlocked) construction. */
export function treesCut(world: World, plan: Plan) {
  const edges = [...plan.net.edges.values()];
  const base = clearedTrees(world, edges.filter((e) => e.locked), airportPads(plan, true));
  let n = 0;
  for (const i of clearedTrees(world, edges, airportPads(plan))) if (world.trees[i].nature && !base.has(i)) n++;
  return n;
}

export function evaluate(def: LevelDef, world: World, plan: Plan, sim: Sim): RunResult {
  const st = sim.stats();
  const ok = (p: Person) => p.state === 'home' && p.arrived <= p.due;
  const fanPeople = sim.people.filter((p) => p.fan);
  const fans = { onTime: fanPeople.filter(ok).length, total: fanPeople.length };
  const total = st.total - fans.total, onTime = sim.onTime() - fans.onTime;
  const cost = levelCost(world, plan);
  const trees = treesCut(world, plan);
  const fail: string[] = [];
  if (onTime < total) fail.push(`${total - onTime} ${total - onTime === 1 ? 'worker was' : 'workers were'} not home by 6:30`);
  if (fans.onTime < fans.total) fail.push(`${fans.total - fans.onTime} ${fans.total - fans.onTime === 1 ? 'fan' : 'fans'} missed the ${fmtTime(def.showTime ?? SHOW_TIME)} show`);
  if (def.maxTrees !== undefined && trees > def.maxTrees) fail.push(`Cut down ${trees} protected trees (max ${def.maxTrees})`);
  const offset = planOffset(plan), net = sim.co2 - offset;
  if (def.maxCo2 !== undefined && net > def.maxCo2) fail.push(`Emissions of ${fmtCo2(net)}${offset ? ' after offsets' : ''} went over the ${fmtCo2(def.maxCo2)} limit`);
  const success = fail.length === 0;
  const stars = success ? (cost <= def.star3 ? 3 : cost <= def.star2 ? 2 : 1) : 0;
  return { success, onTime, total, fans, late: st.total - onTime - fans.onTime - st.stuck, stuck: st.stuck, cost, stars, trees, co2: sim.co2, offset, avgTrip: st.avgTrip, byMode: st.byMode, failReasons: fail, causes: success ? [] : sim.lostReport() };
}
