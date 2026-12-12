import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim, weatherAt } from '../src/sim/sim';
import { LEVELS, levelById } from '../src/game/levels';
import { makeWorld, applySteps, simConfig } from '../src/game/level';

describe('weather timeline', () => {
  const fc: [number, 'clear' | 'rain'][] = [[0, 'clear'], [30, 'rain']];

  it('reads the weather at a time', () => {
    expect(weatherAt(fc, -5)).toBe('clear');
    expect(weatherAt(fc, 29.9)).toBe('clear');
    expect(weatherAt(fc, 30)).toBe('rain');
    expect(weatherAt(fc, 90)).toBe('rain');
  });

  it('Storm Coast starts dry and turns wet mid-run: walkers and cars slow down', () => {
    const def = levelById(37)!;
    expect(def.forecast?.length).toBeGreaterThan(1);
    const w = makeWorld(def);
    const plan = new Plan();
    applySteps(w, plan, def, def.solution);
    const s = new Sim(w, plan, simConfig(def));
    expect(s.weather).toBe('clear');
    expect(s.walkF).toBe(1);
    const change = def.forecast![1][0];
    while (s.t < change - 0.5) s.step();
    expect(s.weather).toBe('clear');
    while (s.t < change + 0.5) s.step();
    expect(s.weather).toBe('rain');
    expect(s.walkF).toBeLessThan(1);
    for (const v of s.cars) if (v.type === 'car') expect(v.vmax).toBeCloseTo(3.6 * s.carF);
  });
});
