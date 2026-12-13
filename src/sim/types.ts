export const enum T {
  Grass = 0,
  Water = 1,
  Sand = 2,
  Forest = 3,
  Mountain = 4,
  Field = 5,
  Plaza = 6,
  Park = 7,
}

export type LineKind = 'road' | 'highway' | 'rail' | 'intercity' | 'path' | 'cycle';
export const RAIL = (k: LineKind) => k === 'rail' || k === 'intercity';

export const RAISED_H = 0.8; // tiles
export const HW: Record<LineKind, number> = { road: 0.42, highway: 0.58, rail: 0.44, intercity: 0.44, path: 0.16, cycle: 0.2 };
export const BRIDGE_H = 0.25;
export const RAMP_LEN = 2.5;

export interface Pt {
  x: number;
  y: number;
}
export interface Pt3 extends Pt {
  h: number;
}

export interface NetNode {
  id: number;
  x: number;
  y: number;
  h: number;
}

export interface NetEdge {
  id: number;
  kind: LineKind;
  a: number;
  b: number;
  pts: Pt3[]; // sampled from a to b, ~0.25 tile spacing
  cum: number[]; // cumulative arc length per sample
  len: number;
  locked?: boolean; // part of the existing city: cannot be removed, costs nothing
}

export type BuildingKind = 'house' | 'terrace' | 'apartment' | 'office' | 'tower' | 'shop' | 'deco' | 'arena';

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number; // tile of min corner
  y: number;
  w: number;
  d: number;
  seed: number;
  workers: number; // offices: people leaving at 5pm
  residents: number; // homes: capacity
  door: Pt; // world point at the front door
}

export type ZoneRule = 'noCars' | 'noRaised' | 'nature' | 'closure' | 'noBuild' | 'slow';
export interface Zone {
  rule: ZoneRule;
  x0: number; y0: number; x1: number; y1: number; // tile rect, inclusive-exclusive
  from?: number; // closure window, minutes after 17:00
  to?: number;
}
