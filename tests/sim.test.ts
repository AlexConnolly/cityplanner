import { describe, it, expect, vi } from 'vitest';
import { Plan } from '../src/sim/plan';
import { Sim } from '../src/sim/sim';
import { makeWorld, office, house, draw, stop, line } from './helpers';

const grass = (w: number, h: number) => Array.from({ length: h }, () => '.'.repeat(w));
function townWorld() {
  const w = makeWorld(grass(56, 14));
  office(w, 2, 4, 40);
  for (let i = 0; i < 8; i++) house(w, 48 + (i % 4) * 2, 5 + Math.floor(i / 4) * 3, 5);
  return w;
}
const cfg = (carShare: number) => ({ carShare, weather: 'clear' as const, seed: 3, departSpread: 10 });

describe('sim', () => {
  it('people reach a ground station from either side of the track', () => {
    const w = makeWorld(grass(30, 14));
    const plan = new Plan();
    draw(w, plan, 'rail', [[1, 7], [29, 7]]);
    const st = stop(w, plan, 'station', 15, 7);
    const s = new Sim(w, plan, cfg(0));
    const f = s.walk.field('s' + st.id, st);
    expect(s.walk.timeFrom(f, { x: 15, y: 5 })).toBeLessThan(8);
    expect(s.walk.timeFrom(f, { x: 15, y: 9 })).toBeLessThan(8);
  });
  it('workers walking 47 tiles are late', () => {
    const w = townWorld();
    const s = new Sim(w, new Plan(), cfg(1));
    const st = s.runToEnd();
    expect(st.byMode.walk).toBe(40);
    expect(s.onTime()).toBeLessThan(40);
  });
  it('a road lets car owners drive home on time', () => {
    const w = townWorld();
    const plan = new Plan();
    draw(w, plan, 'road', [[3, 7], [55, 7]]);
    const s = new Sim(w, plan, cfg(1));
    const st = s.runToEnd();
    expect(st.byMode.car).toBe(40);
    expect(s.onTime()).toBe(40);
  });
  it('a bus line carries people without cars', () => {
    const w = townWorld();
    const plan = new Plan();
    draw(w, plan, 'road', [[3, 7], [53, 7]]);
    const a = stop(w, plan, 'bus', 4, 7);
    const b = stop(w, plan, 'bus', 50, 7);
    line(plan, 'bus', [a.id, b.id], 3);
    const s = new Sim(w, plan, cfg(0));
    const st = s.runToEnd();
    expect(st.byMode.transit).toBeGreaterThan(30);
    expect(s.onTime()).toBe(40);
  });
  it('buses on one line never drive through each other', () => {
    const w = townWorld();
    const plan = new Plan();
    draw(w, plan, 'road', [[3, 7], [53, 7]]);
    const stops = [4, 18, 32, 50].map((x) => stop(w, plan, 'bus', x, 7).id);
    line(plan, 'bus', stops, 6);
    const s = new Sim(w, plan, cfg(0));
    let worst = Infinity;
    for (let k = 0; k < 4000; k++) {
      s.tick();
      const vs = s.runs[0].vehicles;
      for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
        const a = vs[i], b = vs[j];
        // a dwelling bus waits in the kerb bay, beside the lane moving buses use
        if (!a.alive || !b.alive || a.atStop !== b.atStop || Math.cos(a.ang - b.ang) < 0.9) continue;
        worst = Math.min(worst, Math.hypot(a.x - b.x, a.y - b.y));
      }
    }
    expect(worst).toBeGreaterThan(0.8);
  });
  it('a train line carries people', () => {
    const w = townWorld();
    const plan = new Plan();
    draw(w, plan, 'rail', [[3, 11], [53, 11]]);
    const a = stop(w, plan, 'station', 5, 11);
    const b = stop(w, plan, 'station', 49, 11);
    line(plan, 'train', [a.id, b.id], 2);
    const s = new Sim(w, plan, cfg(0));
    const st = s.runToEnd();
    expect(st.byMode.transit).toBeGreaterThan(30);
    expect(s.onTime()).toBe(40);
  });
  it('train cars follow the track round a bend', () => {
    const w = makeWorld(grass(40, 24));
    office(w, 2, 2, 30);
    for (let i = 0; i < 6; i++) house(w, 30 + (i % 3) * 2, 16 + Math.floor(i / 3) * 3, 5);
    const plan = new Plan();
    draw(w, plan, 'rail', [[3, 6], [26, 6], [26, 22]]);
    const a = stop(w, plan, 'station', 6, 6);
    const b = stop(w, plan, 'station', 26, 19);
    line(plan, 'train', [a.id, b.id], 1);
    const s = new Sim(w, plan, cfg(0));
    const segs = [...plan.net.edges.values()].flatMap((e) => e.pts.slice(1).map((q, i) => [e.pts[i], q]));
    const off = (x: number, y: number) => Math.min(...segs.map(([p, q]) => {
      const dx = q.x - p.x, dy = q.y - p.y, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - p.x - t * dx, y - p.y - t * dy);
    }));
    let worst = 0, turned = 0;
    for (let i = 0; i < 4000 && s.t < 30; i++) {
      s.tick();
      for (const v of s.runs[0].vehicles) {
        if (!v.link) continue;
        for (const back of [1.38, 2.76]) {
          const c = s.trainCar(v, back);
          worst = Math.max(worst, off(c.x, c.y));
          turned = Math.max(turned, Math.abs(Math.sin(c.ang - v.ang)));
        }
      }
    }
    expect(worst).toBeLessThan(0.25);
    expect(turned).toBeGreaterThan(0.5);
  });
  it('a line spreads its vehicles over the cycle instead of running them in a bunch', () => {
    const w = makeWorld(grass(40, 14));
    office(w, 2, 4, 10);
    house(w, 30, 4, 10);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 10], [38, 10]]);
    const a = stop(w, plan, 'bus', 4, 10), b = stop(w, plan, 'bus', 30, 10);
    line(plan, 'bus', [a.id, b.id], 6);
    const s = new Sim(w, plan, cfg(0));
    const run = s.runs[0], left: number[] = [];
    const was = new Map(run.vehicles.map((v) => [v, v.atStop]));
    for (let i = 0; i < 20000 && s.t < run.cycle * 2; i++) {
      (s as any).done = false;
      s.tick();
      for (const v of run.vehicles) {
        if (was.get(v) && !v.atStop && run.visits[(v.hop) % run.visits.length].stop.id === a.id) left.push(s.t);
        was.set(v, v.atStop);
      }
    }
    const gaps = left.slice(1).map((t, i) => t - left[i]);
    expect(gaps.length).toBeGreaterThanOrEqual(6);
    expect(Math.max(...gaps)).toBeLessThan(run.headway * 1.8);
  });
  it('a crowd walking to a stop does not block the bus that serves it', () => {
    const w = makeWorld(grass(36, 16));
    office(w, 2, 4, 360);
    for (let i = 0; i < 6; i++) house(w, 26 + (i % 3) * 2, 4 + Math.floor(i / 3) * 3, 60);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 10], [34, 10]]);
    const a = stop(w, plan, 'bus', 4, 10), b = stop(w, plan, 'bus', 28, 10);
    line(plan, 'bus', [a.id, b.id], 8);
    const s = new Sim(w, plan, { carShare: 0, weather: 'clear' as const, seed: 3, departSpread: 20 });
    while (s.t < 40) s.tick();
    expect(s.people.filter((p) => p.state === 'home').length).toBeGreaterThan(100);
  });
  it('ferries cross water that blocks walking', () => {
    const rows = grass(40, 14).map((r) => r.slice(0, 15) + '~~~~~~~~~~' + r.slice(25));
    const w = makeWorld(rows);
    office(w, 2, 4, 20);
    for (let i = 0; i < 4; i++) house(w, 30 + i * 2, 4, 5);
    const plan = new Plan();
    const none = new Sim(w, plan, cfg(0));
    expect(none.unreachable().length).toBe(20);
    const a = stop(w, plan, 'pier', 14.5, 6.5);
    const b = stop(w, plan, 'pier', 25.5, 6.5);
    line(plan, 'ferry', [a.id, b.id], 2);
    const s = new Sim(w, plan, cfg(0));
    expect(s.unreachable().length).toBe(0);
    s.runToEnd();
    expect(s.onTime()).toBe(20);
  });
  it('the pre-start check plans once per office, home and car, with the same answer', () => {
    const rows = grass(40, 14).map((r) => r.slice(0, 15) + '~~~~~~~~~~' + r.slice(25));
    const w = makeWorld(rows);
    office(w, 2, 4, 30);
    for (let i = 0; i < 3; i++) house(w, 4 + i * 3, 10, 5);
    for (let i = 0; i < 3; i++) house(w, 30 + i * 3, 4, 5);
    const s = new Sim(w, new Plan(), cfg(0.5));
    const each = s.people.filter((p) => !(s as any).planTrip(p, p.office.door, true)).length;
    const spy = vi.spyOn(s as any, 'planTrip');
    expect(s.unreachable().length).toBe(each);
    expect(each).toBe(15);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(12);
  });
  it('a closed island is unreachable', () => {
    const rows = grass(40, 14).map((r) => r.slice(0, 15) + '~~~~~~~~~~' + r.slice(25));
    const w = makeWorld(rows);
    office(w, 2, 4, 10);
    house(w, 30, 4, 10);
    const s = new Sim(w, new Plan(), cfg(1));
    expect(s.unreachable().length).toBe(10);
  });
  it('cars wait at a temporary closure on the only road instead of driving through', () => {
    const w = makeWorld(grass(44, 12));
    office(w, 2, 2, 10);
    for (let i = 0; i < 2; i++) house(w, 38 + i * 2, 3, 5);
    w.zones = [{ rule: 'closure', x0: 20, y0: 0, x1: 22, y1: 12, from: 0, to: 40 }];
    const plan = new Plan();
    draw(w, plan, 'road', [[3, 4.6], [41, 4.6]]);
    const s = new Sim(w, plan, { carShare: 1, weather: 'clear', seed: 1, departSpread: 1 });
    while (s.t < 39 && !s.done) s.tick();
    expect(s.people.filter((p) => p.state === 'home').length).toBe(0);
    expect(s.people.every((p) => p.mode === 'car')).toBe(true);
    s.runToEnd();
    expect(s.onTime()).toBe(10);
  });
  it('buildings off the tile grid occupy exactly their footprint', () => {
    const w = makeWorld(grass(60, 26));
    const b = w.addBuilding({ kind: 'apartment', x: 3, y: 19.8, w: 2, d: 2, seed: 1, workers: 0, residents: 10, door: { x: 4, y: 22.05 } });
    expect(w.buildingAt(4, 20.5)).toBe(b);
    expect(w.buildingAt(4, 21.7)).toBe(b);
    expect(w.buildingAt(4, 19.5)).toBeNull();
    expect(w.buildingAt(51.5, 19.5)).toBeNull();
  });
  it('people reach the doors of apartments facing each other across a street', () => {
    const w = makeWorld(grass(40, 26));
    office(w, 3, 3, 20);
    for (let i = 0; i < 2; i++) {
      w.addBuilding({ kind: 'apartment', x: 20 + i * 3, y: 16.2, w: 2, d: 2, seed: i, workers: 0, residents: 5, door: { x: 21 + i * 3, y: 18.45 } });
      w.addBuilding({ kind: 'apartment', x: 20 + i * 3, y: 19.8, w: 2, d: 2, seed: i + 9, workers: 0, residents: 5, door: { x: 21 + i * 3, y: 22.05 } });
    }
    const s = new Sim(w, new Plan(), cfg(0));
    expect(s.unreachable().length).toBe(0);
  });
  it('a pedestrian on the road stops the traffic', () => {
    const run = (block: boolean) => {
      const w = makeWorld(grass(40, 12));
      office(w, 2, 2, 10);
      for (let i = 0; i < 2; i++) house(w, 34 + i * 2, 3, 5);
      const plan = new Plan();
      draw(w, plan, 'road', [[3, 4.6], [37, 4.6]]);
      const s = new Sim(w, plan, { carShare: 1, weather: 'clear', seed: 1, departSpread: 1 });
      const e = [...plan.net.edges.values()][0];
      if (block) (s as any).addBlocker(e.id, e.len / 2, 1);
      while (s.t < 25 && !s.done) s.tick();
      return s.people.filter((p) => p.state === 'home').length;
    };
    expect(run(false)).toBe(10);
    expect(run(true)).toBe(0);
  });
  it('walkers crossing a road register on it', () => {
    const w = makeWorld(grass(30, 20));
    office(w, 10, 2, 20);
    for (let i = 0; i < 4; i++) house(w, 8 + i * 2, 15, 5);
    const plan = new Plan();
    draw(w, plan, 'road', [[1, 9], [28, 9]]);
    const s = new Sim(w, plan, { carShare: 0, weather: 'clear', seed: 1, departSpread: 2 });
    let seen = 0;
    while (!s.done) { s.tick(); if (s.blockers.size && [...s.blockers.values()].some((l) => l.length)) seen++; }
    expect(seen).toBeGreaterThan(10);
    expect(s.onTime()).toBe(20);
  });
});
