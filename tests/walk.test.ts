import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { WalkGrid } from '../src/sim/walk';
import { T, HW, Pt } from '../src/sim/types';
import { makeWorld, draw } from './helpers';

const MAP = Array.from({ length: 24 }, (_, y) => (y >= 6 && y < 18 ? '..' + '~'.repeat(26) + '..' : '.'.repeat(30)));

function samples(path: Pt[], step = 0.05) {
  const out: Pt[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

describe('walking', () => {
  it('keeps walkers on the deck of a curved bridge', () => {
    const w = makeWorld(MAP);
    const plan = new Plan();
    const bp = draw(w, plan, 'road', [[15, 2], [15, 5], [9, 9], [8, 12], [21, 15], [15, 19], [15, 22]]);
    const deck = bp.pts;
    const g = new WalkGrid(w, plan);
    const to = { x: 15, y: 22 };
    const path = g.path(g.field('t', to), { x: 15, y: 2 }, to)!;
    expect(path).not.toBeNull();
    let worst = 0;
    for (const p of samples(path)) {
      if (w.tile(p.x, p.y) !== T.Water) continue;
      worst = Math.max(worst, Math.min(...deck.map((q) => Math.hypot(q.x - p.x, q.y - p.y))));
    }
    expect(worst).toBeLessThanOrEqual(HW.road);
  });
});
