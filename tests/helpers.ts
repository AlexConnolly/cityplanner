import { World } from '../src/sim/world';
import { Plan } from '../src/sim/plan';
import { parseMap } from '../src/sim/mapparse';
import { planLine, commitLine, BuildRules, canPlaceStop, placeStop } from '../src/sim/build';
import { LineKind } from '../src/sim/types';
import { StopKind, LineMode } from '../src/sim/plan';

export function makeWorld(rows: string[]) {
  const m = parseMap(rows);
  return new World(m.W, m.H, m.tiles, 7);
}
export function office(w: World, x: number, y: number, workers: number) {
  return w.addBuilding({ kind: 'office', x, y, w: 2, d: 2, seed: x * 31 + y, workers, residents: 0, door: { x: x + 1, y: y + 2.2 } });
}
export function house(w: World, x: number, y: number, residents: number) {
  return w.addBuilding({ kind: 'house', x, y, w: 1, d: 1, seed: x * 17 + y, workers: 0, residents, door: { x: x + 0.5, y: y + 1.2 } });
}
export const RULES: BuildRules = { tunnels: true, zones: [] };
export function draw(w: World, plan: Plan, kind: LineKind, pts: [number, number][], raised = false) {
  const bp = planLine(w, plan, RULES, kind, raised, pts.map(([x, y]) => ({ x, y })));
  if (!bp.valid) throw new Error('invalid line: ' + bp.reasons.join(', '));
  commitLine(plan, bp);
  return bp;
}
export function stop(w: World, plan: Plan, kind: StopKind, x: number, y: number) {
  const r = canPlaceStop(w, plan, RULES, kind, x, y);
  if (!r.ok) throw new Error('stop: ' + r.reason);
  return placeStop(plan, kind, r.at!);
}
export function line(plan: Plan, mode: LineMode, stops: number[], vehicles: number) {
  const l = { id: plan.nextId++, mode, stops, vehicles, color: plan.lines.size };
  plan.lines.set(l.id, l);
  return l;
}
