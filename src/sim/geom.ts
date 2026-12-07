import { Pt, Pt3 } from './types';

export const SAMPLE = 0.25;

export function dist(a: Pt, b: Pt) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Ramer–Douglas–Peucker simplification. */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop()!;
    const a = pts[i0], b = pts[i1];
    let md = 0, mi = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = segDist(pts[i], a, b);
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps && mi > 0) { keep[mi] = 1; stack.push([i0, mi], [mi, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
}

/** Centripetal-ish Catmull-Rom through control points, resampled at even spacing. */
export function splineResample(ctrl: Pt[], spacing = SAMPLE): Pt[] {
  if (ctrl.length < 2) return ctrl.slice();
  const dense: Pt[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(n - 1, i + 2)];
    const segLen = dist(p1, p2);
    const steps = Math.max(2, Math.ceil(segLen / 0.05));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      dense.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  dense.push(ctrl[n - 1]);
  return resample(dense, spacing);
}

export function resample(pts: Pt[], spacing = SAMPLE): Pt[] {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  if (total < 1e-6) return [pts[0], pts[pts.length - 1]];
  const n = Math.max(1, Math.round(total / spacing));
  const step = total / n;
  const out: Pt[] = [{ ...pts[0] }];
  let acc = 0, i = 1, target = step;
  let prev = pts[0];
  while (i < pts.length && out.length < n) {
    const cur = pts[i];
    const d = dist(prev, cur);
    if (acc + d >= target) {
      const t = (target - acc) / d;
      const p = { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t };
      out.push(p);
      acc = target;
      prev = p;
      target += step;
    } else {
      acc += d;
      prev = cur;
      i++;
    }
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}

export function cumulative(pts: Pt[]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return cum;
}

/** Position, height and heading at arc length s along a sampled polyline. */
export function sampleAt(pts: Pt3[], cum: number[], s: number): { x: number; y: number; h: number; ang: number } {
  const n = pts.length;
  if (s <= 0) return { ...pts[0], ang: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) };
  if (s >= cum[n - 1]) return { ...pts[n - 1], ang: Math.atan2(pts[n - 1].y - pts[n - 2].y, pts[n - 1].x - pts[n - 2].x) };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= s) lo = m; else hi = m;
  }
  const a = pts[lo], b = pts[hi];
  const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** Segment intersection: returns params (t on ab, u on cd) or null. */
export function segX(a: Pt, b: Pt, c: Pt, d: Pt): [number, number] | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c.x - a.x, qy = c.y - a.y;
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [t, u];
}
