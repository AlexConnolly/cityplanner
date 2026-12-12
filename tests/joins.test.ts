import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { roadJoins, commuters, driverCounts } from '../src/sim/sim';
import { LEVELS, levelById } from '../src/game/levels';
import { makeWorld as levelWorld, applySteps, joinShare, simConfig } from '../src/game/level';
import { makeWorld, office, house, draw } from './helpers';

const MAP = Array.from({ length: 20 }, () => '.'.repeat(30));

describe('road join points', () => {
  it('lists nothing when nobody drives', () => {
    const w = makeWorld(MAP);
    house(w, 4, 4, 10);
    expect(roadJoins(w, new Plan(), new Map())).toEqual([]);
  });

  it('lists every building with drivers as unjoined before any road exists', () => {
    const w = makeWorld(MAP);
    const h = house(w, 4, 4, 10);
    const o = office(w, 20, 4, 10);
    w.addBuilding({ kind: 'house', x: 10, y: 10, w: 1, d: 1, seed: 1, workers: 0, residents: 0, door: { x: 10.5, y: 11.2 } });
    const j = roadJoins(w, new Plan(), new Map([[h.id, 5], [o.id, 5]]));
    expect(j.length).toBe(2);
    expect(j.every((x) => x.at === null)).toBe(true);
  });

  it('joins a building once a ground road passes its door, with the join point on the road', () => {
    const w = makeWorld(MAP);
    const h = house(w, 4, 4, 10);
    const o = office(w, 20, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 6], [12, 6]]);
    const j = roadJoins(w, plan, new Map([[h.id, 10], [o.id, 10]]));
    const jh = j.find((x) => x.b === h)!, jo = j.find((x) => x.b === o)!;
    expect(jo.at).toBeNull();
    expect(jh.at).not.toBeNull();
    expect(jh.at!.y).toBeCloseTo(6, 1);
    expect(jh.at!.x).toBeGreaterThanOrEqual(3.5);
    expect(jh.at!.x).toBeLessThanOrEqual(5.5);
  });

  it('does not join a building to a raised road', () => {
    const w = makeWorld(MAP);
    const h = house(w, 14, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[2, 6], [28, 6]], true);
    const j = roadJoins(w, plan, new Map([[h.id, 10]]));
    expect(j[0].at).toBeNull();
  });

  it('shows no join points where the player cannot build roads', () => {
    const noRoad = LEVELS.filter((l) => l.carShare > 0 && !l.tools.includes('road'));
    expect(noRoad.map((l) => l.id)).toEqual(expect.arrayContaining([11]));
    for (const def of noRoad) expect(joinShare(def), `level ${def.id}`).toBe(0);
  });

  it('every level with drivers and a road tool starts with buildings to join', () => {
    for (const def of LEVELS.filter((l) => joinShare(l) > 0 && !l.prebuilt)) {
      const world = levelWorld(def);
      const drivers = driverCounts(commuters(world, simConfig(def)));
      if (!drivers.size) continue;
      const j = roadJoins(world, new Plan(), drivers);
      expect(j.some((x) => x.at === null), `level ${def.id}`).toBe(true);
    }
  });

  it('level 2 reference solution joins more buildings than an empty build', () => {
    const def = levelById(2)!;
    const world = levelWorld(def);
    const plan = new Plan();
    const drivers = driverCounts(commuters(world, simConfig(def)));
    const before = roadJoins(world, plan, drivers).filter((x) => x.at).length;
    applySteps(world, plan, def, def.solution);
    const after = roadJoins(world, plan, drivers).filter((x) => x.at).length;
    expect(after).toBeGreaterThan(before);
  });
});
