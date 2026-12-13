import { World } from './world';
import { Plan, TLine, Stop, LineMode, TRANSIT_STOP } from './plan';
import { Building, Pt, Zone, T, NetEdge, RAIL } from './types';
import { WalkGrid, WALK_SPEED, MinHeap } from './walk';
import { LinkGraph, Link, Veh, VehType, route, nearestEdgePos, EdgePos, Route, JUNCTION_CLEAR, SLOW_F, freeTime } from './links';
import { sampleAt, segX, cumulative } from './geom';
import { rng } from '../util';
import { HeatLog, turnOf } from './heat';

export const DT = 1 / 60; // minutes per step
export const DEADLINE = 90; // 6:30pm
export const END_TIME = 90.01;
export const SHOW_TIME = 60; // 6:00pm: fans must be at the arena, unless the level sets a later show
export const FAN_SPREAD = 30;
export const FAN_COLOR = 8; // fans' cars and coats are purple; everyone else picks from 0-7

export type Weather = 'clear' | 'rain' | 'snow' | 'fog';
/** (minute from 5:00, weather) pairs, in time order. */
export type Forecast = [number, Weather][];

export function weatherAt(fc: Forecast, t: number): Weather {
  let w = fc[0][1];
  for (const [at, x] of fc) if (t >= at) w = x;
  return w;
}

export interface SimConfig {
  carShare: number;
  /** Drivers may leave the car for a quicker walk or ride. Off: drivers always drive when a road route exists. */
  carChoice?: boolean;
  weather: Weather;
  forecast?: Forecast;
  seed: number;
  departSpread: number; // minutes over which offices empty
  events?: { at: number; office: number; workers: number }[];
  fans?: number; // people who drive from the homes to the arena
  fanSpread?: number; // minutes over which fans leave home, from 5:00
  showTime?: number;
  /** Share of people without a car who own a bike. */
  bikeShare?: number;
  /** Share of the rest who rent a bike when docks are near; the cheap-hire incentive doubles it. */
  rentShare?: number;
}

/** Minutes of a train or bus trip as the traveller weighs them: walking to the first stop (and between stops), waiting, riding, walking home. */
export interface TransitParts { toStop: number; wait: number; ride: number; home: number }

export const DOCK_BIKES = 10;
export const HIRE_FEEL = 0.7;

export const VEH = {
  car: { vmax: 3.6, len: 0.42, cap: 1 },
  bus: { vmax: 3.3, len: 0.9, cap: 30 },
  train: { vmax: 7.5, len: 1.4, cap: 120 },
  intercity: { vmax: 13, len: 1.8, cap: 260 },
  ferry: { vmax: 2.6, len: 1.0, cap: 50 },
  plane: { vmax: 22, len: 1.6, cap: 90 },
};

const MODE_VEH: Record<LineMode, VehType> = { bus: 'bus', train: 'train', intercity: 'intercity', ferry: 'ferry', air: 'plane' };
const DWELL: Record<LineMode, number> = { bus: 0.3, train: 0.6, intercity: 0.9, ferry: 0.8, air: 3 };
const MIN_GAP = 0.12;
const BAY = 0.3; // how far a dwelling bus pulls toward the kerb
export const ACCESS_R = 1.3;

export type PState = 'office' | 'walk' | 'wait' | 'ride' | 'drive' | 'parkwait' | 'home' | 'stuck';

type Leg =
  | { k: 'walk'; to: Pt; key: string; toStop?: number; bike?: boolean; take?: number; drop?: number }
  | { k: 'ride'; line: number; from: number; to: number }
  | { k: 'drive' };

export interface Person {
  id: number;
  office: Building;
  home: Building;
  drives: boolean;
  depart: number;
  due: number;
  fan: boolean;
  state: PState;
  legs: Leg[];
  leg: number;
  x: number;
  y: number;
  h: number;
  path: Pt[] | null;
  pi: number;
  cross: { i: number; at: number; link: Link[]; s: number; e: NetEdge }[];
  crossing: { e: NetEdge; s: number; i: number; at: number } | null;
  crossWait: number;
  waitSince: number;
  veh: Veh | null;
  arrived: number;
  mode: 'walk' | 'car' | 'transit' | 'bike' | null;
  color: number;
  /** Owns a bike, or would rent one from a dock. */
  bike: boolean;
  rent: boolean;
  riding: boolean;
  stopId: number;
  moving: boolean;
  replans: number;
  routes?: Route[];
  routesAt?: number; // when routes were last planned: a driver stuck in the car park picks again with the traffic as it is
  /** Minutes lost per cause key. */
  lost: Map<number, number>;
  /** The trip times this person compared when choosing how to get home. */
  /** Minutes each way home looked like when leaving work; carFelt is what the driver weighed (parking and cost add a fifth). */
  seen?: { walk?: number; car?: number; carFelt?: number; transit?: number; transitParts?: TransitParts; via?: { board: number; alight: number }; bike?: number };
}

export interface LostCause {
  kind: 'junction' | 'cross' | 'closure' | 'jam' | 'stop' | 'exit' | 'long' | 'noway';
  at: Pt;
  late: number;
  fans: number; // how many of the late were fans
  minutes: number;
  ref?: number;
  mode?: NonNullable<Person['mode']>;
}

// cause keys: kind * CK + id
const CK = 1e9;
const C_KIND = ['jam', 'junction', 'cross', 'closure', 'jam', 'stop', 'exit', 'jam'] as const;
const C_JUNCTION = 1, C_CROSS = 2, C_CLOSURE = 3, C_JAM = 4, C_STOP = 5, C_EXIT = 6, C_RAILJAM = 7;
/** Cause key for walkers crossing edge eid at s. */
export const crossKey = (eid: number, s: number) => C_CROSS * CK + eid * 1000 + Math.round(s);

export interface Visit { stop: Stop; pos: EdgePos | null; }
export interface Hop { route: Route | null; path: Pt[] | null; cum: number[] | null; time: number; }

export interface LineRun {
  line: TLine;
  mode: LineMode;
  visits: Visit[]; // stop visits in one cycle
  hops: Hop[]; // hop k: visit k -> visit k+1 (cyclic)
  cycle: number;
  headway: number;
  ok: boolean;
  problem: string;
  /** Why a train line on part-intercity track runs normal trains. */
  note: string;
  vehicles: TVeh[];
}

export interface TVeh extends Veh {
  run: LineRun;
  hop: number; // current hop index; at stop `hop` when dwelling
  atStop: boolean;
  pax: Person[];
  cap: number;
  fs: number; // free-path progress for ferries/planes
}

export interface SimStats {
  home: number;
  late: number;
  stuck: number;
  total: number;
  byMode: { walk: number; car: number; transit: number; bike: number };
  co2: number;
  avgTrip: number;
}

export class Sim {
  t = 0; // minutes after 17:00
  people: Person[] = [];
  walk: WalkGrid;
  /** The walk grid as a rider sees it; only when the plan has a cycleway. */
  ride: WalkGrid | null = null;
  dockBikes = new Map<number, number>();
  roads: LinkGraph;
  rails: LinkGraph;
  cars: Veh[] = [];
  runs: LineRun[] = [];
  blockers = new Map<number, { s: number; n: number }[]>(); // edge id -> pedestrians on the road
  queues = new Map<number, Veh[]>(); // junction node -> waiting vehicles
  private exitBlame = new Map<number, { key: number; t: number }>(); // office id -> what last held its car park queue
  private boxes = new Map<number, Move[]>(); // junction node -> movements still in the box
  /** Junction node -> cars its roundabout ring holds. Cars there give way only to cars heading for the same exit. */
  private roundabouts = new Map<number, number>();
  private jamAhead = new Map<number, number>();
  private inLinks = new Map<number, Link[]>();
  stopWait = new Map<number, Person[]>();
  access = new Map<number, EdgePos[]>(); // building id -> every road its cars may arrive by
  exits = new Map<number, EdgePos[]>(); // office id -> every road its cars may leave by
  co2 = 0;
  heat = new HeatLog();
  vid = 1;
  done = false;
  carF = 1;
  walkF = 1;
  weather: Weather = 'clear';
  private rnd: () => number;
  private transitCache = new Map<string, { legs: Leg[]; t: number; parts: TransitParts; via: { board: number; alight: number } } | null>();
  events: string[] = [];

  constructor(public world: World, public plan: Plan, public cfg: SimConfig) {
    this.rnd = rng(cfg.seed);
    this.setWeather(cfg.forecast ? weatherAt(cfg.forecast, 0) : cfg.weather);
    this.walk = new WalkGrid(world, plan);
    if ([...plan.net.edges.values()].some((e) => e.kind === 'cycle')) this.ride = new WalkGrid(world, plan, true);
    for (const s of plan.stops.values()) if (s.kind === 'dock') this.dockBikes.set(s.id, DOCK_BIKES);
    this.roads = new LinkGraph(plan.net, ['road', 'highway'], world.zones);
    this.rails = new LinkGraph(plan.net, ['rail', 'intercity'], world.zones);
    for (const s of plan.stops.values()) if (s.kind === 'roundabout') for (const n of this.roads.junction) { const p = plan.net.nodes.get(n)!; if (Math.hypot(p.x - s.x, p.y - s.y) < 0.3) this.roundabouts.set(n, Math.max(2, plan.net.adj.get(n)!.size)); }
    for (const b of world.buildings) {
      this.access.set(b.id, buildingAccesses(plan, b));
      if (b.workers > 0 || (cfg.fans && b.residents > 0) || cfg.events?.some((e) => world.buildings[e.office] === b)) this.exits.set(b.id, buildingAccesses(plan, b));
    }
    this.setupLines();
    this.spawnPeople();
    if (cfg.carChoice) this.forecastJams();
  }

  // ---------------------------------------------------------------- setup

  private spawnPeople() {
    let id = 0;
    for (const c of commuters(this.world, this.cfg)) {
      const depart = c.fan ? (c.k / this.cfg.fans!) * (this.cfg.fanSpread ?? FAN_SPREAD) + this.rnd() * 1.5 : c.ev ? c.ev.at + (c.k / c.ev.workers) * 6 : (c.k / c.office.workers) * this.cfg.departSpread + this.rnd() * 1.5;
      this.people.push(this.newPerson(id++, c.office, c.home, c.drives, depart, !!c.fan));
    }
  }

  /** Drivers know their city's rush hour: where more of them share a link than a lane carries in the departure window, it queues by this many minutes at the end of it. Settled over a few rounds, as drivers who would rather walk, ride or cycle drop out. */
  private forecastJams() {
    const W = Math.max(1, this.cfg.departSpread), pairs = new Map<string, { r?: Route; alt: number }>();
    const ds: { links: Link[]; car: number; alt: number; at: number; office: number }[] = [];
    for (const p of this.people) {
      if (!p.drives || p.fan) continue;
      const k = p.office.id + ':' + p.home.id;
      let c = pairs.get(k);
      if (!c) {
        const walkT = this.walk.timeFrom(this.walk.field('b' + p.home.id, p.home.door), p.office.door) / this.walkF;
        c = { r: this.carRoutes(p)[0], alt: Math.min(walkT <= 20 ? walkT : 20 + (walkT - 20) * 1.4, this.transitPlan(p, p.office.door, true)?.t ?? Infinity) };
        pairs.set(k, c);
      }
      if (!c.r) continue;
      const bike = p.bike ? this.bikePlan(p, p.office.door, true)?.t ?? Infinity : Infinity;
      ds.push({ links: c.r.links, car: (c.r.time / this.carF + 1.5) * 1.2, alt: Math.min(c.alt, bike), at: Math.min(1, p.depart / W), office: p.office.id });
    }
    let jam = new Map<number, number>();
    for (let round = 0; round < 4; round++) {
      // a link fills no faster than the office exits feeding it can empty
      const load = new Map<number, number>(), span = new Map<number, number>(), drivers = new Map<number, number>(), go: typeof ds = [];
      for (const d of ds) {
        let m = 0;
        for (const l of d.links) m = Math.max(m, jam.get(l.id) ?? 0);
        if (d.car + m * d.at * 1.2 > d.alt) continue;
        go.push(d);
        drivers.set(d.office, (drivers.get(d.office) ?? 0) + 1);
      }
      for (const d of go) {
        const drain = drivers.get(d.office)! / (2.4 * Math.max(1, this.exits.get(d.office)?.length ?? 1));
        for (const l of d.links) { load.set(l.id, (load.get(l.id) ?? 0) + 1); span.set(l.id, Math.max(span.get(l.id) ?? W, drain)); }
      }
      const next = new Map<number, number>();
      for (const [id, n] of load) { const m = n / LANE_RATE - span.get(id)!; if (m > 0) next.set(id, m); }
      if (round) for (const id of new Set([...jam.keys(), ...next.keys()])) next.set(id, ((jam.get(id) ?? 0) + (next.get(id) ?? 0)) / 2);
      jam = next;
    }
    this.jamAhead = jam;
  }

  private jamOn(r: Route) {
    let m = 0;
    for (const l of r.links) m = Math.max(m, this.jamAhead.get(l.id) ?? 0);
    return m * Math.min(1, this.t / Math.max(1, this.cfg.departSpread));
  }

  private newPerson(id: number, office: Building, home: Building, drives: boolean, depart: number, fan: boolean): Person {
    const u1 = ((id * 2654435761) >>> 0) / 4294967296, u2 = ((id * 40503 + 977) * 2246822519 >>> 0) / 4294967296;
    // drivers only leave the car where they get to choose
    const free = !drives || !!this.cfg.carChoice, bike = free && u1 < (this.cfg.bikeShare ?? 0);
    return {
      bike, rent: free && !bike && u2 < (this.cfg.rentShare ?? 0) * (this.plan.hire ? 2 : 1), riding: false,
      id, office, home, drives, depart, fan, due: fan ? this.cfg.showTime ?? SHOW_TIME : DEADLINE, state: 'office', legs: [], leg: 0,
      x: office.door.x, y: office.door.y, h: 0, path: null, pi: 0, cross: [], crossing: null, crossWait: 0,
      waitSince: 0, veh: null, arrived: -1, mode: null, color: fan ? FAN_COLOR : Math.floor(this.rnd() * 8), stopId: -1, moving: false, replans: 0, lost: new Map(),
    };
  }

  private setupLines() {
    this.runs = computeRuns(this.world, this.plan, this.roads, this.rails);
    for (const run of this.runs) if (run.ok) this.spawnLineVehicles(run);
  }

  private spawnLineVehicles(run: LineRun) {
    const vt = MODE_VEH[run.mode];
    const spec = VEH[vt];
    const n = run.line.vehicles;
    const free = run.mode === 'ferry' || run.mode === 'air';
    // vehicle k runs k headways behind vehicle 0: it waits at whichever stop lets it reach that slot soonest
    const starts: number[] = [];
    let acc = 0;
    for (const h of run.hops) { starts.push(acc); acc += h.time + DWELL[run.mode]; }
    const mod = (x: number) => ((x % run.cycle) + run.cycle) % run.cycle;
    for (let k = 0; k < n; k++) {
      let hop = 0, wait = Infinity;
      starts.forEach((t, h) => {
        const w = mod(t - k * run.headway);
        if (w < wait) { wait = w; hop = h; }
      });
      const v: TVeh = {
        id: this.vid++, type: vt, link: null, lane: 0, p: 0, v: 0, vmax: spec.vmax, len: spec.len, route: [], ri: 0, endP: 0, waitJ: 0,
        dwell: 0.2 + wait, color: run.line.color, x: run.visits[hop].stop.x, y: run.visits[hop].stop.y, h: run.visits[hop].stop.h, ang: run.visits[hop].stop.ang,
        alive: free, run, hop, atStop: true, pax: [], cap: spec.cap, fs: 0,
      };
      run.vehicles.push(v);
    }
  }

  // ---------------------------------------------------------------- decisions

  private planTrip(p: Person, from: Pt, isOffice: boolean): { legs: Leg[]; mode: Person['mode'] } | null {
    const homeKey = 'b' + p.home.id;
    const homeField = this.walk.field(homeKey, p.home.door);
    const walkT = this.walk.timeFrom(homeField, from) / this.walkF;
    const walkCost = walkT <= 20 ? walkT : 20 + (walkT - 20) * 1.4;
    let best: { legs: Leg[]; mode: Person['mode']; cost: number } | null = null;
    const seen: Person['seen'] = isOffice && !p.seen ? (p.seen = {}) : undefined;
    if (seen && isFinite(walkT)) seen.walk = walkT;
    if (isFinite(walkT)) best = { legs: [{ k: 'walk', to: p.home.door, key: homeKey }], mode: 'walk', cost: walkCost };
    // car
    if (p.drives && isOffice) {
      p.routes = this.carRoutes(p);
      p.routesAt = this.t;
      {
        const r = p.routes[0];
        if (r) {
          // a queue for the car park exits shows up as extra minutes before the drive even starts
          const queue = this.people.reduce((n, q) => n + (q.state === 'parkwait' && q.office === p.office ? 1 : 0), 0);
          const c = (r.time / this.carF + 1.5 + queue / (2.4 * Math.max(1, this.exits.get(p.office.id)?.length ?? 1)) + this.jamOn(r)) * 1.2;
          if (seen) { seen.car = c / 1.2; seen.carFelt = c; }
          if (!this.cfg.carChoice) return { legs: [{ k: 'drive' }], mode: 'car' };
          if (!best || c < best.cost) best = { legs: [{ k: 'drive' }], mode: 'car', cost: c };
        }
      }
    }
    // transit
    const tr = this.transitPlan(p, from, isOffice);
    if (seen && tr) { seen.transit = tr.t; seen.transitParts = tr.parts; seen.via = tr.via; }
    if (tr && (!best || tr.t < best.cost)) best = { legs: tr.legs, mode: 'transit', cost: tr.t };
    const bk = this.bikePlan(p, from, isOffice);
    if (seen && bk) seen.bike = bk.t;
    if (bk && (!best || bk.t < best.cost)) best = { legs: bk.legs, mode: 'bike', cost: bk.t };
    return best;
  }

  /** Nobody sets out on a bike in rain or snow. Owners ride from where they are; renters walk to a dock with bikes, ride to the dock nearest home and walk the rest. */
  private bikePlan(p: Person, from: Pt, isOffice: boolean): { legs: Leg[]; t: number } | null {
    if (!this.ride || (!p.bike && !p.rent) || this.weather === 'rain' || this.weather === 'snow' || !isOffice) return null;
    const homeKey = 'b' + p.home.id;
    if (p.bike) {
      const t = this.ride.timeFrom(this.ride.field(homeKey, p.home.door), from) + 0.5;
      return isFinite(t) ? { legs: [{ k: 'walk', to: p.home.door, key: homeKey, bike: true }], t } : null;
    }
    // a dock counts as near within 15 minutes on foot
    let a: Stop | null = null, ta = 15, b: Stop | null = null, tb = 15, near: Stop | null = null, tn = 15;
    for (const s of this.plan.stops.values()) {
      if (s.kind !== 'dock') continue;
      const f = this.walk.field('s' + s.id, s);
      const wa = this.walk.timeFrom(f, from), wb = this.walk.timeFrom(f, p.home.door);
      if (wa < tn) { tn = wa; near = s; }
      if (wa < ta && (this.dockBikes.get(s.id) ?? 0) > 0) { ta = wa; a = s; }
      if (wb < tb) { tb = wb; b = s; }
    }
    if (near && !a) this.heat.dockTake(near.id, false, this.t);
    if (!a || !b || a === b) return null;
    const r = this.ride.timeFrom(this.ride.field('s' + b.id, b), a);
    if (!isFinite(r)) return null;
    return {
      legs: [
        { k: 'walk', to: { x: a.x, y: a.y }, key: 's' + a.id },
        { k: 'walk', to: { x: b.x, y: b.y }, key: 's' + b.id, bike: true, take: a.id, drop: b.id },
        { k: 'walk', to: p.home.door, key: homeKey },
      ],
      // a cheap ride feels shorter than it is
      t: (ta + r + tb + 1) * (this.plan.hire ? HIRE_FEEL : 1),
    };
  }

  private transitPlan(p: Person, from: Pt, isOffice: boolean) {
    const runs = this.runs.filter((r) => r.ok);
    if (!runs.length) return null;
    const ck = isOffice ? `${p.office.id}:${p.home.id}` : '';
    if (ck && this.transitCache.has(ck)) return this.transitCache.get(ck)!;
    const stops = [...this.plan.stops.values()].filter((s) => TRANSIT_STOP(s.kind));
    const homeKey = 'b' + p.home.id;
    // walking minutes from origin to each stop, and from each stop to home
    const toStop = new Map<number, number>(), toHome = new Map<number, number>();
    for (const s of stops) {
      const f = this.walk.field('s' + s.id, s);
      toStop.set(s.id, this.walk.timeFrom(f, from) / this.walkF);
      toHome.set(s.id, this.walk.timeFrom(f, p.home.door) / this.walkF);
    }
    // Dijkstra over stops; state value = perceived minutes
    const dist = new Map<number, number>();
    const prev = new Map<number, { from: number; line: number } | { from: -1 }>();
    const heap = new MinHeap();
    for (const s of stops) {
      const w = toStop.get(s.id)!;
      if (w < 45) { dist.set(s.id, w); prev.set(s.id, { from: -1 }); heap.push(s.id, w); }
    }
    while (heap.size) {
      const [sid, d] = heap.pop();
      if (d > (dist.get(sid) ?? Infinity)) continue;
      for (const run of runs) {
        const ks = run.visits.map((v, i) => (v.stop.id === sid ? i : -1)).filter((i) => i >= 0);
        if (!ks.length) continue;
        const wait = Math.min(run.headway / 2, 15) + 1.5;
        const seen = new Set<number>();
        for (const k0 of ks) {
          let acc = 0;
          for (let step = 1; step < run.visits.length; step++) {
            const hop = run.hops[(k0 + step - 1) % run.hops.length];
            acc += hop.time + DWELL[run.mode];
            const to = run.visits[(k0 + step) % run.visits.length].stop.id;
            if (to === sid) break;
            if (seen.has(to)) continue;
            seen.add(to);
            const nd = d + wait + acc * 0.8;
            if (nd < (dist.get(to) ?? Infinity)) { dist.set(to, nd); prev.set(to, { from: sid, line: run.line.id }); heap.push(to, nd); }
          }
        }
      }
      // walking transfers between nearby stops
      const fs = this.walk.field('s' + sid, this.plan.stops.get(sid)!);
      for (const s of stops) {
        if (s.id === sid) continue;
        const w = this.walk.timeFrom(fs, s) / this.walkF;
        if (w > 12) continue;
        const nd = d + w + 1;
        if (nd < (dist.get(s.id) ?? Infinity)) { dist.set(s.id, nd); prev.set(s.id, { from: sid, line: -1 }); heap.push(s.id, nd); }
      }
    }
    let bestS = -1, bestT = Infinity;
    for (const s of stops) {
      const d = dist.get(s.id);
      if (d === undefined) continue;
      const pv = prev.get(s.id)!;
      if (pv.from === -1) continue; // must ride at least once
      const t = d + toHome.get(s.id)!;
      if (t < bestT) { bestT = t; bestS = s.id; }
    }
    let res: { legs: Leg[]; t: number; parts: TransitParts; via: { board: number; alight: number } } | null = null;
    if (bestS >= 0 && isFinite(bestT)) {
      const legs: Leg[] = [{ k: 'walk', to: p.home.door, key: homeKey }];
      const parts: TransitParts = { toStop: 0, wait: 0, ride: 0, home: toHome.get(bestS)! };
      let cur = bestS;
      while (true) {
        const pv = prev.get(cur)!;
        if (pv.from === -1) {
          const s = this.plan.stops.get(cur)!;
          legs.push({ k: 'walk', to: { x: s.x, y: s.y }, key: 's' + cur, toStop: cur });
          parts.toStop += dist.get(cur)!;
          break;
        }
        const pl = pv as { from: number; line: number };
        const step = dist.get(cur)! - dist.get(pl.from)!;
        if (pl.line === -1) {
          const s = this.plan.stops.get(cur)!;
          legs.push({ k: 'walk', to: { x: s.x, y: s.y }, key: 's' + cur, toStop: cur });
          parts.toStop += step;
        } else {
          legs.push({ k: 'ride', line: pl.line, from: pl.from, to: cur });
          const run = runs.find((r) => r.line.id === pl.line)!;
          const wait = Math.min(run.headway / 2, 15) + 1.5;
          parts.wait += wait; parts.ride += step - wait;
        }
        cur = pl.from;
      }
      legs.reverse();
      res = { legs, t: bestT, parts, via: { board: cur, alight: bestS } };
    }
    if (ck) this.transitCache.set(ck, res);
    return res;
  }

  /** People with no way home at all (checked before the run). */
  unreachable(): Person[] {
    const lost: Person[] = [];
    this.checkReach(0, Infinity, lost);
    return lost;
  }

  private reach = new Map<string, boolean>();
  /** Pre-start check in slices: plans trips from person `from` until performance.now() passes `deadline`, and returns the next index. Walk fields it builds stay cached for the run. */
  checkReach(from: number, deadline: number, lost: Person[]): number {
    let i = from;
    for (; i < this.people.length && performance.now() < deadline; i++) {
      const p = this.people[i];
      // at the start a trip depends only on office, home and car, so plan each pair once
      const k = `${p.office.id},${p.home.id},${p.drives}`;
      if (!this.reach.has(k)) this.reach.set(k, !!this.planTrip(p, p.office.door, true));
      if (!this.reach.get(k)) lost.push(p);
    }
    return i;
  }

  // ---------------------------------------------------------------- stepping

  private setWeather(w: Weather) {
    this.weather = w;
    this.carF = w === 'rain' ? 0.8 : w === 'snow' ? 0.6 : w === 'fog' ? 0.85 : 1;
    this.walkF = w === 'rain' ? 0.85 : w === 'snow' ? 0.7 : 1;
    this.transitCache.clear();
    for (const v of this.cars) if (v.type === 'car') v.vmax = VEH.car.vmax * this.carF;
  }

  step() {
    if (this.done) return;
    this.t += DT;
    if (this.cfg.forecast) {
      const w = weatherAt(this.cfg.forecast, this.t);
      if (w !== this.weather) this.setWeather(w);
    }
    for (const p of this.people) this.stepPerson(p);
    this.stepVehicles(this.roads);
    this.stepVehicles(this.rails);
    for (const run of this.runs) for (const v of run.vehicles) if (v.type === 'ferry' || v.type === 'plane') this.stepFree(v);
    for (const run of this.runs) for (const v of run.vehicles) if (v.atStop) this.stepDwell(v);
    const k = Math.round(this.t / DT);
    if (k % 60 === 0) { this.updateCongestion(); this.heat.fadeLive(0.8); }
    if (k % 30 === 0) for (const p of this.people) if (p.state === 'walk') this.heat.walker(p);
    const remaining = this.people.some((p) => p.state !== 'home' && p.state !== 'stuck');
    if (this.t >= 0 && !remaining) this.done = true;
    if (this.t >= END_TIME) this.done = true;
  }

  private stepPerson(p: Person) {
    p.moving = false;
    switch (p.state) {
      case 'office':
        if (this.t >= p.depart) this.depart(p);
        return;
      case 'walk':
        this.stepWalk(p);
        return;
      case 'wait':
        this.lose(p, C_STOP * CK + p.stopId);
        if (this.t - p.waitSince > 25 && p.replans < 2) {
          // nothing came: reconsider from the stop
          this.leaveStop(p);
          p.replans++;
          const tp = this.planTrip(p, { x: p.x, y: p.y }, false);
          if (tp) { p.legs = tp.legs; p.leg = 0; this.startLeg(p); }
        }
        return;
      case 'parkwait':
        this.lose(p, this.exitCause(p));
        this.trySpawnCar(p);
        return;
      default:
        return;
    }
  }

  private depart(p: Person) {
    const tp = this.planTrip(p, p.office.door, true);
    if (!tp) { p.state = 'stuck'; return; }
    p.legs = tp.legs;
    p.mode = tp.mode;
    // a hired bike is held for them from the moment they choose it
    for (const l of tp.legs) if (l.k === 'walk' && l.take !== undefined) {
      this.dockBikes.set(l.take, this.dockBikes.get(l.take)! - 1);
      this.heat.dockTake(l.take, true, this.t);
    }
    p.leg = 0;
    this.startLeg(p);
  }

  private startLeg(p: Person) {
    const leg = p.legs[p.leg];
    if (!leg) { this.arrive(p); return; }
    if (leg.k === 'walk') {
      const g = leg.bike && this.ride ? this.ride : this.walk;
      p.riding = !!leg.bike;
      const f = g.field(leg.key, leg.to);
      const path = g.path(f, { x: p.x, y: p.y }, leg.to);
      if (!path) { p.state = 'stuck'; return; }
      p.path = path;
      p.pi = 0;
      p.cross = this.findCrossings(path);
      p.state = 'walk';
    } else if (leg.k === 'ride') {
      p.state = 'wait';
      p.stopId = leg.from;
      p.waitSince = this.t;
      const s = this.plan.stops.get(leg.from)!;
      p.x = s.x; p.y = s.y;
      if (!this.stopWait.has(leg.from)) this.stopWait.set(leg.from, []);
      const q = this.stopWait.get(leg.from)!;
      q.push(p);
      this.heat.stopQueue(leg.from, q.length, this.t);
    } else {
      p.state = 'parkwait';
      p.waitSince = this.t;
      this.heat.exitIn(p.office.id, this.t);
      this.trySpawnCar(p);
    }
  }

  private leaveStop(p: Person) {
    const q = this.stopWait.get(p.stopId);
    if (q) { const i = q.indexOf(p); if (i >= 0) q.splice(i, 1); }
  }

  private arrive(p: Person) {
    p.state = 'home';
    p.arrived = this.t;
    p.x = p.home.door.x; p.y = p.home.door.y;
  }

  /** Ground road edges with their bounding boxes; the network does not change during a run. */
  private roadBoxes: { e: NetEdge; x0: number; y0: number; x1: number; y1: number }[] | null = null;

  private findCrossings(path: Pt[]) {
    const out: Person['cross'] = [];
    const end = path[path.length - 1];
    this.roadBoxes ??= [...this.plan.net.edges.values()].filter((e) => e.kind === 'road').map((e) => ({
      e, x0: Math.min(...e.pts.map((p) => p.x)), y0: Math.min(...e.pts.map((p) => p.y)), x1: Math.max(...e.pts.map((p) => p.x)), y1: Math.max(...e.pts.map((p) => p.y)),
    }));
    let px0 = Infinity, py0 = Infinity, px1 = -Infinity, py1 = -Infinity;
    for (const p of path) { px0 = Math.min(px0, p.x); py0 = Math.min(py0, p.y); px1 = Math.max(px1, p.x); py1 = Math.max(py1, p.y); }
    for (const { e, x0, y0, x1, y1 } of this.roadBoxes) {
      if (x0 > px1 || x1 < px0 || y0 > py1 || y1 < py0) continue;
      for (let i = 0; i < path.length - 1; i++) {
        for (let j = 0; j < e.pts.length - 1; j++) {
          if (e.pts[j].h > 0.05 || e.pts[j + 1].h > 0.05) continue;
          const x = segX(path[i], path[i + 1], e.pts[j], e.pts[j + 1]);
          if (!x) continue;
          // stepping onto or off a stop or kerb at either end of the walk is not crossing the road
          const cx = path[i].x + (path[i + 1].x - path[i].x) * x[0], cy = path[i].y + (path[i + 1].y - path[i].y) * x[0];
          if (Math.hypot(cx - path[0].x, cy - path[0].y) < 0.7 || Math.hypot(cx - end.x, cy - end.y) < 0.7) continue;
          const s = e.cum[j] + x[1] * (e.cum[j + 1] - e.cum[j]);
          const links = this.roads.byEdge.get(e.id) ?? [];
          out.push({ i, at: x[0], link: links, s, e });
        }
      }
    }
    out.sort((a, b) => a.i + a.at - (b.i + b.at));
    return out;
  }

  private stepWalk(p: Person) {
    const path = p.path!;
    let budget = DT * WALK_SPEED * this.walkF * (p.riding ? this.ride! : this.walk).speedAt(p);
    // road crossings: wait for a gap, then block the road while crossing
    if (!p.crossing && p.cross.length) {
      const c = p.cross[0];
      const cp = { x: path[c.i].x + (path[c.i + 1].x - path[c.i].x) * c.at, y: path[c.i].y + (path[c.i + 1].y - path[c.i].y) * c.at };
      const d = Math.hypot(cp.x - p.x, cp.y - p.y);
      if (d < 0.42 && this.passedOrAt(p, c)) {
        const gap = this.roadClear(c.e, c.s);
        if (!gap && p.crossWait < 0.4) { p.crossWait += DT; return; }
        p.crossWait = 0;
        p.crossing = { e: c.e, s: c.s, i: c.i, at: c.at };
        this.addBlocker(c.e.id, c.s, 1);
        p.cross.shift();
      }
    }
    if (p.crossing) {
      budget *= 1.6;
      const c = p.crossing;
      const past = p.pi > c.i || (p.pi === c.i && segFrac(path, p) > c.at);
      const cp = posOnEdge(c.e, c.s);
      if (past && Math.hypot(cp.x - p.x, cp.y - p.y) > 0.45) {
        this.addBlocker(c.e.id, c.s, -1);
        p.crossing = null;
      }
    }
    p.moving = true;
    while (budget > 0 && p.pi < path.length - 1) {
      const a = path[p.pi + 1];
      const dx = a.x - p.x, dy = a.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d <= budget) { p.x = a.x; p.y = a.y; p.pi++; budget -= d; }
      else { p.x += (dx / d) * budget; p.y += (dy / d) * budget; budget = 0; }
    }
    p.h = this.walk.heightAt(p);
    if (p.pi >= path.length - 1) {
      if (p.crossing) { this.addBlocker(p.crossing.e.id, p.crossing.s, -1); p.crossing = null; }
      const drop = (p.legs[p.leg] as { drop?: number }).drop;
      if (drop !== undefined) this.dockBikes.set(drop, (this.dockBikes.get(drop) ?? 0) + 1);
      p.riding = false;
      p.leg++;
      this.startLeg(p);
    }
  }

  private passedOrAt(p: Person, c: Person['cross'][0]) {
    return p.pi >= c.i - 1;
  }

  private roadClear(e: NetEdge, s: number) {
    for (const l of this.roads.byEdge.get(e.id) ?? []) {
      const pc = l.dir === 1 ? s : l.len - s;
      for (const lane of l.lanes) for (const v of lane) {
        if (v.p < pc && v.p > pc - 0.9 && v.v > 0.5) return false;
        if (Math.abs(v.p - pc) < v.len) return false;
      }
    }
    return true;
  }

  private addBlocker(eid: number, s: number, delta: number) {
    let l = this.blockers.get(eid);
    if (!l) this.blockers.set(eid, (l = []));
    let b = l.find((x) => Math.abs(x.s - s) < 0.3);
    if (!b) { b = { s, n: 0 }; l.push(b); }
    b.n += delta;
    if (b.n <= 0) l.splice(l.indexOf(b), 1);
  }

  // ---------------------------------------------------------------- cars

  private carRoutes(p: Person) {
    const out: Route[] = [];
    for (const a of this.exits.get(p.office.id) ?? []) {
      let best: Route | null = null;
      for (const b of this.access.get(p.home.id)!) {
        // a closure that reopens before the deadline is waited out, not driven around forever
        const r = route(this.roads, a, b, (l) => !l.carBan && (!this.roads.closed(l, this.t) || l.closure!.to < DEADLINE));
        if (r) { r.time += this.closureWait(r); if (!best || r.time < best.time) best = r; }
      }
      if (best) out.push(best);
    }
    return out.sort((x, y) => x.time - y.time);
  }

  /** Minutes spent waiting at closures on the way. Drivers know the schedule of temporary closures in advance. */
  private closureWait(r: Route) {
    let w = 0;
    for (const l of r.links) {
      const c = l.closure;
      if (!c) continue;
      if (this.roads.closed(l, this.t)) w = Math.max(w, c.to - this.t);
      else if (c.to < DEADLINE && c.from > this.t && c.from < this.t + r.time + 2) w = Math.max(w, c.to - c.from);
    }
    return w;
  }

  private trySpawnCar(p: Person) {
    if (!p.routes || this.t - (p.routesAt ?? -9) > 1) { p.routes = this.carRoutes(p); p.routesAt = this.t; }
    if (!p.routes.length) {
      // roads changed under us (closure): walk instead
      if (p.state === 'parkwait') this.heat.exitOut(p.office.id, this.t - p.waitSince);
      p.legs = [{ k: 'walk', to: p.home.door, key: 'b' + p.home.id }];
      p.leg = 0; p.mode = 'walk';
      this.startLeg(p);
      return;
    }
    const best = p.routes[0].time;
    let r: Route | null = null, lane = -1;
    for (const c of p.routes) {
      if (c.time > best * 1.6 + 2) break;
      lane = this.bestLane(c.links[0], c.startP);
      if (lane >= 0) { r = c; break; }
    }
    if (!r) { p.state = 'parkwait'; return; }
    const link = r.links[0];
    const v: Veh = {
      id: this.vid++, type: 'car', enterT: this.t, link, lane, p: r.startP, v: 0, vmax: VEH.car.vmax * this.carF, len: VEH.car.len, route: r.links, ri: 0, endP: r.endP,
      waitJ: 0, dwell: 0, color: p.color, x: 0, y: 0, h: 0, ang: 0, alive: true,
    };
    insertSorted(link.lanes[lane], v);
    ((link as any).heat ??= this.heat.edge(link.e)).cars++;
    (v as any).person = p;
    p.veh = v;
    this.heat.exitOut(p.office.id, this.t - p.waitSince);
    p.state = 'drive';
    this.cars.push(v);
    this.placeVeh(v);
  }

  private bestLane(l: Link, p: number) {
    let best = -1, room = 0;
    for (let k = 0; k < l.lanes.length; k++) {
      let r = Infinity;
      for (const v of l.lanes[k]) r = Math.min(r, Math.abs(v.p - p) - v.len);
      if (r > room) { room = r; best = k; }
    }
    return room > 0.35 ? best : -1;
  }

  /** A car turning across traffic waits for a gap: anything about to cut across its path, other than turning the same way or merging into the same exit, goes first. */
  private oncoming(g: LinkGraph, node: number, m: Move) {
    let ins = this.inLinks.get(node);
    if (!ins) this.inLinks.set(node, (ins = g.links.filter((l) => l.to === node)));
    for (const l of ins) {
      if (l.e.id === m.inE) continue;
      for (const lane of l.lanes) {
        const u = lane[0];
        if (!u || l.len - u.p > TURN_GAP || (u as any).granted === node) continue;
        const nl = u.route[u.ri + 1];
        if (!nl) continue;
        const a = armAt(l.e, node), b = armAt(nl.e, node);
        if (turnOf(a, b) >= 0 && !sameDir(b, m.b) && movesConflict(a, b, m.a, m.b)) return true;
      }
    }
    return false;
  }

  private stepVehicles(g: LinkGraph) {
    // junction grants first: a vehicle goes when nothing that crosses or merges with its path is still in the box
    for (const [node, q] of this.queues) {
      if (!g.junction.has(node) || !q.length) continue;
      const box = (this.boxes.get(node) ?? []).filter((m) => m.clear > this.t), rb = this.roundabouts.get(node) ?? 0;
      for (let i = 0; i < q.length; i++) {
        const v = q[i], l = v.link!, nl = v.route[v.ri + 1];
        if (!nl || this.entryRoom(nl) < 0) continue;
        const m: Move = { inE: l.e.id, a: armAt(l.e, node), b: armAt(nl.e, node), follow: 0, clear: 0 };
        if (rb && box.filter((o) => o.clear > this.t).length >= rb) continue;
        if (box.some((o) => (o.inE === m.inE ? o.follow > this.t : rb ? sameDir(o.b, m.b) : movesConflict(o.a, o.b, m.a, m.b)))) continue;
        if (!rb && v.type === 'car' && turnOf(m.a, m.b) < 0 && this.oncoming(g, node, m)) continue;
        const [follow, clear] = v.type === 'car' ? [0.035, JUNCTION_CLEAR] : v.type === 'bus' ? [0.06, 0.14] : [0.25, 0.3];
        m.follow = this.t + follow;
        m.clear = this.t + clear;
        box.push(m);
        if (g === this.roads) this.heat.junction(node, v.waitJ, turnOf(m.a, m.b));
        (v as any).granted = node;
        q.splice(i--, 1);
      }
      this.boxes.set(node, box);
    }
    for (const l of g.links) {
      for (const lane of l.lanes) {
        for (let i = 0; i < lane.length; i++) {
          const v = lane[i];
          if ((v as TVeh).atStop) continue;
          this.moveOnLink(g, v, l, lane, i);
        }
      }
    }
    // transfers and arrivals
    for (const l of g.links) {
      for (const lane of l.lanes) {
        while (lane.length) {
          const v = lane[0];
          const isLast = v.ri >= v.route.length - 1;
          if (isLast) {
            if (v.p >= v.endP - 0.01 && !(v as TVeh).run) { lane.shift(); this.finishCar(v); continue; }
            break;
          }
          if (v.p < l.len - 1e-6) break;
          const nl = v.route[v.ri + 1];
          const nlane = this.entryLane(nl);
          if (nlane < 0) { v.p = l.len; break; }
          lane.shift();
          v.p -= l.len;
          v.ri++;
          v.link = nl;
          v.enterT = this.t;
          v.lane = nlane;
          (v as any).granted = undefined;
          v.waitJ = 0;
          nl.lanes[nlane].push(v);
          if (g === this.roads && v.type === 'car') ((nl as any).heat ??= this.heat.edge(nl.e)).cars++;
        }
        for (const v of lane) this.placeVeh(v);
      }
    }
  }

  private entryLane(l: Link) {
    let best = -1, room = -Infinity;
    for (let k = 0; k < l.lanes.length; k++) {
      const lane = l.lanes[k];
      const last = lane[lane.length - 1];
      const r = last ? last.p - last.len - MIN_GAP : Infinity;
      if (r > room) { room = r; best = k; }
    }
    return room > 0.05 ? best : -1;
  }

  private entryRoom(l: Link) {
    return this.entryLane(l);
  }

  private moveOnLink(g: LinkGraph, v: Veh, l: Link, lane: Veh[], i: number) {
    let limit = Infinity, cause = 0; // max position this step, and what sets it
    const jam = (g === this.rails ? C_RAILJAM : C_JAM) * CK;
    if (i > 0) {
      const lead = lane[i - 1];
      limit = lead.p - lead.len - MIN_GAP;
      cause = lead.cause || lead.held || jam + l.id;
    } else {
      const isLast = v.ri >= v.route.length - 1;
      if (isLast) limit = v.endP;
      else {
        let nl = v.route[v.ri + 1];
        const node = l.to;
        const needGrant = g.junction.has(node) && (v as any).granted !== node;
        let hold = Infinity;
        if (v.type === 'car' && g.closed(nl, this.t)) {
          this.reroute(v, l);
          nl = v.route[v.ri + 1];
          // a permanent closure waves through cars that have no way round; a temporary one holds them
          if (g.closed(nl, this.t) && nl.closure!.to < DEADLINE) hold = l.len + nl.closure!.s0 - 0.3;
        }
        if (needGrant) {
          if (l.len - v.p < 0.6) {
            let q = this.queues.get(node);
            if (!q) this.queues.set(node, (q = []));
            if (!q.includes(v)) { q.push(v); if (g === this.roads) this.heat.queueAt(node, q.length, this.t); }
          }
          limit = l.len - 0.05;
          cause = C_JUNCTION * CK + node;
          v.waitJ += v.p > l.len - 0.3 ? DT : 0;
        } else {
          let room = -Infinity, tail: Veh | undefined;
          for (const ln of nl.lanes) {
            const t = ln[ln.length - 1], r = t ? t.p - t.len - MIN_GAP : 99;
            if (r > room) { room = r; tail = t; }
          }
          limit = l.len + Math.max(-0.05, room);
          cause = tail?.cause || tail?.held || jam + nl.id;
        }
        if (hold < limit) { limit = hold; cause = C_CLOSURE * CK + nl.id; }
      }
    }
    if (v.type === 'car' && g.closed(l, this.t) && l.closure!.to < DEADLINE && (v.enterT ?? 0) >= l.closure!.from && v.p < l.closure!.s0 - 0.25 && l.closure!.s0 - 0.3 < limit) {
      limit = l.closure!.s0 - 0.3;
      cause = C_CLOSURE * CK + l.id;
    }
    // pedestrians on the road ahead
    const bl = this.blockers.get(l.e.id);
    if (bl) for (const b of bl) {
      const pc = l.dir === 1 ? b.s : l.len - b.s;
      if (pc > v.p + 0.02 && pc - 0.32 < limit) {
        limit = pc - 0.32;
        cause = crossKey(l.e.id, b.s);
      }
    }
    const gap = limit - v.p;
    const slowed = l.slow && v.p >= l.slow.s0 && v.p <= l.slow.s1 ? SLOW_F : 1;
    const vt = Math.max(0, Math.min(v.vmax * (l.vmax / SPEED_ROAD_REF(l)) * slowed, gap / 0.14));
    const acc = v.type === 'car' ? 9 : v.type === 'bus' ? 5 : 3;
    v.v += Math.max(-40 * DT, Math.min(acc * DT, vt - v.v));
    if (v.v < 0) v.v = 0;
    v.cause = v.v < v.vmax * 0.25 && gap < 0.6 ? cause : 0;
    if (v.cause) {
      v.held = v.cause;
      const p = (v as any).person as Person | undefined;
      if (p) this.lose(p, v.cause);
      else for (const q of (v as TVeh).pax ?? []) this.lose(q, v.cause);
    }
    v.p = Math.min(v.p + v.v * DT, Math.max(v.p, limit));
    l.vSum += v.v; l.vN++;
    const co2 = v.type === 'car' ? v.v * DT : v.type === 'bus' ? v.v * DT * 2.5 : 0;
    this.co2 += co2;
    if (g === this.roads) {
      const vfree = v.vmax * (l.vmax / SPEED_ROAD_REF(l)) * slowed;
      this.heat.road((l as any).heat ??= this.heat.edge(l.e), l.dir === 1 ? v.p : l.len - v.p, this.t, DT, Math.min(1, v.v / vfree), co2, v.type === 'bus');
    }
  }

  private reroute(v: Veh, l: Link) {
    const p = (v as any).person as Person | undefined;
    if (!p) return;
    let r: Route | null = null;
    for (const b of this.access.get(p.home.id)!) {
      const c = route(this.roads, { e: l.e, s: l.dir === 1 ? l.len - 0.01 : 0.01 }, b, (x) => !x.carBan && !this.roads.closed(x, this.t));
      if (c && c.links[0] === l && (!r || c.time < r.time)) r = c;
    }
    if (r) {
      v.route = r.links;
      v.ri = 0;
      v.endP = r.endP;
    }
  }

  private finishCar(v: Veh) {
    v.alive = false;
    const p = (v as any).person as Person;
    this.cars.splice(this.cars.indexOf(v), 1);
    p.veh = null;
    this.arrive(p);
  }

  private placeVeh(v: Veh) {
    const l = v.link!;
    const s = l.dir === 1 ? v.p : l.len - v.p;
    const q = sampleAt(l.e.pts, l.e.cum, Math.max(0, Math.min(l.len, s)));
    const ang = l.dir === 1 ? q.ang : q.ang + Math.PI;
    let off: number;
    if (l.kind === 'highway') off = v.lane === 0 ? 0.36 : 0.15;
    else if (RAIL(l.kind)) off = 0.18;
    else off = 0.14;
    // right-hand traffic
    v.x = q.x - Math.sin(ang) * off;
    v.y = q.y + Math.cos(ang) * off;
    v.h = q.h;
    v.ang = ang;
  }

  /** A car park queue is the fault of whatever last held up the traffic outside it; the backlog outlasts the hold by a while. */
  private exitCause(p: Person) {
    const r = p.routes?.[0];
    if (r) {
      const e = r.links[0].e, at = r.links[0].dir === 1 ? r.startP : r.links[0].len - r.startP;
      const walker = this.blockers.get(e.id)?.find((x) => Math.abs(x.s - at) < 3);
      let key = walker ? crossKey(e.id, walker.s) : 0;
      if (!key) {
        let near: Veh | undefined, d = 2;
        for (const ln of r.links[0].lanes) for (const v of ln) if (Math.abs(v.p - r.startP) < d) { d = Math.abs(v.p - r.startP); near = v; }
        key = near?.cause || near?.held || 0;
      }
      if (key) { this.exitBlame.set(p.office.id, { key, t: this.t }); return key; }
    }
    const b = this.exitBlame.get(p.office.id);
    return b && this.t - b.t < 10 ? b.key : C_EXIT * CK + p.office.id;
  }

  private lose(p: Person, key: number) {
    p.lost.set(key, (p.lost.get(key) ?? 0) + DT);
  }

  /** Why people were late: each cause that cost late people real time, the one that made most of them late first. */
  lostReport(): LostCause[] {
    const keys = new Map<number, { min: number; n: number; late: number; fans: number }>();
    const noway: Person[] = [], long = new Map<NonNullable<Person['mode']>, Person[]>();
    for (const p of this.people) {
      if (p.state === 'home' && p.arrived <= p.due) continue;
      if (p.state === 'stuck') { noway.push(p); continue; }
      let top = 0, topMin = 0;
      for (const [k, m] of p.lost) {
        const e = keys.get(k) ?? { min: 0, n: 0, late: 0, fans: 0 };
        e.min += m; e.n++;
        keys.set(k, e);
        if (m > topMin) { topMin = m; top = k; }
      }
      if (topMin >= 3) { const e = keys.get(top)!; e.late++; if (p.fan) e.fans++; }
      else {
        const m = p.mode ?? 'walk';
        if (!long.has(m)) long.set(m, []);
        long.get(m)!.push(p);
      }
    }
    const homes = (ps: Person[]) => ({ x: ps.reduce((a, p) => a + p.home.door.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.home.door.y, 0) / ps.length });
    const fans = (ps: Person[]) => ps.filter((p) => p.fan).length;
    const out: LostCause[] = [];
    if (noway.length) out.push({ kind: 'noway', at: homes(noway), late: noway.length, fans: fans(noway), minutes: 0 });
    for (const [k, e] of keys) if (e.late) out.push({ kind: C_KIND[Math.floor(k / CK)], at: this.causeAt(k), late: e.late, fans: e.fans, minutes: e.min / e.n, ref: k % CK });
    for (const [mode, ps] of long) out.push({ kind: 'long', at: homes(ps), late: ps.length, fans: fans(ps), minutes: 0, mode });
    return out.sort((a, b) => b.late - a.late || b.minutes - a.minutes);
  }

  private causeAt(k: number): Pt {
    const kind = Math.floor(k / CK), id = k % CK;
    const mid = (e: NetEdge) => posOnEdge(e, e.cum[e.cum.length - 1] / 2);
    if (kind === C_JUNCTION) { const n = this.plan.net.nodes.get(id)!; return { x: n.x, y: n.y }; }
    if (kind === C_CROSS) return posOnEdge(this.plan.net.edges.get(Math.floor(id / 1000))!, id % 1000);
    if (kind === C_STOP) { const s = this.plan.stops.get(id)!; return { x: s.x, y: s.y }; }
    if (kind === C_EXIT) return { ...this.world.buildings[id].door };
    return mid((kind === C_RAILJAM ? this.rails : this.roads).links.find((l) => l.id === id)!.e);
  }

  /** Pose of a train car `back` tiles behind the front, following the track back along the route. */
  trainCar(v: Veh, back: number) {
    const c = Math.cos(v.ang), n = Math.sin(v.ang);
    if (!v.link) return { x: v.x - c * back, y: v.y - n * back, h: v.h, ang: v.ang };
    let i = v.ri, p = v.p - back;
    while (p < 0 && i > 0) p += v.route[--i].len;
    const l = v.route[i];
    const q = sampleAt(l.e.pts, l.e.cum, Math.max(0, Math.min(l.len, l.dir === 1 ? p : l.len - p)));
    const ang = l.dir === 1 ? q.ang : q.ang + Math.PI, ex = Math.min(0, p);
    return { x: q.x + Math.cos(ang) * ex - Math.sin(ang) * 0.18, y: q.y + Math.sin(ang) * ex + Math.cos(ang) * 0.18, h: q.h, ang };
  }

  private updateCongestion() {
    for (const g of [this.roads, this.rails]) for (const l of g.links) {
      const free = freeTime(l);
      const avg = l.vN ? l.vSum / l.vN : l.vmax;
      const target = l.len / Math.max(0.3, avg);
      l.tt = l.tt * 0.5 + Math.max(free, target) * 0.5;
      l.vSum = 0; l.vN = 0;
    }
  }

  // ---------------------------------------------------------------- transit

  private stepDwell(v: TVeh) {
    const run = v.run;
    const visit = run.visits[v.hop];
    const sid = visit.stop.id;
    if (v.alive) this.board(v, run, sid, visit);
    v.dwell -= DT;
    if (v.dwell > 0) return;
    // depart toward the next stop
    const hop = run.hops[v.hop];
    if (v.type === 'ferry' || v.type === 'plane') { this.departed(v, sid); v.atStop = false; v.fs = 0; return; }
    const r = hop.route!;
    const first = r.links[0];
    const lane = 0;
    // wait at the stop until the line's previous vehicle has pulled away; cars just make room as usual
    if (first.lanes[lane].some((u) => u !== v && (u as TVeh).run === run && u.p - u.len - MIN_GAP < r.startP - 0.01 && r.startP - v.len - MIN_GAP < u.p - 0.01)) return;
    this.departed(v, sid);
    v.atStop = false;
    v.alive = true;
    v.route = r.links;
    v.ri = 0;
    v.p = r.startP;
    v.endP = r.endP;
    v.link = first;
    v.lane = lane;
    v.v = 0;
    insertSorted(first.lanes[lane], v);
    this.placeVeh(v);
  }

  private departed(v: TVeh, sid: number) {
    if (!v.alive) return;
    const k = `${v.run.line.id}:${v.hop}`;
    this.heat.hops.set(k, (this.heat.hops.get(k) ?? 0) + v.pax.length);
    if (v.pax.length >= v.cap && this.stopWait.get(sid)?.length) this.heat.stop(sid).full++;
  }

  private board(v: TVeh, run: LineRun, sid: number, visit: LineRun['visits'][number]) {
    // unload
    const stay: Person[] = [];
    for (const p of v.pax) {
      const leg = p.legs[p.leg];
      if (leg && leg.k === 'ride' && leg.to === sid) {
        p.veh = null;
        p.x = visit.stop.x; p.y = visit.stop.y; p.h = visit.stop.h;
        p.leg++;
        this.startLeg(p);
        v.dwell += 0.01;
      } else stay.push(p);
    }
    v.pax = stay;
    // load passengers heading somewhere this vehicle reaches before returning
    const q = this.stopWait.get(sid);
    if (q && q.length && v.pax.length < v.cap) {
      const ahead = new Set<number>();
      for (let s = 1; s < run.visits.length; s++) {
        const id = run.visits[(v.hop + s) % run.visits.length].stop.id;
        if (id === sid) break;
        ahead.add(id);
      }
      for (let i = 0; i < q.length && v.pax.length < v.cap; i++) {
        const p = q[i];
        const leg = p.legs[p.leg];
        // any bus that reaches the rider's stop before turning back will do, not only the line they planned on
        if (leg && leg.k === 'ride' && ahead.has(leg.to)) {
          leg.line = run.line.id;
          q.splice(i--, 1);
          v.pax.push(p);
          const h = this.heat.stop(sid);
          h.riders++;
          h.wait += this.t - p.waitSince;
          h.queue = q.length;
          p.state = 'ride';
          p.veh = v;
          v.dwell += 0.015;
        }
      }
    }
  }

  /** Leave the lane for the kerb bay, behind any bus already dwelling at this stop, so traffic passes and buses never stack. */
  private pullIn(v: TVeh) {
    const stop = v.run.visits[(v.hop + 1) % v.run.hops.length].stop;
    const peers = this.runs.flatMap((r) => r.vehicles.filter((u) => u !== v && u.alive && u.atStop && !u.link && u.type === v.type && r.visits[u.hop].stop === stop));
    const c = Math.cos(v.ang), n = Math.sin(v.ang), side = v.type === 'bus' ? BAY : 0;
    const x0 = v.x - n * side, y0 = v.y + c * side;
    for (let k = 0; ; k++) {
      const x = x0 - c * k * (v.len + MIN_GAP), y = y0 - n * k * (v.len + MIN_GAP);
      if (peers.some((u) => Math.hypot(u.x - x, u.y - y) < v.len)) continue;
      v.x = x; v.y = y;
      return;
    }
  }

  /** Called when a vehicle of a line reaches its hop end. */
  private arriveAtStop(v: TVeh) {
    v.hop = (v.hop + 1) % v.run.hops.length;
    v.atStop = true;
    v.dwell = DWELL[v.run.mode];
    v.v = 0;
  }

  private stepFree(v: TVeh) {
    if (v.atStop) return;
    const hop = v.run.hops[v.hop];
    const path = hop.path!, cum = hop.cum!;
    const L = cum[cum.length - 1];
    const sp = v.type === 'plane' ? planeSpeed(v.fs, L) * v.vmax : v.vmax * Math.min(1, 0.35 + Math.min(v.fs, L - v.fs) * 0.6);
    v.fs = Math.min(L, v.fs + sp * DT);
    const q = sampleAt(path.map((p) => ({ ...p, h: 0 })), cum, v.fs);
    v.x = q.x; v.y = q.y; v.ang = q.ang;
    v.h = v.type === 'plane' ? planeAlt(v.fs, L) : 0;
    v.v = sp;
    if (v.fs >= L - 1e-6) this.arriveAtStop(v);
  }

  // hook lane vehicles of lines into stop arrival
  private checkLineArrivals() {
    for (const run of this.runs) for (const v of run.vehicles) {
      if (v.atStop || !v.link || v.type === 'ferry' || v.type === 'plane') continue;
      if (v.ri >= v.route.length - 1 && v.p >= v.endP - 0.02) {
        const lane = v.link.lanes[v.lane];
        const i = lane.indexOf(v);
        if (i >= 0) lane.splice(i, 1);
        this.pullIn(v);
        v.link = null;
        this.arriveAtStop(v);
      }
    }
  }

  tick() {
    this.step();
    this.checkLineArrivals();
  }

  // ---------------------------------------------------------------- results

  stats(): SimStats {
    let home = 0, late = 0, stuck = 0, walk = 0, car = 0, transit = 0, bike = 0, trip = 0;
    for (const p of this.people) {
      if (p.state === 'home') {
        home++;
        if (p.arrived > p.due) late++;
        trip += p.arrived - p.depart;
      }
      if (p.state === 'stuck') stuck++;
      if (p.mode === 'walk') walk++;
      else if (p.mode === 'car') car++;
      else if (p.mode === 'transit') transit++;
      else if (p.mode === 'bike') bike++;
    }
    return { home, late, stuck, total: this.people.length, byMode: { walk, car, transit, bike }, co2: this.co2, avgTrip: home ? trip / home : 0 };
  }

  onTime() {
    return this.people.filter((p) => p.state === 'home' && p.arrived <= p.due).length;
  }

  /** Run headless to the end. */
  runToEnd(maxT = END_TIME) {
    while (!this.done && this.t < maxT) this.tick();
    return this.stats();
  }

  lineProblems() {
    return this.runs.filter((r) => !r.ok).map((r) => ({ line: r.line, problem: r.problem }));
  }
}

/** Road point a building's cars use: nearest ground road within ACCESS_R of the footprint. */
export function buildingAccess(plan: Pick<Plan, 'net'>, b: Building): EdgePos | null {
  let best: EdgePos | null = null, bd = ACCESS_R;
  for (const e of plan.net.edges.values()) {
    if (e.kind !== 'road') continue;
    for (let i = 0; i < e.pts.length; i++) {
      const p = e.pts[i];
      if (p.h > 0.05) continue;
      const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.d));
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = { e, s: e.cum[i] }; }
    }
  }
  return best;
}

export interface Commute { office: Building; home: Building; drives: boolean; k: number; ev?: { at: number; workers: number }; fan?: boolean }

/** Who works where, and who drives: carShare of each home's people, spread evenly. Nobody drives to or from a no-car zone. */
export function commuters(world: World, cfg: Pick<SimConfig, 'carShare' | 'seed' | 'events' | 'fans'>): Commute[] {
  const rnd = rng(cfg.seed);
  const slots: Building[] = [];
  for (const h of world.buildings) for (let i = 0; i < h.residents; i++) slots.push(h);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const out: Commute[] = [];
  let si = 0;
  if (slots.length) {
    for (const o of world.buildings) for (let k = 0; k < o.workers; k++) out.push({ office: o, home: slots[si++ % slots.length], drives: false, k });
    for (const ev of cfg.events ?? []) for (let k = 0; k < ev.workers; k++) out.push({ office: world.buildings[ev.office], home: slots[si++ % slots.length], drives: false, k, ev });
    const arena = world.buildings.find((b) => b.kind === 'arena');
    if (arena) for (let k = 0; k < (cfg.fans ?? 0); k++) out.push({ office: slots[si++ % slots.length], home: arena, drives: false, k, fan: true });
  }
  const noCar = (b: Building) => world.zones.some((z) => z.rule === 'noCars' && b.door.x >= z.x0 && b.door.x < z.x1 && b.door.y >= z.y0 && b.door.y < z.y1);
  let acc = 0.5;
  for (const c of [...out].sort((a, b) => a.home.id - b.home.id)) {
    if (noCar(c.home) || noCar(c.office)) continue;
    c.drives = Math.floor(acc + cfg.carShare) > Math.floor(acc);
    acc += cfg.carShare;
  }
  return out;
}

/** Drivers per building id, counting both ends of each drive. */
export function driverCounts(cs: Commute[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const c of cs) if (c.drives) for (const b of [c.home, c.office]) m.set(b.id, (m.get(b.id) ?? 0) + 1);
  return m;
}

/** Buildings whose drivers have a road at both doors, but roads that never meet. */
export function roadCut(world: World, plan: Pick<Plan, 'net'>, cs: Commute[]): Set<number> {
  const up = new Map<number, number>();
  const find = (n: number): number => { while (up.has(n)) n = up.get(n)!; return n; };
  for (const e of plan.net.edges.values()) {
    if (e.kind !== 'road' && e.kind !== 'highway') continue;
    const a = find(e.a), b = find(e.b);
    if (a !== b) up.set(a, b);
  }
  const comp = new Map<number, Set<number>>();
  const at = (b: Building) => {
    if (!comp.has(b.id)) comp.set(b.id, new Set(buildingAccesses(plan, b).map((a) => find(a.e.a))));
    return comp.get(b.id)!;
  };
  const cut = new Set<number>();
  for (const c of cs) {
    if (!c.drives) continue;
    const h = at(c.home), o = at(c.office);
    if (h.size && o.size && ![...h].some((k) => o.has(k))) { cut.add(c.home.id); cut.add(c.office.id); }
  }
  return cut;
}

/** Buildings with drivers, each with its road join point (null when no ground road is in reach). */
export function roadJoins(world: World, plan: Pick<Plan, 'net'>, drivers: Map<number, number>): { b: Building; at: Pt | null }[] {
  return world.buildings.filter((b) => drivers.get(b.id)).map((b) => {
    const a = buildingAccess(plan, b);
    return { b, at: a ? sampleAt(a.e.pts, a.e.cum, a.s) : null };
  });
}

interface Move { inE: number; a: number; b: number; follow: number; clear: number }
const LANE_SKEW = 0.2;
/** Tiles from the junction inside which an oncoming car is too close to turn in front of. */
const TURN_GAP = 1.5;

/** Outward direction of an edge at one of its end nodes. */
function armAt(e: NetEdge, node: number) {
  const n = e.pts.length, k = Math.min(3, n - 1);
  const [p, q] = e.a === node ? [e.pts[0], e.pts[k]] : [e.pts[n - 1], e.pts[n - 1 - k]];
  return Math.atan2(q.y - p.y, q.x - p.x);
}

/** Cars a minute a busy lane carries, junctions and merges included. */
const LANE_RATE = 4.5;
const sameDir = (x: number, y: number) => Math.abs(((x - y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 1e-6;

/**
 * Do two movements through a junction get in each other's way? Each is given by the outward directions of its entry and exit
 * roads. Cars keep right, so a car enters on one side of its road and leaves on the other: the paths are chords between those
 * points round the junction, and two paths conflict when their chords cross or they share an exit.
 */
export function movesConflict(a1: number, b1: number, a2: number, b2: number) {
  const TAU = Math.PI * 2, norm = (x: number) => ((x % TAU) + TAU) % TAU;
  const same = (x: number, y: number) => Math.abs(norm(x - y + Math.PI) - Math.PI) < 1e-6;
  if (same(a1, a2)) return false;
  if (same(b1, b2)) return true;
  const p1 = a1 - LANE_SKEW, q1 = b1 + LANE_SKEW, p2 = a2 - LANE_SKEW, q2 = b2 + LANE_SKEW;
  const inArc = (x: number) => norm(x - p1) < norm(q1 - p1);
  return inArc(p2) !== inArc(q2);
}

/** Every road edge within reach of a building (nearest point on each), closest first. */
export function buildingAccesses(plan: Pick<Plan, 'net'>, b: Building): EdgePos[] {
  const out: { a: EdgePos; d: number }[] = [];
  for (const e of plan.net.edges.values()) {
    if (e.kind !== 'road') continue;
    let bd = ACCESS_R, best = -1;
    for (let i = 0; i < e.pts.length; i++) {
      const p = e.pts[i];
      if (p.h > 0.05) continue;
      const d = Math.hypot(Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), Math.max(b.y - p.y, 0, p.y - (b.y + b.d)));
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) out.push({ a: { e, s: e.cum[best] }, d: bd });
  }
  return out.sort((x, y) => x.d - y.d).map((x) => x.a);
}

/** Resolve every transit line into stop visits and routed hops. */
export function computeRuns(world: World, plan: Plan, roads: LinkGraph, rails: LinkGraph): LineRun[] {
  const runs: LineRun[] = [];
  for (const line of plan.lines.values()) {
    const stops = line.stops.map((id) => plan.stops.get(id)).filter(Boolean) as Stop[];
    const loop = stops.length > 2 && stops[0].id === stops[stops.length - 1].id;
    const seq = loop ? stops.slice(0, -1) : stops;
    const order = loop ? seq : [...seq, ...seq.slice(1, -1).reverse()];
    const graph = line.mode === 'bus' ? roads : rails;
    const onNet = line.mode === 'bus' || line.mode === 'train' || line.mode === 'intercity';
    const visits = order.map((stop) => ({
      stop,
      pos: onNet ? nearestEdgePos(plan.net, stop.x, stop.y, 0.5, (e) => (line.mode === 'bus' ? e.kind === 'road' : RAIL(e.kind))) : null,
    }));
    let note = '';
    if (line.mode === 'train' || line.mode === 'intercity') {
      // the track decides: intercity trains only when every stretch is intercity track
      const kinds = visits.map((a, k) => {
        const b = visits[(k + 1) % visits.length];
        const r = a.pos && b.pos && order.length >= 2 ? route(rails, a.pos, b.pos, () => true) : null;
        return r ? r.links.map((l) => l.kind) : [];
      });
      const ic = kinds.length > 0 && kinds.every((ks) => ks.length && ks.every((k) => k === 'intercity'));
      line.mode = ic ? 'intercity' : 'train';
      const slow = kinds.findIndex((ks) => !ks.every((k) => k === 'intercity'));
      if (!ic && slow >= 0 && kinds.some((ks) => ks.includes('intercity'))) note = `Normal rail between ${stopName(plan, visits[slow].stop)} and ${stopName(plan, visits[(slow + 1) % visits.length].stop)}: runs as a normal train`;
    }
    const run: LineRun = { line, mode: line.mode, visits, hops: [], cycle: 0, headway: 0, ok: true, problem: '', note, vehicles: [] };
    const vt = MODE_VEH[line.mode];
    const v = VEH[vt].vmax;
    if (order.length < 2) { run.ok = false; run.problem = 'needs at least two stops'; }
    for (let k = 0; k < run.visits.length && order.length >= 2; k++) {
      const a = run.visits[k], b = run.visits[(k + 1) % run.visits.length];
      let hop: Hop = { route: null, path: null, cum: null, time: Infinity };
      if (line.mode === 'ferry') {
        const path = waterPath(world, a.stop, b.stop);
        if (path) { const cum = cumulative(path); hop = { route: null, path, cum, time: cum[cum.length - 1] / (v * 0.85) }; }
      } else if (line.mode === 'air') {
        const path = [{ x: a.stop.x, y: a.stop.y }, { x: b.stop.x, y: b.stop.y }];
        const cum = cumulative(path);
        hop = { route: null, path, cum, time: cum[1] / (v * 0.7) + 2 };
      } else if (a.pos && b.pos) {
        const r = route(graph, a.pos, b.pos, (l) => line.mode !== 'bus' || l.kind === 'road' || l.kind === 'highway');
        if (r) hop = { route: r, path: null, cum: null, time: routeTime(r, v) / (vt === 'bus' ? 0.75 : 0.85) };
      }
      if (!isFinite(hop.time)) { run.ok = false; run.problem = `cannot reach ${stopName(plan, b.stop)}`; }
      run.hops.push(hop);
    }
    run.cycle = run.hops.reduce((s, h) => s + h.time + DWELL[line.mode], 0);
    run.headway = run.cycle / Math.max(1, line.vehicles);
    runs.push(run);
  }
  return runs;
}

/** World polyline (with heights) for a hop, for drawing line routes. */
export function hopPolyline(hop: Hop): { x: number; y: number; h: number }[] {
  if (hop.path) return hop.path.map((p) => ({ x: p.x, y: p.y, h: 0 }));
  const r = hop.route;
  if (!r) return [];
  const out: { x: number; y: number; h: number }[] = [];
  r.links.forEach((l, i) => {
    const a = i === 0 ? r.startP : 0, b = i === r.links.length - 1 ? r.endP : l.len;
    for (let p = a; p <= b + 1e-6; p += 0.25) {
      const s = l.dir === 1 ? p : l.len - p;
      const q = sampleAt(l.e.pts, l.e.cum, Math.max(0, Math.min(l.len, s)));
      out.push({ x: q.x, y: q.y, h: q.h });
    }
  });
  return out;
}

function SPEED_ROAD_REF(l: Link) {
  return l.kind === 'highway' ? 3.6 : RAIL(l.kind) ? l.vmax : 3.6;
}

function insertSorted(lane: Veh[], v: Veh) {
  let i = 0;
  while (i < lane.length && lane[i].p > v.p) i++;
  lane.splice(i, 0, v);
}

function segFrac(path: Pt[], p: Pt & { pi: number }) {
  const a = path[p.pi], b = path[p.pi + 1];
  if (!b) return 1;
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return Math.hypot(p.x - a.x, p.y - a.y) / L;
}

export function posOnEdge(e: NetEdge, s: number) {
  const q = sampleAt(e.pts, e.cum, s);
  return { x: q.x, y: q.y };
}

/** Free-flow minutes for a vehicle of top speed v (highways let road vehicles go faster, as in moveOnLink). */
function routeTime(r: Route, v: number) {
  let t = 0;
  r.links.forEach((l, i) => {
    const a = i === 0 ? r.startP : 0, b = i === r.links.length - 1 ? r.endP : l.len;
    t += Math.max(0, b - a) / (v * (l.vmax / SPEED_ROAD_REF(l)));
  });
  return t;
}

function planeSpeed(s: number, L: number) {
  const ramp = Math.min(s, L - s);
  return Math.max(0.12, Math.min(1, ramp / 4));
}
function planeAlt(s: number, L: number) {
  const ramp = Math.min(s, L - s);
  return Math.max(0, Math.min(5, (ramp - 1) * 0.8));
}

export function stopName(plan: Plan, s: Stop) {
  const same = [...plan.stops.values()].filter((x) => x.kind === s.kind);
  const i = same.indexOf(s);
  const label = s.kind === 'bus' ? 'Stop' : s.kind === 'station' ? 'Station' : s.kind === 'pier' ? 'Pier' : 'Airport';
  return `${label} ${String.fromCharCode(65 + (i % 26))}`;
}

/** Ferry path between two piers over water tiles (A* on a 2x grid). */
export function waterPath(world: World, a: Stop, b: Stop): Pt[] | null {
  const R = 2, gw = world.W * R, gh = world.H * R;
  const water = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < gw && cy < gh && world.tile((cx + 0.5) / R, (cy + 0.5) / R) === T.Water;
  const nearestWater = (p: Pt) => {
    let best = -1, bd = 1e9;
    const cx = Math.floor(p.x * R), cy = Math.floor(p.y * R);
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      if (!water(cx + dx, cy + dy)) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = (cy + dy) * gw + cx + dx; }
    }
    return best;
  };
  const s = nearestWater(a), g = nearestWater(b);
  if (s < 0 || g < 0) return null;
  const dist = new Float32Array(gw * gh).fill(Infinity);
  const prev = new Int32Array(gw * gh).fill(-1);
  const heap = new MinHeap();
  dist[s] = 0;
  heap.push(s, 0);
  const gx = g % gw, gy = (g / gw) | 0;
  while (heap.size) {
    const [k] = heap.pop();
    if (k === g) break;
    const cx = k % gw, cy = (k / gw) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = cx + dx, y = cy + dy;
      if (!water(x, y)) continue;
      if (dx && dy && (!water(cx + dx, cy) || !water(cx, cy + dy))) continue;
      // keep off the banks where possible
      let bank = 0;
      for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!water(x + ex, y + ey)) bank = 0.6;
      const j = y * gw + x;
      const nd = dist[k] + (dx && dy ? 1.414 : 1) + bank;
      if (nd < dist[j]) {
        dist[j] = nd;
        prev[j] = k;
        heap.push(j, nd + Math.hypot(x - gx, y - gy));
      }
    }
  }
  if (!isFinite(dist[g])) return null;
  const cells: Pt[] = [];
  for (let k = g; k >= 0; k = prev[k]) cells.push({ x: ((k % gw) + 0.5) / R, y: (((k / gw) | 0) + 0.5) / R });
  cells.reverse();
  const pts: Pt[] = [{ x: a.x, y: a.y }, ...cells.filter((_, i) => i % 2 === 0 || i === cells.length - 1), { x: b.x, y: b.y }];
  return smoothPts(pts);
}

function smoothPts(p: Pt[]): Pt[] {
  if (p.length < 3) return p;
  let cur = p;
  for (let it = 0; it < 2; it++) {
    const out: Pt[] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) out.push({ x: (cur[i - 1].x + cur[i].x * 2 + cur[i + 1].x) / 4, y: (cur[i - 1].y + cur[i].y * 2 + cur[i + 1].y) / 4 });
    out.push(cur[cur.length - 1]);
    cur = out;
  }
  return cur;
}

export type { Zone };
