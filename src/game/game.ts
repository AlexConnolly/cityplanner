import { Renderer, DynSprite, buildingHeight } from '../render/renderer';
import { toScreen, LAND_H } from '../render/iso';
import { vehicleSprites, dirIndex, propSprite } from '../render/sprites';
import { World } from '../sim/world';
import { Plan, Stop, StopKind, LineMode, LINE_COLORS, STOP_FOR, VEHICLE_WORD, TRANSIT_STOP } from '../sim/plan';
import { Pt, Pt3, HW, LineKind, RAISED_H, ZoneRule, Building, T } from '../sim/types';
import { HIRE_COST, windy, planLine, buildablePrefix, extendStroke, commitLine, eraseAt, BuildPlan, canPlaceStop, placeStop, planCost, STOP_COST, BuildRules, tidy, airportPads } from '../sim/build';
import { Sim, DT, DEADLINE, DOCK_BIKES, computeRuns, hopPolyline, LineRun, stopName, buildingAccess, roadJoins, roadCut, commuters, Commute, crossKey, ACCESS_R } from '../sim/sim';
import { sampleAt } from '../sim/geom';
import { LinkGraph } from '../sim/links';
import { LevelDef, ToolId, makeWorld, rulesOf, simConfig, VEHICLE_COST, NUMBERED_TOOLS, applySteps, evaluate, levelCost, treesCut, RunResult, joinShare } from './level';
export type { RunResult };
import { sfx } from '../audio';
import { PIX } from '../ui/icons';
import { levelNum, levelById } from './levels';
import { clamp, fmtTime } from '../util';
import { heatFacts, HeatLayer, Fact, homeMoods, moodOf, Mood, nearGlows } from './analysis';

export type Phase = 'build' | 'run' | 'done';

export interface GameHooks {
  changed(): void; // budget / plan / tool state changed
  tick(): void; // per frame during the run
  finished(r: RunResult): void;
  toast(msg: string, kind?: 'info' | 'bad'): void;
  tip(x: number, y: number, html: string | null, bad?: boolean): void;
}


const STOP_TOOLS: Partial<Record<ToolId, StopKind>> = { bus: 'bus', station: 'station', pier: 'pier', airport: 'airport', dock: 'dock', solar: 'solar', wind: 'wind', roundabout: 'roundabout' };
const LINE_TOOLS: Partial<Record<ToolId, LineKind>> = { road: 'road', highway: 'highway', rail: 'rail', intercity: 'intercity', path: 'path', cycle: 'cycle' };

function windyTiles(w: World) {
  const out: [number, number][] = [];
  for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
    const t = w.tile(x, y);
    if (t !== T.Water && t !== T.Mountain && t >= 0 && windy(w, x, y)) out.push([x, y]);
  }
  return out;
}

interface Particle { x: number; y: number; h: number; t: number; kind: 'heart' | 'puff' | 'spark' | 'join'; }

export class Game {
  world: World;
  plan: Plan;
  rules: BuildRules;
  phase: Phase = 'build';
  sim: Sim | null = null;
  undoStack: Plan[] = [];
  redoStack: Plan[] = [];
  tool: ToolId = 'road';
  raised = false;
  speed = 1;
  paused = false;
  // input
  stroke: Pt[] | null = null;
  anchor: Pt | null = null; // click-to-click drawing
  showcase = false; // the menu's background town: no labels over the menu
  private held: { a: Pt; b: Pt; kind: LineKind } | null = null; // last click-by-click raised piece, end still up
  preview: BuildPlan | null = null;
  /** The part of the preview that will be built on release: all of it, a start of it, or nothing. */
  buildable: BuildPlan | null = null;
  mouse = { x: 0, y: 0, wx: 0, wy: 0, inside: false };
  erasing = false;
  lineDraft: number[] | null = null;
  /** The line being changed: its stops are in lineDraft until Enter saves them. */
  editingLine: number | null = null;
  hoverStop: Stop | null = null;
  hoverBuilding: number = -1;
  runs: LineRun[] = [];
  particles: Particle[] = [];
  private joins: { b: Building; at: Pt | null }[] = [];
  /** Per building: how many of its people drive and how many walk or ride. */
  private split?: Map<number, { drive: number; walk: number }>;
  private commutes?: Commute[];
  private acc = 0;
  private lastHome = 0;
  time = 0;
  dragPan: { x: number; y: number; cx: number; cy: number } | null = null;
  camTarget = { x: 0, y: 0, scale: 2 };
  scaleF = 2;
  fitScale = 2;
  keys = new Set<string>();
  result: RunResult | null = null;
  /** The after-run heatmap layer on show, and its numbered facts. */
  heat: HeatLayer | null = null;
  facts: Fact[] = [];
  /** Live traffic heat during the run (from level 21, H). */
  heatLive = false;
  private windyTiles?: [number, number][];

  /** The home whose mood pie is under a screen point (CSS pixels), on the People heatmap. */
  homeAt(cssX: number, cssY: number) {
    if (this.heat !== 'people' || !this.sim) return null;
    for (const [b, ps] of homeMoods(this.sim)) {
      const [x, y] = this.r.worldToScreen(b.x + b.w / 2, b.y + b.d / 2);
      if (Math.abs(x - cssX) < 16 && Math.abs(y - MOOD_LIFT - cssY) < 16) return { b, ps, x, y: y - MOOD_LIFT };
    }
    return null;
  }

  setHeat(layer: HeatLayer | null) {
    if (layer && !this.heat) {
      // the whole map, nudged right of the facts panel
      const d = (-180 * this.r.dpr) / (32 * this.fitScale);
      this.camTarget = { x: this.world.W / 2 + d, y: this.world.H / 2 + 0.6 - d, scale: this.fitScale };
    }
    this.heat = layer;
    this.facts = layer && this.sim ? heatFacts(this.sim, layer, this.result?.causes.map((c) => c.at)) : [];
  }

  constructor(public def: LevelDef, public r: Renderer, public hooks: GameHooks, saved?: Plan) {
    this.world = makeWorld(def);
    this.rules = rulesOf(def);
    this.plan = new Plan();
    if (def.prebuilt) applySteps(this.world, this.plan, def, def.prebuilt, true);
    if (saved) this.plan = saved;
    this.world.net = this.plan.net;
    this.world.pads = airportPads(this.plan);
    r.weather = def.forecast?.[0][1] ?? def.weather ?? 'clear';
    r.wetK = 1;
    r.setWorld(this.world);
    this.tool = def.tools.find((t) => t !== 'erase') ?? 'road';
    this.fitCamera();
    r.networkChanged();
    this.refreshRuns();
    this.updateJoins(false);
  }

  /** Also settles each train line's mode from its track, so cost and the Lines panel are right at once. */
  private refreshRuns() {
    this.runs = computeRuns(this.world, this.plan, new LinkGraph(this.plan.net, ['road', 'highway'], this.world.zones), new LinkGraph(this.plan.net, ['rail', 'intercity'], this.world.zones));
  }

  /** Buildings with drivers: how many are on a road, of how many. Null when nobody needs a road. */
  joinStats() {
    return this.joins.length ? { n: this.joins.filter((j) => j.at).length, m: this.joins.length } : null;
  }

  /** How many people drive and how many walk or ride, over the whole level. */
  commuteSplit() {
    let drive = 0, walk = 0;
    for (const c of this.commuteList()) if (!c.fan) c.drives ? drive++ : walk++;
    return { drive, walk };
  }

  /** Why Start is off, or null when the run can start. */
  startBlock() {
    const m = this.joins.filter((j) => !j.at).length;
    return m ? `${m} ${m === 1 ? 'building still needs' : 'buildings still need'} a road` : null;
  }

  private commuteList() {
    return (this.commutes ??= commuters(this.world, simConfig(this.def)));
  }

  private splitOf(id: number) {
    if (!this.split) {
      this.split = new Map();
      for (const c of this.commuteList()) {
        for (const b of [c.home, c.office]) {
          const s = this.split.get(b.id) ?? { drive: 0, walk: 0 };
          c.drives ? s.drive++ : s.walk++;
          this.split.set(b.id, s);
        }
      }
    }
    return this.split.get(id) ?? { drive: 0, walk: 0 };
  }

  private updateJoins(celebrate: boolean) {
    const was = new Set(this.joins.filter((j) => j.at).map((j) => j.b.id));
    if (joinShare(this.def) > 0) {
      const cut = roadCut(this.world, this.plan, this.commuteList());
      this.joins = roadJoins(this.world, this.plan, new Map(this.world.buildings.map((b) => [b.id, this.splitOf(b.id).drive])))
        .map((j) => (cut.has(j.b.id) ? { b: j.b, at: null } : j));
    } else this.joins = [];
    if (!celebrate) return;
    const fresh = this.joins.filter((j) => j.at && !was.has(j.b.id));
    for (const { b } of fresh) this.particles.push({ x: b.door.x, y: b.door.y, h: 1.4, t: 0, kind: 'join' });
    if (fresh.length) sfx('arrive', { rate: 1.4 });
  }

  // ------------------------------------------------------------------ camera

  fitCamera() {
    const { W, H } = this.world;
    const cssW = innerWidth, cssH = innerHeight;
    const nativeW = (W + H) * 16 + 40, nativeH = (W + H) * 8 + 60;
    const dpr = this.r.dpr;
    const fit = Math.min((cssW * dpr) / nativeW, ((cssH - 40) * dpr) / nativeH);
    // whole pixels when the map fits at 2x or more; otherwise quarter steps so the map always fits
    const s = fit >= 2 ? Math.min(6, Math.floor(fit + 0.15)) : Math.max(1, Math.floor(fit * 4) / 4);
    this.fitScale = s;
    this.camTarget = { x: W / 2, y: H / 2 + 0.6, scale: s };
    this.scaleF = s;
    this.r.cam = { x: W / 2, y: H / 2 + 0.6, zoom: s / dpr };
  }

  zoomAt(dir: number, cssX: number, cssY: number) {
    const levels = [...new Set([1, 2, 3, 4, 5, 6, this.fitScale])].sort((a, b) => a - b);
    const cur = this.camTarget.scale;
    const ns = dir > 0 ? levels.find((l) => l > cur + 1e-3) ?? cur : [...levels].reverse().find((l) => l < cur - 1e-3) ?? cur;
    if (ns === this.camTarget.scale) return;
    // keep the world point under the cursor fixed
    const [wx, wy] = this.r.screenToWorld(cssX, cssY);
    const [cx, cy] = [this.camTarget.x, this.camTarget.y];
    const k = this.camTarget.scale / ns;
    this.camTarget.x = wx + (cx - wx) * k;
    this.camTarget.y = wy + (cy - wy) * k;
    this.camTarget.scale = ns;
  }

  private updateCamera(dt: number) {
    const pan = (12 / this.scaleF) * dt * 2.2;
    let dx = 0, dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) { dx -= 1; dy -= 1; }
    if (this.keys.has('s') || this.keys.has('arrowdown')) { dx += 1; dy += 1; }
    if (this.keys.has('a') || this.keys.has('arrowleft')) { dx -= 1; dy += 1; }
    if (this.keys.has('d') || this.keys.has('arrowright')) { dx += 1; dy -= 1; }
    this.camTarget.x += dx * pan * 3;
    this.camTarget.y += dy * pan * 3;
    const { W, H } = this.world;
    this.camTarget.x = clamp(this.camTarget.x, -2, W + 2);
    this.camTarget.y = clamp(this.camTarget.y, -2, H + 2);
    const k = 1 - Math.pow(0.0001, dt);
    const c = this.r.cam;
    c.x += (this.camTarget.x - c.x) * k;
    c.y += (this.camTarget.y - c.y) * k;
    this.scaleF += (this.camTarget.scale - this.scaleF) * k;
    if (Math.abs(this.scaleF - this.camTarget.scale) < 0.01) this.scaleF = this.camTarget.scale;
    c.zoom = this.scaleF / this.r.dpr;
  }

  // ------------------------------------------------------------------ budget

  cost() {
    return levelCost(this.world, this.plan);
  }
  treesCut() {
    return treesCut(this.world, this.plan);
  }
  stopsUsed() {
    return [...this.plan.stops.values()].filter((s) => !s.locked).length;
  }
  vehiclesUsed() {
    let n = 0;
    for (const l of this.plan.lines.values()) n += l.vehicles;
    return n;
  }
  tilesUsed(kind: LineKind) {
    let L = 0;
    for (const e of this.plan.net.edges.values()) if (e.kind === kind && !e.locked) L += e.len;
    return L;
  }

  private snapshot() {
    this.undoStack.push(this.plan.clone());
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
  }
  undo() {
    if (this.phase !== 'build' || !this.undoStack.length) return;
    this.held = null;
    this.redoStack.push(this.plan);
    this.plan = this.undoStack.pop()!;
    this.afterEdit();
    sfx('undo');
  }
  setHire(on: boolean) {
    if (this.phase !== 'build' || this.plan.hire === on) return;
    if (on && HIRE_COST > this.def.budget - this.cost()) { this.hooks.toast('Not enough budget for this incentive', 'bad'); sfx('invalid'); return; }
    this.snapshot();
    this.plan.hire = on;
    this.afterEdit();
    sfx(on ? 'place' : 'erase');
  }

  /** Back to the level as it starts, as one undo step. */
  clear() {
    if (this.phase !== 'build' || this.cost() === 0) return;
    this.snapshot();
    this.plan = new Plan();
    if (this.def.prebuilt) applySteps(this.world, this.plan, this.def, this.def.prebuilt, true);
    this.afterEdit();
    sfx('undo');
  }
  redo() {
    if (this.phase !== 'build' || !this.redoStack.length) return;
    this.held = null;
    this.undoStack.push(this.plan);
    this.plan = this.redoStack.pop()!;
    this.afterEdit();
    sfx('undo', { rate: 1.15 });
  }
  afterEdit() {
    this.world.net = this.r.world.net = this.plan.net;
    this.world.pads = this.r.world.pads = airportPads(this.plan);
    this.r.networkChanged();
    this.refreshRuns();
    this.updateJoins(true);
    this.hooks.changed();
  }

  // ------------------------------------------------------------------ tools

  setTool(t: ToolId) {
    if (!this.def.tools.includes(t) || this.phase !== 'build') return;
    if (this.tool !== t) sfx('click');
    this.tool = t;
    this.cancelDraft();
    this.hooks.changed();
  }
  toggleRaised() {
    if (!this.def.features?.includes('raised') || this.phase !== 'build') return;
    this.raised = !this.raised;
    sfx('toggle');
    this.refreshPreview();
    this.hooks.changed();
  }
  cancelDraft() {
    this.lowerHeldEnd();
    this.stroke = null;
    this.anchor = null;
    this.preview = null;
    this.buildable = null;
    this.lineDraft = null;
    this.editingLine = null;
    this.hooks.tip(0, 0, null);
  }

  /** A click-by-click raised line keeps its end up while it carries on; when the chain stops, ramp the last piece down. */
  private lowerHeldEnd() {
    const h = this.held;
    this.held = null;
    const before = this.undoStack[this.undoStack.length - 1];
    if (!h || !before) return;
    const bp = planLine(this.world, before, this.rules, h.kind, true, [h.a, h.b]);
    if (!bp.valid) { this.hooks.toast('Too short to ramp down here: carry on from the end', 'bad'); return; }
    this.plan = before;
    this.undoStack.pop();
    this.snapshot();
    commitLine(this.plan, bp);
    tidy(this.world, this.plan);
    this.afterEdit();
  }

  editLine(id: number) {
    const l = this.plan.lines.get(id);
    if (!l || this.phase !== 'build' || l.locked) return;
    this.setTool('line');
    const loop = l.stops.length > 2 && l.stops[0] === l.stops[l.stops.length - 1];
    this.lineDraft = loop ? l.stops.slice(0, -1) : [...l.stops];
    this.editingLine = id;
    this.hooks.toast('Click a stop to add it · Backspace drops the last · Enter saves · Esc keeps the old line', 'info');
    this.hooks.changed();
  }

  private refreshPreview() {
    const kind = LINE_TOOLS[this.tool];
    const raw = this.stroke ?? (this.anchor ? [this.anchor, { x: this.mouse.wx, y: this.mouse.wy }] : null);
    if (!kind || !raw) return;
    const make = (r: Pt[]) => planLine(this.world, this.plan, this.rules, kind, this.raised, r, !!this.stroke, !this.stroke);
    this.preview = make(raw);
    this.buildable = buildablePrefix(raw, make, (bp) => !this.limitReason(bp), this.preview);
    this.annotatePreview();
  }

  /** Level limits a line would break: budget, tile allowance, protected trees. */
  private limitReason(bp: BuildPlan): string | undefined {
    const lim = this.def.limits?.tiles?.[bp.kind];
    if (bp.cost > this.def.budget - this.cost()) return 'Not enough budget';
    if (lim !== undefined && this.tilesUsed(bp.kind) + bp.len > lim + 0.01) return `Only ${lim} tiles of ${bp.kind} allowed`;
    if (this.def.maxTrees !== undefined && this.treesCut() + bp.natureTrees > this.def.maxTrees) return 'Would cut too many protected trees';
  }

  /** Extra validation that depends on level limits; also shows the cursor tip. */
  private annotatePreview() {
    const bp = this.preview, part = this.buildable;
    if (!bp || !bp.pts.length) { this.hooks.tip(0, 0, null); return; }
    const reason = bp.reasons[0] ?? this.limitReason(bp);
    if (reason) { bp.valid = false; if (!bp.reasons.length) bp.reasons.push(reason); }
    const sum = (b: BuildPlan) => `<span class="cost">$${b.cost.toLocaleString()}</span> · ${b.len.toFixed(1)} tiles${b.natureTrees ? ` · ${b.natureTrees} trees` : ''}`;
    let html = sum(bp);
    if (reason) html = part ? `Builds ${sum(part)}<br>Stops at: ${reason}<br><span class="sub">Let go to build the white part</span>` : reason;
    this.hooks.tip(this.mouse.x, this.mouse.y, html, !!reason);
  }

  /** Build what the preview allows; returns the built plan. */
  private commitPreview(): BuildPlan | null {
    const full = this.preview, bp = this.buildable;
    if (!full || !full.pts.length) return null;
    this.annotatePreview();
    if (!bp) {
      sfx('invalid');
      this.hooks.toast(full.reasons[0] ?? 'Cannot build here', 'bad');
      return null;
    }
    if (bp !== full) this.hooks.toast(`Built ${bp.len.toFixed(1)} tiles. Draw from the end to carry on.`);
    this.snapshot();
    commitLine(this.plan, bp);
    tidy(this.world, this.plan);
    this.afterEdit();
    sfx('place');
    for (let i = 0; i < bp.pts.length; i += 4) this.particles.push({ x: bp.pts[i].x, y: bp.pts[i].y, h: bp.pts[i].h, t: -i * 0.004, kind: 'puff' });
    return bp;
  }

  private placeStopTool(kind: StopKind) {
    const lim = this.def.limits?.stops;
    if (lim !== undefined && this.stopsUsed() >= lim) { sfx('invalid'); this.hooks.toast(`Only ${lim} stops allowed in this level`, 'bad'); return; }
    const r = canPlaceStop(this.world, this.plan, this.rules, kind, this.mouse.wx, this.mouse.wy);
    if (!r.ok) { sfx('invalid'); this.hooks.toast(r.reason!, 'bad'); return; }
    if (STOP_COST[kind] > this.def.budget - this.cost()) { sfx('invalid'); this.hooks.toast('Not enough budget', 'bad'); return; }
    this.snapshot();
    placeStop(this.plan, kind, r.at!);
    this.afterEdit();
    sfx('placeStop');
    this.particles.push({ x: r.at!.x, y: r.at!.y, h: r.at!.h, t: 0, kind: 'spark' });
  }

  private lineClick() {
    const s = this.stopAt(this.mouse.wx, this.mouse.wy);
    if (!s) {
      if (this.lineDraft) this.finishLine();
      else this.hooks.toast('Click a stop to start a line', 'info');
      return;
    }
    if (!TRANSIT_STOP(s.kind)) { sfx('invalid'); this.hooks.toast(s.kind === 'dock' ? 'Bike docks need no line: people ride from dock to dock' : 'Lines connect stops, stations, piers and airports', 'info'); return; }
    if (!this.lineDraft) {
      const lim = this.def.limits?.lines;
      if (lim !== undefined && this.plan.lines.size >= lim) { sfx('invalid'); this.hooks.toast(`Only ${lim} lines allowed in this level`, 'bad'); return; }
      this.lineDraft = [s.id];
      sfx('click');
      return;
    }
    const first = this.plan.stops.get(this.lineDraft[0])!;
    if (first.kind !== s.kind) { sfx('invalid'); this.hooks.toast('A line connects stops of the same kind', 'bad'); return; }
    const last = this.lineDraft[this.lineDraft.length - 1];
    if (s.id === last) { this.finishLine(); return; }
    if (s.id === this.lineDraft[0] && this.lineDraft.length >= 3) {
      this.lineDraft.push(s.id);
      this.finishLine();
      return;
    }
    if (this.lineDraft.includes(s.id)) { sfx('invalid'); return; }
    this.lineDraft.push(s.id);
    sfx('click', { rate: 1.1 + this.lineDraft.length * 0.05 });
  }

  finishLine() {
    const d = this.lineDraft, editing = this.editingLine !== null ? this.plan.lines.get(this.editingLine) : undefined;
    this.lineDraft = null;
    this.editingLine = null;
    if (editing) {
      if (!d || d.length < 2 || d.join() === editing.stops.join()) { this.hooks.changed(); return; }
      this.snapshot();
      editing.stops = d;
      this.afterEdit();
      sfx('placeStop', { rate: 1.2 });
      return;
    }
    if (!d || d.length < 2) return;
    const kind = this.plan.stops.get(d[0])!.kind;
    const mode: LineMode = kind === 'bus' ? 'bus' : kind === 'station' ? 'train' : kind === 'pier' ? 'ferry' : 'air';
    const vlim = this.def.limits?.vehicles;
    if (vlim !== undefined && this.vehiclesUsed() >= vlim) { this.hooks.toast(`Only ${vlim} vehicles allowed`, 'bad'); sfx('invalid'); return; }
    if (VEHICLE_COST[mode] > this.def.budget - this.cost()) { this.hooks.toast('Not enough budget for a vehicle', 'bad'); sfx('invalid'); return; }
    this.snapshot();
    const used = new Set([...this.plan.lines.values()].map((l) => l.color));
    let color = 0;
    while (used.has(color) && color < 7) color++;
    const id = this.plan.nextId++;
    this.plan.lines.set(id, { id, mode, stops: d, vehicles: 1, color });
    this.afterEdit();
    sfx('placeStop', { rate: 1.2 });
    const run = computeRuns(this.world, this.plan, new LinkGraph(this.plan.net, ['road', 'highway'], this.world.zones), new LinkGraph(this.plan.net, ['rail', 'intercity'], this.world.zones)).find((r) => r.line.id === id);
    if (run && !run.ok) this.hooks.toast(`Line ${run.problem}`, 'bad');
    else if (run) {
      const [one] = VEHICLE_WORD[mode];
      this.hooks.toast(`Line made with 1 ${one}, one every ${Math.max(1, Math.round(run.headway))} min. Press + ${one} in the Lines panel to add more.`, 'info');
    }
  }

  setVehicles(lineId: number, delta: number) {
    const l = this.plan.lines.get(lineId);
    if (!l || this.phase !== 'build' || l.locked) return;
    const n = l.vehicles + delta;
    if (n < 1) return;
    if (delta > 0) {
      const vlim = this.def.limits?.vehicles;
      if (vlim !== undefined && this.vehiclesUsed() >= vlim) { this.hooks.toast(`Only ${vlim} vehicles allowed`, 'bad'); sfx('invalid'); return; }
      if (VEHICLE_COST[l.mode] > this.def.budget - this.cost()) { this.hooks.toast('Not enough budget', 'bad'); sfx('invalid'); return; }
    }
    this.snapshot();
    l.vehicles = n;
    this.afterEdit();
    sfx('click', { rate: delta > 0 ? 1.15 : 0.9 });
  }

  deleteLine(lineId: number) {
    if (this.phase !== 'build' || this.plan.lines.get(lineId)?.locked) return;
    this.snapshot();
    this.plan.lines.delete(lineId);
    this.afterEdit();
    sfx('erase');
  }

  stopAt(x: number, y: number): Stop | null {
    let best: Stop | null = null, bd = 0.9;
    for (const s of this.plan.stops.values()) {
      const r = s.kind === 'airport' || s.kind === 'solar' ? 1.6 : s.kind === 'station' ? 1.2 : 0.9;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < r && d < bd + (r - 0.9)) { bd = d; best = s; }
    }
    return best;
  }

  /** Where the brush last took something; nothing more goes there until the brush has left it. */
  private erasedAt: { x: number; y: number } | null = null;

  private eraseUnderMouse() {
    const { wx, wy } = this.mouse;
    if (!this.erasing) this.erasedAt = null;
    if (this.erasedAt && Math.hypot(wx - this.erasedAt.x, wy - this.erasedAt.y) < 0.6) return;
    this.erasedAt = null;
    const before = this.cost();
    const hadStops = this.plan.stops.size, hadEdges = this.plan.net.edges.size, hadLines = this.plan.lines.size;
    const probe = this.plan.clone();
    const refund = eraseAt(this.world, probe, wx, wy, 0.45, true);
    const changed = probe.stops.size !== hadStops || probe.net.version !== this.plan.net.version || probe.lines.size !== hadLines || probe.net.edges.size !== hadEdges;
    if (!changed) return;
    this.erasedAt = { x: wx, y: wy };
    if (!this.erasing) { this.snapshot(); this.erasing = true; }
    this.plan = probe;
    this.afterEdit();
    if (refund > 0 || before !== this.cost()) sfx('erase');
  }

  // ------------------------------------------------------------------ input

  pointerDown(e: PointerEvent) {
    this.updateMouse(e);
    if (e.button === 1 || (e.button === 0 && this.keys.has(' '))) {
      this.dragPan = { x: e.clientX, y: e.clientY, cx: this.camTarget.x, cy: this.camTarget.y };
      return;
    }
    if (this.phase !== 'build') return;
    if (e.button === 2) {
      if (this.anchor || this.lineDraft || this.stroke) { this.cancelDraft(); sfx('close'); return; }
      this.erasing = false;
      this.eraseUnderMouse();
      this.erasing = true;
      return;
    }
    if (e.button !== 0) return;
    if (this.tool === 'erase') { this.erasing = false; this.eraseUnderMouse(); this.erasing = true; return; }
    const sk = STOP_TOOLS[this.tool];
    if (sk) { this.placeStopTool(sk); return; }
    if (this.tool === 'line') { this.lineClick(); return; }
    if (LINE_TOOLS[this.tool]) {
      if (this.anchor) {
        // second click of click-to-click mode commits and chains
        this.refreshPreview();
        const from = this.anchor, built = this.commitPreview();
        if (built) {
          const end = built.pts[built.pts.length - 1];
          this.held = built.raised && !built.end ? { a: from, b: { x: end.x, y: end.y }, kind: built.kind } : null;
          this.anchor = { x: end.x, y: end.y };
        }
        this.refreshPreview();
        return;
      }
      this.stroke = [{ x: this.mouse.wx, y: this.mouse.wy }];
      (this.stroke as any).sx = e.clientX;
      (this.stroke as any).sy = e.clientY;
      (this.stroke as any).moved = false;
    }
  }

  pointerMove(e: PointerEvent) {
    this.updateMouse(e);
    if (this.dragPan) {
      const s = this.scaleF / this.r.dpr;
      const dx = (e.clientX - this.dragPan.x) / s / 16, dy = (e.clientY - this.dragPan.y) / s / 8;
      // screen delta -> world delta
      this.camTarget.x = this.dragPan.cx - (dx + dy) / 2;
      this.camTarget.y = this.dragPan.cy - (dy - dx) / 2;
      return;
    }
    if (this.phase !== 'build') { this.hover(); return; }
    if ((e.buttons & 2 || (e.buttons & 1 && this.tool === 'erase')) && this.erasing) { this.eraseUnderMouse(); return; }
    if (this.stroke) {
      const st = this.stroke as any;
      if (!st.moved && Math.hypot(e.clientX - st.sx, e.clientY - st.sy) > 6) st.moved = true;
      if (st.moved) {
        extendStroke(this.stroke, { x: this.mouse.wx, y: this.mouse.wy });
        if (e.shiftKey) this.stroke.splice(1, this.stroke.length - 2);
        this.refreshPreview();
      }
    } else if (this.anchor) this.refreshPreview();
    this.hover();
  }

  pointerUp(e: PointerEvent) {
    this.updateMouse(e);
    if (this.dragPan) { this.dragPan = null; return; }
    if (this.erasing) { this.erasing = false; this.hooks.changed(); }
    if (this.stroke && e.button === 0) {
      const st = this.stroke as any;
      if (!st.moved) {
        // a click: start click-to-click mode from here
        this.anchor = this.stroke[0];
        this.stroke = null;
        this.refreshPreview();
        return;
      }
      this.refreshPreview();
      this.commitPreview();
      this.stroke = null;
      this.preview = null;
      this.buildable = null;
      this.hooks.tip(0, 0, null);
    }
  }

  private updateMouse(e: PointerEvent | MouseEvent) {
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
    const h = this.raised && LINE_TOOLS[this.tool] && (this.stroke || this.anchor) ? LAND_H : LAND_H;
    const [wx, wy] = this.r.screenToWorld(e.clientX, e.clientY, h);
    this.mouse.wx = wx;
    this.mouse.wy = wy;
  }

  private hover() {
    this.hoverStop = this.stopAt(this.mouse.wx, this.mouse.wy);
    const b = this.world.buildingAt(this.mouse.wx, this.mouse.wy);
    this.hoverBuilding = b ? b.id : -1;
    if (this.phase === 'build' && !this.stroke && !this.anchor) {
      if (this.tool === 'line' && this.lineDraft) {
        const kind = this.plan.stops.get(this.lineDraft[0])!.kind;
        const word = { bus: ['Bus', 'bus stop'], station: ['Train', 'station'], pier: ['Ferry', 'pier'], airport: ['Flight', 'airport'], dock: ['Bike', 'dock'], solar: ['', ''], wind: ['', ''], roundabout: ['', ''] }[kind];
        const next = this.hoverStop ? (this.hoverStop.kind === kind ? 'Click to add this stop' : `Pick a ${word[1]}`) : `Click a ${word[1]} to add it · Enter to finish`;
        this.hooks.tip(this.mouse.x, this.mouse.y, `<b>${word[0]} line · ${this.lineDraft.length} ${this.lineDraft.length === 1 ? 'stop' : 'stops'}</b><div class="sub">${next} · Backspace drops the last</div>`);
      } else if (this.tool === 'line') {
        this.hooks.tip(this.mouse.x, this.mouse.y, this.hoverStop ? 'Click to start a line here' : 'Click a stop to start a line');
      } else if (STOP_TOOLS[this.tool]) {
        const k = STOP_TOOLS[this.tool]!;
        const r = canPlaceStop(this.world, this.plan, this.rules, k, this.mouse.wx, this.mouse.wy);
        this.hooks.tip(this.mouse.x, this.mouse.y, r.ok ? `<span class="cost">$${STOP_COST[k].toLocaleString()}</span>` : r.reason!, !r.ok);
      } else if (b && (b.workers || b.residents)) {
        const acc = buildingAccess(this.plan, b), s = this.splitOf(b.id);
        const kind = b.workers ? (b.kind === 'tower' ? 'Tower' : 'Office') : b.kind === 'house' ? 'House' : b.kind === 'terrace' ? 'Terrace' : 'Apartments';
        const joined = this.joins.find((j) => j.b === b)?.at;
        const road = !s.drive ? '' : joined ? ' · on a road' : acc ? ` · <span class="bad">road does not reach their ${b.workers ? 'homes' : 'work'}</span>` : ' · <span class="bad">needs a road</span>';
        const rows = [s.drive ? `${s.drive} drive${road}` : '', s.walk ? `${s.walk} walk or ride` : ''].filter(Boolean).join('<br>');
        this.hooks.tip(this.mouse.x, this.mouse.y, `<b>${kind} · ${s.drive + s.walk} people</b><div class="sub">${rows}</div>`);
      } else this.hooks.tip(0, 0, null);
    }
  }

  keyDown(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.shiftKey ? this.redo() : this.undo(); e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { this.redo(); e.preventDefault(); return; }
    if (k === 'h' && this.phase === 'run' && levelNum(this.def) >= levelNum(levelById(HEAT_LIVE_LEVEL)!)) { this.heatLive = !this.heatLive; sfx('toggle'); this.hooks.changed(); return; }
    this.keys.add(k);
    if (k === 'escape') { if (this.anchor || this.lineDraft || this.stroke) { this.cancelDraft(); return; } }
    if (k === 'enter' && this.lineDraft) { this.finishLine(); return; }
    if (k === 'backspace' && this.lineDraft) { this.lineDraft.pop(); if (!this.lineDraft.length) this.cancelDraft(); this.hooks.changed(); e.preventDefault(); return; }
    if (k === 'q' || k === 'tab') { this.toggleRaised(); e.preventDefault(); return; }
    if (k === 'x') { this.setTool('erase'); return; }
    if (k === 'l') { this.setTool('line'); return; }
    if (k === '=' || k === '+') this.zoomAt(1, innerWidth / 2, innerHeight / 2);
    if (k === '-') this.zoomAt(-1, innerWidth / 2, innerHeight / 2);
    const n = parseInt(k, 10);
    if (n >= 1 && n <= 9) {
      const avail = NUMBERED_TOOLS.filter((t) => this.def.tools.includes(t));
      if (avail[n - 1]) this.setTool(avail[n - 1]);
    }
  }
  keyUp(e: KeyboardEvent) {
    this.keys.delete(e.key.toLowerCase());
  }

  // ------------------------------------------------------------------ run

  /** Build a sim for the current plan (also used for the pre-start check). */
  makeSim() {
    return new Sim(this.world, this.plan, simConfig(this.def));
  }

  start(sim?: Sim) {
    if (this.phase !== 'build') return;
    this.cancelDraft();
    this.sim = sim ?? this.makeSim();
    this.phase = 'run';
    this.acc = 0;
    this.lastHome = 0;
    this.paused = false;
    this.pins = [];
    sfx('start');
    this.hooks.changed();
  }

  /** Numbered spots from the last failed run, shown in build mode until the next run. */
  pins: { x: number; y: number }[] = [];

  focus(x: number, y: number) {
    this.camTarget.x = x;
    this.camTarget.y = y;
    this.camTarget.scale = Math.max(this.camTarget.scale, Math.min(4, this.fitScale * 2));
  }

  stopRun() {
    this.setHeat(null);
    this.sim = null;
    this.phase = 'build';
    this.result = null;
    this.hooks.changed();
  }

  private finish() {
    this.result = evaluate(this.def, this.world, this.plan, this.sim!);
    this.phase = 'done';
    this.hooks.finished(this.result);
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    this.time += dt;
    this.updateCamera(dt);
    if (this.def.forecast) {
      // the old weather fades out before the new one fades in, over 1.5 s each
      const r = this.r, want = this.sim && this.phase !== 'build' ? this.sim.weather : this.def.forecast[0][1];
      if (want !== r.weather && (r.weather === 'clear' || r.wetK <= 0)) { r.weather = want; r.wetK = 0; }
      r.wetK = Math.min(1, Math.max(0, r.wetK + (want === r.weather ? dt : -dt) / 1.5));
    }
    if (this.phase === 'run' && this.sim && !this.paused) {
      this.acc += dt * this.speed;
      let steps = 0;
      while (this.acc >= DT && steps < 600) {
        this.sim.tick();
        this.acc -= DT;
        steps++;
        if (this.sim.done) break;
      }
      if (this.acc > DT * 4) this.acc = 0;
      const home = this.sim.people.filter((p) => p.state === 'home').length;
      if (home > this.lastHome) {
        for (const p of this.sim.people) if (p.state === 'home' && p.arrived > this.sim.t - DT * steps - 1e-9 && p.arrived <= this.sim.t) {
          this.particles.push({ x: p.home.door.x, y: p.home.door.y, h: 0.6, t: 0, kind: 'heart' });
          sfx('arrive', { rate: 0.9 + Math.random() * 0.3 });
        }
        this.lastHome = home;
      }
      this.hooks.tick();
      if (this.sim.done) this.finish();
    }
    for (const p of this.particles) p.t += dt;
    this.particles = this.particles.filter((p) => p.t < 1.2);
  }

  tod() {
    return this.sim ? this.sim.t : 0;
  }

  /** Depth key that puts a train car under a station roof it overlaps, or null when it is clear of every station. */
  private underRoof(x: number, y: number, h: number): number | null {
    for (const s of this.plan.stops.values()) {
      if (s.kind !== 'station' || Math.abs(s.h - h) > 0.3) continue;
      const dx = x - s.x, dy = y - s.y, c = Math.cos(s.ang), n = Math.sin(s.ang);
      if (Math.abs(dx * c + dy * n) < STATION_HALF_LEN + CAR_HALF_LEN && Math.abs(dy * c - dx * n) < 0.7) return s.x + s.y + 0.69;
    }
    return null;
  }

  render() {
    const dyn: DynSprite[] = [];
    const vs = vehicleSprites();
    const P = this.r.P;
    // stops
    for (const s of this.plan.stops.values()) {
      let spr, key = s.x + s.y, x = s.x, y = s.y;
      if (s.kind === 'bus') {
        // stand on the right-hand kerb
        x = s.x - Math.sin(s.ang) * 0.44; y = s.y + Math.cos(s.ang) * 0.44;
        spr = propSprite('busStop', quant(s.ang));
        key = x + y + 0.1;
      } else if (s.kind === 'station') { spr = propSprite('station', quant(s.ang)); key = s.x + s.y + 0.7; }
      else if (s.kind === 'pier') { spr = propSprite('pier', 0); key = s.x + s.y + 0.4; }
      else if (s.kind === 'dock') {
        x = s.x - Math.sin(s.ang) * 0.42; y = s.y + Math.cos(s.ang) * 0.42;
        spr = propSprite('dock', quant(s.ang));
        key = x + y + 0.1;
      }
      else if (s.kind === 'solar') { spr = propSprite('solar', 0); key = s.x + s.y + 1.2; }
      // flat paint on the road: drawn under the cars that drive over it
      else if (s.kind === 'roundabout') { spr = propSprite('roundabout', 0); key = s.x + s.y - 2; }
      else if (s.kind === 'wind') { spr = propSprite(`wind${Math.floor(this.time * 9) % 3}` as 'wind0', 0); key = s.x + s.y + 0.5; }
      else { spr = propSprite('airport', 0); key = s.x + s.y + 1.2; }
      const [sx, sy] = toScreen(P, x, y, LAND_H + s.h);
      dyn.push({ key, spr, x: sx, y: sy });
    }
    // vehicles
    if (this.sim) {
      for (const v of this.sim.cars) {
        const [sx, sy] = toScreen(P, v.x, v.y, LAND_H + v.h);
        dyn.push({ key: this.r.onDeck(v.x, v.y, v.h, v.x + v.y + (v.h > 0.3 ? 0.5 : v.h > 0.05 ? 0.47 : 0)), spr: vs.cars[v.color % vs.cars.length].dirs[dirIndex(v.ang)], x: sx, y: sy });
      }
      for (const run of this.sim.runs) for (const v of run.vehicles) {
        if (!v.alive) continue;
        if (v.atStop && (v.type === 'ferry' || v.type === 'plane')) {
          const st = run.visits[v.hop].stop;
          v.x = st.x; v.y = st.y;
        } else if (v.atStop && !v.link) {
          // dwelling vehicles keep their last position
        }
        const set = v.type === 'bus' ? vs.bus : v.type === 'train' ? vs.train : v.type === 'intercity' ? vs.intercity : v.type === 'ferry' ? vs.boat : vs.plane;
        const base = v.type === 'ferry' ? 0.05 : v.type === 'plane' ? 0 : LAND_H;
        const [sx, sy] = toScreen(P, v.x, v.y, base + v.h);
        let key = v.x + v.y + (v.h > 0.3 ? 0.5 : 0);
        if (v.type === 'plane') key = v.h > 0.5 ? 1e6 : key + 1.3;
        if (v.type === 'train' || v.type === 'intercity') {
          // a train is a short consist of cars
          for (let c = 2; c >= 0; c--) {
            const car = c ? this.sim.trainCar(v, c * 1.38) : v;
            const [tx, ty] = toScreen(P, car.x, car.y, LAND_H + car.h);
            dyn.push({ key: this.underRoof(car.x, car.y, car.h) ?? this.r.onDeck(car.x, car.y, car.h, car.x + car.y + (car.h > 0.3 ? 0.5 : 0) + 0.01), spr: set.dirs[dirIndex(car.ang)], x: tx, y: ty });
          }
        } else dyn.push({ key: v.type === 'plane' ? key : this.r.onDeck(v.x, v.y, v.h, key), spr: set.dirs[dirIndex(v.ang)], x: sx, y: sy });
      }
    }
    const { buf, n } = this.peopleBuffer();
    this.r.frame(this.tod(), this.time, dyn, buf, n, (g, view) => this.overlay(g, view), (sc, toPx) => { if (this.showcase) return; this.zoneLabels(sc, toPx); this.officeLabels(sc, toPx); this.dockLabels(sc, toPx); this.joinLabels(sc, toPx); this.stopMarkers(sc, toPx); this.drawPins(sc, toPx); this.moodMarks(sc, toPx); this.heatPins(sc, toPx); }, (g, view) => this.underlay(g, view));
  }

  private pbuf = new Float32Array(6 * 512);
  private peopleBuffer() {
    const P = this.r.P;
    if (!this.sim) {
      return { buf: this.pbuf, n: 0 };
    }
    const ppl = this.sim.people;
    if (this.pbuf.length < ppl.length * 6) this.pbuf = new Float32Array(ppl.length * 6 + 600);
    let n = 0;
    const queuePos = new Map<number, number>(), crowd = new Map<number, number>();
    for (const p of ppl) {
      let x = p.x, y = p.y, h = p.h;
      if (p.state === 'walk') { /* as is */ }
      else if (p.state === 'wait') {
        const k = queuePos.get(p.stopId) ?? 0;
        queuePos.set(p.stopId, k + 1);
        const st = this.plan.stops.get(p.stopId);
        if (!st) continue;
        // loose rows along the kerb or platform, each person nudged by a fixed amount
        const per = st.kind === 'station' ? 10 : 6;
        const j1 = (((p.id * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.09, j2 = (((p.id * 40503 + 7) * 2246822519 >>> 0) / 4294967296 - 0.5) * 0.07;
        const along = ((k % per) - (per - 1) / 2) * 0.15 + (Math.floor(k / per) % 2) * 0.075 + j1;
        const side = (st.kind === 'bus' ? 0.6 : st.kind === 'station' ? 0.85 : 0.5) + Math.floor(k / per) * 0.13 + j2;
        const c = Math.cos(st.ang), n = Math.sin(st.ang);
        x = st.x - n * side + c * along;
        y = st.y + c * side + n * along;
        h = st.kind === 'station' ? st.h : 0;
      } else if (p.state === 'parkwait' || p.state === 'stuck' || (p.state === 'office' && this.sim.t >= p.depart - 0.5)) {
        // the crowd at the door is capped; the office badge carries the full count
        const k = crowd.get(p.office.id) ?? 0;
        crowd.set(p.office.id, k + 1);
        if (k >= CROWD_MAX) continue;
        x = p.office.door.x + ((p.id % 5) - 2) * 0.12;
        y = p.office.door.y + 0.1 + ((p.id >> 3) % 3) * 0.1;
      } else continue;
      const [sx, sy] = toScreen(P, x, y, LAND_H + h);
      const o = n * 6;
      this.pbuf[o] = sx; this.pbuf[o + 1] = sy; this.pbuf[o + 2] = this.r.onDeck(x, y, h, x + y + (h > 0.3 ? 0.55 : 0.02));
      this.pbuf[o + 3] = p.color; this.pbuf[o + 4] = p.id; this.pbuf[o + 5] = p.riding ? 2 : p.moving ? 1 : 0;
      n++;
    }
    return { buf: this.pbuf, n };
  }

  // ------------------------------------------------------------------ overlay

  /** Route lines: ground-level stretches go under buildings and vehicles, raised and air stretches over them. */
  private drawRoutes(g: CanvasRenderingContext2D, sp: (x: number, y: number, h?: number) => [number, number], ground: boolean) {
    g.globalAlpha = this.phase === 'build' ? 0.95 : 0.4;
    g.lineWidth = 2;
    this.runs.forEach((run, ri) => {
      if (run.line.id === this.editingLine) return;
      g.strokeStyle = run.ok ? LINE_COLORS[run.line.color % LINE_COLORS.length] : '#e0534a';
      const air = run.mode === 'air';
      if (air && ground) return;
      const off = (ri % 3 - 1) * 0.08;
      if (air || run.mode === 'ferry') g.setLineDash([4, 3]);
      run.hops.forEach((hop, hi) => {
        // ping-pong lines retrace: only draw the outbound half
        if (!isLoop(run) && hi >= Math.ceil(run.hops.length / 2) && run.hops.length > 1) return;
        const pts = hopPolyline(hop);
        const at = (i: number) => sp(pts[i].x + off, pts[i].y + off, air ? Math.sin((i / Math.max(1, pts.length - 1)) * Math.PI) * 3 : pts[i].h + 0.15);
        g.beginPath();
        let open = false;
        for (let i = 0; i + 1 < pts.length; i++) {
          const low = !air && pts[i].h < 0.3 && pts[i + 1].h < 0.3;
          if (low !== ground) { open = false; continue; }
          if (!open) g.moveTo(...at(i));
          g.lineTo(...at(i + 1));
          open = true;
        }
        g.stroke();
      });
      g.setLineDash([]);
    });
    g.globalAlpha = 1;
    g.lineWidth = 1;
  }

  private screenFn(view: { x: number; y: number }) {
    const P = this.r.P;
    return (x: number, y: number, h = 0): [number, number] => {
      const [a, b] = toScreen(P, x, y, LAND_H + h);
      return [a - view.x, b - view.y];
    };
  }

  /** Ground-level marks, drawn before buildings and vehicles so those cover them. */
  private underlay(g: CanvasRenderingContext2D, view: { x: number; y: number }) {
    const sp = this.screenFn(view);
    // zones
    for (const z of this.world.zones) this.drawZone(g, sp, z);
    // ferry wakes
    if (this.sim) for (const run of this.sim.runs) for (const v of run.vehicles) {
      if (v.type !== 'ferry' || v.atStop) continue;
      const c = Math.cos(v.ang), s = Math.sin(v.ang);
      for (let k = 0; k < 10; k++) {
        const d = 0.85 + k * 0.22, w = 0.3 + k * 0.07;
        g.fillStyle = `rgba(240,248,255,${0.75 * (1 - k / 10)})`;
        for (const side of [-1, 1]) {
          const [x, y] = sp(v.x - c * d - s * w * side, v.y - s * d + c * w * side, -LAND_H + 0.05);
          g.fillRect(Math.round(x), Math.round(y), 2, 1);
        }
      }
    }
    // crossings: a zebra where walkers are on the road, red while it holds up a car
    if (this.sim) {
      const held = new Set(this.sim.cars.map((v) => v.cause));
      for (const [eid, list] of this.sim.blockers) {
        const e = this.plan.net.edges.get(eid);
        if (!e) continue;
        for (const b of list) {
          const q = sampleAt(e.pts, e.cum, b.s), c = Math.cos(q.ang), n = Math.sin(q.ang);
          g.fillStyle = held.has(crossKey(eid, b.s)) ? '#e0534a' : '#f4f1e8';
          for (let k = -2; k <= 2; k++) for (let t = -4; t <= 4; t++) {
            const [x, y] = sp(q.x + c * t * 0.04 - n * k * 0.13, q.y + n * t * 0.04 + c * k * 0.13, q.h);
            g.fillRect(Math.round(x), Math.round(y), 1, 1);
          }
        }
      }
    }
    // homes and offices car owners use that no ground road reaches yet: a road touching the outline on any side reaches them
    if (this.phase === 'build') {
      const R = ACCESS_R - 0.4;
      for (const { b, at } of this.joins) {
        if (at) continue;
        const c = [[b.x - R, b.y - R], [b.x + b.w + R, b.y - R], [b.x + b.w + R, b.y + b.d + R], [b.x - R, b.y + b.d + R]].map(([x, y]) => sp(x, y));
        g.fillStyle = 'rgba(242,140,56,0.16)';
        g.beginPath();
        c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.fill();
        g.fillStyle = '#f28c38';
        c.forEach(([x0, y0], i) => {
          const [x1, y1] = c[(i + 1) % 4], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
          for (let k = 0; k <= n; k++) if (k % 7 < 4) g.fillRect(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), 1, 1);
        });
      }
    }
    this.drawRoutes(g, sp, true);
  }

  private overlay(g: CanvasRenderingContext2D, view: { x: number; y: number }) {
    const sp = this.screenFn(view);
    if (this.sim && (this.heat || (this.heatLive && this.phase === 'run'))) { this.drawHeat(g, sp, this.heat ?? 'live'); if (this.heat) return; }
    // Lines tool: wash the world out so the stops stand out
    const focus = this.phase === 'build' && this.tool === 'line';
    if (focus) {
      g.fillStyle = 'rgba(246,242,234,0.62)';
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      this.drawRoutes(g, sp, true);
    } else if (this.phase === 'build') {
      const bob = Math.round(Math.sin(this.time * 4) * 1.5);
      for (const { b, at } of this.joins) {
        if (at) continue;
        const [x, y] = sp(b.x + b.w / 2, b.y + b.d / 2, buildingHeight(b) + 0.3);
        pix(g, Math.round(x) - 6, Math.round(y) - 13 + bob, PIN, PIN_COL);
      }
    }
    this.drawRoutes(g, sp, false);
    // draft line
    if (this.lineDraft) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.setLineDash([3, 2]);
      g.beginPath();
      this.lineDraft.forEach((id, i) => {
        const s = this.plan.stops.get(id)!;
        const [x, y] = sp(s.x, s.y, s.h + 0.3);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      });
      const [mx, my] = sp(this.mouse.wx, this.mouse.wy, 0.3);
      g.lineTo(mx, my);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    }
    // stop badges
    if (focus) {
      for (const s of this.plan.stops.values()) {
        if (this.hoverStop !== s && !this.lineDraft?.includes(s.id)) continue;
        const [x, y] = sp(s.x, s.y, s.h);
        g.strokeStyle = '#ffffff'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(Math.round(x), Math.round(y), 11, 5.5, 0, 0, Math.PI * 2); g.stroke();
      }
      g.lineWidth = 1;
    } else for (const s of this.plan.stops.values()) {
      if (!TRANSIT_STOP(s.kind)) continue;
      const lines = [...this.plan.lines.values()].filter((l) => l.stops.includes(s.id));
      const [x, y] = sp(s.x, s.y, s.h + (s.kind === 'station' ? 1.0 : s.kind === 'airport' ? 1.4 : 0.75));
      const hl = this.hoverStop === s || this.lineDraft?.includes(s.id);
      g.fillStyle = hl ? '#ffffff' : 'rgba(36,50,74,0.85)';
      g.beginPath(); g.arc(Math.round(x), Math.round(y) - 4, hl ? 4 : 3, 0, Math.PI * 2); g.fill();
      lines.forEach((l, i) => {
        g.fillStyle = LINE_COLORS[l.color % LINE_COLORS.length];
        g.fillRect(Math.round(x) - 4 + i * 3, Math.round(y) - 1, 2, 2);
      });
      if (this.sim) {
        const q = this.sim.stopWait.get(s.id)?.length ?? 0;
        if (q > 15) {
          g.fillStyle = '#e0534a';
          g.fillRect(Math.round(x) - 1, Math.round(y) - 12, 2, 4);
          g.fillRect(Math.round(x) - 1, Math.round(y) - 7, 2, 1);
        }
      }
    }
    // preview of the line being drawn
    const bp = this.preview, part = this.buildable;
    if (bp && bp.pts.length > 1) {
      const hw = HW[bp.kind];
      // white: what gets built on release; red: the rest of the stroke, which is dropped
      const quad = (a: Pt3, b: Pt3, bad: boolean) => {
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const nx = -Math.sin(ang) * hw, ny = Math.cos(ang) * hw;
        const p1 = sp(a.x + nx, a.y + ny, a.h), p2 = sp(b.x + nx, b.y + ny, b.h), p3 = sp(b.x - nx, b.y - ny, b.h), p4 = sp(a.x - nx, a.y - ny, a.h);
        g.fillStyle = bad ? 'rgba(230,70,60,0.55)' : 'rgba(255,255,255,0.5)';
        g.beginPath(); g.moveTo(...p1); g.lineTo(...p2); g.lineTo(...p3); g.lineTo(...p4); g.closePath(); g.fill();
      };
      if (part) for (let i = 0; i < part.pts.length - 1; i++) quad(part.pts[i], part.pts[i + 1], false);
      if (part !== bp) {
        let s = 0;
        for (let i = 0; i < bp.pts.length - 1; i++) {
          const a = bp.pts[i], b = bp.pts[i + 1];
          s += Math.hypot(b.x - a.x, b.y - a.y);
          if (!part || s > part.len) quad(a, b, true);
        }
        if (part) { const e = part.pts[part.pts.length - 1], [x, y] = sp(e.x, e.y, e.h); drawCut(g, Math.round(x), Math.round(y)); }
      }
      // height guide: posts from the ground for raised parts
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      for (let i = 0; i < bp.pts.length; i += 4) {
        const p = bp.pts[i];
        if (p.h < 0.3) continue;
        const [x0, y0] = sp(p.x, p.y, 0), [x1, y1] = sp(p.x, p.y, p.h);
        g.beginPath(); g.moveTo(x0 + 0.5, y0); g.lineTo(x1 + 0.5, y1); g.stroke();
      }
      for (const c of bp.crossings) {
        const [x, y] = sp(c.x, c.y, c.type === 'junction' ? bp.pts[c.i].h : 0);
        g.fillStyle = c.type === 'junction' ? '#ffffff' : c.type === 'conflict' ? '#e0534a' : 'rgba(255,255,255,0.6)';
        g.beginPath(); g.arc(Math.round(x), Math.round(y), c.type === 'junction' ? 2.5 : 2, 0, Math.PI * 2); g.fill();
      }
      const ends = [bp.start, bp.end];
      for (const e of ends) {
        if (!e) continue;
        const [x, y] = sp(e.x, e.y, e.h);
        g.strokeStyle = '#ffffff';
        g.beginPath(); g.arc(Math.round(x), Math.round(y), 4, 0, Math.PI * 2); g.stroke();
      }
    } else if (this.phase === 'build' && LINE_TOOLS[this.tool] && this.mouse.inside) {
      // cursor ghost
      const [x, y] = sp(this.mouse.wx, this.mouse.wy, 0);
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath(); g.ellipse(Math.round(x), Math.round(y), 4, 2, 0, 0, Math.PI * 2); g.fill();
      if (this.raised) {
        const [, y1] = sp(this.mouse.wx, this.mouse.wy, RAISED_H);
        g.fillRect(Math.round(x), Math.round(y1), 1, Math.round(y - y1));
        g.beginPath(); g.ellipse(Math.round(x), Math.round(y1), 4, 2, 0, 0, Math.PI * 2); g.fill();
      }
    }
    // erase brush
    if (this.phase === 'build' && this.mouse.inside && (this.tool === 'erase' || this.erasing || this.keys.has('shift_erase'))) {
      const [x, y] = sp(this.mouse.wx, this.mouse.wy, 0);
      g.strokeStyle = 'rgba(240,90,80,0.95)';
      g.fillStyle = 'rgba(240,90,80,0.25)';
      g.beginPath(); g.ellipse(Math.round(x), Math.round(y), 0.45 * 22.6, 0.45 * 11.3, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // windy ground, where turbines can stand
    if (this.phase === 'build' && this.tool === 'wind') {
      this.windyTiles ??= windyTiles(this.world);
      g.fillStyle = 'rgba(214,250,190,0.32)';
      for (const [x, y] of this.windyTiles) { g.beginPath(); g.moveTo(...sp(x, y)); g.lineTo(...sp(x + 1, y)); g.lineTo(...sp(x + 1, y + 1)); g.lineTo(...sp(x, y + 1)); g.fill(); }
    }
    // stop placement ghost
    const sk = STOP_TOOLS[this.tool];
    if (this.phase === 'build' && sk && this.mouse.inside) {
      const r = canPlaceStop(this.world, this.plan, this.rules, sk, this.mouse.wx, this.mouse.wy);
      if (r.at) {
        const [x, y] = sp(r.at.x, r.at.y, r.at.h);
        g.strokeStyle = r.ok ? '#ffffff' : '#e0534a';
        g.lineWidth = 1;
        const rad = sk === 'airport' || sk === 'solar' ? 30 : sk === 'station' ? 18 : 9;
        g.beginPath(); g.ellipse(Math.round(x), Math.round(y), rad, rad / 2, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    // office hover: who goes where
    if (this.hoverBuilding >= 0) {
      const b = this.world.buildings[this.hoverBuilding];
      const [x, y] = sp(b.x + b.w / 2, b.y + b.d / 2, 0);
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.ellipse(Math.round(x), Math.round(y), b.w * 12 + 6, b.d * 6 + 3, 0, 0, Math.PI * 2); g.stroke();
    }
    // stuck markers during run
    if (this.sim) {
      for (const b of this.world.buildings) {
        if (!b.workers) continue;
        const stuck = this.sim.people.some((p) => p.office === b && p.state === 'stuck');
        if (!stuck) continue;
        const [x, y] = sp(b.door.x, b.door.y, 2.2 + Math.sin(this.time * 6) * 0.05);
        g.fillStyle = '#e0534a';
        g.beginPath(); g.arc(Math.round(x), Math.round(y), 5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff';
        g.fillRect(Math.round(x) - 1, Math.round(y) - 3, 2, 4);
        g.fillRect(Math.round(x) - 1, Math.round(y) + 2, 2, 1);
      }
    }
    // particles
    for (const p of this.particles) {
      if (p.t < 0) continue;
      const [x, y] = sp(p.x, p.y, p.h + (p.kind === 'heart' ? p.t * 1.2 : p.t * 0.4));
      const a = clamp(1 - p.t / 1.2, 0, 1);
      g.globalAlpha = a;
      if (p.kind === 'heart') drawHeart(g, Math.round(x), Math.round(y));
      else if (p.kind === 'join') pix(g, Math.round(x) - 4, Math.round(y) - 4, CHECK, CHECK_COL);
      else if (p.kind === 'puff') { g.fillStyle = '#f4efe6'; const r = 1 + p.t * 5; g.fillRect(Math.round(x - r), Math.round(y - r / 2), Math.round(r * 2), Math.round(r)); }
      else { g.fillStyle = '#fff6c8'; for (let k = 0; k < 6; k++) { const an = k * 1.047 + p.t * 3; g.fillRect(Math.round(x + Math.cos(an) * p.t * 18), Math.round(y + Math.sin(an) * p.t * 9 - 6), 2, 2); } }
      g.globalAlpha = 1;
    }
  }

  /** During the run: how many workers are queuing to drive out of each office, and how many have no way home. */
  private officeLabels(sc: CanvasRenderingContext2D, toPx: (x: number, y: number) => [number, number]) {
    if (!this.sim || this.heat) return;
    const queued = new Map<Building, number>(), lost = new Map<Building, number>();
    for (const p of this.sim.people) {
      if (p.state === 'parkwait') queued.set(p.office, (queued.get(p.office) ?? 0) + 1);
      else if (p.state === 'stuck') lost.set(p.office, (lost.get(p.office) ?? 0) + 1);
    }
    const dpr = this.r.dpr;
    // offices close together on screen share one chip per kind, so a dense downtown stays readable
    const chips: { x: number; y: number; n: number; kind: 'car' | 'fan' | 'lost' }[] = [];
    const add = (x: number, y: number, n: number, kind: 'car' | 'fan' | 'lost') => {
      const c = chips.find((o) => o.kind === kind && Math.abs(o.x - x) < 90 * dpr && Math.abs(o.y - y) < 60 * dpr);
      if (c) c.n += n; else chips.push({ x, y, n, kind });
    };
    for (const b of new Set([...queued.keys(), ...lost.keys()])) {
      const [x, y] = toPx(b.door.x, b.door.y);
      const fans = b.residents > 0; // only fans set out from homes
      if (queued.get(b)) add(x, y - 43 * dpr, queued.get(b)!, fans ? 'fan' : 'car');
      if (lost.get(b)) add(x, y - 64 * dpr, lost.get(b)!, 'lost');
    }
    sc.font = `900 ${Math.round(13 * dpr)}px Nunito`;
    sc.textBaseline = 'middle';
    const u = Math.max(1, Math.round(1.5 * dpr)), h = 20 * dpr;
    for (const c of chips) {
      const icon = c.kind === 'lost' ? PIX.cross : c.kind === 'fan' ? PIX.person : PIX.car;
      const iw = icon[0].length * u, t = `${c.n}`, w = iw + sc.measureText(t).width + 16 * dpr;
      const x = Math.round(c.x - w / 2), y = Math.round(c.y);
      sc.fillStyle = c.kind === 'lost' ? '#24324a' : c.kind === 'fan' ? '#8a4fd1' : '#b63b33';
      sc.beginPath(); sc.roundRect(x, y, w, h, 10 * dpr); sc.fill();
      sc.fillStyle = '#fff';
      const ix = x + 6 * dpr, iy = Math.round(y + h / 2 - (icon.length * u) / 2);
      icon.forEach((r, j) => [...r].forEach((ch, k) => { if (ch === '#') sc.fillRect(ix + k * u, iy + j * u, u, u); }));
      sc.fillText(t, Math.round(ix + iw + 4 * dpr), Math.round(y + h / 2 + dpr));
    }
  }

  /** Bikes left at each dock: green while it has some, red once it runs dry. */
  private dockLabels(sc: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) {
    if (this.heat) return;
    const dpr = this.r.dpr;
    sc.font = `900 ${Math.round(12 * dpr)}px Nunito`;
    sc.textBaseline = 'middle';
    sc.textAlign = 'center';
    for (const s of this.plan.stops.values()) {
      if (s.kind !== 'dock') continue;
      const n = this.sim?.dockBikes.get(s.id) ?? DOCK_BIKES;
      const [x, y] = toPx(s.x - Math.sin(s.ang) * 0.42, s.y + Math.cos(s.ang) * 0.42, 0.9);
      const t = `${n}`, w = Math.max(22 * dpr, sc.measureText(t).width + 26 * dpr), h = 18 * dpr, top = Math.round(y - 22 * dpr);
      sc.fillStyle = n ? '#26a37a' : '#b63b33';
      sc.beginPath(); sc.roundRect(Math.round(x - w / 2), top, w, h, 9 * dpr); sc.fill();
      sc.fillStyle = '#fff';
      const u = Math.max(1, Math.round(1.5 * dpr)), ix = Math.round(x - w / 2 + 5 * dpr), iy = Math.round(top + h / 2 - 2.5 * u);
      STOP_ICON.dock.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') sc.fillRect(ix + i * u, iy + j * u, u, u); }));
      sc.fillText(t, Math.round(x + 9 * dpr), Math.round(top + h / 2 + dpr));
    }
    sc.textAlign = 'left';
  }

  /** The heatmap: a dark wash, then the layer's marks on the roads, lines and streets. */
  private drawHeat(g: CanvasRenderingContext2D, sp: (x: number, y: number, h?: number) => [number, number], mode: HeatLayer | 'live') {
    const sim = this.sim!, heat = sim.heat;
    g.fillStyle = mode === 'live' ? 'rgba(18,24,38,0.22)' : 'rgba(18,24,38,0.55)';
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    if (mode === 'live') g.globalAlpha = 0.8;
    const [x0, y0] = sp(0, 0), [x1, y1] = sp(1, 0), tw = Math.hypot(x1 - x0, y1 - y0);
    const seg = (e: { pts: Pt3[]; cum: number[] }, a: number, b: number) => {
      const p = sampleAt(e.pts, e.cum, a), q = sampleAt(e.pts, e.cum, b);
      g.beginPath(); g.moveTo(...sp(p.x, p.y, p.h)); g.lineTo(...sp(q.x, q.y, q.h)); g.stroke();
    };
    g.lineCap = 'round';
    if (mode === 'traffic' || mode === 'live') {
      // live: car-minutes lost per tile in the last few minutes; after the run: minutes each car lost per tile
      const steps = mode === 'live' ? [0.4, 1.5, 4] : [0.1, 0.35, 1];
      for (const h of heat.edges.values()) {
        if (!h.cars && mode !== 'live') continue;
        const arr = mode === 'live' ? h.live : h.lost, len = h.e.cum[h.e.cum.length - 1];
        for (let i = 0; i < arr.length; i++) {
          const v = mode === 'live' ? arr[i] : arr[i] / Math.max(1, h.cars);
          if (mode === 'live' && v < 0.05) continue;
          const k = v < steps[0] ? 0 : v < steps[1] ? 1 : v < steps[2] ? 2 : 3;
          g.strokeStyle = HEAT_COL[k];
          g.lineWidth = tw * (mode === 'live' ? 0.2 : k === 3 ? 0.5 : 0.36);
          seg(h.e, i, Math.min(len, i + 1));
          if (k === 3) {
            const p = sampleAt(h.e.pts, h.e.cum, Math.min(len, i + 0.5)), [cx, cy] = sp(p.x, p.y, p.h);
            g.fillStyle = 'rgba(224,68,58,0.22)';
            g.beginPath(); g.ellipse(cx, cy, tw * 1.1, tw * 0.6, 0, 0, Math.PI * 2); g.fill();
          }
        }
      }
      // queues off the road: car parks in red, stops in blue, bigger for more minutes waited
      if (mode === 'traffic') {
        const spots: [Pt, number, string][] = [];
        for (const [id, e] of heat.exits) if (e.n) spots.push([this.world.buildings[id].door, e.wait, '224,68,58']);
        for (const [id, st] of heat.stops) { const s = this.plan.stops.get(id); if (s && st.riders) spots.push([s, st.wait, '79,143,240']); }
        const top = Math.max(1, ...spots.map((x) => x[1]));
        for (const [at, w, rgb] of spots) {
          const r = tw * (0.6 + 2.2 * Math.sqrt(w / top)), [cx, cy] = sp(at.x, at.y);
          for (const [k, a] of [[1, 0.28], [0.6, 0.42], [0.3, 0.65]]) {
            g.fillStyle = `rgba(${rgb},${a})`;
            g.beginPath(); g.ellipse(cx, cy, r * k, r * k * 0.55, 0, 0, Math.PI * 2); g.fill();
          }
        }
      }
    } else if (mode === 'choices') {
      let top = 1;
      for (const v of heat.walk.values()) top = Math.max(top, v);
      for (const [k, v] of heat.walk) {
        const x = k % 4096, y = Math.floor(k / 4096);
        g.fillStyle = `rgba(52,199,120,${0.15 + 0.6 * Math.sqrt(v / top)})`;
        g.beginPath(); g.moveTo(...sp(x, y)); g.lineTo(...sp(x + 1, y)); g.lineTo(...sp(x + 1, y + 1)); g.lineTo(...sp(x, y + 1)); g.fill();
      }
      let cars = 1;
      for (const h of heat.edges.values()) cars = Math.max(cars, h.cars);
      g.strokeStyle = '#f08a3c';
      for (const h of heat.edges.values()) {
        if (!h.cars) continue;
        g.lineWidth = tw * (0.1 + 0.55 * Math.sqrt(h.cars / cars));
        g.beginPath();
        h.e.pts.forEach((p, i) => (i ? g.lineTo(...sp(p.x, p.y, p.h)) : g.moveTo(...sp(p.x, p.y, p.h))));
        g.stroke();
      }
      let riders = 1;
      for (const v of heat.hops.values()) riders = Math.max(riders, v);
      g.strokeStyle = '#4f8ff0';
      for (const run of sim.runs) run.hops.forEach((hop, hi) => {
        const n = heat.hops.get(`${run.line.id}:${hi}`) ?? 0;
        if (!n) return;
        const pts = hopPolyline(hop);
        g.lineWidth = tw * (0.1 + 0.55 * Math.sqrt(n / riders));
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(...sp(p.x, p.y, p.h + 0.1)) : g.moveTo(...sp(p.x, p.y, p.h + 0.1))));
        g.stroke();
      });
    } else if (mode === 'carbon') {
      let top = 1e-6;
      for (const h of heat.edges.values()) for (let i = 0; i < h.co2Car.length; i++) top = Math.max(top, h.co2Car[i] + h.co2Bus[i]);
      for (const h of heat.edges.values()) {
        const len = h.e.cum[h.e.cum.length - 1];
        for (let i = 0; i < h.co2Car.length; i++) {
          const v = (h.co2Car[i] + h.co2Bus[i]) / top;
          if (v < 0.02) continue;
          const p = sampleAt(h.e.pts, h.e.cum, Math.min(len, i + 0.5)), [cx, cy] = sp(p.x, p.y, p.h), r = tw * (0.3 + 1.1 * Math.sqrt(v));
          g.fillStyle = `rgba(150,110,200,${0.18 + 0.35 * v})`;
          g.beginPath(); g.ellipse(cx, cy, r, r * 0.55, 0, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.lineCap = 'butt';
    g.lineWidth = 1;
    g.globalAlpha = 1;
  }

  /** People heatmap: amber glows where drivers who nearly took a line lost the most time, and over each home a 2×2 of icons for how its car owners went. */
  private moodMarks(g: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) {
    if (this.heat !== 'people' || !this.sim) return;
    const sim = this.sim, dpr = this.r.dpr;
    g.save();
    g.lineCap = 'round';
    g.shadowColor = '#f6b93b';
    for (const gl of nearGlows(sim)) {
      const [ax, ay] = toPx(gl.a.x, gl.a.y), [bx, by] = toPx(gl.b.x, gl.b.y), w = (2 + 1.6 * Math.sqrt(gl.n)) * dpr;
      g.shadowBlur = 12 * dpr;
      g.strokeStyle = '#f6b93b';
      g.lineWidth = w;
      g.setLineDash(gl.kind === 'home' || gl.kind === 'toStop' ? [w, w * 1.6] : []);
      g.beginPath();
      if (gl.kind === 'wait') g.arc(ax, ay, (9 + 3 * Math.sqrt(gl.n)) * dpr, 0, Math.PI * 2);
      else { g.moveTo(ax, ay); g.lineTo(bx, by); }
      g.stroke();
    }
    g.restore();
    const lineIcon = sim.runs.some((r) => r.mode === 'train' || r.mode === 'intercity') ? STOP_ICON.station : STOP_ICON.bus;
    const T = 12 * dpr, u = Math.max(1, Math.round(dpr));
    for (const [b, ps] of homeMoods(sim)) {
      const [cx, cy0] = toPx(b.x + b.w / 2, b.y + b.d / 2), cy = cy0 - MOOD_LIFT * dpr;
      // four tiles shared out by share of owners, largest remainder first
      const n = MOODS.map((m) => ps.filter((p) => moodOf(p) === m).length), q = n.map((k) => (k / ps.length) * 4), slots = q.map(Math.floor);
      while (slots.reduce((a, c) => a + c, 0) < 4) { const k = q.map((v, i) => v - slots[i]).reduce((bi, v, i, arr) => (v > arr[bi] ? i : bi), 0); slots[k]++; q[k] = slots[k]; }
      const tiles = MOODS.flatMap((m, i) => Array(slots[i]).fill(m) as Mood[]);
      const mode = ps.filter((p) => p.mode !== 'car').reduce((acc, p) => ((acc[p.mode!] = (acc[p.mode!] ?? 0) + 1), acc), {} as Record<string, number>);
      const top = Object.keys(mode).sort((a, c) => mode[c] - mode[a])[0];
      const x0 = cx - T - 3 * dpr, y0 = cy - T - 3 * dpr;
      g.fillStyle = '#fdf7ec';
      g.beginPath(); g.roundRect(x0, y0, 2 * T + 6 * dpr, 2 * T + 6 * dpr, 5 * dpr); g.fill();
      tiles.forEach((m, k) => {
        const tx = x0 + 2 * dpr + (k % 2) * (T + 2 * dpr), ty = y0 + 2 * dpr + Math.floor(k / 2) * (T + 2 * dpr);
        g.fillStyle = MOOD_COL[m];
        g.beginPath(); g.roundRect(tx, ty, T, T, 3 * dpr); g.fill();
        const icon = m !== 'switched' ? PIX.car : top === 'bike' ? PIX.bike : top === 'walk' ? PIX.person : lineIcon;
        const ix = Math.round(tx + (T - icon[0].length * u) / 2), iy = Math.round(ty + (T - icon.length * u) / 2);
        g.fillStyle = '#fff';
        icon.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') g.fillRect(ix + i * u, iy + j * u, u, u); }));
      });
    }
  }

  /** Numbered pins on the heatmap's facts, at a fixed screen size. */
  private heatPins(sc: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) {
    if (!this.heat) return;
    const dpr = this.r.dpr;
    const u = Math.max(1, Math.round(2 * dpr)), H = 26 * dpr;
    sc.font = `900 ${14 * dpr}px Nunito, sans-serif`; sc.textAlign = 'left'; sc.textBaseline = 'middle';
    for (const f of this.facts) {
      const [x, y] = toPx(f.at.x, f.at.y), icon = PIX[f.icon] ?? [];
      const iw = (icon[0]?.length ?? 0) * u, tw = sc.measureText(f.value).width, w = 8 * dpr + iw + 5 * dpr + tw + 9 * dpr, cy = y - 34 * dpr;
      sc.strokeStyle = '#fff'; sc.lineWidth = 2 * dpr;
      sc.beginPath(); sc.moveTo(x, y); sc.lineTo(x, cy); sc.stroke();
      sc.fillStyle = '#fff'; sc.beginPath(); sc.arc(x, y, 4 * dpr, 0, Math.PI * 2); sc.fill();
      sc.fillStyle = TONE_COL[f.tone]; sc.lineWidth = 2.5 * dpr;
      sc.beginPath(); sc.roundRect(x - w / 2, cy - H / 2, w, H, H / 2); sc.fill(); sc.stroke();
      sc.fillStyle = '#fff';
      const ix = Math.round(x - w / 2 + 8 * dpr), iy = Math.round(cy - (icon.length * u) / 2);
      icon.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') sc.fillRect(ix + i * u, iy + j * u, u, u); }));
      sc.fillText(f.value, ix + iw + 5 * dpr, cy + dpr);
    }
  }

  /** Lines tool: a bright marker over every stop, at a fixed screen size. */
  private drawPins(sc: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) {
    if (this.phase !== 'build') return;
    const dpr = this.r.dpr, pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
    this.pins.forEach((p, i) => {
      const [x, y] = toPx(p.x, p.y);
      const col = CAUSE_COL[i % CAUSE_COL.length];
      sc.strokeStyle = col; sc.lineWidth = 3 * dpr; sc.globalAlpha = 0.5 + 0.5 * pulse;
      sc.beginPath(); sc.ellipse(x, y, (22 + 6 * pulse) * dpr, (11 + 3 * pulse) * dpr, 0, 0, Math.PI * 2); sc.stroke();
      sc.globalAlpha = 1;
      const cy = y - 34 * dpr;
      sc.fillStyle = col; sc.strokeStyle = '#fff'; sc.lineWidth = 2.5 * dpr;
      sc.beginPath(); sc.arc(x, cy, 13 * dpr, 0, Math.PI * 2); sc.fill(); sc.stroke();
      sc.fillStyle = '#fff'; sc.font = `900 ${15 * dpr}px Nunito, sans-serif`; sc.textAlign = 'center'; sc.textBaseline = 'middle';
      sc.fillText(String(i + 1), x, cy + dpr);
    });
  }

  private stopMarkers(sc: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) {
    if (this.phase !== 'build' || this.tool !== 'line') return;
    const dpr = this.r.dpr, u = Math.max(1, Math.round(2 * dpr)), w = 32 * dpr, h = 26 * dpr;
    for (const s of this.plan.stops.values()) {
      if (!TRANSIT_STOP(s.kind)) continue;
      const [x0, y0] = toPx(s.x, s.y, s.h);
      const x = Math.round(x0), top = Math.round(y0 - h - 12 * dpr);
      sc.fillStyle = '#24324a';
      sc.beginPath(); sc.moveTo(x - 5 * dpr, top + h - dpr); sc.lineTo(x + 5 * dpr, top + h - dpr); sc.lineTo(x, top + h + 7 * dpr); sc.fill();
      sc.fillStyle = STOP_COL[s.kind]; sc.strokeStyle = '#24324a'; sc.lineWidth = 2 * dpr;
      sc.beginPath(); sc.roundRect(x - w / 2, top, w, h, 8 * dpr); sc.fill(); sc.stroke();
      const icon = STOP_ICON[s.kind];
      sc.fillStyle = '#ffffff';
      icon.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') sc.fillRect(Math.round(x - (r.length * u) / 2) + i * u, Math.round(top + h / 2 - (icon.length * u) / 2) + j * u, u, u); }));
    }
  }

  /** While building: driver counts on the road pins, and a walker chip on homes where nobody drives. */
  private joinLabels(sc: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) {
    if (this.phase !== 'build' || !this.joins.length) return;
    const dpr = this.r.dpr, P = this.r.P;
    const s = (toPx(1, 0)[0] - toPx(0, 0)[0]) / (toScreen(P, 1, 0, 0)[0] - toScreen(P, 0, 0, 0)[0]);
    const bob = Math.round(Math.sin(this.time * 4) * 1.5);
    sc.textBaseline = 'middle';
    sc.textAlign = 'center';
    sc.font = `900 ${Math.round(11 * dpr)}px Nunito`;
    for (const { b, at } of this.joins) {
      if (at) continue;
      const [x, y] = toPx(b.x + b.w / 2, b.y + b.d / 2, buildingHeight(b) + 0.3);
      const cx = Math.round(x + 6 * s + 2 * dpr), cy = Math.round(y + (bob - 12) * s);
      const t = String(this.splitOf(b.id).drive), w = Math.max(18 * dpr, sc.measureText(t).width + 8 * dpr), h = 18 * dpr;
      sc.fillStyle = '#fdf7ec'; sc.strokeStyle = '#24324a'; sc.lineWidth = 2 * dpr;
      sc.beginPath(); sc.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); sc.fill(); sc.stroke();
      sc.fillStyle = '#24324a';
      sc.fillText(t, cx, cy + dpr);
    }
    sc.textAlign = 'left';
    for (const b of this.world.buildings) {
      if (!b.residents) continue;
      const sp = this.splitOf(b.id);
      if (sp.drive || !sp.walk) continue;
      const [x, y] = toPx(b.door.x, b.door.y, 0.9);
      const t = String(sp.walk), u = Math.max(1, Math.round(1.5 * dpr));
      const w = sc.measureText(t).width + 4 * u + 12 * dpr, h = 18 * dpr, x0 = Math.round(x - w / 2), y0 = Math.round(y - h);
      sc.fillStyle = 'rgba(253,247,236,0.92)'; sc.strokeStyle = '#1f7a5c'; sc.lineWidth = 1.5 * dpr;
      sc.beginPath(); sc.roundRect(x0, y0, w, h, h / 2); sc.fill(); sc.stroke();
      sc.fillStyle = '#1f7a5c';
      PERSON.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') sc.fillRect(x0 + 5 * dpr + i * u, Math.round(y0 + h / 2 - 3.5 * u) + j * u, u, u); }));
      sc.fillText(t, x0 + 7 * dpr + 4 * u, y0 + h / 2 + dpr);
    }
  }

  private zoneLabels(sc: CanvasRenderingContext2D, toPx: (x: number, y: number) => [number, number]) {
    if (this.phase !== 'build') return;
    const dpr = this.r.dpr;
    sc.font = `900 ${Math.round(11 * dpr)}px Nunito`;
    sc.textBaseline = 'middle';
    for (const z of this.world.zones) {
      const t = z.rule === 'closure' ? `Closed ${fmtTime(z.from ?? 0)}${(z.to ?? 999) < 90 ? `–${fmtTime(z.to!)}` : ' on'}` : ZONE_LABEL[z.rule as Exclude<ZoneRule, 'closure'>];
      const [x, y] = toPx(z.x0 + 0.2, z.y0 + 0.2);
      const w = sc.measureText(t).width + 12 * dpr, h = 18 * dpr;
      sc.fillStyle = `rgb(${ZONE_COL[z.rule]})`;
      sc.beginPath(); sc.roundRect(Math.round(x - w / 2), Math.round(y), w, h, 9 * dpr); sc.fill();
      sc.fillStyle = '#fff';
      sc.fillText(t, Math.round(x - w / 2 + 6 * dpr), Math.round(y + h / 2 + dpr));
    }
  }

  private drawZone(g: CanvasRenderingContext2D, sp: (x: number, y: number, h?: number) => [number, number], z: { rule: string; x0: number; y0: number; x1: number; y1: number; from?: number; to?: number }) {
    const pts = [sp(z.x0, z.y0), sp(z.x1, z.y0), sp(z.x1, z.y1), sp(z.x0, z.y1)];
    const col = ZONE_COL[z.rule as ZoneRule];
    const active = z.rule !== 'closure' || !this.sim || (this.sim.t >= (z.from ?? 0) && this.sim.t < (z.to ?? 999));
    g.fillStyle = `rgba(${col},${this.phase === 'build' ? 0.16 : active ? 0.12 : 0.04})`;
    g.strokeStyle = `rgba(${col},${active ? 0.9 : 0.35})`;
    g.setLineDash([4, 3]);
    g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.closePath(); g.fill(); g.stroke();
    g.setLineDash([]);
  }
}

const CAUSE_COL = ['#b63b33', '#e7a91e'];
/** Id of the level that brings in the live traffic heatmap (H); later levels in play order keep it. */
export const HEAT_LIVE_LEVEL = 21;
export const HEAT_COL = ['#4fc36b', '#f2c14e', '#f08a3c', '#e0443a'];
export const MOODS: Mood[] = ['switched', 'near', 'far', 'none'];
export const MOOD_COL: Record<Mood, string> = { switched: '#2fbf71', near: '#f6b93b', far: '#e8543e', none: '#8a94a6' };
const MOOD_LIFT = 10;
export const TONE_COL: Record<Fact['tone'], string> = { red: '#d9473c', amber: '#e08a1e', blue: '#3a7bd5', ink: '#24324a', co2: '#7a5aa6' };
const ZONE_COL: Record<ZoneRule, number[]> = { noCars: [64, 140, 240], noRaised: [150, 100, 240], nature: [20, 170, 150], closure: [240, 130, 30], noBuild: [220, 70, 60], slow: [235, 190, 30] };
const ZONE_LABEL: Record<Exclude<ZoneRule, 'closure'>, string> = { noCars: 'No cars', noRaised: 'No raised lines', nature: 'Protected nature', noBuild: 'No building', slow: 'Slow: half speed' };

function isLoop(run: LineRun) {
  const s = run.line.stops;
  return s.length > 2 && s[0] === s[s.length - 1];
}

function quant(a: number) {
  const n = 16;
  return (Math.round((a / (Math.PI * 2)) * n) / n) * Math.PI * 2;
}

const CROWD_MAX = 12;
const STATION_HALF_LEN = 1.25;
const CAR_HALF_LEN = 0.69;

function drawCut(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#b63b33';
  g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.moveTo(x - 2, y - 2); g.lineTo(x + 2, y + 2); g.moveTo(x + 2, y - 2); g.lineTo(x - 2, y + 2); g.stroke();
  g.lineWidth = 1;
}

function pix(g: CanvasRenderingContext2D, x: number, y: number, rows: string[], col: Record<string, string>) {
  rows.forEach((r, j) => [...r].forEach((c, i) => { if (col[c]) { g.fillStyle = col[c]; g.fillRect(x + i, y + j, 1, 1); } }));
}

const PIN = [
  '.kkkkkkkkkk.',
  'kooooooooook',
  'koookkkkoook',
  'kookooookook',
  'kokkkkkkkkok',
  'kokkkkkkkkok',
  'kookkookkook',
  'kooooooooook',
  '.kkkkkkkkkk.',
  '...kkkkkk...',
  '....kkkk....',
  '.....kk.....',
];
const PIN_COL = { k: '#24324a', o: '#f28c38' };
const PERSON = ['.##.', '.##.', '####', '####', '.##.', '.#.#', '.#.#'];
const STOP_COL: Record<StopKind, string> = { bus: '#e7a91e', station: '#e0534a', pier: '#3b82f6', airport: '#8b5cf6', dock: '#26a37a', solar: '#34405e', wind: '#9aa6b8', roundabout: '#5b6b84' };
const STOP_ICON: Record<StopKind, string[]> = {
  bus: ['#########', '#.#.#.#.#', '#########', '#########', '.##...##.'],
  station: ['.#######.', '##.#.#.##', '#########', '.#.#.#.#.', '#.......#'],
  pier: ['...##....', '..####...', '#########', '.#######.', '..#####..'],
  airport: ['....#....', '#...##...', '#########', '#...##...', '....#....'],
  dock: ['.....#...', '..####...', '.##.#.##.', '#..#.#..#', '.##...##.'],
  solar: [],
  wind: [],
  roundabout: [],
};
const CHECK = ['..wwwww..', '.wgggggw.', 'wgggggwgw', 'wggggwggw', 'wgwgwgggw', 'wggwggggw', 'wgggggggw', '.wgggggw.', '..wwwww..'];
const CHECK_COL = { w: '#ffffff', g: '#26a37a' };

function drawHeart(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#ff5f7e';
  const rows = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
  rows.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') g.fillRect(x - 3 + i, y - 3 + j, 1, 1); }));
  g.fillStyle = '#ffd0da';
  g.fillRect(x - 2, y - 2, 1, 1);
}

export { stopName, STOP_FOR };
