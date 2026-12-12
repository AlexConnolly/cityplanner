import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { LEVELS } from '../src/game/levels';
import { makeWorld, applySteps, simConfig, SolStep } from '../src/game/level';
import { nearGlows, homeMoods, moodOf } from '../src/game/analysis';

const L45 = LEVELS.find((l) => l.id === 45)!;
function run(steps: SolStep[]) {
  const w = makeWorld(L45), plan = new Plan();
  applySteps(w, plan, L45, L45.prebuilt!, true);
  applySteps(w, plan, L45, steps);
  const s = new Sim(w, plan, simConfig(L45)); s.runToEnd();
  return s;
}

describe('who could be won over', () => {
  it('names the long walk home when one home station is far from most homes', () => {
    const s = run([
      { draw: 'rail', pts: [[4, 11.6], [46, 11.6]] },
      { stop: 'station', at: [7.3, 11.6] },
      { stop: 'station', at: [40, 11.6] },
      { line: 'train', stops: [[7.3, 11.6], [40, 11.6]], vehicles: 2 },
    ]);
    const ps = [...homeMoods(s).values()].flat();
    expect(ps.length).toBe(s.people.length);
    const near = ps.filter((p) => moodOf(p) === 'near');
    expect(near.length).toBeGreaterThan(20);
    for (const p of ps.filter((q) => q.seen?.transitParts)) {
      const t = p.seen!.transitParts!;
      expect(t.toStop + t.wait + t.ride + t.home).toBeCloseTo(p.seen!.transit!, 3);
    }
    const glows = nearGlows(s);
    expect(glows.every((g) => g.kind === 'home')).toBe(true);
    expect(glows.reduce((a, g) => a + g.n, 0)).toBe(near.length);
  });

  it('marks every car owner as having no other way when nothing is built', () => {
    const ps = [...homeMoods(run([])).values()].flat();
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => moodOf(p) === 'none')).toBe(true);
  });

  it('is empty on levels where drivers never compare', () => {
    const d = LEVELS.find((l) => l.id === 1)!, w = makeWorld(d), plan = new Plan();
    applySteps(w, plan, d, d.solution);
    const s = new Sim(w, plan, simConfig(d)); s.runToEnd();
    expect(homeMoods(s).size).toBe(0);
  });
});
