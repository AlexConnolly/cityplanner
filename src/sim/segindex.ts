import { NetEdge, LineKind } from './types';

// ---- half widths (tiles) -----------------------------------------------------

// ---- segment spatial index ----------------------------------------------------
export interface SegRef { e: NetEdge; i: number; }
export class SegIndex {
  cells = new Map<number, SegRef[]>();
  constructor(edges: NetEdge[], filter: (e: NetEdge, i: number) => boolean, pad = 0.7) {
    for (const e of edges) {
      for (let i = 0; i < e.pts.length - 1; i++) {
        if (!filter(e, i)) continue;
        const a = e.pts[i], b = e.pts[i + 1];
        const x0 = Math.floor(Math.min(a.x, b.x) - pad), x1 = Math.floor(Math.max(a.x, b.x) + pad);
        const y0 = Math.floor(Math.min(a.y, b.y) - pad), y1 = Math.floor(Math.max(a.y, b.y) + pad);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const k = (y + 512) * 2048 + (x + 512);
          let l = this.cells.get(k);
          if (!l) this.cells.set(k, (l = []));
          l.push({ e, i });
        }
      }
    }
  }
  at(x: number, y: number) {
    return this.cells.get((Math.floor(y) + 512) * 2048 + (Math.floor(x) + 512));
  }
}

export interface Near { e: NetEdge; d: number; s: number; h: number; }

/** Nearest point on each edge kind for a world position. */
export function nearest(idx: SegIndex, x: number, y: number, out: Map<LineKind, Near>) {
  out.clear();
  const l = idx.at(x, y);
  if (!l) return out;
  for (const { e, i } of l) {
    const a = e.pts[i], b = e.pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = dx * dx + dy * dy || 1e-9;
    let t = ((x - a.x) * dx + (y - a.y) * dy) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + dx * t - x, py = a.y + dy * t - y;
    const dist = Math.sqrt(px * px + py * py);
    const cur = out.get(e.kind);
    if (!cur || dist < Math.abs(cur.d)) {
      const L = Math.sqrt(L2);
      // signed lateral offset (left of travel direction positive)
      const side = (dx * (y - a.y) - dy * (x - a.x)) >= 0 ? 1 : -1;
      out.set(e.kind, { e, d: dist * side, s: e.cum[i] + t * L, h: a.h + (b.h - a.h) * t });
    }
  }
  return out;
}

