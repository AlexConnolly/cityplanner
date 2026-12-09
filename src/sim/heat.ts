import type { Pt } from './types';
import type { NetEdge } from './types';

export const SLOT = 5; // minutes per time slot
const SLOTS = 20;

export interface EdgeHeat {
  e: NetEdge;
  lost: Float32Array; // car-minutes lost per tile along the edge
  live: Float32Array; // the same, fading, for the live view
  co2Car: Float32Array;
  co2Bus: Float32Array;
  slots: Float32Array; // car-minutes lost per time slot
  speed: Float32Array; // sum of speed ratios per slot
  speedN: Float32Array;
  cars: number;
}

export interface NodeHeat { n: number; wait: number; left: number; right: number; straight: number; peak: number; peakT: number; }
export interface ExitHeat { n: number; wait: number; queue: number; peak: number; peakT: number; }
export interface StopHeat { riders: number; wait: number; queue: number; peak: number; peakT: number; full: number; }

/** What the run did, where and when: the heatmap and the debrief facts are built from this. */
export class HeatLog {
  edges = new Map<number, EdgeHeat>();
  nodes = new Map<number, NodeHeat>();
  exits = new Map<number, ExitHeat>();
  stops = new Map<number, StopHeat>();
  walk = new Map<number, number>(); // walk grid cell (y * 4096 + x) -> walker samples
  hops = new Map<string, number>(); // `${line}:${hop}` -> riders carried
  docks = new Map<number, { rides: number; missed: number; emptyAt: number }>();

  edge(e: NetEdge): EdgeHeat {
    let h = this.edges.get(e.id);
    if (!h) {
      const n = Math.max(1, Math.ceil(e.cum[e.cum.length - 1]));
      h = { e, lost: new Float32Array(n), live: new Float32Array(n), co2Car: new Float32Array(n), co2Bus: new Float32Array(n), slots: new Float32Array(SLOTS), speed: new Float32Array(SLOTS), speedN: new Float32Array(SLOTS), cars: 0 };
      this.edges.set(e.id, h);
    }
    return h;
  }

  /** One vehicle step on a road: s is the distance along the edge, ratio its speed over free speed. */
  road(h: EdgeHeat, s: number, t: number, dt: number, ratio: number, co2: number, bus: boolean) {
    const i = Math.min(h.lost.length - 1, Math.max(0, Math.floor(s)));
    const lost = dt * Math.max(0, 1 - ratio);
    h.lost[i] += lost;
    h.live[i] += lost;
    (bus ? h.co2Bus : h.co2Car)[i] += co2;
    const k = slotOf(t);
    h.slots[k] += lost;
    h.speed[k] += ratio * dt;
    h.speedN[k] += dt;
  }

  fadeLive(f: number) {
    for (const h of this.edges.values()) for (let i = 0; i < h.live.length; i++) h.live[i] *= f;
  }

  /** A car let through a junction after waiting `wait` minutes; turn < 0 left, > 0 right, 0 straight on. */
  junction(node: number, wait: number, turn: number) {
    const h = this.node(node);
    if (wait < 0.05) return;
    h.n++;
    h.wait += wait;
    if (turn < 0) h.left++;
    else if (turn > 0) h.right++;
    else h.straight++;
  }

  queueAt(node: number, len: number, t: number) {
    const h = this.node(node);
    if (len > h.peak) { h.peak = len; h.peakT = t; }
  }

  private node(id: number) {
    let h = this.nodes.get(id);
    if (!h) this.nodes.set(id, (h = { n: 0, wait: 0, left: 0, right: 0, straight: 0, peak: 0, peakT: 0 }));
    return h;
  }

  private exit(office: number) {
    let h = this.exits.get(office);
    if (!h) this.exits.set(office, (h = { n: 0, wait: 0, queue: 0, peak: 0, peakT: 0 }));
    return h;
  }

  /** A driver joins the car park queue of an office. */
  exitIn(office: number, t: number) {
    const h = this.exit(office);
    h.queue++;
    if (h.queue > h.peak) { h.peak = h.queue; h.peakT = t; }
  }

  /** A driver leaves the car park queue after `waited` minutes. */
  exitOut(office: number, waited: number) {
    const h = this.exit(office);
    h.queue--;
    if (waited >= 0.5) { h.n++; h.wait += waited; }
  }

  stop(id: number) {
    let h = this.stops.get(id);
    if (!h) this.stops.set(id, (h = { riders: 0, wait: 0, queue: 0, peak: 0, peakT: 0, full: 0 }));
    return h;
  }

  dockTake(id: number, ok: boolean, t: number) {
    let h = this.docks.get(id);
    if (!h) this.docks.set(id, (h = { rides: 0, missed: 0, emptyAt: -1 }));
    if (ok) h.rides++;
    else { h.missed++; if (h.emptyAt < 0) h.emptyAt = t; }
  }

  stopQueue(id: number, len: number, t: number) {
    const h = this.stop(id);
    h.queue = len;
    if (len > h.peak) { h.peak = len; h.peakT = t; }
  }

  walker(p: Pt) {
    const k = Math.floor(p.y) * 4096 + Math.floor(p.x);
    this.walk.set(k, (this.walk.get(k) ?? 0) + 1);
  }

  /** Time slots, as [from, to] in minutes after 5pm, when a road lost at least half its worst slot. */
  slowWindow(h: EdgeHeat): [number, number] {
    let top = 0;
    for (const v of h.slots) top = Math.max(top, v);
    let a = -1, b = -1;
    h.slots.forEach((v, k) => { if (v >= top / 2) { if (a < 0) a = k; b = k; } });
    return [a * SLOT, (b + 1) * SLOT];
  }

  /** Average speed over free speed during the window. */
  speedIn(h: EdgeHeat, [from, to]: [number, number]) {
    let s = 0, n = 0;
    for (let k = from / SLOT; k < to / SLOT; k++) { s += h.speed[k]; n += h.speedN[k]; }
    return n ? s / n : 1;
  }
}

export const slotOf = (t: number) => Math.min(SLOTS - 1, Math.max(0, Math.floor(t / SLOT)));

/** Turn through a junction from the outward directions of the entry arm a and exit arm b: -1 left, 1 right, 0 straight. */
export function turnOf(a: number, b: number) {
  let d = b - (a + Math.PI);
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) < 0.5) return 0;
  return d > 0 ? 1 : -1; // y points down the map, so a positive angle turns clockwise: right
}
