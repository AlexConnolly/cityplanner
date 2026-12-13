import { describe, it, expect } from 'vitest';
import { LEVELS, CHAPTERS } from '../src/game/levels';
import { LevelDef, makeWorld, applySteps, simConfig, evaluate, levelCost, treesCut, SolStep } from '../src/game/level';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { LineKind } from '../src/sim/types';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const only = env.LEVEL ? env.LEVEL.split(',').map(Number) : null;

function run(def: LevelDef, steps: SolStep[]) {
  const world = makeWorld(def);
  const plan = new Plan();
  if (def.prebuilt) applySteps(world, plan, def, def.prebuilt, true);
  applySteps(world, plan, def, steps);
  world.net = plan.net;
  const sim = new Sim(world, plan, simConfig(def));
  sim.runToEnd();
  return { world, plan, sim, r: evaluate(def, world, plan, sim) };
}

const TOOL_OF: Record<string, string> = { road: 'road', highway: 'highway', rail: 'rail', intercity: 'intercity', path: 'path', cycle: 'cycle', dock: 'dock', solar: 'solar', wind: 'wind', bus: 'bus', station: 'station', pier: 'pier', airport: 'airport', roundabout: 'roundabout' };

describe('level catalogue', () => {
  it('has unique ids and plays each chapter in one run, in chapter order', () => {
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    LEVELS.forEach((l, i) => i && expect(l.chapter).toBeGreaterThanOrEqual(LEVELS[i - 1].chapter));
    expect([...new Set(LEVELS.map((l) => l.chapter))]).toEqual(CHAPTERS.map((c) => c.id));
  });

  it('never lets lines tunnel through mountains', () => {
    expect(LEVELS.filter((l) => (l.features as string[] | undefined)?.includes('tunnel')).map((l) => l.id)).toEqual([]);
  });
});

describe.each(LEVELS.filter((l) => !only || only.includes(l.id)).map((l) => [l.id, l.name, l] as const))('level %i %s', (_id, _n, def) => {
  it('fails with nothing built', () => {
    const { r } = run(def, []);
    expect(r.success).toBe(false);
  });

  it.each((def.traps ?? []).map((t, i) => [i, t] as const))('trap %i fails', (i, steps) => {
    const { r } = run(def, steps);
    expect(r.success).toBe(false);
    if (def.trapWhy?.[i]) expect(r.causes[0]?.kind).toBe(def.trapWhy[i]);
  });

  it('reference solution earns stars within every limit', () => {
    const { world, plan, sim, r } = run(def, def.solution);
    const st = sim.stats();
    const mins = Math.round(Math.max(0, ...sim.people.filter((p) => p.state === 'home').map((p) => p.arrived)));
    console.log(`L${def.id} ${def.name}: ok=${r.success} ${r.onTime}/${r.total} cost=${r.cost} (3*<=${def.star3} 2*<=${def.star2} bud ${def.budget}) stars=${r.stars} trip=${st.avgTrip.toFixed(1)} last=${mins} walk=${r.byMode.walk} car=${r.byMode.car} pt=${r.byMode.transit} co2=${Math.round(r.co2)} trees=${r.trees} ${r.failReasons.join('; ')}`);
    if (env.DEBUG && r.failReasons.length) {
      const late = new Map<string, number>();
      for (const p of sim.people) {
        if (p.state === 'home' && p.arrived <= 90) continue;
        const k = `${p.mode}/${p.state} home#${p.home.id}@${p.home.x},${p.home.y} office#${p.office.id} car=${p.drives} legs=${p.legs.map((l) => l.k).join('>')}`;
        late.set(k, (late.get(k) ?? 0) + 1);
      }
      console.log([...late].map(([k, n]) => `${n}x ${k}`).join(' || '));
      console.log('runs', sim.runs.map((r) => `${r.line.id} ok=${r.ok} ${r.problem} cycle=${r.cycle.toFixed(1)} hw=${r.headway.toFixed(1)}`).join(' | '));
    }
    expect(r.failReasons).toEqual([]);
    expect(r.stars).toBeGreaterThanOrEqual(2);
    expect(levelCost(world, plan)).toBeLessThanOrEqual(def.budget);
    for (const st of def.solution) {
      if ('incentive' in st) { expect(def.incentives ?? []).toContain(st.incentive); continue; }
      const t = 'draw' in st ? st.draw : 'stop' in st ? st.stop : 'line';
      expect(def.tools, `tool ${t}`).toContain(TOOL_OF[t] ?? 'line');
      if ('draw' in st && st.raised) expect(def.features ?? []).toContain('raised');
    }
    const lim = def.limits ?? {};
    const stops = [...plan.stops.values()].filter((s) => !s.locked).length;
    const lines = [...plan.lines.values()].filter((l) => !l.locked);
    if (lim.stops !== undefined) expect(stops).toBeLessThanOrEqual(lim.stops);
    if (lim.lines !== undefined) expect(lines.length).toBeLessThanOrEqual(lim.lines);
    if (lim.vehicles !== undefined) expect(lines.reduce((s, l) => s + l.vehicles, 0)).toBeLessThanOrEqual(lim.vehicles);
    for (const [k, max] of Object.entries(lim.tiles ?? {})) {
      let L = 0;
      for (const e of plan.net.edges.values()) if (e.kind === (k as LineKind) && !e.locked) L += e.len;
      expect(L, `${k} tiles`).toBeLessThanOrEqual(max!);
    }
    if (def.maxTrees !== undefined) expect(treesCut(world, plan)).toBeLessThanOrEqual(def.maxTrees);
  });
});
