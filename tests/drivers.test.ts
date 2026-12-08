import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim, commuters, driverCounts, roadJoins, roadCut } from '../src/sim/sim';
import { LEVELS } from '../src/game/levels';
import { makeWorld as levelWorld, applySteps, simConfig, joinShare } from '../src/game/level';
import { makeWorld, office, house, draw } from './helpers';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));
const cfg = (carShare: number, carChoice = false) => ({ carShare, carChoice, weather: 'clear' as const, seed: 3, departSpread: 4 });

describe('drivers', () => {
  it('a fixed share drives, spread evenly over every home', () => {
    const w = makeWorld(grass(40, 20));
    office(w, 2, 2, 60);
    for (let i = 0; i < 12; i++) house(w, 10 + i * 2, 12, 5);
    const c = commuters(w, cfg(0.5));
    expect(c.length).toBe(60);
    expect(c.filter((x) => x.drives).length).toBe(30);
    const byHome = driverCounts(c);
    for (const b of w.buildings.filter((b) => b.residents)) {
      expect(byHome.get(b.id) ?? 0, `home ${b.id}`).toBeGreaterThanOrEqual(2);
      expect(byHome.get(b.id) ?? 0, `home ${b.id}`).toBeLessThanOrEqual(3);
    }
    expect(byHome.get(w.buildings[0].id)).toBe(30);
  });

  it('nobody drives when the share is zero, so no building needs a road', () => {
    const w = makeWorld(grass(30, 20));
    office(w, 2, 2, 20);
    house(w, 20, 12, 20);
    expect(roadJoins(w, new Plan(), driverCounts(commuters(w, cfg(0))))).toEqual([]);
  });

  it('pins only buildings that have drivers', () => {
    const w = makeWorld(grass(40, 20));
    const o = office(w, 2, 2, 6);
    const a = house(w, 20, 12, 5);
    const b = house(w, 30, 12, 1);
    const j = roadJoins(w, new Plan(), new Map([[o.id, 3], [a.id, 3]]));
    expect(j.map((x) => x.b.id).sort()).toEqual([o.id, a.id].sort());
    expect(j.some((x) => x.b === b)).toBe(false);
  });

  it('drivers drive even when walking would be quicker', () => {
    const w = makeWorld(grass(40, 20));
    office(w, 4, 4, 10);
    house(w, 7, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[5, 6.6], [5, 17.5], [7.5, 17.5], [7.5, 5.6]]);
    const s = new Sim(w, plan, cfg(1));
    const st = s.runToEnd();
    expect(st.byMode.car).toBe(10);
  });

  it('drivers with no road route home still get home another way', () => {
    const w = makeWorld(grass(40, 20));
    office(w, 4, 4, 10);
    house(w, 14, 4, 10);
    const s = new Sim(w, new Plan(), cfg(1));
    const st = s.runToEnd();
    expect(st.byMode.walk).toBe(10);
    expect(st.home).toBe(10);
  });

  it('with car choice on, drivers walk when it is quicker', () => {
    const w = makeWorld(grass(40, 20));
    office(w, 4, 4, 10);
    house(w, 7, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[5, 6.6], [5, 17.5], [7.5, 17.5], [7.5, 5.6]]);
    const st = new Sim(w, plan, cfg(1, true)).runToEnd();
    expect(st.byMode.walk).toBe(10);
  });

  it('a road at the door does not count until it reaches the other end of the drive', () => {
    const w = makeWorld(grass(40, 20));
    const o = office(w, 4, 4, 10);
    const h = house(w, 30, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[2, 6.8], [12, 6.8]]);
    draw(w, plan, 'road', [[24, 5.8], [36, 5.8]]);
    const cs = commuters(w, cfg(1));
    expect(roadJoins(w, plan, driverCounts(cs)).every((j) => j.at)).toBe(true);
    expect([...roadCut(w, plan, cs)].sort()).toEqual([o.id, h.id].sort());
    draw(w, plan, 'road', [[12, 6.8], [24, 5.8]]);
    expect(roadCut(w, plan, cs).size).toBe(0);
  });

  it('event crowds with cars drive home from the venue', () => {
    const w = makeWorld(grass(40, 20));
    office(w, 4, 4, 0);
    house(w, 30, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[2, 6.8], [30.5, 5.6]]);
    const st = new Sim(w, plan, { ...cfg(1), events: [{ at: 1, office: 0, workers: 10 }] }).runToEnd();
    expect(st.byMode.car).toBe(10);
  });

  it('every reference solution gives each building with drivers a road', () => {
    for (const def of LEVELS.filter((l) => joinShare(l) > 0)) {
      const world = levelWorld(def), plan = new Plan();
      if (def.prebuilt) applySteps(world, plan, def, def.prebuilt, true);
      applySteps(world, plan, def, def.solution);
      const cs = commuters(world, simConfig(def)), cut = roadCut(world, plan, cs);
      const miss = roadJoins(world, plan, driverCounts(cs)).filter((j) => !j.at || cut.has(j.b.id));
      expect(miss.map((j) => `${j.b.kind}@${j.b.x},${j.b.y}`), `level ${def.id}`).toEqual([]);
    }
  });
});
