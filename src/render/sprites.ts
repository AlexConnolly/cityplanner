import { bake, Sprite, VoxelModel } from './voxel';
import * as M from './models';
import type { TreeKind } from '../sim/world';

export const DIRS = 32;

export interface DirSprites { dirs: Sprite[]; }

function bakeDirs(model: VoxelModel, anchor: [number, number], outline = true): DirSprites {
  const dirs: Sprite[] = [];
  for (let i = 0; i < DIRS; i++) dirs.push(bake(model, M.PAL, anchor, (i / DIRS) * Math.PI * 2, { outline, noise: 0.02 }));
  return { dirs };
}

export function dirIndex(ang: number) {
  const a = ((ang / (Math.PI * 2)) * DIRS) % DIRS;
  return (Math.round(a) + DIRS) % DIRS;
}

export interface VehicleSprites {
  cars: DirSprites[];
  bus: DirSprites;
  train: DirSprites;
  intercity: DirSprites;
  boat: DirSprites;
  plane: DirSprites;
}

let cached: VehicleSprites | null = null;
export function vehicleSprites(): VehicleSprites {
  if (cached) return cached;
  cached = {
    cars: M.CAR_COLORS.map((c) => bakeDirs(M.carModel(c), [4, 2.5])),
    bus: bakeDirs(M.busModel(), [8, 2.5]),
    train: bakeDirs(M.trainModel(false), [11, 3]),
    intercity: bakeDirs(M.trainModel(true), [11, 3]),
    boat: bakeDirs(M.boatModel(), [15, 5.5]),
    plane: bakeDirs(M.planeModel(), [14, 13], false),
  };
  return cached;
}

const buildingCache = new Map<string, Sprite>();
export function buildingSprite(spec: M.BuildingSpec): Sprite {
  const k = `${spec.kind}:${spec.w}:${spec.d}:${spec.seed}`;
  let s = buildingCache.get(k);
  if (!s) {
    s = bake(M.buildingModel(spec), M.PAL, [spec.w * 8, spec.d * 8]);
    buildingCache.set(k, s);
  }
  return s;
}

const treeCache = new Map<string, Sprite>();
export function treeSprite(kind: TreeKind, variant: number): Sprite {
  const k = kind + variant;
  let s = treeCache.get(k);
  if (!s) {
    s = bake(M.treeModel(kind, variant * 13 + 5), M.PAL, [8, 8], 0, { outline: true });
    treeCache.set(k, s);
  }
  return s;
}

const propCache = new Map<string, Sprite>();
export function propSprite(name: 'busStop' | 'pier' | 'airport' | 'lamp' | 'station' | 'dock' | 'solar' | 'roundabout' | 'wind0' | 'wind1' | 'wind2', angle = 0): Sprite {
  const k = name + angle.toFixed(2);
  let s = propCache.get(k);
  if (!s) {
    switch (name) {
      case 'busStop': s = bake(M.busStopModel(), M.PAL, [4, 2], angle); break;
      case 'dock': s = bake(M.dockModel(), M.PAL, [7, 2.5], angle); break;
      case 'solar': s = bake(M.solarModel(), M.PAL, [24, 16], angle); break;
      case 'roundabout': s = bake(M.roundaboutModel(), M.PAL, [20, 20], angle); break;
      case 'wind0': case 'wind1': case 'wind2': s = bake(M.windModel(+name[4]), M.PAL, [8, 8], angle); break;
      case 'pier': s = bake(M.pierModel(), M.PAL, [8, 8], angle); break;
      case 'airport': s = bake(M.airportModel(), M.PAL, [24, 16], angle); break;
      case 'lamp': s = bake(M.lampModel(), M.PAL, [1.5, 1.5], angle); break;
      case 'station': s = bake(M.stationModel(40), M.PAL, [20, 11], angle); break;
    }
    propCache.set(k, s);
  }
  return s;
}

/** Mountain tile column; hv gives the height in voxels at a world position. */
export function mountainSprite(tx: number, ty: number, hv: (x: number, y: number) => number): Sprite {
  let maxH = 1;
  const hs = new Float32Array(256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const v = Math.max(1, Math.round(hv(tx + (x + 0.5) / 16, ty + (y + 0.5) / 16) / 2) * 2);
    hs[y * 16 + x] = v;
    maxH = Math.max(maxH, v);
  }
  const m = new VoxelModel(16, 16, maxH + 1);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const top = hs[y * 16 + x];
    for (let z = 0; z < top; z++) {
      const surface = z === top - 1;
      let c: number;
      if (surface) c = top > 46 ? M.C.snow : top > 20 ? (M.hashNoise(x, y, z) < 0.15 ? M.C.rockDark : M.C.rock) : top > 12 && M.hashNoise(x, y, tx) < 0.4 ? M.C.rock : M.C.grassTop;
      else if (top > 46 && z > top - 3) c = M.C.snow;
      else if (top <= 14 && z > top - 4) c = M.hashNoise(x, y, z) < 0.3 ? M.C.leaf2 : M.C.grassTop;
      else c = (z >> 2) % 3 === 0 ? M.C.rockDark : M.C.rock;
      m.set(x, y, z, c);
    }
  }
  return bake(m, M.PAL, [8, 8], 0, { noise: 0.05 });
}
