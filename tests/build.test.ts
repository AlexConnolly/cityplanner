import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world';
import { Plan } from '../src/sim/plan';
import { parseMap } from '../src/sim/mapparse';
import { planLine, commitLine, eraseAt, BuildRules, clearedTrees } from '../src/sim/build';
import { LineKind, RAISED_H } from '../src/sim/types';
import { planFromJSON } from '../src/game/level';

function setup(rows?: string[]) {
  const m = parseMap(rows ?? Array.from({ length: 20 }, () => '.'.repeat(30)));
  const w = new World(m.W, m.H, m.tiles, 1);
  return { w, plan: new Plan(), rules: { zones: [] } as BuildRules };
}
function draw(s: ReturnType<typeof setup>, kind: LineKind, pts: [number, number][], raised = false) {
  const bp = planLine(s.w, s.plan, s.rules, kind, raised, pts.map(([x, y]) => ({ x, y })));
  if (bp.valid) commitLine(s.plan, bp);
  return bp;
}

describe('build', () => {
  it('saved designs keep prebuilt lines locked', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [12, 5]]);
    for (const e of s.plan.net.edges.values()) e.locked = true;
    draw(s, 'road', [[7, 8], [14, 8]]);
    const back = planFromJSON(JSON.parse(JSON.stringify(s.plan.toJSON())));
    expect([...back.net.edges.values()].map((e) => !!e.locked).sort()).toEqual([false, true]);
  });
  it('nature zones refuse ground lines but allow raised ones', () => {
    const s = setup();
    s.rules.zones = [{ rule: 'nature', x0: 8, y0: 0, x1: 12, y1: 20 }];
    expect(draw(s, 'road', [[2, 5], [18, 5]]).valid).toBe(false);
    expect(draw(s, 'road', [[2, 5], [18, 5]], true).valid).toBe(true);
  });
  it('a road drawn just past the ends of other roads joins them as junctions', () => {
    const s = setup();
    for (const y of [4, 9, 14]) draw(s, 'road', [[2, y], [20, y]]);
    const bp = draw(s, 'road', [[20.06, 2], [20.06, 17]]);
    expect(bp.reasons).toEqual([]);
    expect(bp.valid).toBe(true);
    const joined = [...s.plan.net.nodes.values()].filter((n) => Math.abs(n.x - 20) < 0.2 && s.plan.net.degree(n.id, ['road']) === 3);
    expect(joined.length).toBe(3);
  });
  it('a road that stops short of another line far away is still refused when it runs alongside', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [20, 5]]);
    expect(draw(s, 'road', [[2, 5.5], [20, 5.5]]).valid).toBe(false);
  });
  it('an airport clears the trees and props on its footprint', () => {
    const s = setup();
    s.w.trees = [{ x: 10.9, y: 5.7, kind: 'rock' }, { x: 12, y: 5, kind: 'oak' }] as typeof s.w.trees;
    expect([...clearedTrees(s.w, [], [{ x: 10, y: 5 }])]).toEqual([0]);
  });
  it('draws a straight road', () => {
    const s = setup();
    const bp = draw(s, 'road', [[2, 5], [12, 5]]);
    expect(bp.valid).toBe(true);
    expect(s.plan.net.edges.size).toBe(1);
    expect(bp.cost).toBeCloseTo(8000, -2);
  });
  it('creates a junction where two ground roads cross', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [12, 5]]);
    const bp = draw(s, 'road', [[7, 1], [7, 10]]);
    expect(bp.valid).toBe(true);
    expect(s.plan.net.edges.size).toBe(4);
    const deg = [...s.plan.net.nodes.keys()].map((id) => s.plan.net.degree(id));
    expect(deg).toContain(4);
  });
  it('raised road flies over a ground road without a junction', () => {
    const s = setup();
    draw(s, 'road', [[2, 8], [20, 8]]);
    const bp = draw(s, 'road', [[11, 1], [11, 16]], true);
    expect(bp.valid).toBe(true);
    expect(bp.crossings[0].type).toBe('flyover');
    expect(s.plan.net.edges.size).toBe(2);
    expect(Math.max(...bp.pts.map((p) => p.h))).toBeGreaterThan(0.7);
  });
  it('rejects rail crossing a road at grade', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [12, 5]]);
    const bp = draw(s, 'rail', [[7, 1], [7, 10]]);
    expect(bp.valid).toBe(false);
  });
  it('bridges water automatically and charges more', () => {
    const rows = Array.from({ length: 20 }, () => '..........~~~~~...............');
    const s = setup(rows);
    const bp = draw(s, 'road', [[3, 5], [22, 5]]);
    expect(bp.valid).toBe(true);
    expect(Math.max(...bp.pts.map((p) => p.h))).toBeGreaterThan(0.2);
    expect(bp.cost).toBeGreaterThan(19 * 800);
  });
  it('mountains block ground and raised lines of every kind', () => {
    const rows = Array.from({ length: 20 }, () => '..........^^^^^...............');
    const s = setup(rows);
    for (const k of ['road', 'highway', 'rail', 'path'] as LineKind[]) {
      expect(draw(s, k, [[3, 5], [22, 5]]).valid, k).toBe(false);
      if (k !== 'path') expect(draw(s, k, [[3, 5], [22, 5]], true).valid, `raised ${k}`).toBe(false);
    }
    expect(draw(s, 'road', [[3, 5], [22, 5]]).reasons).toContain('Mountains block the way');
  });
  it('snaps a new road onto an existing road making a T junction', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [12, 5]]);
    const bp = draw(s, 'road', [[7, 12], [7.2, 5.3]]);
    expect(bp.valid).toBe(true);
    expect(s.plan.net.edges.size).toBe(3);
  });
  it('erases the middle of a road and refunds it', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [20, 5]]);
    const refund = eraseAt(s.w, s.plan, 11, 5, 0.6);
    expect(refund).toBeGreaterThan(800);
    expect(s.plan.net.edges.size).toBe(2);
  });
  it('top-only erase takes the highest layer first, then the one under it', () => {
    const s = setup();
    draw(s, 'road', [[2, 8], [20, 8]]);
    expect(draw(s, 'rail', [[11, 2], [11, 16]], true).valid).toBe(true);
    const kinds = () => [...s.plan.net.edges.values()].map((e) => e.kind).sort();
    eraseAt(s.w, s.plan, 11, 8, 0.45, true);
    expect(kinds()).toContain('road');
    expect(kinds().filter((k) => k === 'rail').length).toBe(2);
    expect(kinds().filter((k) => k === 'road').length).toBe(1);
    eraseAt(s.w, s.plan, 11, 8, 0.45, true);
    expect(kinds().filter((k) => k === 'road').length).toBe(2);
  });
  it('top-only erase at a level crossing takes the kind built last', () => {
    const s = setup();
    draw(s, 'road', [[2, 8], [20, 8]]);
    draw(s, 'path', [[11, 2], [11, 16]]);
    const len = (k: string) => [...s.plan.net.edges.values()].filter((e) => e.kind === k).reduce((n, e) => n + e.len, 0);
    const road = len('road'), path = len('path');
    eraseAt(s.w, s.plan, 11, 8, 0.45, true);
    expect(len('road')).toBeCloseTo(road, 1);
    expect(len('path')).toBeLessThan(path - 0.5);
  });
  it('erasing everything leaves an empty network', () => {
    const s = setup();
    draw(s, 'road', [[2, 5], [6, 5]]);
    eraseAt(s.w, s.plan, 4, 5, 3);
    expect(s.plan.net.edges.size).toBe(0);
    expect(s.plan.net.nodes.size).toBe(0);
  });
  it('rejects roads through buildings', () => {
    const s = setup();
    s.w.addBuilding({ kind: 'house', x: 6, y: 4, w: 1, d: 1, seed: 1, workers: 0, residents: 2, door: { x: 6.5, y: 5 } });
    expect(draw(s, 'road', [[2, 4.5], [12, 4.5]]).valid).toBe(false);
  });
  it('a raised line drawn click by click stays raised between clicks', () => {
    const s = setup();
    const seg = (a: [number, number], b: [number, number], hold: boolean) => {
      const bp = planLine(s.w, s.plan, s.rules, 'road', true, [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], false, hold);
      expect(bp.valid).toBe(true);
      commitLine(s.plan, bp);
      return bp;
    };
    const first = seg([2, 10], [12, 10], true);
    expect(first.pts[first.pts.length - 1].h).toBeCloseTo(RAISED_H);
    const second = seg([12, 10], [22, 10], true);
    expect(Math.min(...second.pts.map((p) => p.h))).toBeCloseTo(RAISED_H);
    const last = planLine(s.w, s.plan, s.rules, 'road', true, [{ x: 22, y: 10 }, { x: 28, y: 10 }]);
    expect(last.pts[last.pts.length - 1].h).toBeCloseTo(0);
  });
});
