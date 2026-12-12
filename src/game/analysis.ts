import { Sim, Person, stopName, posOnEdge, TransitParts } from '../sim/sim';
import type { Pt, Building } from '../sim/types';
import { fmtTime, fmtCo2 } from '../util';
import { OFFSET_KG, planOffset } from '../sim/build';

export type HeatLayer = 'traffic' | 'choices' | 'carbon' | 'people';
/** A heatmap fact: shown on the map as its icon and short value; the title and line are for the results screen. */
export interface Fact { at: Pt; title: string; line: string; tone: 'red' | 'amber' | 'blue' | 'ink' | 'co2'; score: number; icon: string; value: string; }

/** A driver "nearly switched" when their best other way home felt at most this many minutes slower. */
export const NEAR_MIN = 5;
export type Mood = 'switched' | 'near' | 'far' | 'none';

/** How a car owner who could choose felt about leaving the car: by the minutes between the car and their best other way. */
export function moodOf(p: Person): Mood {
  if (p.mode !== 'car') return 'switched';
  const gap = Math.min(p.seen?.transit ?? Infinity, p.seen?.bike ?? Infinity) - (p.seen?.carFelt ?? 0);
  return !isFinite(gap) ? 'none' : gap <= NEAR_MIN ? 'near' : 'far';
}

/** Car owners who chose, grouped by home. Empty on levels where drivers never compare. */
export function homeMoods(sim: Sim): Map<Building, Person[]> {
  const out = new Map<Building, Person[]>();
  if (!sim.cfg.carChoice) return out;
  for (const p of sim.people) {
    if (!p.drives || p.fan || !p.mode || !p.seen) continue;
    if (!out.has(p.home)) out.set(p.home, []);
    out.get(p.home)!.push(p);
  }
  return out;
}

export interface Glow { kind: keyof TransitParts; a: Pt; b: Pt; n: number }

/** Where drivers who nearly took a line lost the most time on it: one mark per stretch, with how many lost it there. */
export function nearGlows(sim: Sim): Glow[] {
  const out = new Map<string, Glow>();
  for (const p of [...homeMoods(sim).values()].flat()) {
    const s = p.seen!, t = s.transitParts, v = s.via;
    if (moodOf(p) !== 'near' || !t || !v || (s.bike ?? Infinity) < s.transit!) continue;
    const kind = worstPart(t), board = sim.plan.stops.get(v.board)!, alight = sim.plan.stops.get(v.alight)!;
    const [a, b] = kind === 'home' ? [alight, p.home.door] : kind === 'toStop' ? [p.office.door, board] : kind === 'wait' ? [board, board] : [board, alight];
    const key = `${kind}:${a.x},${a.y}:${b.x},${b.y}`;
    if (!out.has(key)) out.set(key, { kind, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, n: 0 });
    out.get(key)!.n++;
  }
  return [...out.values()].sort((x, y) => y.n - x.n);
}

/** The slowest part of a train or bus trip, as the traveller weighed it. */
export function worstPart(t: TransitParts): keyof TransitParts {
  return (Object.keys(t) as (keyof TransitParts)[]).reduce((a, b) => (t[b] > t[a] ? b : a));
}

const min1 = (m: number) => `${m < 10 ? m.toFixed(1) : Math.round(m)} min`;
const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1e-9, b))}%`;
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const kg = (v: number) => `${Math.round(v).toLocaleString('en-US')} kg`;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** The top three facts for a layer, worst first. Numbers, places and times only: never what to build. Facts near `causes` (what made people late) come first. */
export function heatFacts(sim: Sim, layer: HeatLayer, causes: Pt[] = []): Fact[] {
  const f = layer === 'traffic' ? traffic(sim) : layer === 'choices' ? choices(sim) : layer === 'people' ? [] : carbon(sim);
  const near = (x: Fact) => causes.some((c) => Math.hypot(c.x - x.at.x, c.y - x.at.y) < 2.5);
  return f.sort((a, b) => Number(near(b)) - Number(near(a)) || b.score - a.score).slice(0, 3);
}

function traffic(sim: Sim): Fact[] {
  const h = sim.heat, out: Fact[] = [];
  for (const [id, n] of h.nodes) {
    if (n.n < 3) continue;
    const node = sim.plan.net.nodes.get(id);
    if (!node) continue;
    const turns = [['turned left', n.left], ['turned right', n.right], ['went straight on', n.straight]] as const;
    const top = turns.reduce((a, b) => (b[1] > a[1] ? b : a));
    out.push({ at: { x: node.x, y: node.y }, title: `Junction · ${plural(n.n, 'car')}`, line: `Waited ${min1(n.wait / n.n)} on average. ${pct(top[1], n.n)} ${top[0]}.`, tone: 'red', score: n.wait, icon: 'clock', value: min1(n.wait / n.n) });
  }
  for (const [id, e] of h.exits) {
    if (e.n < 3) continue;
    const b = sim.world.buildings[id];
    out.push({ at: { ...b.door }, title: `Car park · ${plural(e.n, 'car')}`, line: `Waited ${min1(e.wait / e.n)} to join the road. Longest queue ${e.peak} at ${fmtTime(e.peakT)}.`, tone: 'red', score: e.wait, icon: 'car', value: min1(e.wait / e.n) });
  }
  for (const [id, s] of h.stops) {
    if (s.riders < 3) continue;
    const st = sim.plan.stops.get(id);
    if (!st) continue;
    const full = s.full ? ` Left full ${plural(s.full, 'time')}.` : '';
    out.push({ at: { x: st.x, y: st.y }, title: `${stopName(sim.plan, st)} · ${plural(s.riders, 'rider')}`, line: `Waited ${min1(s.wait / s.riders)} on average. Longest queue ${s.peak} at ${fmtTime(s.peakT)}.${full}`, tone: 'blue', score: s.wait, icon: 'person', value: min1(s.wait / s.riders) });
  }
  // slow roads not already explained by a junction, car park or stop next to their worst spot
  const roads = [...h.edges.values()].map((e) => ({ e, lost: e.lost.reduce((a, b) => a + b, 0) })).filter((r) => r.lost > 2).sort((a, b) => b.lost - a.lost);
  for (const { e, lost } of roads.slice(0, 6)) {
    let bi = 0;
    e.lost.forEach((v, i) => { if (v > e.lost[bi]) bi = i; });
    const at = posOnEdge(e.e, Math.min(e.e.cum[e.e.cum.length - 1], bi + 0.5));
    if (out.some((o) => Math.hypot(o.at.x - at.x, o.at.y - at.y) < 2)) continue;
    const win = h.slowWindow(e), sp = h.speedIn(e, win);
    out.push({ at, title: `Slow road · ${min1(lost)} lost`, line: `Cars ran at ${pct(sp, 1)} speed from ${fmtTime(win[0])} to ${fmtTime(win[1])}.`, tone: 'amber', score: lost, icon: 'clock', value: min1(lost) });
  }
  return out;
}

function choices(sim: Sim): Fact[] {
  const out: Fact[] = [];
  const done = sim.people.filter((p) => p.mode);
  const split = (ps: Person[]) => {
    const n = (m: Person['mode']) => ps.filter((p) => p.mode === m).length;
    return [[n('car'), 'drove'], [n('transit'), 'rode'], [n('bike'), 'cycled'], [n('walk'), 'walked']].filter(([k]) => k).map(([k, w]) => `${k} ${w}`).join(' · ');
  };
  // where people set out from, and how they went
  const groups = new Map<string, { at: Pt; ps: Person[]; name: string }>();
  const offices = sim.world.buildings.filter((b) => b.workers > 0);
  for (const p of done) {
    const k = p.fan ? 'fans' : 'o' + p.office.id;
    const name = p.fan ? 'Fans' : offices.length > 1 ? `Office ${String.fromCharCode(65 + offices.indexOf(p.office))}` : 'Office';
    if (!groups.has(k)) groups.set(k, { at: p.fan ? p.home.door : p.office.door, ps: [], name });
    groups.get(k)!.ps.push(p);
  }
  for (const g of groups.values()) out.push({ at: g.at, title: `${g.name} · ${plural(g.ps.length, 'person', 'people')}`, line: `${split(g.ps)}.`, tone: 'ink', score: g.ps.length * 0.5, icon: 'person', value: String(g.ps.length) });
  // the times people compared, for each choice that had another option
  const why = (m: Person['mode'], other: 'walk' | 'car' | 'transit', verb: string, mine: 'walk' | 'car' | 'transit') => {
    const ps = done.filter((p) => p.mode === m && p.seen?.[other] !== undefined && p.seen?.[mine] !== undefined);
    if (ps.length < 3) return;
    const name = { walk: 'walk', car: 'car', transit: 'ride' };
    const a = avg(ps.map((p) => p.seen![mine]!)), b = avg(ps.map((p) => p.seen![other]!));
    out.push({ at: centre(ps), title: `Why ${ps.length} ${verb}`, line: `${cap(name[mine])} ${min1(a)} vs ${name[other]} ${min1(b)} on average.`, tone: 'ink', score: ps.length, icon: m === 'car' ? 'car' : m === 'walk' ? 'person' : sim.runs.some((r) => r.mode === 'train' || r.mode === 'intercity') ? 'train' : 'bus', value: min1(a) });
  };
  why('walk', 'transit', 'walked', 'walk');
  why('transit', 'walk', 'rode', 'transit');
  if (sim.cfg.carChoice) { why('car', 'transit', 'drove', 'car'); why('transit', 'car', 'rode', 'transit'); }
  const fixed = done.filter((p) => p.mode === 'car' && !sim.cfg.carChoice).length;
  if (fixed) out.push({ at: centre(done.filter((p) => p.mode === 'car')), title: `${plural(fixed, 'driver')}`, line: 'Always drive: they did not compare other ways.', tone: 'ink', score: fixed * 0.1, icon: 'car', value: String(fixed) });
  const noLine = done.filter((p) => !p.drives && p.seen && p.seen.transit === undefined && sim.runs.length);
  for (const [id, d] of sim.heat.docks) {
    const s = sim.plan.stops.get(id);
    if (!s || !d.missed) continue;
    out.push({ at: s, title: `Bike dock · ${plural(d.rides, 'hire')}`, line: `Ran out at ${fmtTime(d.emptyAt)}. ${plural(d.missed, 'person', 'people')} found no bike and went another way.`, tone: 'amber', score: d.missed * 2, icon: 'bike', value: `−${d.missed}` });
  }
  if (noLine.length >= 3) out.push({ at: centre(noLine), title: `${plural(noLine.length, 'person', 'people')} had no line`, line: `No stop within reach. They walked ${min1(avg(noLine.map((p) => p.seen!.walk ?? 0)))} on average.`, tone: 'ink', score: noLine.length * 1.5, icon: 'cross', value: String(noLine.length) });
  return out;
}

function carbon(sim: Sim): Fact[] {
  const out: Fact[] = [];
  const total = Math.max(1e-9, sim.co2);
  let cars = 0, buses = 0;
  const roads = [...sim.heat.edges.values()].map((e) => {
    const c = e.co2Car.reduce((a, b) => a + b, 0), b = e.co2Bus.reduce((a, x) => a + x, 0);
    cars += c; buses += b;
    return { e, c, b };
  }).sort((x, y) => y.c + y.b - x.c - x.b);
  for (const r of roads.slice(0, 2)) {
    if (r.c + r.b < total * 0.05) continue;
    let bi = 0;
    r.e.co2Car.forEach((v, i) => { if (v + r.e.co2Bus[i] > r.e.co2Car[bi] + r.e.co2Bus[bi]) bi = i; });
    const at = posOnEdge(r.e.e, Math.min(r.e.e.cum[r.e.e.cum.length - 1], bi + 0.5));
    out.push({ at, title: `Road · ${fmtCo2(r.c + r.b)}`, line: `${pct(r.c + r.b, total)} of the run.${r.b > 0.5 ? ` Cars ${kg(r.c)}, buses ${kg(r.b)}.` : ' All from cars.'}`, tone: 'co2', score: r.c + r.b, icon: 'cloud', value: kg(r.c + r.b) });
  }
  const drivers = sim.people.filter((p) => p.mode === 'car');
  const offsets = [...sim.plan.stops.values()].filter((s) => OFFSET_KG[s.kind]);
  if (offsets.length) {
    const n = (k: string) => offsets.filter((s) => s.kind === k).length, w = n('wind'), so = n('solar');
    const what = [w && plural(w, 'turbine'), so && plural(so, 'solar farm')].filter(Boolean).join(', ');
    out.push({ at: offsets[0], title: `Offsets · ${fmtCo2(planOffset(sim.plan))}`, line: `CO₂ made ${kg(sim.co2)}. Offset ${kg(planOffset(sim.plan))} (${what}).`, tone: 'co2', score: total, icon: 'leaf', value: `−${kg(planOffset(sim.plan))}` });
  }
  if (cars > 0) out.push({ at: centre(drivers.length ? drivers : sim.people), title: `Cars · ${pct(cars, total)} of CO₂`, line: `${plural(drivers.length, 'driver')}, about ${kg(cars / Math.max(1, drivers.length))} each.${buses > 0.5 ? ` Buses made ${kg(buses)}.` : ''}`, tone: 'co2', score: cars * 0.5, icon: 'car', value: kg(cars / Math.max(1, drivers.length)) });
  return out;
}

function centre(ps: Person[]): Pt {
  if (!ps.length) return { x: 0, y: 0 };
  return { x: avg(ps.map((p) => p.home.door.x)), y: avg(ps.map((p) => p.home.door.y)) };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
