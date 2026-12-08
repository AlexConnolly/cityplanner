import { T, Building, Zone, Pt } from './types';
import { Network } from './network';
import { hash2, rng, vnoise } from '../util';

export type TreeKind = 'round' | 'pine' | 'autumn' | 'bush' | 'rock' | 'flowers';
export interface Tree {
  x: number;
  y: number;
  kind: TreeKind;
  v: number;
  nature: boolean; // part of a forest/park: removing it costs nature points
}

export class World {
  W: number;
  H: number;
  tiles: Uint8Array;
  seed: number;
  buildings: Building[] = [];
  trees: Tree[] = [];
  zones: Zone[] = [];
  net = new Network();
  /** airport centres, kept in step with the plan like `net` */
  pads: Pt[] = [];
  mountainH: Float32Array; // tiles of height per tile (0 off-mountain)
  /** building id per tile, -1 if free */
  occ: Int32Array;

  constructor(W: number, H: number, tiles: Uint8Array, seed: number) {
    this.W = W;
    this.H = H;
    this.tiles = tiles;
    this.seed = seed;
    this.mountainH = new Float32Array(W * H);
    this.occ = new Int32Array(W * H).fill(-1);
    this.computeMountains();
  }

  tile(x: number, y: number) {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.W || yi >= this.H) return -1;
    return this.tiles[yi * this.W + xi];
  }

  addBuilding(b: Omit<Building, 'id'>) {
    const nb: Building = { ...b, id: this.buildings.length };
    this.buildings.push(nb);
    // every tile the footprint touches; buildingAt then checks the exact footprint
    // ponytail: one building per tile, keep a list per tile if buildings ever share one
    for (let y = Math.floor(b.y); y < Math.ceil(b.y + b.d); y++) for (let x = Math.floor(b.x); x < Math.ceil(b.x + b.w); x++) this.occ[y * this.W + x] = nb.id;
    return nb;
  }

  tileTaken(xi: number, yi: number) {
    return xi >= 0 && yi >= 0 && xi < this.W && yi < this.H && this.occ[yi * this.W + xi] >= 0;
  }

  buildingAt(x: number, y: number) {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.W || yi >= this.H) return null;
    const id = this.occ[yi * this.W + xi];
    if (id < 0) return null;
    const bd = this.buildings[id];
    return x >= bd.x && x < bd.x + bd.w && y >= bd.y && y < bd.y + bd.d ? bd : null;
  }

  private computeMountains() {
    const { W, H } = this;
    // distance (in tiles) to the nearest non-mountain tile, by BFS
    const dist = new Float32Array(W * H).fill(1e9);
    const q: number[] = [];
    for (let i = 0; i < W * H; i++) if (this.tiles[i] !== T.Mountain) { dist[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (dist[j] > dist[i] + 1) { dist[j] = dist[i] + 1; q.push(j); }
      }
    }
    for (let i = 0; i < W * H; i++) {
      if (this.tiles[i] !== T.Mountain) continue;
      const x = i % W, y = (i / W) | 0;
      const d = Math.min(dist[i], 99);
      this.mountainH[i] = Math.min(3.6, 0.7 + d * 0.75 + (vnoise(x * 0.5, y * 0.5, this.seed + 3) - 0.5) * 0.9);
    }
  }

  /** Scatter decorative trees across forest, park and open grass. */
  generateDecor() {
    const r = rng(this.seed * 7 + 1);
    const { W, H } = this;
    this.trees = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = this.tiles[y * W + x];
      if (this.occ[y * W + x] >= 0) continue;
      let n = 0;
      if (t === T.Forest) n = 3;
      else if (t === T.Park) n = hash2(x, y, 5) < 0.5 ? 1 : 0;
      else if (t === T.Grass) n = vnoise(x * 0.3, y * 0.3, this.seed + 11) > 0.64 && hash2(x, y, 6) < 0.5 ? 1 : 0;
      for (let k = 0; k < n; k++) {
        const tx = x + 0.15 + r() * 0.7, ty = y + 0.15 + r() * 0.7;
        let kind: TreeKind = 'round';
        if (t === T.Forest) kind = r() < 0.45 ? 'pine' : r() < 0.15 ? 'autumn' : 'round';
        else if (t === T.Park) kind = r() < 0.3 ? 'bush' : r() < 0.2 ? 'autumn' : 'round';
        else kind = r() < 0.25 ? 'bush' : r() < 0.15 ? 'pine' : 'round';
        this.trees.push({ x: tx, y: ty, kind, v: Math.floor(r() * 4), nature: t === T.Forest || t === T.Park });
      }
    }
    // small props on open grass: their own random stream so tree layouts stay put
    const pr = rng(this.seed * 13 + 5);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (this.tiles[y * W + x] !== T.Grass || this.occ[y * W + x] >= 0 || pr() > 0.1) continue;
      const kind: TreeKind = pr() < 0.35 ? 'rock' : pr() < 0.6 ? 'flowers' : 'bush';
      this.trees.push({ x: x + 0.2 + pr() * 0.6, y: y + 0.2 + pr() * 0.6, kind, v: Math.floor(pr() * 4), nature: false });
    }
  }
}
