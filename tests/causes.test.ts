import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { makeWorld, office, house, draw, stop, line } from './helpers';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));
const cfg = (carShare: number) => ({ carShare, weather: 'clear' as const, seed: 3, departSpread: 2 });

describe('what went wrong', () => {
  it('names nothing when everyone is home on time', () => {
    const w = makeWorld(grass(30, 14));
    office(w, 2, 4, 10);
    house(w, 8, 4, 10);
    const s = new Sim(w, new Plan(), cfg(0));
    s.runToEnd();
    expect(s.onTime()).toBe(10);
    expect(s.lostReport()).toEqual([]);
  });

  it('blames the stop when one bus cannot clear the crowd', () => {
    const w = makeWorld(grass(60, 14));
    const o = office(w, 2, 4, 200);
    for (let i = 0; i < 10; i++) house(w, 50 + (i % 5) * 2, 4 + Math.floor(i / 5) * 3, 20);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 10], [58, 10]]);
    const a = stop(w, plan, 'bus', 4, 10), b = stop(w, plan, 'bus', 52, 10);
    line(plan, 'bus', [a.id, b.id], 1);
    const s = new Sim(w, plan, cfg(0));
    s.runToEnd();
    expect(s.onTime()).toBeLessThan(200);
    const top = s.lostReport()[0];
    expect(top.kind).toBe('stop');
    expect(top.late).toBeGreaterThan(20);
    expect(Math.hypot(top.at.x - a.x, top.at.y - a.y)).toBeLessThan(1);
    expect(o.id).toBeGreaterThanOrEqual(0);
  });

  it('says there is no way home when water cuts the homes off', () => {
    const rows = grass(40, 14).map((r) => r.slice(0, 15) + '~~~~~~~~~~' + r.slice(25));
    const w = makeWorld(rows);
    office(w, 2, 4, 20);
    for (let i = 0; i < 4; i++) house(w, 30 + i * 2, 4, 5);
    const s = new Sim(w, new Plan(), cfg(0));
    s.runToEnd();
    const r = s.lostReport();
    expect(r[0].kind).toBe('noway');
    expect(r[0].late).toBe(20);
  });
});
