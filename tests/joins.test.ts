import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { roadJoins, farFromWork } from '../src/sim/sim';
import { LEVELS } from '../src/game/levels';
import { makeWorld as levelWorld, applySteps, joinShare } from '../src/game/level';
import { makeWorld, office, house, draw } from './helpers';

const MAP = Array.from({ length: 20 }, () => '.'.repeat(30));

describe('road join points', () => {
  it('lists nothing when nobody owns a car', () => {
    const w = makeWorld(MAP);
    house(w, 4, 4, 10);
    expect(roadJoins(w, new Plan(), 0)).toEqual([]);
  });

  it('lists every home and office as unjoined before any road exists', () => {
    const w = makeWorld(MAP);
    house(w, 4, 4, 10);
    office(w, 20, 4, 10);
    w.addBuilding({ kind: 'house', x: 10, y: 10, w: 1, d: 1, seed: 1, workers: 0, residents: 0, door: { x: 10.5, y: 11.2 } });
    const j = roadJoins(w, new Plan(), 0.5);
    expect(j.length).toBe(2);
    expect(j.every((x) => x.at === null)).toBe(true);
  });

  it('joins a building once a ground road passes its door, with the join point on the road', () => {
    const w = makeWorld(MAP);
    const h = house(w, 4, 4, 10);
    const o = office(w, 20, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 6], [12, 6]]);
    const j = roadJoins(w, plan, 1);
    const jh = j.find((x) => x.b === h)!, jo = j.find((x) => x.b === o)!;
    expect(jo.at).toBeNull();
    expect(jh.at).not.toBeNull();
    expect(jh.at!.y).toBeCloseTo(6, 1);
    expect(jh.at!.x).toBeGreaterThanOrEqual(3.5);
    expect(jh.at!.x).toBeLessThanOrEqual(5.5);
  });

  it('does not join a building to a raised road', () => {
    const w = makeWorld(MAP);
    house(w, 14, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[2, 6], [28, 6]], true);
    const j = roadJoins(w, plan, 1).filter((x) => x.b.x === 14);
    expect(j[0].at).toBeNull();
  });

  it('shows no join points where the player cannot build roads', () => {
    const noRoad = LEVELS.filter((l) => l.carShare > 0 && !l.tools.includes('road'));
    expect(noRoad.map((l) => l.id)).toEqual(expect.arrayContaining([21, 43]));
    for (const def of noRoad) expect(joinShare(def), `level ${def.id}`).toBe(0);
  });

  it('every car level with a road tool starts with buildings to join', () => {
    for (const def of LEVELS.filter((l) => joinShare(l) > 0 && !l.prebuilt)) {
      const world = levelWorld(def);
      const j = roadJoins(world, new Plan(), joinShare(def), farFromWork(world));
      expect(j.some((x) => x.at === null), `level ${def.id}`).toBe(true);
    }
  });

  it('does not ask for a road to homes a short walk from work (level 9 west street)', () => {
    const def = LEVELS[8];
    const world = levelWorld(def);
    const pinned = roadJoins(world, new Plan(), joinShare(def), farFromWork(world)).map((j) => j.b);
    expect(pinned.some((b) => b.residents && b.x < 10)).toBe(false);
    expect(pinned.some((b) => b.residents && b.x > 20)).toBe(true);
    expect(pinned.some((b) => b.workers)).toBe(true);
  });

  it('level 2 reference solution joins more buildings than an empty build', () => {
    const def = LEVELS[1];
    const world = levelWorld(def);
    const plan = new Plan();
    const before = roadJoins(world, plan, def.carShare).filter((x) => x.at).length;
    applySteps(world, plan, def, def.solution);
    const after = roadJoins(world, plan, def.carShare).filter((x) => x.at).length;
    expect(after).toBeGreaterThan(before);
  });
});
