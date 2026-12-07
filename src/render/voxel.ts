// Voxel models baked into isometric pixel sprites by per-pixel ray casting.
// Projection (voxel units, 16 voxels per tile): px = X - Y, py = (X + Y) / 2 - Z.

export type RGB = [number, number, number];

export interface Palette {
  colors: RGB[];
  glow: (RGB | null)[];
}

export class VoxelModel {
  readonly data: Uint8Array;
  constructor(public nx: number, public ny: number, public nz: number) {
    this.data = new Uint8Array(nx * ny * nz);
  }
  idx(x: number, y: number, z: number) {
    return x + this.nx * (y + this.ny * z);
  }
  get(x: number, y: number, z: number) {
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return 0;
    return this.data[x + this.nx * (y + this.ny * z)];
  }
  set(x: number, y: number, z: number, c: number) {
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return;
    this.data[x + this.nx * (y + this.ny * z)] = c;
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | ((x: number, y: number, z: number) => number)) {
    for (let z = Math.max(0, z0); z < Math.min(this.nz, z1); z++)
      for (let y = Math.max(0, y0); y < Math.min(this.ny, y1); y++)
        for (let x = Math.max(0, x0); x < Math.min(this.nx, x1); x++) {
          const v = typeof c === 'number' ? c : c(x, y, z);
          if (v >= 0) this.data[x + this.nx * (y + this.ny * z)] = v;
        }
  }
  ellipsoid(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: number | ((x: number, y: number, z: number) => number)) {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, dz = (z + 0.5 - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) {
            const v = typeof c === 'number' ? c : c(x, y, z);
            if (v >= 0) this.set(x, y, z, v);
          }
        }
  }
  cylinder(cx: number, cy: number, z0: number, z1: number, r: number, c: number) {
    for (let z = z0; z < z1; z++)
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r * r) this.set(x, y, z, c);
        }
  }
}

export interface Sprite {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  glow: HTMLCanvasElement | OffscreenCanvas | null;
  // pixel offset from the model's ground anchor to the sprite's top-left
  ox: number;
  oy: number;
  w: number;
  h: number;
}

// Light: low evening sun from the upper-left of the screen.
const LIGHT = norm([-0.35, 0.45, 0.82]);
function norm(v: number[]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

function hash3(x: number, y: number, z: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Ray-cast a voxel model into a sprite.
 * anchor: voxel-space point that maps to the sprite anchor (usually footprint centre at z=0).
 * angle: rotation about Z (radians), used for vehicles.
 */
export function bake(model: VoxelModel, pal: Palette, anchor: [number, number], angle = 0, opts: { noise?: number; outline?: boolean } = {}): Sprite {
  const { nx, ny, nz } = model;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const [ax, ay] = anchor;
  // world = R * (model - anchor)
  const toWorld = (x: number, y: number) => [cos * (x - ax) - sin * (y - ay), sin * (x - ax) + cos * (y - ay)];
  let minPx = Infinity, maxPx = -Infinity, minPy = Infinity, maxPy = -Infinity;
  for (const cx of [0, nx]) for (const cy of [0, ny]) for (const cz of [0, nz]) {
    const [wx, wy] = toWorld(cx, cy);
    const px = wx - wy, py = (wx + wy) / 2 - cz;
    minPx = Math.min(minPx, px); maxPx = Math.max(maxPx, px);
    minPy = Math.min(minPy, py); maxPy = Math.max(maxPy, py);
  }
  const ox = Math.floor(minPx), oy = Math.floor(minPy);
  const w = Math.ceil(maxPx) - ox + 1, h = Math.ceil(maxPy) - oy + 1;
  const img = new ImageData(w, h);
  let glowImg: ImageData | null = null;
  const noise = opts.noise ?? 0.06;
  // world-space ray direction toward viewer is (1,1,1); we march away from viewer: (-1,-1,-1)
  // model-space direction = R^-1 * d
  const dwx = -1, dwy = -1, dwz = -1;
  const dmx = cos * dwx + sin * dwy, dmy = -sin * dwx + cos * dwy, dmz = dwz;
  const stepX = dmx > 0 ? 1 : -1, stepY = dmy > 0 ? 1 : -1, stepZ = dmz > 0 ? 1 : -1;
  const tdx = Math.abs(1 / dmx), tdy = Math.abs(1 / dmy), tdz = Math.abs(1 / dmz);
  const maxT = nx + ny + nz + 8;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const px = ox + i + 0.5, py = oy + j + 0.5;
      // world point on the ray with Z = zTop (start above the model, on the viewer side)
      const zStart = nz + 0.001;
      const wx = py + px / 2 + zStart, wy = py - px / 2 + zStart;
      // to model space
      let mx = cos * wx + sin * wy + ax, my = -sin * wx + cos * wy + ay, mz = zStart;
      // advance to the model bounding box (slab test)
      let t0 = 0, t1 = maxT;
      const o = [mx, my, mz], d = [dmx, dmy, dmz], hi = [nx, ny, nz];
      let ok = true;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < 0 || o[k] > hi[k]) ok = false; continue; }
        let ta = (0 - o[k]) / d[k], tb = (hi[k] - o[k]) / d[k];
        if (ta > tb) { const tt = ta; ta = tb; tb = tt; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (!ok || t0 > t1) continue;
      const te = t0 + 1e-4;
      mx += dmx * te; my += dmy * te; mz += dmz * te;
      let vx = Math.floor(mx), vy = Math.floor(my), vz = Math.floor(mz);
      let tMaxX = dmx > 0 ? (vx + 1 - mx) / dmx : (mx - vx) / -dmx;
      let tMaxY = dmy > 0 ? (vy + 1 - my) / dmy : (my - vy) / -dmy;
      let tMaxZ = (mz - vz) / -dmz;
      let face = 2; // 0: x-face, 1: y-face, 2: z-face (entry face of the current voxel)
      // entry face for the first voxel: the slab we entered through
      {
        const ex = Math.abs(o[0] + d[0] * t0 - (dmx > 0 ? 0 : nx));
        const ey = Math.abs(o[1] + d[1] * t0 - (dmy > 0 ? 0 : ny));
        const ez = Math.abs(o[2] + d[2] * t0 - nz);
        face = ex < ey && ex < ez ? 0 : ey < ez ? 1 : 2;
      }
      let hit = 0;
      for (let n = 0; n < 512; n++) {
        if (vx < 0 || vy < 0 || vz < 0 || vx >= nx || vy >= ny || vz >= nz) break;
        hit = model.data[vx + nx * (vy + ny * vz)];
        if (hit) break;
        if (tMaxX < tMaxY && tMaxX < tMaxZ) { vx += stepX; tMaxX += tdx; face = 0; }
        else if (tMaxY < tMaxZ) { vy += stepY; tMaxY += tdy; face = 1; }
        else { vz += stepZ; tMaxZ += tdz; face = 2; }
      }
      if (!hit) continue;
      // model-space normal of the entry face, pointing back toward the viewer
      let nmx = 0, nmy = 0, nmz = 0;
      if (face === 0) nmx = -stepX; else if (face === 1) nmy = -stepY; else nmz = 1;
      const nwx = cos * nmx - sin * nmy, nwy = sin * nmx + cos * nmy;
      const dot = nwx * LIGHT[0] + nwy * LIGHT[1] + nmz * LIGHT[2];
      // quantised shading keeps the palette crisp
      const shade = face === 2 ? 1.0 : dot > 0.3 ? 0.86 : dot > -0.1 ? 0.76 : 0.6;
      // ambient occlusion: darken voxel faces in concave corners
      let ao = 1;
      if (face === 2) {
        const up = vz + 1;
        let occ = 0;
        if (model.get(vx + 1, vy, up)) occ++;
        if (model.get(vx - 1, vy, up)) occ++;
        if (model.get(vx, vy + 1, up)) occ++;
        if (model.get(vx, vy - 1, up)) occ++;
        ao = 1 - occ * 0.07;
      }
      const col = pal.colors[hit];
      const nz2 = 1 + (hash3(vx, vy, vz) - 0.5) * 2 * noise;
      const f = shade * ao * nz2;
      const p = (j * w + i) * 4;
      img.data[p] = Math.min(255, col[0] * f);
      img.data[p + 1] = Math.min(255, col[1] * f);
      img.data[p + 2] = Math.min(255, col[2] * f);
      img.data[p + 3] = 255;
      const g = pal.glow[hit];
      if (g && face !== 2) {
        if (!glowImg) glowImg = new ImageData(w, h);
        glowImg.data[p] = g[0];
        glowImg.data[p + 1] = g[1];
        glowImg.data[p + 2] = g[2];
        glowImg.data[p + 3] = 255;
      }
    }
  }
  if (opts.outline) outline(img);
  const canvas = makeCanvas(w, h);
  (canvas.getContext('2d') as CanvasRenderingContext2D).putImageData(img, 0, 0);
  let glow: Sprite['glow'] = null;
  if (glowImg) {
    // opaque non-emissive pixels become black occluders so the glow pass respects depth
    for (let p = 0; p < w * h * 4; p += 4) {
      if (img.data[p + 3] && !glowImg.data[p + 3]) glowImg.data[p + 3] = 255;
    }
    glow = makeCanvas(w, h);
    (glow.getContext('2d') as CanvasRenderingContext2D).putImageData(glowImg, 0, 0);
  }
  return { canvas, glow, ox, oy, w, h };
}

/** Darkens the outermost silhouette pixels: reads well at small sizes. */
function outline(img: ImageData) {
  const { width: w, height: h, data } = img;
  const edge: number[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const p = (j * w + i) * 4;
      if (!data[p + 3]) continue;
      const empty = (a: number, b: number) => a < 0 || b < 0 || a >= w || b >= h || !data[(b * w + a) * 4 + 3];
      if (empty(i - 1, j) || empty(i + 1, j) || empty(i, j - 1) || empty(i, j + 1)) edge.push(p);
    }
  for (const p of edge) {
    data[p] *= 0.6; data[p + 1] *= 0.6; data[p + 2] *= 0.65;
  }
}

export { hash3 };
