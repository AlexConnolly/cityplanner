import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim, commuters, SHOW_TIME } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { makeWorld, office, house, draw } from './helpers';
import { LEVELS } from '../src/game/levels';
import { makeWorld as levelWorld, applySteps, simConfig, evaluate } from '../src/game/level';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));
const cfg = { carShare: 1, weather: 'clear' as const, seed: 3, departSpread: 10 };

function arena(w: World, x: number, y: number) {
  return w.addBuilding({ kind: 'arena', x, y, w: 4, d: 3, seed: 1, workers: 0, residents: 0, door: { x: x + 2, y: y + 3.2 } });
}

describe('fans', () => {
  it('set out from homes to the arena, due at the show', () => {
    const w = makeWorld(grass(30, 10));
    office(w, 1, 1, 20);
    const a = arena(w, 1, 5);
    for (let i = 0; i < 4; i++) house(w, 20 + i * 2, 4, 10);
    const cs = commuters(w, { ...cfg, fans: 12 });
    const fans = cs.filter((c) => c.fan);
    expect(fans).toHaveLength(12);
    expect(fans.every((c) => c.home === a && c.office.kind === 'house')).toBe(true);
    expect(cs.filter((c) => !c.fan).every((c) => c.home.kind === 'house')).toBe(true);
  });

  it('count as on time only by the show, and arrive by road', () => {
    const run = (len: number) => {
      const w = makeWorld(grass(len + 6, 10));
      arena(w, 1, 1);
      for (let i = 0; i < 4; i++) house(w, len + i, 3, 10);
      const p = new Plan();
      draw(w, p, 'road', [[1, 4.6], [len + 5.5, 4.6]]);
      const s = new Sim(w, p, { ...cfg, fans: 20 });
      s.runToEnd();
      return s;
    };
    const near = run(20);
    expect(near.people.every((q) => q.state === 'home' && q.arrived <= SHOW_TIME)).toBe(true);
    expect(near.onTime()).toBe(20);
    const far = run(150);
    const late = far.people.filter((q) => q.state === 'home' && q.arrived > SHOW_TIME);
    expect(late.length).toBeGreaterThan(0);
    expect(far.onTime()).toBe(20 - late.length - far.people.filter((q) => q.state !== 'home').length);
  });

  it('a home on two roads takes cars from either, even the farther one', () => {
    const w = makeWorld(grass(30, 12));
    office(w, 1, 4.6, 10);
    house(w, 20, 5, 10);
    const p = new Plan();
    draw(w, p, 'road', [[3.4, 7.25], [29.5, 7.25]]); // 1.25 from the house, joined to the office
    draw(w, p, 'road', [[18, 4.4], [24, 4.4]]); // 0.6 from the house, joined to nothing
    const s = new Sim(w, p, { ...cfg });
    s.runToEnd();
    expect(s.people.every((q) => q.mode === 'car' && q.state === 'home')).toBe(true);
  });

  it('results count workers and fans apart, and say which late people were fans', () => {
    const def = LEVELS.find((d) => d.fans)!;
    const run = (steps: typeof def.solution) => {
      const w = levelWorld(def), p = new Plan();
      applySteps(w, p, def, steps);
      const s = new Sim(w, p, simConfig(def));
      s.runToEnd();
      return evaluate(def, w, p, s);
    };
    const ok = run(def.solution);
    expect(ok.fans).toEqual({ onTime: def.fans, total: def.fans });
    expect(ok.total).toBe(ok.onTime);
    expect(ok.total + def.fans!).toBe(ok.byMode.car + ok.byMode.walk + ok.byMode.transit);
    const bad = run(def.traps![0]);
    expect(bad.success).toBe(false);
    expect(bad.causes.every((c) => c.fans >= 0 && c.fans <= c.late)).toBe(true);
  });

  it('a later show gives fans until then, and fans stay fans', () => {
    const w = makeWorld(grass(156, 10));
    arena(w, 1, 1);
    for (let i = 0; i < 4; i++) house(w, 150 + i, 3, 10);
    const p = new Plan();
    draw(w, p, 'road', [[1, 4.6], [155.5, 4.6]]);
    const s = new Sim(w, p, { ...cfg, fans: 20, showTime: 90 });
    s.runToEnd();
    expect(s.people.every((q) => q.fan && q.due === 90)).toBe(true);
    expect(s.people.some((q) => q.arrived > SHOW_TIME)).toBe(true);
    expect(s.onTime()).toBe(s.people.filter((q) => q.state === 'home' && q.arrived <= 90).length);
  });
});
