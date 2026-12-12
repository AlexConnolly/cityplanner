import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { makeWorld, draw, stop, line } from './helpers';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));
const cfg = { carShare: 0, weather: 'clear' as const, seed: 3, departSpread: 10 };

function build(kinds: ('rail' | 'intercity')[]) {
  const w = makeWorld(grass(40, 10)), plan = new Plan();
  draw(w, plan, kinds[0], [[2, 5], [20, 5]]);
  draw(w, plan, kinds[1], [[20, 5], [38, 5]]);
  const a = stop(w, plan, 'station', 5, 5), b = stop(w, plan, 'station', 18, 5), c = stop(w, plan, 'station', 35, 5);
  const l = line(plan, 'train', [a.id, b.id, c.id], 1);
  return { run: new Sim(w, plan, cfg).runs.find((r) => r.line.id === l.id)!, l };
}

describe('intercity track', () => {
  it('a line wholly on intercity track runs intercity trains', () => {
    const { run, l } = build(['intercity', 'intercity']);
    expect(l.mode).toBe('intercity');
    expect(run.note).toBe('');
  });

  it('one stretch of normal rail makes the whole line normal, and says where', () => {
    const fast = build(['intercity', 'intercity']).run, slow = build(['intercity', 'rail']);
    expect(slow.l.mode).toBe('train');
    expect(slow.run.note).toMatch(/Normal rail between .* and .*: runs as a normal train/);
    expect(slow.run.cycle).toBeGreaterThan(fast.cycle);
  });

  it('plain rail stays a train line with no note', () => {
    const { run, l } = build(['rail', 'rail']);
    expect(l.mode).toBe('train');
    expect(run.note).toBe('');
  });
});
