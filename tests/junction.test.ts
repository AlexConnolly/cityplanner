import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim, movesConflict } from '../src/sim/sim';
import { makeWorld, office, house, draw } from './helpers';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));
const cfg = { carShare: 1, weather: 'clear' as const, seed: 3, departSpread: 10 };
const E = 0, S = Math.PI / 2, W = Math.PI, N = -Math.PI / 2;

function lastHome(s: Sim) {
  s.runToEnd();
  return Math.max(...s.people.map((p) => (p.state === 'home' ? p.arrived : 999)));
}

describe('junctions', () => {
  it('only paths that cross or merge conflict', () => {
    // arms are the outward directions of the roads; cars drive on the right
    expect(movesConflict(W, E, E, W)).toBe(false); // opposite straights
    expect(movesConflict(W, E, W, S)).toBe(false); // same approach: follow, no conflict
    expect(movesConflict(W, E, N, S)).toBe(true); // crossing straights
    expect(movesConflict(W, E, E, S)).toBe(true); // turn across the oncoming flow
    expect(movesConflict(W, E, E, N)).toBe(false); // turn away from it
    expect(movesConflict(W, E, S, E)).toBe(true); // merge into the same exit
  });

  // a plus: one office west sends people east, one north sends them south; mixed homes mean some turn
  function plus() {
    const w = makeWorld(grass(44, 30));
    office(w, 1, 14, 110);
    office(w, 20, 0, 110);
    for (let i = 0; i < 4; i++) house(w, 36 + i * 2, 13.8, 30), house(w, 36 + i * 2, 16.6, 30);
    for (let i = 0; i < 4; i++) house(w, 19.4, 21 + i * 2, 25), house(w, 22.2, 21 + i * 2, 25);
    return w;
  }
  const H: [number, number][] = [[3.4, 15.6], [43.5, 15.6]], V: [number, number][] = [[21.6, 2.6], [21.6, 29.5]];
  it('crossing flows queue at a ground junction; a flyover for the through traffic clears it', () => {
    const w1 = plus(), p1 = new Plan();
    draw(w1, p1, 'road', H);
    draw(w1, p1, 'road', V);
    const ground = lastHome(new Sim(w1, p1, cfg));
    const w2 = plus(), p2 = new Plan();
    draw(w2, p2, 'road', H);
    draw(w2, p2, 'road', V);
    draw(w2, p2, 'road', [[11, 15.6], [15, 13.6], [28, 13.6], [32, 15.6]], true);
    const fly = lastHome(new Sim(w2, p2, cfg));
    expect(ground).toBeGreaterThan(fly + 4);
  });

  it('a quiet side road does not slow the main road', () => {
    const build = (spur: boolean) => {
      const w = makeWorld(grass(50, 14));
      office(w, 1, 4, 120);
      for (let i = 0; i < 8; i++) house(w, 40 + i, 4, 15);
      const p = new Plan();
      draw(w, p, 'road', [[3.4, 5.6], [49.5, 5.6]]);
      if (spur) draw(w, p, 'road', [[24, 5.6], [24, 12]]);
      return lastHome(new Sim(w, p, cfg));
    };
    expect(build(true)).toBeLessThan(build(false) + 1.5);
  });
});
