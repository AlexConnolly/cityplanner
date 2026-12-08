import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { planLine, extendStroke, buildablePrefix } from '../src/sim/build';
import { Pt } from '../src/sim/types';
import { makeWorld, office, RULES } from './helpers';

const MAP = Array.from({ length: 20 }, () => '.'.repeat(40));
const drag = (pts: [number, number][], step = 0.1) => {
  const out: Pt[] = [{ x: pts[0][0], y: pts[0][1] }];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / step);
    for (let k = 1; k <= n; k++) extendStroke(out, { x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
  }
  return out;
};
const maxTurn = (pts: Pt[]) => {
  let m = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x), b = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    m = Math.max(m, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
  }
  return m;
};

describe('drawing strokes', () => {
  it('going back along the stroke shortens it to the pointer', () => {
    const s = drag([[2, 5], [12, 5], [7, 5]]);
    const end = s[s.length - 1];
    expect(end.x).toBeGreaterThan(6.5);
    expect(end.x).toBeLessThan(7.5);
    expect(Math.max(...s.map((p) => p.x))).toBeLessThan(7.5);
  });

  it('a stroke that curves away and back is kept', () => {
    const s = drag([[2, 5], [12, 5], [12, 9], [4, 9]]);
    expect(s[s.length - 1].x).toBeCloseTo(4, 0);
    expect(Math.max(...s.map((p) => p.x))).toBeGreaterThan(11.5);
  });

  it('rounds the corners of a hand-drawn stroke', () => {
    const w = makeWorld(MAP);
    const raw = drag([[2, 4], [13.6, 4.1], [14.3, 4.5], [14.1, 5], [14, 16]]);
    const sharp = planLine(w, new Plan(), RULES, 'road', false, raw);
    const round = planLine(w, new Plan(), RULES, 'road', false, raw, true);
    expect(round.valid).toBe(true);
    expect(maxTurn(round.pts)).toBeLessThan(maxTurn(sharp.pts) * 0.6);
  });

  it('builds the good part of a stroke that runs into a building', () => {
    const w = makeWorld(MAP);
    office(w, 20, 4, 10);
    const plan = new Plan();
    const raw = drag([[2, 5], [30, 5]]);
    expect(planLine(w, plan, RULES, 'road', false, raw).valid).toBe(false);
    const bp = buildablePrefix(raw, (r) => planLine(w, plan, RULES, 'road', false, r), () => true)!;
    expect(bp.valid).toBe(true);
    expect(bp.pts[0].x).toBeCloseTo(2, 1);
    const endX = bp.pts[bp.pts.length - 1].x;
    expect(endX).toBeLessThan(20);
    expect(endX).toBeGreaterThan(17);
  });

  it('cuts the stroke back until extra limits pass', () => {
    const w = makeWorld(MAP);
    const plan = new Plan();
    const raw = drag([[2, 5], [30, 5]]);
    const bp = buildablePrefix(raw, (r) => planLine(w, plan, RULES, 'road', false, r), (b) => b.len <= 10)!;
    expect(bp.len).toBeLessThanOrEqual(10);
    expect(bp.len).toBeGreaterThan(8.5);
  });

  it('builds nothing when the problem is at the start', () => {
    const w = makeWorld(MAP);
    office(w, 2, 4, 10);
    const raw = drag([[3, 5], [20, 5]]);
    expect(buildablePrefix(raw, (r) => planLine(w, new Plan(), RULES, 'road', false, r), () => true)).toBeNull();
  });
});
