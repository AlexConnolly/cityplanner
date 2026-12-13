import { Network } from './network';

export type StopKind = 'bus' | 'station' | 'pier' | 'airport' | 'dock' | 'solar' | 'wind' | 'roundabout';
/** Stops that lines can serve. */
export const TRANSIT_STOP = (k: StopKind) => k === 'bus' || k === 'station' || k === 'pier' || k === 'airport';
export type LineMode = 'bus' | 'train' | 'intercity' | 'ferry' | 'air';

export interface Stop {
  id: number;
  kind: StopKind;
  x: number;
  y: number;
  h: number;
  ang: number;
  locked?: boolean;
}

export interface TLine {
  id: number;
  mode: LineMode;
  stops: number[];
  vehicles: number;
  color: number; // index into LINE_COLORS
  locked?: boolean;
}

export const LINE_COLORS = ['#e8524a', '#3b82f6', '#f2b636', '#22a06b', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];
/** The vehicle each line mode runs, as [one, many]. */
export const VEHICLE_WORD: Record<LineMode, [string, string]> = { bus: ['bus', 'buses'], train: ['train', 'trains'], intercity: ['train', 'trains'], ferry: ['boat', 'boats'], air: ['plane', 'planes'] };

export const STOP_FOR: Record<LineMode, StopKind> = { bus: 'bus', train: 'station', intercity: 'station', ferry: 'pier', air: 'airport' };

/** Everything the player builds. Cloned for undo. */
export class Plan {
  net = new Network();
  stops = new Map<number, Stop>();
  lines = new Map<number, TLine>();
  nextId = 1;
  /** City incentive: cheap bike hire. */
  hire = false;

  clone(): Plan {
    const p = new Plan();
    p.net = this.net.clone();
    for (const [k, v] of this.stops) p.stops.set(k, { ...v });
    for (const [k, v] of this.lines) p.lines.set(k, { ...v, stops: v.stops.slice() });
    p.nextId = this.nextId;
    p.hire = this.hire;
    return p;
  }

  toJSON() {
    return {
      edges: [...this.net.edges.values()].map((e) => ({ kind: e.kind, pts: e.pts.map((p) => [round(p.x), round(p.y), round(p.h)]), locked: e.locked || undefined })),
      stops: [...this.stops.values()].map((s) => ({ id: s.id, kind: s.kind, x: round(s.x), y: round(s.y), h: round(s.h), ang: round(s.ang), locked: s.locked || undefined })),
      lines: [...this.lines.values()].map((l) => ({ mode: l.mode, stops: l.stops, vehicles: l.vehicles, color: l.color, locked: l.locked || undefined })),
      hire: this.hire || undefined,
    };
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000;
