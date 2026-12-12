import { describe, it, expect } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { turnOf } from '../src/sim/heat';
import { LEVELS, levelById } from '../src/game/levels';
import { makeWorld, applySteps, simConfig, SolStep } from '../src/game/level';

function run(id: number, steps: SolStep[]) {
  const def = levelById(id)!;
  const w = makeWorld(def);
  const plan = new Plan();
  if (def.prebuilt) applySteps(w, plan, def, def.prebuilt, true);
  applySteps(w, plan, def, steps);
  const s = new Sim(w, plan, simConfig(def));
  s.runToEnd();
  return s;
}

const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);

describe('heat log', () => {
  it('tells left, right and straight apart (y points down the map)', () => {
    // arrive heading east: the entry arm points west (π); leave north (-π/2) is a left turn
    expect(turnOf(Math.PI, -Math.PI / 2)).toBe(-1);
    expect(turnOf(Math.PI, Math.PI / 2)).toBe(1);
    expect(turnOf(Math.PI, 0)).toBe(0);
  });

  it('puts every kg of CO₂ on a road and finds the lost minutes', () => {
    const s = run(41, levelById(41)!.solution);
    let co2 = 0, lost = 0;
    for (const h of s.heat.edges.values()) { co2 += sum(h.co2Car) + sum(h.co2Bus); lost += sum(h.lost); }
    expect(co2).toBeCloseTo(s.co2, 0);
    expect(lost).toBeGreaterThan(0);
    const anyBus = [...s.heat.edges.values()].some((h) => sum(h.co2Bus) > 0);
    expect(anyBus).toBe(true);
  });

  it('records junction waits with turns, and the worst queue', () => {
    const def = levelById(41)!;
    const s = run(41, def.solution);
    const nodes = [...s.heat.nodes.values()].filter((n) => n.n > 0);
    expect(nodes.length).toBeGreaterThan(0);
    const top = nodes.sort((a, b) => b.wait - a.wait)[0];
    expect(top.left + top.right + top.straight).toBe(top.n);
    expect(top.peak).toBeGreaterThan(0);
  });

  it('records car park queues, stop waits, walkers and riders per hop', () => {
    const s = run(19, levelById(19)!.traps![0]);
    expect([...s.heat.exits.values()].some((e) => e.peak > 0 && e.queue === 0)).toBe(true);
    const t = run(44, levelById(44)!.solution);
    const st = [...t.heat.stops.values()];
    expect(st.reduce((a, x) => a + x.riders, 0)).toBe(t.people.filter((p) => p.mode === 'transit').reduce((a, p) => a + p.legs.filter((l) => l.k === 'ride').length, 0));
    expect(st.some((x) => x.peak > 0)).toBe(true);
    expect(t.heat.walk.size).toBeGreaterThan(0);
    expect([...t.heat.hops.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it('keeps the times each person compared when they chose how to travel', () => {
    const s = run(44, levelById(44)!.solution);
    const walkers = s.people.filter((p) => !p.drives && !p.fan);
    expect(walkers.every((p) => p.seen && p.seen.walk !== undefined)).toBe(true);
    expect(walkers.some((p) => p.seen!.transit !== undefined)).toBe(true);
    const drivers = s.people.filter((p) => p.drives && !p.fan);
    expect(drivers.every((p) => p.seen && p.seen.car !== undefined)).toBe(true);
  });
});

describe('heat facts', () => {
  it('lists at most three facts per layer, worst first, with numbers and no advice', async () => {
    const { heatFacts } = await import('../src/game/analysis');
    for (const [id, steps] of [[41, levelById(41)!.solution], [44, levelById(44)!.traps![1]], [19, levelById(19)!.traps![0]]] as const) {
      const s = run(id, steps as SolStep[]);
      for (const layer of ['traffic', 'choices', 'carbon'] as const) {
        const f = heatFacts(s, layer);
        expect(f.length).toBeGreaterThan(0);
        expect(f.length).toBeLessThanOrEqual(3);
        for (let i = 1; i < f.length; i++) expect(f[i - 1].score).toBeGreaterThanOrEqual(f[i].score);
        for (const x of f) {
          expect(x.title + x.line).toMatch(/\d/);
          expect(x.line).not.toMatch(/\b(try|build|add|use|should|skip)\b/i);
          expect(Number.isFinite(x.at.x) && Number.isFinite(x.at.y)).toBe(true);
        }
      }
    }
  });
});
