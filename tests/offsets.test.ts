import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { canPlaceStop } from '../src/sim/build';
import { LEVELS } from '../src/game/levels';
import { makeWorld, applySteps, simConfig, evaluate, rulesOf, SolStep } from '../src/game/level';

const L54 = LEVELS.find((l) => l.id === 54)!;
function run(steps: SolStep[]) {
  const w = makeWorld(L54), plan = new Plan();
  applySteps(w, plan, L54, L54.prebuilt!, true);
  applySteps(w, plan, L54, steps);
  const s = new Sim(w, plan, simConfig(L54)); s.runToEnd();
  return evaluate(L54, w, plan, s);
}

describe('offsets', () => {
  it('a solar farm cancels CO₂ against the cap without changing what is made', () => {
    const without = run(L54.traps![1]), with_ = run(L54.solution);
    expect(with_.offset).toBe(600);
    expect(with_.co2).toBeCloseTo(without.co2, 0);
    expect(without.success).toBe(false);
    expect(with_.success).toBe(true);
  });

  it('wind turbines stand only on windy ground', () => {
    const w = makeWorld(L54), plan = new Plan(), rules = rulesOf(L54);
    expect(canPlaceStop(w, plan, rules, 'wind', 5, 5).at).toBeUndefined();
    expect(canPlaceStop(w, plan, rules, 'wind', 14.5, 8.5).ok).toBe(true);
  });
});
