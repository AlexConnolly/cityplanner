import { World } from '../sim/world';
import type { Weather } from '../sim/sim';
import { T, NetEdge, Pt3 } from '../sim/types';
import { Proj, toScreen, toWorld, LAND_H } from './iso';
import { GroundScene, Terrain, groundProj, groundSize, renderTerrain, drawGroundLines, drawDriveways, SegIndex, LineStyleCtx, HW } from './ground';
import { roadJoins } from '../sim/sim';
import { bakeDeck, pillarSprite } from './deck';
import { clearedTrees } from '../sim/build';
import { buildingSprite, treeSprite, mountainSprite, propSprite } from './sprites';
import { Sprite, makeCanvas } from './voxel';
import { hash2, clamp, lerp, vnoise } from '../util';

type Img = HTMLCanvasElement | OffscreenCanvas;

export interface Drawable {
  key: number;
  img: Img;
  glow: Img | null;
  sx: number; // ground-cache px of the drawn region's top-left
  sy: number;
  srcX: number;
  srcW: number;
  h: number;
  /** Set on buildings, trees and decks: they drop in during an intro, `at` seconds after it starts. */
  at?: number;
  tree?: boolean;
  /** Part of the land itself (a mountain): there from the start of an intro. */
  land?: boolean;
}

/** Every static sprite drawn once into one image, with the depth of the frontmost opaque sprite at each pixel. */
interface StaticLayer { img: Img; x: number; y: number; w: number; depth: Float32Array }

/** Seconds the intro road takes to lay itself from end to end. */
export const INTRO_ROAD = 1.8;

export interface DynSprite {
  key: number;
  spr: Sprite;
  x: number; // cache px of anchor
  y: number;
  alpha?: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

const BG_TOP = [64, 92, 128];
const BG_BOT = [36, 52, 80];

export class Renderer {
  screen: HTMLCanvasElement;
  sctx: CanvasRenderingContext2D;
  buf: HTMLCanvasElement;
  bctx: CanvasRenderingContext2D;
  glowBuf: HTMLCanvasElement;
  gctx: CanvasRenderingContext2D;
  world!: World;
  P!: Proj;
  terr!: Terrain;
  ground!: Img;
  gctxGround!: CanvasRenderingContext2D;
  terrainImg!: ImageData;
  lineImg!: ImageData;
  statics: Drawable[] = [];
  netStatics: Drawable[] = [];
  sparkles: Int32Array = new Int32Array(0);
  cam: Camera = { x: 0, y: 0, zoom: 3 };
  view = { x: 0, y: 0, w: 0, h: 0 }; // cache-px rect of the current frame
  dpr = 1;
  removedTrees = new Set<number>();
  weather: Weather = 'clear';
  /** How far the current weather has faded in, 0..1. */
  wetK = 1;
  shadowScene!: GroundScene;
  lampSpots: { x: number; y: number }[] = [];
  /** Per half-tile cell: depth key and height of the deck covering it, so things on a deck draw after it. */
  private deckKeyGrid = new Float32Array(0);
  private deckHGrid = new Float32Array(0);

  constructor(screen: HTMLCanvasElement) {
    this.screen = screen;
    this.sctx = screen.getContext('2d')!;
    this.buf = document.createElement('canvas');
    this.bctx = this.buf.getContext('2d')!;
    this.glowBuf = document.createElement('canvas');
    this.gctx = this.glowBuf.getContext('2d')!;
  }

  setWorld(world: World) {
    this.world = world;
    this.P = groundProj(world.W, world.H);
    this.terr = new Terrain(world.W, world.H, world.tiles, world.seed);
    this.terr.snow = this.weather === 'snow';
    const sz = groundSize(world.W, world.H);
    this.ground = makeCanvas(sz.w, sz.h);
    this.gctxGround = this.ground.getContext('2d') as CanvasRenderingContext2D;
    this.terrainImg = new ImageData(sz.w, sz.h);
    this.removedTrees.clear();
    this.shadowScene = this.groundScene();
    renderTerrain(this.shadowScene, this.terr, this.terrainImg);
    this.lineImg = new ImageData(new Uint8ClampedArray(this.terrainImg.data), sz.w, sz.h);
    this.computeSparkles();
    this.rebuildStatics();
    this.networkChanged();
  }

  private groundScene(): GroundScene {
    const w = this.world;
    return {
      W: w.W, H: w.H, tiles: w.tiles, seed: w.seed, nodes: w.net.nodes, edges: [...w.net.edges.values()],
      shadowBoxes: w.buildings.map((b) => ({ x0: b.x + 0.15, y0: b.y + 0.15, x1: b.x + b.w - 0.15, y1: b.y + b.d - 0.15, h: buildingHeight(b) })),
      shadowBlobs: w.trees.map((t) => ({ x: t.x, y: t.y, r: t.kind === 'flowers' ? 0 : t.kind === 'bush' || t.kind === 'rock' ? 0.2 : 0.3, h: t.kind === 'flowers' ? 0 : t.kind === 'bush' || t.kind === 'rock' ? 0.3 : 1.2 })),
    };
  }

  private computeSparkles() {
    const img = this.terrainImg;
    const out: number[] = [];
    const { W, H } = this.world;
    for (let i = 0; i < 6000 * ((W * H) / 2000); i++) {
      const px = Math.floor(hash2(i, 1, 77) * img.width), py = Math.floor(hash2(i, 2, 77) * img.height);
      const [x, y] = toWorld(this.P, px, py, 0);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (this.terr.land(x, y) < 0.35) out.push(px, py, Math.floor(hash2(i, 3, 77) * 1000));
    }
    this.sparkles = new Int32Array(out);
  }

  /** Static sprites: buildings, trees, mountains. */
  rebuildStatics() {
    const w = this.world;
    const list: Drawable[] = [];
    for (const b of w.buildings) {
      if (b.kind === 'deco' && b.w === 0) continue;
      const spr = buildingSprite({ kind: b.kind === 'deco' ? 'shop' : b.kind, w: b.w, d: b.d, seed: b.seed });
      this.pushStrips(list, spr, b.x, b.y, b.x + b.w, b.y + b.d);
    }
    w.trees.forEach((t, i) => {
      if (this.removedTrees.has(i)) return;
      const spr = treeSprite(t.kind, t.v);
      const [ax, ay] = toScreen(this.P, t.x, t.y, LAND_H);
      list.push({ key: t.x + t.y + 0.2, img: spr.canvas, glow: null, sx: Math.round(ax + spr.ox), sy: Math.round(ay + spr.oy), srcX: 0, srcW: spr.w, h: spr.h, tree: true });
    });
    // mountains: one column sprite per tile, heights from a smooth field plus ridged noise
    const mh = (x: number, y: number) => {
      const fx = x - 0.5, fy = y - 0.5;
      const xi = Math.floor(fx), yi = Math.floor(fy), tx = fx - xi, ty = fy - yi;
      const at = (a: number, b: number) => (a < 0 || b < 0 || a >= w.W || b >= w.H ? 0 : w.mountainH[b * w.W + a]);
      const isM = (a: number, b: number) => (a < 0 || b < 0 || a >= w.W || b >= w.H ? 0 : w.tiles[b * w.W + a] === T.Mountain ? 1 : 0);
      const bl = (f: (a: number, b: number) => number) => f(xi, yi) * (1 - tx) * (1 - ty) + f(xi + 1, yi) * tx * (1 - ty) + f(xi, yi + 1) * (1 - tx) * ty + f(xi + 1, yi + 1) * tx * ty;
      const base = bl(at);
      // foothills: fade to the ground at the mountain's edge instead of ending in a wall
      const foot = Math.min(1, Math.max(0, (bl(isM) - 0.5) * 2.4)) ** 0.8;
      const ridge = 1 - Math.abs(vnoise(x * 0.7, y * 0.7, w.seed + 31) * 2 - 1);
      const detail = vnoise(x * 2.5, y * 2.5, w.seed + 32);
      return Math.max(0, (base * (0.55 + ridge * 0.65) * 16 + (detail - 0.5) * 5) * foot);
    };
    for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
      if (w.tiles[y * w.W + x] !== T.Mountain) continue;
      const n = list.length;
      this.pushStrips(list, mountainSprite(x, y, mh), x, y, x + 1, y + 1);
      for (let i = n; i < list.length; i++) list[i].land = true;
    }
    list.sort((a, b) => a.key - b.key);
    this.statics = list;
    this.layer = null;
  }

  /** Slice a footprint sprite into 16px screen strips with correct depth keys. */
  private pushStrips(list: Drawable[], spr: Sprite, x0: number, y0: number, x1: number, y1: number) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const [ax, ay] = toScreen(this.P, cx, cy, LAND_H);
    const left = Math.round(ax + spr.ox), top = Math.round(ay + spr.oy);
    const kMin = Math.floor(x0 - y1), kMax = Math.ceil(x1 - y0);
    for (let k = kMin; k < kMax; k++) {
      const bandL = this.P.ox + k * 16;
      const s0 = Math.max(left, bandL), s1 = Math.min(left + spr.w, bandL + 16);
      if (s1 <= s0) continue;
      const key = Math.min(x1 + y1, 2 * y1 + k + 1, 2 * x1 - k);
      list.push({ key, img: spr.canvas, glow: spr.glow, sx: s0, sy: top, srcX: s0 - left, srcW: s1 - s0, h: spr.h });
    }
  }

  /** Re-render ground lines, decks and tree clearing after a network edit. */
  networkChanged() {
    const w = this.world;
    const edges = [...w.net.edges.values()];
    const groundIdx = new SegIndex(edges, (e, i) => e.pts[i].h < 0.05 && e.pts[i + 1].h < 0.05);
    const shadowIdx = new SegIndex(edges, (e, i) => e.pts[i].h > 0.3 || e.pts[i + 1].h > 0.3, 1.4);
    const junctionNodes = [...w.net.nodes.values()].filter((n) => n.h < 0.05 && w.net.degree(n.id, ['road', 'highway']) >= 3);
    const ctx: LineStyleCtx = { junctionNodes, shadowIdx };
    // trees cleared by construction
    const prevRemoved = this.removedTrees;
    this.removedTrees = clearedTrees(w, edges, w.pads);
    const treesChanged = prevRemoved.size !== this.removedTrees.size || [...this.removedTrees].some((i) => !prevRemoved.has(i));
    if (treesChanged) {
      this.shadowScene = this.groundScene();
      this.shadowScene.shadowBlobs = this.shadowScene.shadowBlobs.filter((_, i) => !this.removedTrees.has(i));
      renderTerrain(this.shadowScene, this.terr, this.terrainImg);
      this.rebuildStatics();
    }
    drawGroundLines(this.shadowScene, this.terrainImg, this.lineImg, groundIdx, ctx, 0, 0, this.lineImg.width, this.lineImg.height);
    const drives = roadJoins(w, w, new Map(w.buildings.filter((b) => b.workers || b.residents).map((b) => [b.id, 1]))).flatMap(({ b, at }) => {
      if (!at) return [];
      const a = { x: Math.min(Math.max(at.x, b.x), b.x + b.w), y: Math.min(Math.max(at.y, b.y), b.y + b.d) };
      return Math.hypot(at.x - a.x, at.y - a.y) > 0.3 ? [{ a, b: at }] : [];
    });
    drawDriveways(this.shadowScene, this.terrainImg, this.lineImg, drives);
    this.gctxGround.putImageData(this.lineImg, 0, 0);
    // decks
    const decks: Drawable[] = [];
    this.lampSpots = [];
    this.deckKeyGrid = new Float32Array(w.W * w.H * 4).fill(-Infinity);
    this.deckHGrid = new Float32Array(w.W * w.H * 4);
    for (const e of edges) this.bakeEdgeDecks(e, decks);
    for (const e of edges) this.collectLamps(e);
    decks.sort((a, b) => a.key - b.key);
    this.netStatics = decks;
    this.layer = null;
  }

  private bakeEdgeDecks(e: NetEdge, out: Drawable[]) {
    const n = e.pts.length;
    let i = 0;
    while (i < n - 1) {
      if (e.pts[i].h < 0.02 && e.pts[i + 1].h < 0.02) { i++; continue; }
      const start = i;
      let end = i;
      while (end < n - 1 && end - start < 3 && (e.pts[end].h >= 0.02 || e.pts[end + 1].h >= 0.02)) end++;
      const ch = bakeDeck(e, start, end, this.P);
      if (ch) for (let k = start; k <= end; k++) this.markDeck(e.pts[k], HW[e.kind] + 0.25, ch.key);
      if (ch) out.push({ key: ch.key, img: ch.canvas, glow: null, sx: ch.sx, sy: ch.sy, srcX: 0, srcW: ch.canvas.width, h: ch.canvas.height });
      i = end;
    }
    // pillars every ~1.5 tiles where high enough
    for (let s = 0.75; s < e.len - 0.3; s += 1.5) {
      const idx = Math.min(n - 1, Math.round(s / (e.len / (n - 1))));
      const p = e.pts[idx];
      if (p.h < 0.35) continue;
      const water = this.world.tile(p.x, p.y) === T.Water;
      const base = water ? 0 : LAND_H;
      const hpx = Math.round((LAND_H + p.h - base) * 16) - 2;
      const img = pillarSprite(hpx, water);
      const [sx, sy] = toScreen(this.P, p.x, p.y, LAND_H + p.h);
      out.push({ key: p.x + p.y + 0.05, img, glow: null, sx: Math.round(sx - 2), sy: Math.round(sy + 2), srcX: 0, srcW: img.width, h: img.height });
    }
  }

  private markDeck(p: Pt3, r: number, key: number) {
    const gw = this.world.W * 2, gh = this.world.H * 2;
    for (let cy = Math.max(0, Math.floor((p.y - r) * 2)); cy <= Math.min(gh - 1, Math.floor((p.y + r) * 2)); cy++) {
      for (let cx = Math.max(0, Math.floor((p.x - r) * 2)); cx <= Math.min(gw - 1, Math.floor((p.x + r) * 2)); cx++) {
        const k = cy * gw + cx;
        if (key > this.deckKeyGrid[k]) { this.deckKeyGrid[k] = key; this.deckHGrid[k] = p.h; }
      }
    }
  }

  /** Depth key for something at height h: on a deck it draws just after that deck; under a raised deck it keeps its own key. */
  onDeck(x: number, y: number, h: number, key: number) {
    const gw = this.world.W * 2, cx = Math.floor(x * 2), cy = Math.floor(y * 2);
    if (cx < 0 || cy < 0 || cx >= gw || cy >= this.world.H * 2) return key;
    const k = cy * gw + cx, dk = this.deckKeyGrid[k];
    return dk > key && Math.abs(this.deckHGrid[k] - h) < 0.3 ? dk + 0.01 : key;
  }

  private collectLamps(e: NetEdge) {
    if (e.kind !== 'road' && e.kind !== 'highway') return;
    for (let s = 1; s < e.len - 0.5; s += 2.2) {
      const i = Math.round((s / e.len) * (e.pts.length - 1));
      const p = e.pts[i];
      if (p.h > 0.02) continue;
      const q = e.pts[Math.min(e.pts.length - 1, i + 1)], r = e.pts[Math.max(0, i - 1)];
      const ang = Math.atan2(q.y - r.y, q.x - r.x);
      const side = ((s / 2.2) | 0) % 2 ? 1 : -1;
      const off = HW[e.kind] - 0.05;
      this.lampSpots.push({ x: p.x - Math.sin(ang) * off * side, y: p.y + Math.cos(ang) * off * side });
    }
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.dpr = dpr;
    this.screen.width = Math.round(cssW * dpr);
    this.screen.height = Math.round(cssH * dpr);
  }

  /** Device-pixel scale from native pixels. */
  scale() {
    return this.cam.zoom * this.dpr;
  }

  screenToWorld(cssX: number, cssY: number, h = LAND_H): [number, number] {
    const s = this.scale();
    const px = this.view.x + (cssX * this.dpr) / s;
    const py = this.view.y + (cssY * this.dpr) / s;
    return toWorld(this.P, px, py, h);
  }

  worldToScreen(x: number, y: number, h = LAND_H): [number, number] {
    const [px, py] = toScreen(this.P, x, y, h);
    const s = this.scale();
    return [((px - this.view.x) * s) / this.dpr, ((py - this.view.y) * s) / this.dpr];
  }

  /**
   * Render a frame.
   * tod: minutes after 17:00. dyn: dynamic sprites. underlay / overlay: drawn in buffer space before / after objects.
   * labels: drawn on the screen canvas at full resolution; toPx maps buffer world coords to screen pixels.
   */
  /** Draw the static sprites from one pre-drawn layer, redrawing only those in front of each moving thing. */
  layered = true;
  private layer: StaticLayer | null = null;

  private buildLayer(): StaticLayer {
    const all = this.visibleStatics(-1e9, -1e9, 2e9, 2e9);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const d of all) { x0 = Math.min(x0, d.sx); y0 = Math.min(y0, d.sy); x1 = Math.max(x1, d.sx + d.srcW); y1 = Math.max(y1, d.sy + d.h); }
    if (!all.length) { x0 = y0 = 0; x1 = y1 = 1; }
    const img = makeCanvas(x1 - x0, y1 - y0), g = img.getContext('2d') as CanvasRenderingContext2D;
    // the depth of the frontmost sprite at each pixel, so a moving thing only pays for occlusion where something really covers it
    const W = x1 - x0, depth = new Float32Array(W * (y1 - y0)).fill(-Infinity), alpha = new Map<Img, Uint8ClampedArray>();
    for (const d of all) {
      g.drawImage(d.img as CanvasImageSource, d.srcX, 0, d.srcW, d.h, d.sx - x0, d.sy - y0, d.srcW, d.h);
      const iw = (d.img as { width: number }).width;
      let a = alpha.get(d.img);
      if (!a) { a = ((d.img.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, iw, (d.img as { height: number }).height)).data; alpha.set(d.img, a); }
      for (let yy = 0; yy < d.h; yy++) {
        const row = (d.sy - y0 + yy) * W + d.sx - x0, src = yy * iw + d.srcX;
        for (let xx = 0; xx < d.srcW; xx++) if (a[(src + xx) * 4 + 3] > 160) depth[row + xx] = d.key;
      }
    }
    return { img, x: x0, y: y0, w: W, depth };
  }

  /**
   * After drawing a moving thing into the box (cache px) at depth `key`, copy back from the layer every pixel whose frontmost
   * static sprite is in front of it. Runs of such pixels that line up row over row are copied as one rectangle.
   */
  private occlude(g: CanvasRenderingContext2D, L: StaticLayer, x: number, y: number, w: number, h: number, key: number, ix: number, iy: number) {
    const xa = Math.max(0, x - L.x), xb = Math.min(L.w, x + w - L.x), H = L.depth.length / L.w, D = L.depth;
    let ra = -1, rb = -1, r0 = 0;
    const flush = (end: number) => { if (ra >= 0) g.drawImage(L.img as CanvasImageSource, ra, r0, rb - ra, end - r0, ra + L.x - ix, r0 + L.y - iy, rb - ra, end - r0); };
    const ye = Math.min(H, y + h - L.y);
    for (let yy = Math.max(0, y - L.y); yy < ye; yy++) {
      const row = yy * L.w;
      let xx = xa, a = -1, b = -1, more = false;
      // the first run on this row; a row with more than one run is copied run by run
      while (xx < xb && !(D[row + xx] > key)) xx++;
      if (xx < xb) { a = xx; while (xx < xb && D[row + xx] > key) xx++; b = xx; while (xx < xb && !(D[row + xx] > key)) xx++; more = xx < xb; }
      if (a === ra && b === rb && !more) continue;
      flush(yy);
      ra = -1;
      if (a < 0) continue;
      if (!more) { ra = a; rb = b; r0 = yy; continue; }
      for (let x0 = xa; x0 < xb; ) {
        while (x0 < xb && !(D[row + x0] > key)) x0++;
        let x1 = x0;
        while (x1 < xb && D[row + x1] > key) x1++;
        if (x1 > x0) g.drawImage(L.img as CanvasImageSource, x0, yy, x1 - x0, 1, x0 + L.x - ix, yy + L.y - iy, x1 - x0, 1);
        x0 = x1;
      }
    }
    flush(ye);
  }

  private intro: { start: number; lead: number; pts: [number, number, number][]; total: number; bare: Img } | null = null;

  /**
   * Build the world before the player's eyes: the road lays itself along `route`, and buildings, trees and bridges drop in
   * as it passes them. Returns the seconds each route point is reached, as a function of a world point.
   */
  startIntro(route: { x: number; y: number }[], lead: number) {
    const pts: [number, number, number][] = [];
    let total = 0;
    for (let i = 0; i < route.length; i++) {
      const [x, y] = toScreen(this.P, route[i].x, route[i].y, LAND_H);
      if (i) {
        const [px, py] = pts[pts.length - 1], n = Math.ceil(Math.hypot(x - px, y - py) / 6);
        for (let k = 1; k <= n; k++) { const q = px + ((x - px) * k) / n, r = py + ((y - py) * k) / n; total += Math.hypot(q - pts[pts.length - 1][0], r - pts[pts.length - 1][1]); pts.push([q, r, total]); }
      } else pts.push([x, y, 0]);
    }
    const reach = (x: number, y: number) => {
      let best = 0, bd = Infinity;
      for (const [px, py, c] of pts) { const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; best = c; } }
      return lead + (INTRO_ROAD * best) / (total || 1);
    };
    const bare = makeCanvas(this.terrainImg.width, this.terrainImg.height);
    (bare.getContext('2d') as CanvasRenderingContext2D).putImageData(this.terrainImg, 0, 0);
    for (const d of [...this.statics, ...this.netStatics]) {
      const left = d.sx - d.srcX, w = (d.img as { width: number }).width;
      if (d.land) continue;
      const cx = left + w / 2, by = d.sy + d.h, j = hash2(Math.round(cx), Math.round(by), 3);
      d.at = reach(cx, by) + (d.tree ? 0.15 + j * 0.6 : 0.08 + j * 0.2);
    }
    this.intro = { start: performance.now(), lead, pts, total, bare };
    return (x: number, y: number) => { const [a, b] = toScreen(this.P, x, y, LAND_H); return reach(a, b); };
  }

  frame(tod: number, time: number, dyn: DynSprite[], people: Float32Array, peopleCount: number, overlay?: (g: CanvasRenderingContext2D, view: { x: number; y: number }) => void, labels?: (sc: CanvasRenderingContext2D, toPx: (x: number, y: number, h?: number) => [number, number]) => void, underlay?: (g: CanvasRenderingContext2D, view: { x: number; y: number }) => void) {
    const s = this.scale();
    const sw = this.screen.width, sh = this.screen.height;
    const bw = Math.ceil(sw / s) + 2, bh = Math.ceil(sh / s) + 2;
    if (this.buf.width !== bw || this.buf.height !== bh) {
      this.buf.width = bw; this.buf.height = bh;
      this.glowBuf.width = bw; this.glowBuf.height = bh;
    }
    const [ax, ay] = toScreen(this.P, this.cam.x, this.cam.y, LAND_H);
    const vx = ax - sw / s / 2, vy = ay - sh / s / 2;
    const ix = Math.floor(vx), iy = Math.floor(vy);
    this.view = { x: vx, y: vy, w: bw, h: bh };
    const g = this.bctx;
    g.imageSmoothingEnabled = false;
    // background
    const grd = g.createLinearGradient(0, 0, 0, bh);
    grd.addColorStop(0, `rgb(${BG_TOP})`); grd.addColorStop(1, `rgb(${BG_BOT})`);
    g.fillStyle = grd;
    g.fillRect(0, 0, bw, bh);
    const intro = this.intro, it = intro ? (performance.now() - intro.start) / 1000 : 0;
    if (intro && it > intro.lead + INTRO_ROAD + 2) { this.intro = null; for (const d of [...this.statics, ...this.netStatics]) d.at = undefined; }
    if (intro && this.intro) {
      // the bare land everywhere, the finished ground (road and drives) only where the road has reached
      g.drawImage(intro.bare as CanvasImageSource, -ix, -iy);
      const L = clamp((it - intro.lead) / INTRO_ROAD, 0, 1) * intro.total;
      g.save();
      g.beginPath();
      for (const [x, y, c] of intro.pts) { if (c > L) break; g.moveTo(x - ix + 30, y - iy); g.arc(x - ix, y - iy, 30, 0, Math.PI * 2); }
      g.clip();
      g.drawImage(this.ground as CanvasImageSource, -ix, -iy);
      g.restore();
    } else g.drawImage(this.ground as CanvasImageSource, -ix, -iy);
    this.drawSparkles(g, ix, iy, bw, bh, time);
    if (underlay) underlay(g, { x: ix, y: iy });
    // depth-sorted objects
    const night = nightness(tod);
    const fast = this.layered && !this.intro;
    const vis = !fast || night > 0.01 ? this.visibleStatics(ix, iy, bw, bh) : [];
    dyn.sort((a, b) => a.key - b.key);
    if (fast) {
      const L = (this.layer ??= this.buildLayer());
      g.drawImage(L.img as CanvasImageSource, L.x - ix, L.y - iy);
      const pOrder = this.sortPeople(people, peopleCount);
      let di = 0, pi = 0;
      while (di < dyn.length || pi < pOrder.length) {
        const kd = di < dyn.length ? dyn[di].key : Infinity;
        const kp = pi < pOrder.length ? people[pOrder[pi] * 6 + 2] : Infinity;
        if (kd <= kp) {
          const d = dyn[di++], x = Math.round(d.x + d.spr.ox), y = Math.round(d.y + d.spr.oy);
          if (x - ix > bw || y - iy > bh || x + d.spr.w - ix < 0 || y + d.spr.h - iy < 0) continue;
          if (d.alpha !== undefined) g.globalAlpha = d.alpha;
          g.drawImage(d.spr.canvas as CanvasImageSource, x - ix, y - iy);
          g.globalAlpha = 1;
          this.occlude(g, L, x, y, d.spr.w, d.spr.h, kd, ix, iy);
        } else {
          const i = pOrder[pi++], x = Math.round(people[i * 6]), y = Math.round(people[i * 6 + 1]);
          if (x - ix < -4 || y - iy < -1 || x - ix > bw + 4 || y - iy > bh + 9) continue;
          this.drawPerson(g, people, i, ix, iy, time);
          this.occlude(g, L, x - 2, y - 8, 6, 10, kp, ix, iy);
        }
      }
    }
    let si = 0, di = 0;
    // people are drawn as tiny figures sorted alongside dynamic sprites
    const pOrder = fast ? [] : this.sortPeople(people, peopleCount);
    let pi = 0;
    while (!fast && (si < vis.length || di < dyn.length || pi < pOrder.length)) {
      const ks = si < vis.length ? vis[si].key : Infinity;
      const kd = di < dyn.length ? dyn[di].key : Infinity;
      const kp = pi < pOrder.length ? people[pOrder[pi] * 6 + 2] : Infinity;
      if (ks <= kd && ks <= kp) {
        const d = vis[si++];
        if (d.at !== undefined && this.intro) {
          // drop from above and land with a little settle
          const k = (it - d.at) / (d.tree ? 0.3 : 0.45);
          if (k <= 0) continue;
          if (k < 1) {
            const off = d.tree ? 0 : -46 * (1 - k) ** 3 + Math.sin(k * Math.PI) * 2, sq = d.tree ? k : 1;
            g.globalAlpha = Math.min(1, k * 3);
            g.drawImage(d.img as CanvasImageSource, d.srcX, 0, d.srcW, d.h, d.sx - ix, d.sy - iy + off + d.h * (1 - sq), d.srcW, d.h * sq);
            g.globalAlpha = 1;
            continue;
          }
        }
        g.drawImage(d.img as CanvasImageSource, d.srcX, 0, d.srcW, d.h, d.sx - ix, d.sy - iy, d.srcW, d.h);
      } else if (kd <= kp) {
        const d = dyn[di++];
        if (d.alpha !== undefined) g.globalAlpha = d.alpha;
        g.drawImage(d.spr.canvas as CanvasImageSource, Math.round(d.x + d.spr.ox) - ix, Math.round(d.y + d.spr.oy) - iy);
        g.globalAlpha = 1;
      } else {
        this.drawPerson(g, people, pOrder[pi++], ix, iy, time);
      }
    }
    if (overlay) overlay(g, { x: ix, y: iy });
    // lighting
    const wt = WEATHER_TINT[this.weather].map((v) => 255 + (v - 255) * this.wetK);
    const [tr, tg, tb] = tint(tod).map((v, i) => (v * wt[i]) / 255);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = `rgb(${tr | 0},${tg | 0},${tb | 0})`;
    g.fillRect(0, 0, bw, bh);
    g.globalCompositeOperation = 'source-over';
    if (night > 0.01) this.glowPass(vis, dyn, ix, iy, bw, bh, night, time);
    if (this.weather !== 'clear' && this.wetK > 0) this.drawWeather(g, ix, iy, bw, bh, time);
    // blit with sub-pixel offset for smooth scrolling
    const fx = (vx - ix) * s, fy = (vy - iy) * s;
    const sc = this.sctx;
    sc.imageSmoothingEnabled = false;
    sc.drawImage(this.buf, 0, 0, bw, bh, -fx, -fy, bw * s, bh * s);
    if (labels) labels(sc, (x, y, h = 0) => { const [a, b] = toScreen(this.P, x, y, LAND_H + h); return [(a - vx) * s, (b - vy) * s]; });
  }

  /** Rain streaks, snowflakes or fog haze in buffer pixels, anchored to the world so they pan with it. */
  private drawWeather(g: CanvasRenderingContext2D, ix: number, iy: number, bw: number, bh: number, time: number) {
    const area = bw * bh;
    if (this.weather === 'fog') {
      const grd = g.createLinearGradient(0, 0, 0, bh);
      grd.addColorStop(0, `rgba(226,232,240,${0.34 * this.wetK})`);
      grd.addColorStop(1, `rgba(226,232,240,${0.08 * this.wetK})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, bw, bh);
      return;
    }
    const rain = this.weather === 'rain';
    const n = Math.round((area / (rain ? 700 : 900)) * this.wetK);
    g.fillStyle = rain ? 'rgba(206,220,240,0.55)' : 'rgba(255,255,255,0.9)';
    for (let i = 0; i < n; i++) {
      const hx = hash2(i, 1, 91), hy = hash2(i, 2, 91), hs = hash2(i, 3, 91);
      if (rain) {
        const sp = 260 + hs * 120;
        const y = (((hy * 1000 + time * sp - iy) % bh) + bh) % bh;
        const x = (((hx * 1000 - time * sp * 0.25 - ix) % bw) + bw) % bw;
        g.fillRect(x | 0, y | 0, 1, 3 + ((hs * 3) | 0));
        g.fillRect((x - 1) | 0, (y + 3) | 0, 1, 2);
      } else {
        const sp = 14 + hs * 16;
        const y = (((hy * 1000 + time * sp - iy) % bh) + bh) % bh;
        const x = (((hx * 1000 + Math.sin(time * 1.3 + i) * 6 - ix) % bw) + bw) % bw;
        const sz = hs > 0.75 ? 2 : 1;
        g.fillRect(x | 0, y | 0, sz, sz);
      }
    }
  }

  private visibleStatics(ix: number, iy: number, bw: number, bh: number) {
    const out: Drawable[] = [];
    const a = this.statics, b = this.netStatics;
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      const d = j >= b.length || (i < a.length && a[i].key <= b[j].key) ? a[i++] : b[j++];
      if (d.sx + d.srcW < ix || d.sx > ix + bw || d.sy + d.h < iy || d.sy > iy + bh) continue;
      out.push(d);
    }
    return out;
  }

  private sortOrder = new Int32Array(0);
  private sortPeople(people: Float32Array, n: number) {
    if (this.sortOrder.length < n) this.sortOrder = new Int32Array(n * 2);
    const o: number[] = [];
    const { x, y, w, h } = this.view;
    for (let i = 0; i < n; i++) {
      const px = people[i * 6], py = people[i * 6 + 1];
      if (px < x - 4 || py < y - 8 || px > x + w + 4 || py > y + h + 4) continue;
      o.push(i);
    }
    o.sort((a, b) => people[a * 6 + 2] - people[b * 6 + 2]);
    return o;
  }

  /** people buffer layout: [px, py, key, colorIdx, phase, flags] */
  private drawPerson(g: CanvasRenderingContext2D, p: Float32Array, i: number, ix: number, iy: number, time: number) {
    const x = Math.round(p[i * 6]) - ix, y = Math.round(p[i * 6 + 1]) - iy;
    const c = PERSON_COLORS[p[i * 6 + 3] | 0];
    if (p[i * 6 + 5] === 2) { this.drawRider(g, x, y, c, p[i * 6 + 4], time); return; }
    const bob = (Math.floor(time * 8 + p[i * 6 + 4]) & 1) && p[i * 6 + 5] === 1 ? 1 : 0;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(x - 1, y, 3, 1);
    g.fillStyle = c;
    g.fillRect(x, y - 3 - bob, 1, 2);
    g.fillRect(x - 1 + (bob ? 1 : 0), y - 1, 1, 1);
    g.fillRect(x + 1 - (bob ? 1 : 0), y - 1, 1, 1);
    g.fillStyle = '#f0c8a0';
    g.fillRect(x, y - 4 - bob, 1, 1);
    if ((this.weather === 'rain' || this.weather === 'snow') && this.wetK > 0.5) {
      g.fillStyle = UMBRELLA_COLORS[(p[i * 6 + 4] | 0) % UMBRELLA_COLORS.length];
      g.fillRect(x - 2, y - 6 - bob, 5, 1);
      g.fillRect(x - 1, y - 7 - bob, 3, 1);
      g.fillStyle = '#2a2a32';
      g.fillRect(x + 1, y - 5 - bob, 1, 1);
    }
  }

  /** A rider on a bike: two dark wheels, a frame and the rider sitting up, legs pedalling. */
  private drawRider(g: CanvasRenderingContext2D, x: number, y: number, c: string, phase: number, time: number) {
    const k = Math.floor(time * 10 + phase) & 1;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(x - 2, y, 5, 1);
    g.fillStyle = '#26262c';
    g.fillRect(x - 2, y - 1, 1, 1); g.fillRect(x + 2, y - 1, 1, 1);
    g.fillStyle = '#4a9a64';
    g.fillRect(x - 1, y - 2, 3, 1);
    g.fillStyle = c;
    g.fillRect(x, y - 4, 1, 2);
    g.fillRect(x - 1 + k * 2, y - 1, 1, 1);
    g.fillStyle = '#f0c8a0';
    g.fillRect(x, y - 5, 1, 1);
  }

  private drawSparkles(g: CanvasRenderingContext2D, ix: number, iy: number, bw: number, bh: number, time: number) {
    const sp = this.sparkles;
    g.fillStyle = 'rgba(235,248,255,0.9)';
    const t = time * 1.3;
    for (let i = 0; i < sp.length; i += 3) {
      const px = sp[i] - ix, py = sp[i + 1] - iy;
      if (px < 0 || py < 0 || px >= bw || py >= bh) continue;
      const ph = (t + sp[i + 2] * 0.0061) % 1;
      if (ph < 0.12) g.fillRect(px - (ph < 0.06 ? 0 : 1), py, ph < 0.06 ? 1 : 3, 1);
      else if (ph > 0.5 && ph < 0.56) { g.fillStyle = 'rgba(120,180,220,0.6)'; g.fillRect(px - 2, py, 4, 1); g.fillStyle = 'rgba(235,248,255,0.9)'; }
    }
  }

  private glowPass(vis: Drawable[], dyn: DynSprite[], ix: number, iy: number, bw: number, bh: number, night: number, time: number) {
    const g = this.gctx;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, bw, bh);
    // street lamp pools on the ground
    g.globalCompositeOperation = 'lighter';
    for (const l of this.lampSpots) {
      const [sx, sy] = toScreen(this.P, l.x, l.y, LAND_H);
      const x = sx - ix, y = sy - iy;
      if (x < -20 || y < -20 || x > bw + 20 || y > bh + 20) continue;
      g.drawImage(lampPool(), Math.round(x - 12), Math.round(y - 6));
    }
    g.globalCompositeOperation = 'source-over';
    // occluders and emissive windows in depth order
    let di = 0;
    for (const d of vis) {
      while (di < dyn.length && dyn[di].key < d.key) this.dynGlow(g, dyn[di++], ix, iy);
      if (d.glow) g.drawImage(d.glow as CanvasImageSource, d.srcX, 0, d.srcW, d.h, d.sx - ix, d.sy - iy, d.srcW, d.h);
    }
    while (di < dyn.length) this.dynGlow(g, dyn[di++], ix, iy);
    // lamp heads
    g.fillStyle = '#ffe4a0';
    for (const l of this.lampSpots) {
      const [sx, sy] = toScreen(this.P, l.x, l.y, LAND_H);
      g.fillRect(Math.round(sx - ix), Math.round(sy - iy - 11), 1, 1);
    }
    const b = this.bctx;
    b.globalCompositeOperation = 'lighter';
    b.globalAlpha = night;
    b.drawImage(this.glowBuf, 0, 0);
    // soft bloom
    b.globalAlpha = night * 0.55;
    b.filter = 'blur(3px)';
    b.drawImage(this.glowBuf, 0, 0);
    b.filter = 'none';
    b.globalAlpha = 1;
    b.globalCompositeOperation = 'source-over';
    void time;
  }

  private dynGlow(g: CanvasRenderingContext2D, d: DynSprite, ix: number, iy: number) {
    if (!d.spr.glow) return;
    g.drawImage(d.spr.glow as CanvasImageSource, Math.round(d.x + d.spr.ox) - ix, Math.round(d.y + d.spr.oy) - iy);
  }
}

const UMBRELLA_COLORS = ['#2f2f3a', '#c84a4a', '#3a5ba8', '#e8c040', '#3f8f5a', '#e07a9a'];
export const PERSON_COLORS = ['#3a5ba8', '#c84a4a', '#3f8f5a', '#d8a030', '#8c6a4a', '#2f2f3a', '#e07a3a', '#3aa0a8', '#8a4fd1'];

let _pool: Img | null = null;
function lampPool(): Img {
  if (_pool) return _pool;
  const c = makeCanvas(25, 13);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grd = g.createRadialGradient(12.5, 6.5, 0, 12.5, 6.5, 12);
  grd.addColorStop(0, 'rgba(255,200,120,0.55)');
  grd.addColorStop(1, 'rgba(255,200,120,0)');
  g.save();
  g.scale(1, 0.5);
  g.fillStyle = grd;
  g.translate(0, 6.5);
  g.fillRect(0, 0, 25, 26);
  g.restore();
  _pool = c;
  return c;
}

export function buildingHeight(b: { kind: string; seed: number }) {
  switch (b.kind) {
    case 'house': return 0.9;
    case 'terrace': return 1.0;
    case 'shop': return 0.9;
    case 'apartment': return 1.6;
    case 'office': return 2.8;
    case 'tower': return 4.5;
    default: return 1;
  }
}

/** Multiply tint by time of day (minutes after 17:00). */
const WEATHER_TINT: Record<Weather, number[]> = { clear: [255, 255, 255], rain: [196, 206, 226], snow: [236, 240, 252], fog: [226, 230, 238] };

export function tint(tod: number): [number, number, number] {
  const keys: [number, number[]][] = [
    [-60, [255, 248, 236]],
    [0, [255, 240, 220]],
    [40, [255, 214, 182]],
    [65, [226, 170, 170]],
    [85, [150, 138, 186]],
    [110, [104, 108, 160]],
  ];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, c0] = keys[i], [t1, c1] = keys[i + 1];
    if (tod <= t1) {
      const t = clamp((tod - t0) / (t1 - t0), 0, 1);
      return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
    }
  }
  return keys[keys.length - 1][1] as [number, number, number];
}

export function nightness(tod: number) {
  return clamp((tod - 45) / 45, 0, 1);
}
