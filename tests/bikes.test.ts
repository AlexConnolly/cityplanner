import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim, DOCK_BIKES } from '../src/sim/sim';
import { LEVELS, levelById } from '../src/game/levels';
import { makeWorld, applySteps, simConfig, LevelDef, SolStep } from '../src/game/level';

function sim(def: LevelDef, steps: SolStep[], patch: Partial<LevelDef> = {}) {
  const d = { ...def, ...patch };
  const w = makeWorld(d);
  const plan = new Plan();
  if (d.prebuilt) applySteps(w, plan, d, d.prebuilt, true);
  applySteps(w, plan, d, steps);
  return new Sim(w, plan, simConfig(d));
}
const L51 = levelById(51)!, L52 = levelById(52)!;

describe('bikes', () => {
  it('owners ride a cycleway home and make no CO₂ doing it', () => {
    const none = sim(L51, []); none.runToEnd();
    const s = sim(L51, L51.solution); s.runToEnd();
    const st = s.stats();
    expect(st.byMode.bike).toBeGreaterThan(20);
    expect(s.people.filter((p) => p.mode === 'bike').every((p) => p.bike)).toBe(true);
    expect(s.co2).toBeLessThan(none.co2 * 0.85);
  });

  it('nobody sets out on a bike in the rain', () => {
    const s = sim(L51, L51.solution, { forecast: [[0, 'rain']] }); s.runToEnd();
    expect(s.stats().byMode.bike).toBe(0);
  });

  it('docks lend out at most their bikes, and hired bikes end at a dock near home', () => {
    const s = sim(L52, L52.solution); s.runToEnd();
    const docks = [...s.plan.stops.values()].filter((d) => d.kind === 'dock');
    const total = [...s.dockBikes.values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(docks.length * DOCK_BIKES);
    for (const n of s.dockBikes.values()) expect(n).toBeGreaterThanOrEqual(0);
    const hired = s.people.filter((p) => p.mode === 'bike' && !p.bike).length;
    expect(hired).toBeGreaterThan(0);
    const office = [...s.heat.docks.values()].reduce((a, d) => a + d.rides, 0);
    expect(office).toBe(hired);
    expect([...s.heat.docks.values()].some((d) => d.missed > 0 && d.emptyAt > 0)).toBe(true);
  });

  it('cheap bike hire doubles who hires', () => {
    const a = sim(L52, L52.solution), b = sim(L52, [...L52.solution, { incentive: 'hire' }]);
    const n = (s: Sim) => s.people.filter((p) => p.rent).length;
    expect(n(b)).toBeGreaterThan(n(a) * 1.6);
    expect(b.plan.hire).toBe(true);
  });
});
