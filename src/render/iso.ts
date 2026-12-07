// Native pixel isometric projection: tile = 32x16 px, 1 tile of height = 16 px.
export const TW = 32;
export const TH = 16;
export const ZP = 16;
export const LAND_H = 3 / ZP; // land surface sits 3px above water

export interface Proj {
  ox: number;
  oy: number;
}

export function toScreen(p: Proj, x: number, y: number, h = 0): [number, number] {
  return [p.ox + (x - y) * 16, p.oy + (x + y) * 8 - h * ZP];
}

export function toWorld(p: Proj, sx: number, sy: number, h = 0): [number, number] {
  const a = (sx - p.ox) / 16; // x - y
  const b = (sy - p.oy + h * ZP) / 8; // x + y
  return [(a + b) / 2, (b - a) / 2];
}

// Shadow offset per tile of height (sun low in the west, shadows fall right on screen).
export const SHADOW_DX = 0.62;
export const SHADOW_DY = -0.5;
