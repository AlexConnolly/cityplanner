import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { makeWorld, office, house, draw, stop, line } from './helpers';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));

describe('boarding', () => {
  // two lines serve the same two stops: riders should take whichever bus comes first
  function run(lines: [number, number][]) {
    const w = makeWorld(grass(60, 14));
    office(w, 2, 4, 200);
    for (let i = 0; i < 10; i++) house(w, 50 + (i % 5) * 2, 4 + Math.floor(i / 5) * 3, 20);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 10], [58, 10]]);
    const a = stop(w, plan, 'bus', 4, 10), b = stop(w, plan, 'bus', 52, 10);
    for (const [n] of lines) line(plan, 'bus', [a.id, b.id], n);
    const s = new Sim(w, plan, { carShare: 0, weather: 'clear', seed: 3, departSpread: 10 });
    s.runToEnd();
    const home = s.people.filter((p) => p.state === 'home');
    return { home: home.length, avg: home.reduce((t, p) => t + p.arrived, 0) / home.length };
  }

  it('riders take the first bus to their stop, whatever line they planned', () => {
    const twoLines = run([[2, 0], [2, 0]]);
    const oneLine = run([[4, 0]]);
    expect(twoLines.home).toBeGreaterThanOrEqual(oneLine.home - 2);
    expect(twoLines.avg).toBeLessThanOrEqual(oneLine.avg + 2);
  });
});
