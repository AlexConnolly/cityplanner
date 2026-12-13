import { it, expect } from 'vitest';
import { buildRegion } from '../src/game/career';
import { makeWorld, applySteps } from '../src/game/level';
import { LEVELS, CHAPTERS } from '../src/game/levels';
import { Plan } from '../src/sim/plan';

it('every chapter has an island region with a stop per level, a valid road and somewhere to commute', () => {
  for (const ch of CHAPTERS) {
    const r = buildRegion(ch.id);
    expect(r.nodes.map((n) => n.id)).toEqual(LEVELS.filter((l) => l.chapter === ch.id).map((l) => l.id));
    applySteps(makeWorld(r.def), new Plan(), r.def, r.def.solution);
    expect(r.def.buildings.some((b) => (b[0] === 'office' || b[0] === 'tower') && b[5])).toBe(true);
    expect(r.def.buildings.some((b) => b[0] !== 'office' && b[0] !== 'tower' && b[5])).toBe(true);
  }
});
