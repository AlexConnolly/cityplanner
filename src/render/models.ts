import { VoxelModel, Palette, RGB, hash3 } from './voxel';
import type { TreeKind } from '../sim/world';

// Shared palette. Index 0 is empty.
const colors: RGB[] = [[0, 0, 0]];
const glow: (RGB | null)[] = [null];
const names: Record<string, number> = {};
function c(name: string, rgb: RGB, g: RGB | null = null) {
  names[name] = colors.length;
  colors.push(rgb);
  glow.push(g);
  return colors.length - 1;
}
export const PAL: Palette = { colors, glow };
const WARM: RGB = [255, 214, 140];
const COOL: RGB = [200, 230, 255];

export const C = {
  white: c('white', [236, 232, 222]),
  cream: c('cream', [232, 214, 178]),
  sand: c('sand', [214, 190, 140]),
  brick: c('brick', [178, 92, 70]),
  brickDark: c('brickDark', [140, 70, 58]),
  terracotta: c('terracotta', [196, 110, 72]),
  roofRed: c('roofRed', [176, 70, 62]),
  roofBlue: c('roofBlue', [74, 98, 136]),
  roofGrey: c('roofGrey', [96, 98, 108]),
  roofGreen: c('roofGreen', [84, 120, 92]),
  roofBrown: c('roofBrown', [126, 86, 64]),
  concrete: c('concrete', [176, 174, 168]),
  concreteDark: c('concreteDark', [128, 128, 126]),
  steel: c('steel', [120, 130, 142]),
  glassBlue: c('glassBlue', [96, 140, 176], COOL),
  glassTeal: c('glassTeal', [92, 152, 156], COOL),
  glassDark: c('glassDark', [62, 78, 98]),
  window: c('window', [88, 112, 138], WARM),
  windowDark: c('windowDark', [70, 84, 100]),
  door: c('door', [98, 66, 50]),
  trunk: c('trunk', [104, 74, 52]),
  leaf1: c('leaf1', [92, 150, 72]),
  leaf2: c('leaf2', [70, 128, 62]),
  leaf3: c('leaf3', [118, 168, 84]),
  leafAutumn: c('leafAutumn', [212, 140, 64]),
  leafAutumn2: c('leafAutumn2', [190, 96, 60]),
  pine1: c('pine1', [52, 104, 70]),
  pine2: c('pine2', [40, 86, 62]),
  bush: c('bush', [80, 138, 70]),
  flowerPink: c('flowerPink', [232, 140, 170]),
  flowerYellow: c('flowerYellow', [240, 210, 90]),
  flowerWhite: c('flowerWhite', [246, 244, 236]),
  grassTop: c('grassTop', [110, 168, 82]),
  black: c('black', [36, 36, 42]),
  tyre: c('tyre', [30, 30, 34]),
  headlight: c('headlight', [250, 246, 220], [255, 250, 220]),
  taillight: c('taillight', [200, 40, 40], [255, 60, 50]),
  carRed: c('carRed', [210, 64, 60]),
  carBlue: c('carBlue', [62, 110, 200]),
  carYellow: c('carYellow', [238, 196, 64]),
  carWhite: c('carWhite', [232, 232, 236]),
  carGreen: c('carGreen', [84, 170, 110]),
  carBlack: c('carBlack', [60, 62, 70]),
  carOrange: c('carOrange', [232, 132, 60]),
  carTeal: c('carTeal', [60, 170, 180]),
  carGlass: c('carGlass', [70, 96, 120]),
  busBody: c('busBody', [232, 176, 48]),
  busStripe: c('busStripe', [60, 72, 90]),
  busWindow: c('busWindow', [80, 110, 136], WARM),
  trainBody: c('trainBody', [228, 230, 236]),
  trainStripe: c('trainStripe', [214, 62, 72]),
  icBody: c('icBody', [240, 240, 244]),
  icStripe: c('icStripe', [52, 90, 190]),
  boatHull: c('boatHull', [236, 236, 240]),
  boatDeck: c('boatDeck', [170, 120, 80]),
  boatStripe: c('boatStripe', [40, 110, 170]),
  planeBody: c('planeBody', [242, 242, 246]),
  planeTail: c('planeTail', [52, 120, 200]),
  rock: c('rock', [132, 126, 120]),
  rockDark: c('rockDark', [104, 98, 96]),
  snow: c('snow', [240, 244, 250]),
  awningRed: c('awningRed', [204, 72, 66]),
  awningGreen: c('awningGreen', [66, 150, 100]),
  awningBlue: c('awningBlue', [64, 120, 190]),
  signGreen: c('signGreen', [56, 150, 100]),
  water: c('water', [70, 130, 180]),
  pierWood: c('pierWood', [150, 112, 76]),
  pierWoodDark: c('pierWoodDark', [118, 86, 60]),
  lampGlow: c('lampGlow', [255, 230, 170], [255, 220, 150]),
  solar: c('solar', [52, 64, 104]),
  ac: c('ac', [196, 196, 196]),
  tarmac: c('tarmac', [90, 92, 98]),
  runway: c('runway', [58, 60, 68]),
  runwayLight: c('runwayLight', [196, 188, 150], [255, 226, 140]),
  personSkin: c('personSkin', [236, 196, 160]),
  stationRoof: c('stationRoof', [70, 140, 120]),
  arenaRoof: c('arenaRoof', [47, 178, 138]),
  fanPurple: c('fanPurple', [138, 79, 209]),
};

export const VPT = 16; // voxels per tile

function rnd(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// --- buildings -------------------------------------------------------------

/** Walls with a regular window grid on the two visible faces (+x and +y) and the hidden ones. */
function windowWalls(m: VoxelModel, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, wall: number, win: number, opts: { floorH?: number; winW?: number; gap?: number; litChance?: number; seed?: number; dark?: number } = {}) {
  const floorH = opts.floorH ?? 5, winW = opts.winW ?? 2, gap = opts.gap ?? 2;
  const lit = opts.litChance ?? 0.7, seed = opts.seed ?? 1;
  const dark = opts.dark ?? C.windowDark;
  m.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
    const onX = x === x0 || x === x1 - 1, onY = y === y0 || y === y1 - 1;
    if (!onX && !onY) return wall;
    const fz = (z - z0) % floorH;
    if (fz < 1 || fz > 3 || z - z0 < 2 || z >= z1 - 1) return wall;
    const along = onX ? y - y0 : x - x0;
    const len = onX ? y1 - y0 : x1 - x0;
    if (along < 1 || along >= len - 1) return wall;
    const p = (along - 1) % (winW + gap);
    if (p >= winW) return wall;
    const wi = Math.floor((along - 1) / (winW + gap)), fl = Math.floor((z - z0) / floorH);
    return hash3(wi * 7 + (onX ? 101 : 0) + (x0 * 3), fl, seed) < lit ? win : dark;
  });
}

function pitchedRoof(m: VoxelModel, x0: number, y0: number, x1: number, y1: number, z0: number, roof: number, alongX: boolean, gable: number) {
  const span = alongX ? y1 - y0 : x1 - x0;
  const layers = Math.ceil(span / 2);
  for (let k = 0; k < layers; k++) {
    const z = z0 + k;
    if (alongX) {
      m.box(x0, y0 + k, z, x1, y1 - k, z + 1, (x, y) => (x === x0 || x === x1 - 1) && y > y0 + k && y < y1 - k - 1 ? gable : roof);
    } else {
      m.box(x0 + k, y0, z, x1 - k, y1, z + 1, (x, y) => (y === y0 || y === y1 - 1) && x > x0 + k && x < x1 - k - 1 ? gable : roof);
    }
  }
}

export interface BuildingSpec {
  kind: 'house' | 'terrace' | 'apartment' | 'office' | 'tower' | 'shop' | 'arena';
  w: number; // footprint in tiles
  d: number;
  seed: number;
}

const HOUSE_WALLS = [C.white, C.cream, C.sand, C.brick, C.terracotta];
const ROOFS = [C.roofRed, C.roofBlue, C.roofGrey, C.roofGreen, C.roofBrown];

export function buildingModel(spec: BuildingSpec): VoxelModel {
  const r = rnd(spec.seed * 9973 + 17);
  const W = spec.w * VPT, D = spec.d * VPT;
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  switch (spec.kind) {
    case 'house': {
      const m = new VoxelModel(W, D, 24);
      const inset = 3;
      const x0 = inset, y0 = inset, x1 = W - inset, y1 = D - inset;
      const wall = pick(HOUSE_WALLS), roof = pick(ROOFS);
      const h = 8 + Math.floor(r() * 2);
      windowWalls(m, x0, y0, x1, y1, 0, h, wall, C.window, { floorH: 5, winW: 2, gap: 3, seed: spec.seed, litChance: 0.6 });
      // door on the +y face (faces the viewer-left)
      m.box(x0 + 4, y1 - 1, 0, x0 + 6, y1, 4, C.door);
      pitchedRoof(m, x0 - 1, y0 - 1, x1 + 1, y1 + 1, h, roof, r() < 0.5, wall);
      // chimney
      if (r() < 0.6) m.box(x1 - 4, y0 + 2, h, x1 - 2, y0 + 4, h + 6, C.brickDark);
      // garden hedge
      if (r() < 0.5) m.box(1, 1, 0, 2, D - 1, 2, C.bush);
      return m;
    }
    case 'terrace': {
      const m = new VoxelModel(W, D, 28);
      const wall = pick([C.brick, C.cream, C.white]), roof = pick(ROOFS);
      const h = 11;
      windowWalls(m, 2, 3, W - 2, D - 3, 0, h, wall, C.window, { floorH: 5, winW: 2, gap: 2, seed: spec.seed });
      for (let k = 0; k < spec.w * 2; k++) m.box(4 + k * 8, D - 4, 0, 6 + k * 8, D - 3, 4, C.door);
      pitchedRoof(m, 1, 2, W - 1, D - 2, h, roof, true, wall);
      return m;
    }
    case 'apartment': {
      const floors = 3 + Math.floor(r() * 3);
      const h = floors * 5 + 2;
      const m = new VoxelModel(W, D, h + 6);
      const wall = pick([C.cream, C.white, C.brick, C.sand, C.terracotta]);
      windowWalls(m, 2, 2, W - 2, D - 2, 0, h, wall, C.window, { floorH: 5, winW: 2, gap: 2, seed: spec.seed, litChance: 0.75 });
      // balconies
      for (let f = 1; f < floors; f++) for (let k = 3; k < W - 4; k += 6) m.box(k, D - 2, f * 5, k + 3, D - 1, f * 5 + 1, C.concreteDark);
      m.box(1, 1, h, W - 1, D - 1, h + 1, C.concreteDark);
      m.box(4, 4, h + 1, 8, 8, h + 3, C.ac);
      if (r() < 0.5) m.box(W - 10, 3, h + 1, W - 4, D - 3, h + 2, C.solar);
      m.box(W / 2 - 1, D - 2, 0, W / 2 + 2, D - 1, 4, C.door);
      return m;
    }
    case 'shop': {
      const m = new VoxelModel(W, D, 22);
      const wall = pick([C.cream, C.white, C.sand]);
      const aw = pick([C.awningRed, C.awningGreen, C.awningBlue]);
      windowWalls(m, 2, 2, W - 2, D - 2, 0, 12, wall, C.window, { floorH: 6, winW: 3, gap: 2, seed: spec.seed });
      m.box(2, D - 2, 1, W - 2, D - 2 + 1, 4, C.glassBlue);
      m.box(W - 2, 2, 1, W - 1, D - 2, 4, C.glassBlue);
      m.box(1, D - 2, 5, W - 1, D, 6, aw);
      m.box(W - 2, 1, 5, W, D - 1, 6, aw);
      m.box(1, 1, 12, W - 1, D - 1, 13, C.concreteDark);
      return m;
    }
    case 'office': {
      const floors = 5 + Math.floor(r() * 5);
      const h = floors * 5 + 2;
      const m = new VoxelModel(W, D, h + 10);
      const wall = pick([C.concrete, C.sand, C.brick, C.white]);
      const glass = pick([C.glassBlue, C.glassTeal, C.window]);
      // podium
      m.box(1, 1, 0, W - 1, D - 1, 6, C.concreteDark);
      m.box(2, D - 2, 1, W - 2, D - 1, 5, C.glassBlue);
      m.box(W - 2, 2, 1, W - 1, D - 2, 5, C.glassBlue);
      windowWalls(m, 3, 3, W - 3, D - 3, 6, h, wall, glass, { floorH: 4, winW: 3, gap: 1, seed: spec.seed, litChance: 0.85, dark: glass });
      m.box(2, 2, h, W - 2, D - 2, h + 1, C.concreteDark);
      m.box(W / 2 - 3, D / 2 - 3, h + 1, W / 2 + 3, D / 2 + 3, h + 4, C.steel);
      m.box(5, 5, h + 1, 8, 8, h + 3, C.ac);
      return m;
    }
    case 'arena': {
      const m = new VoxelModel(W, D, 30);
      const cx = W / 2, cy = D / 2, rx = W / 2 - 3, ry = D / 2 - 3, h = 13;
      const inside = (x: number, y: number, k: number) => ((x + 0.5 - cx) / (rx - k)) ** 2 + ((y + 0.5 - cy) / (ry - k)) ** 2 <= 1;
      m.box(1, 1, 0, W - 1, D - 1, 1, C.concreteDark);
      // stands: an oval wall with a band of arches round the concourse, a pitch inside
      m.box(0, 0, 1, W, D, h, (x, y, z) => {
        if (!inside(x, y, 0)) return -1;
        if (inside(x, y, 9)) return z === 1 ? C.grassTop : -1;
        if (inside(x, y, 2)) return z < 3 + (9 - 2) ? C.concrete : -1;
        if (z >= 3 && z <= 6) return Math.floor(Math.atan2(y + 0.5 - cy, x + 0.5 - cx) * 9) % 2 ? C.window : C.cream;
        return z % 4 === 0 ? C.sand : C.cream;
      });
      // canopy roof over the stands, open above the pitch
      m.box(0, 0, h, W, D, h + 2, (x, y, z) => (inside(x, y, -1) && !inside(x, y, z === h ? 9 : 8) ? C.arenaRoof : -1));
      // the purple show sign over the front gates
      m.box(cx - 9, D - 4, 4, cx + 9, D - 3, 10, (x, y, z) => (z === 4 || z === 9 || x === cx - 9 || x === cx + 8 || (x + z) % 3 ? C.fanPurple : C.lampGlow));
      m.box(cx - 8, D - 4, 1, cx - 7, D - 3, 4, C.steel);
      m.box(cx + 7, D - 4, 1, cx + 8, D - 3, 4, C.steel);
      const flags = [C.flowerYellow, C.fanPurple, C.awningRed, C.fanPurple, C.flowerYellow];
      flags.forEach((f, i) => {
        const fx = 8 + Math.round((i * (W - 16)) / (flags.length - 1));
        m.box(fx, 3, h, fx + 1, 4, h + 9, C.steel);
        m.box(fx + 1, 3, h + 6, fx + 5, 4, h + 9, f);
      });
      return m;
    }
    case 'tower': {
      const floors = 12 + Math.floor(r() * 8);
      const h = floors * 4;
      const m = new VoxelModel(W, D, h + 16);
      const glass = pick([C.glassBlue, C.glassTeal]);
      const frame = pick([C.steel, C.concrete, C.white]);
      m.box(1, 1, 0, W - 1, D - 1, 5, C.concreteDark);
      m.box(2, D - 2, 1, W - 2, D - 1, 4, C.glassBlue);
      const inset = 3;
      // glass curtain wall with vertical mullions
      m.box(inset, inset, 5, W - inset, D - inset, h, (x, y, z) => {
        const onX = x === W - inset - 1 || x === inset, onY = y === D - inset - 1 || y === inset;
        if (!onX && !onY) return frame;
        const along = onX ? y : x;
        if (along % 4 === 0) return frame;
        if (z % 4 === 0) return frame;
        return hash3(along >> 2, z >> 2, spec.seed) < 0.8 ? C.window : glass;
      });
      // setback crown
      m.box(inset + 3, inset + 3, h, W - inset - 3, D - inset - 3, h + 6, frame);
      m.box(W / 2 - 1, D / 2 - 1, h + 6, W / 2 + 1, D / 2 + 1, h + 14, C.steel);
      m.set(W / 2, D / 2, h + 14, C.taillight);
      return m;
    }
  }
}

// --- nature ----------------------------------------------------------------

export function treeModel(kind: TreeKind, seed: number): VoxelModel {
  const r = rnd(seed * 31 + 7);
  const m = new VoxelModel(16, 16, 30);
  if (kind === 'rock') {
    m.ellipsoid(8, 8, 0.5, 2.5 + r() * 1.5, 2 + r() * 1.5, 2 + r() * 1.5, (x, y, z) => (hash3(x, y, z + seed) < 0.3 ? C.rockDark : z > 1 && hash3(z, y, x) < 0.25 ? C.leaf2 : C.rock));
    return m;
  }
  if (kind === 'flowers') {
    const cols = [C.flowerPink, C.flowerYellow, C.flowerWhite];
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 5.5;
      const x = Math.floor(8 + Math.cos(a) * d), y = Math.floor(8 + Math.sin(a) * d * 0.8), h = 1 + Math.floor(r() * 2);
      for (let z = 0; z < h; z++) m.set(x, y, z, C.leaf2);
      m.set(x, y, h, cols[(seed + (r() < 0.7 ? 0 : 1 + Math.floor(r() * 2))) % 3]);
    }
    return m;
  }
  if (kind === 'pine') {
    const h = 18 + Math.floor(r() * 8);
    m.box(7, 7, 0, 9, 9, 5, C.trunk);
    for (let z = 4; z < h; z++) {
      const t = (z - 4) / (h - 4);
      const rad = (1 - t) * 6.2 + 0.6 - ((z % 4) * 0.5);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const dx = x + 0.5 - 8, dy = y + 0.5 - 8;
        if (dx * dx + dy * dy <= rad * rad) m.set(x, y, z, hash3(x, y, z + seed) < 0.3 ? C.pine2 : C.pine1);
      }
    }
    return m;
  }
  if (kind === 'bush') {
    m.ellipsoid(8, 8, 3, 5 + r() * 1.5, 4.5 + r() * 1.5, 3.5, (x, y, z) => (hash3(x, y, z + seed) < 0.1 ? C.flowerPink : hash3(x, y, z) < 0.3 ? C.leaf2 : C.bush));
    return m;
  }
  const leafA = kind === 'autumn' ? C.leafAutumn : C.leaf1;
  const leafB = kind === 'autumn' ? C.leafAutumn2 : C.leaf2;
  const trunkH = 6 + Math.floor(r() * 3);
  m.box(7, 7, 0, 9, 9, trunkH + 2, C.trunk);
  const blobs = 3 + Math.floor(r() * 3);
  const cz = trunkH + 6;
  m.ellipsoid(8, 8, cz, 5.5, 5.5, 5, (x, y, z) => (hash3(x, y, z + seed) < 0.35 ? leafB : leafA));
  for (let b = 0; b < blobs; b++) {
    const a = r() * Math.PI * 2;
    m.ellipsoid(8 + Math.cos(a) * 3, 8 + Math.sin(a) * 3, cz - 1 + r() * 4, 3.5, 3.5, 3.5, (x, y, z) => (hash3(x, y, z + seed) < 0.35 ? leafB : z > cz + 2 && hash3(z, x, y) < 0.4 ? C.leaf3 : leafA));
  }
  return m;
}

// --- vehicles ----------------------------------------------------------------
// Modelled facing +x. Anchor at the centre.

export const CAR_COLORS = [C.carRed, C.carBlue, C.carYellow, C.carWhite, C.carGreen, C.carBlack, C.carOrange, C.carTeal, C.fanPurple];

export function carModel(color: number): VoxelModel {
  const m = new VoxelModel(8, 5, 5);
  m.box(0, 0, 1, 8, 5, 3, color);
  m.box(2, 0, 3, 6, 5, 5, C.carGlass);
  m.box(3, 1, 4, 5, 4, 5, color); // roof
  m.box(2, 1, 4, 6, 4, 5, color);
  m.box(1, 0, 0, 2, 5, 1, C.tyre);
  m.box(6, 0, 0, 7, 5, 1, C.tyre);
  m.set(7, 0, 2, C.headlight); m.set(7, 4, 2, C.headlight);
  m.set(0, 0, 2, C.taillight); m.set(0, 4, 2, C.taillight);
  return m;
}

export function busModel(): VoxelModel {
  const m = new VoxelModel(16, 5, 7);
  m.box(0, 0, 1, 16, 5, 6, C.busBody);
  m.box(0, 0, 3, 16, 5, 5, (x) => (x % 3 === 0 ? C.busBody : C.busWindow));
  m.box(0, 0, 2, 16, 5, 3, C.busStripe);
  m.box(0, 0, 6, 16, 5, 7, C.white);
  m.box(2, 0, 0, 4, 5, 1, C.tyre); m.box(12, 0, 0, 14, 5, 1, C.tyre);
  m.set(15, 0, 2, C.headlight); m.set(15, 4, 2, C.headlight);
  m.set(0, 0, 2, C.taillight); m.set(0, 4, 2, C.taillight);
  m.box(15, 0, 3, 16, 5, 5, C.carGlass);
  return m;
}

export function trainModel(intercity: boolean): VoxelModel {
  const m = new VoxelModel(22, 6, 8);
  const body = intercity ? C.icBody : C.trainBody, stripe = intercity ? C.icStripe : C.trainStripe;
  m.box(0, 0, 1, 22, 6, 7, body);
  m.box(0, 0, 4, 22, 6, 6, (x) => (x % 4 === 0 ? body : C.busWindow));
  m.box(0, 0, 2, 22, 6, 3, stripe);
  m.box(1, 1, 7, 21, 5, 8, C.steel);
  m.box(2, 0, 0, 5, 6, 1, C.black); m.box(17, 0, 0, 20, 6, 1, C.black);
  return m;
}

export function boatModel(): VoxelModel {
  const L = 30, B = 11;
  const m = new VoxelModel(L, B, 12);
  for (let x = 0; x < L; x++) {
    const t = x > L - 9 ? Math.round(((x - (L - 9)) / 9) ** 1.6 * 4.5) : x < 2 ? 1 : 0;
    m.box(x, t, 0, x + 1, B - t, 3, C.boatHull);
    m.box(x, t, 1, x + 1, B - t, 2, C.boatStripe);
  }
  m.box(1, 1, 3, L - 6, B - 1, 4, C.boatDeck);
  m.box(4, 2, 4, 21, B - 2, 7, (x, y, z) => (z === 5 && x % 2 === 0 ? C.busWindow : C.white));
  m.box(6, 3, 7, 18, B - 3, 9, (x, y, z) => (z === 8 && (x % 2 === 0 || x >= 16) ? C.busWindow : C.white));
  m.box(6, 3, 9, 18, B - 3, 10, C.boatStripe);
  m.box(9, 4, 10, 12, 7, 12, C.boatHull);
  return m;
}

export function planeModel(): VoxelModel {
  const m = new VoxelModel(28, 26, 8);
  m.box(0, 11, 2, 26, 15, 6, C.planeBody); // fuselage
  m.box(26, 12, 3, 28, 14, 5, C.planeBody);
  m.box(10, 0, 3, 16, 26, 4, C.planeBody); // wings
  m.box(1, 7, 4, 4, 19, 5, C.planeBody);  // tail plane
  m.box(0, 12, 6, 4, 14, 8, C.planeTail); // fin
  m.box(4, 11, 4, 24, 15, 5, (x) => (x % 2 === 0 ? C.planeBody : C.busWindow));
  return m;
}

// --- infrastructure props --------------------------------------------------------

export function busStopModel(): VoxelModel {
  const m = new VoxelModel(8, 4, 8);
  m.box(0, 0, 0, 1, 1, 7, C.steel); m.box(7, 0, 0, 8, 1, 7, C.steel);
  m.box(0, 0, 7, 8, 4, 8, C.signGreen);
  m.box(1, 0, 0, 7, 1, 6, C.glassBlue);
  m.box(1, 1, 1, 7, 2, 2, C.pierWood);
  return m;
}

/** Rows of tilted panels on a gravel pad, 3×2 tiles. */
export function solarModel(): VoxelModel {
  const m = new VoxelModel(48, 32, 6);
  m.box(0, 0, 0, 48, 32, 1, (x, y) => ((x * 7 + y * 3) % 11 === 0 ? C.rockDark : C.concrete));
  for (let y = 3; y < 30; y += 6) {
    for (let x = 3; x < 45; x++) {
      if (x % 7 === 3) m.box(x, y + 1, 1, x + 1, y + 2, 3, C.steel);
      m.box(x, y, 3, x + 1, y + 2, 4, x % 7 === 2 ? C.steel : C.solar);
      m.box(x, y + 2, 2, x + 1, y + 4, 3, x % 7 === 2 ? C.steel : C.solar);
    }
  }
  return m;
}

/** A mini roundabout: a round apron of tarmac with a kerb, a dashed give-way ring and a white dome cars drive over. 2.5 tiles across. */
export function roundaboutModel(): VoxelModel {
  const m = new VoxelModel(40, 40, 3);
  m.box(0, 0, 0, 40, 40, 1, (x, y) => {
    const r = Math.hypot(x + 0.5 - 20, y + 0.5 - 20), a = Math.atan2(y + 0.5 - 20, x + 0.5 - 20);
    if (r > 20) return 0;
    if (r > 18.6) return C.concrete;
    if (r > 10.6 && r < 11.8 && Math.floor(((a + Math.PI) / (Math.PI * 2)) * 24) % 2 === 0) return C.carWhite;
    if (r < 5.2) return C.carWhite;
    return C.tarmac;
  });
  m.box(16, 16, 1, 24, 24, 2, (x, y) => (Math.hypot(x + 0.5 - 20, y + 0.5 - 20) < 3.6 ? C.carWhite : 0));
  return m;
}

/** A white tower with three blades; `frame` turns the rotor a third of a blade at a time. */
export function windModel(frame: number): VoxelModel {
  const m = new VoxelModel(16, 16, 56);
  m.box(6, 6, 0, 10, 10, 1, C.concrete);
  for (let z = 1; z < 38; z++) { const r = z < 20 ? 1 : 0; m.box(7 - r, 7 - r, z, 9 + r, 9 + r, z + 1, C.carWhite); }
  m.box(6, 7, 38, 10, 10, 41, C.carWhite);
  m.box(7, 6, 39, 9, 7, 40, C.steel);
  for (let b = 0; b < 3; b++) {
    const a = (b / 3 + frame / 9) * Math.PI * 2;
    for (let r = 1; r < 16; r++) {
      const x = Math.max(0, Math.min(15, Math.round(8 + Math.cos(a) * r * 0.7))), z = Math.max(0, Math.min(55, Math.round(39.5 + Math.sin(a) * r)));
      const c = r > 13 ? C.taillight : C.carWhite;
      m.set(x, 5, z, c); m.set(x, 4, z, c);
      if (r < 9) m.set(x, 5, Math.min(55, z + 1), c);
    }
  }
  return m;
}

/** A rack of green hire bikes with a pay post at one end. */
export function dockModel(): VoxelModel {
  const m = new VoxelModel(14, 5, 8);
  m.box(0, 0, 0, 14, 5, 1, C.concrete);
  m.box(0, 1, 1, 2, 4, 7, C.signGreen);
  m.box(0, 1, 5, 1, 4, 6, C.glassBlue);
  for (let x = 3; x < 14; x += 2) {
    m.box(x, 0, 1, x + 1, 1, 2, C.tyre);
    m.box(x, 3, 1, x + 1, 4, 2, C.tyre);
    m.box(x, 0, 2, x + 1, 4, 3, C.carGreen);
    m.box(x, 0, 3, x + 1, 1, 4, C.steel);
    m.box(x, 3, 3, x + 1, 4, 4, C.carWhite);
  }
  return m;
}

export function stationModel(len: number): VoxelModel {
  const m = new VoxelModel(len, 22, 14);
  m.box(0, 0, 0, len, 22, 2, C.concrete);
  for (let x = 2; x < len; x += 8) { m.box(x, 2, 2, x + 1, 3, 10, C.steel); m.box(x, 19, 2, x + 1, 20, 10, C.steel); }
  m.box(0, 0, 10, len, 22, 11, C.stationRoof);
  m.box(1, 1, 11, len - 1, 21, 12, C.stationRoof);
  return m;
}

export function pierModel(): VoxelModel {
  const m = new VoxelModel(16, 16, 10);
  m.box(0, 0, 0, 16, 16, 2, (x, y) => ((x + y) % 4 === 0 ? C.pierWoodDark : C.pierWood));
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) m.box(x, y, -4, x + 1, y + 1, 3, C.pierWoodDark);
  m.box(2, 2, 2, 9, 8, 8, (x, y, z) => (z === 5 && (x + y) % 2 === 0 ? C.window : C.white));
  m.box(1, 1, 8, 10, 9, 9, C.boatStripe);
  return m;
}

export function airportModel(): VoxelModel {
  const m = new VoxelModel(48, 32, 20);
  m.box(0, 0, 0, 48, 32, 1, C.tarmac);
  windowWalls(m, 4, 4, 30, 20, 1, 12, C.white, C.glassBlue, { floorH: 5, winW: 4, gap: 1, seed: 9, litChance: 0.9 });
  m.box(3, 3, 12, 31, 21, 13, C.concreteDark);
  m.box(36, 6, 1, 40, 10, 18, C.concrete); // control tower
  m.box(35, 5, 18, 41, 11, 20, C.glassTeal);
  // runway along the front edge: centre dashes, threshold bars and edge lights that glow at night
  m.box(0, 23, 0, 48, 32, 1, C.runway);
  for (let x = 7; x < 41; x += 8) m.box(x, 27, 0, x + 4, 28, 1, C.white);
  for (const x0 of [1, 45]) for (let y = 24; y < 31; y += 2) m.box(x0, y, 0, x0 + 2, y + 1, 1, C.white);
  for (let x = 3; x < 48; x += 8) { m.box(x, 22, 1, x + 1, 23, 2, C.runwayLight); m.box(x, 31, 1, x + 1, 32, 2, C.runwayLight); }
  return m;
}

export function lampModel(): VoxelModel {
  const m = new VoxelModel(3, 3, 12);
  m.box(1, 1, 0, 2, 2, 11, C.steel);
  m.box(0, 0, 11, 3, 3, 12, C.lampGlow);
  return m;
}

export function hashNoise(x: number, y: number, s: number) {
  return hash3(x, y, s);
}
