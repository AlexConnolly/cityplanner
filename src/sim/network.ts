import { LineKind, NetEdge, NetNode, Pt3 } from './types';
import { cumulative } from './geom';

export class Network {
  nodes = new Map<number, NetNode>();
  edges = new Map<number, NetEdge>();
  adj = new Map<number, Set<number>>(); // node -> edge ids
  nextId = 1;
  version = 0;

  clone(): Network {
    const n = new Network();
    for (const [k, v] of this.nodes) n.nodes.set(k, { ...v });
    for (const [k, v] of this.edges) n.edges.set(k, { ...v, pts: v.pts.map((p) => ({ ...p })), cum: v.cum.slice(), tunnel: v.tunnel?.slice(), locked: v.locked });
    for (const [k, v] of this.adj) n.adj.set(k, new Set(v));
    n.nextId = this.nextId;
    n.version = this.version;
    return n;
  }

  addNode(x: number, y: number, h: number): NetNode {
    const n = { id: this.nextId++, x, y, h };
    this.nodes.set(n.id, n);
    this.adj.set(n.id, new Set());
    return n;
  }

  /** Re-insert a node removed when its last edge went away. */
  ensureNode(n: NetNode) {
    if (!this.nodes.has(n.id)) {
      this.nodes.set(n.id, { ...n });
      this.adj.set(n.id, new Set());
    }
  }

  findNode(x: number, y: number, h: number, r: number, filter?: (n: NetNode) => boolean): NetNode | null {
    let best: NetNode | null = null, bd = r;
    for (const n of this.nodes.values()) {
      if (Math.abs(n.h - h) > 0.3) continue;
      if (filter && !filter(n)) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  addEdge(kind: LineKind, pts: Pt3[], a: number, b: number, tunnel?: boolean[]): NetEdge {
    const cum = cumulative(pts);
    const e: NetEdge = { id: this.nextId++, kind, a, b, pts, cum, len: cum[cum.length - 1], tunnel };
    this.edges.set(e.id, e);
    this.adj.get(a)!.add(e.id);
    this.adj.get(b)!.add(e.id);
    this.version++;
    return e;
  }

  removeEdge(id: number) {
    const e = this.edges.get(id);
    if (!e) return;
    this.edges.delete(id);
    for (const nid of [e.a, e.b]) {
      const s = this.adj.get(nid);
      s?.delete(id);
      if (s && s.size === 0) { this.adj.delete(nid); this.nodes.delete(nid); }
    }
    this.version++;
  }

  degree(nid: number, kinds?: LineKind[]) {
    const s = this.adj.get(nid);
    if (!s) return 0;
    if (!kinds) return s.size;
    let c = 0;
    for (const id of s) if (kinds.includes(this.edges.get(id)!.kind)) c++;
    return c;
  }

  other(e: NetEdge, nid: number) {
    return e.a === nid ? e.b : e.a;
  }

  /** Split an edge at arc length s; returns the new node. */
  splitEdge(id: number, s: number): NetNode {
    const e = this.edges.get(id)!;
    const { pts, cum } = e;
    let i = 0;
    while (i < pts.length - 2 && cum[i + 1] < s) i++;
    const a = pts[i], b = pts[i + 1];
    const t = Math.max(0, Math.min(1, (s - cum[i]) / (cum[i + 1] - cum[i] || 1)));
    const p: Pt3 = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t };
    const n = this.addNode(p.x, p.y, p.h);
    const left = pts.slice(0, i + 1);
    const right = pts.slice(i + 1);
    if (t < 1e-6) left.pop();
    if (t > 1 - 1e-6) right.shift();
    left.push({ ...p });
    right.unshift({ ...p });
    const tl = e.tunnel ? e.tunnel.slice(0, left.length) : undefined;
    const tr = e.tunnel ? e.tunnel.slice(e.tunnel.length - right.length) : undefined;
    this.removeEdgeKeepNodes(id);
    if (left.length >= 2) this.addEdge(e.kind, left, e.a, n.id, tl).locked = e.locked;
    if (right.length >= 2) this.addEdge(e.kind, right, n.id, e.b, tr).locked = e.locked;
    return n;
  }

  private removeEdgeKeepNodes(id: number) {
    const e = this.edges.get(id)!;
    this.edges.delete(id);
    this.adj.get(e.a)?.delete(id);
    this.adj.get(e.b)?.delete(id);
    this.version++;
  }
}
