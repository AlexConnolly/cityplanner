import { T } from './types';

const CH: Record<string, number> = { '.': T.Grass, '~': T.Water, s: T.Sand, f: T.Forest, '^': T.Mountain, ',': T.Field, '#': T.Plaza, p: T.Park };

export function parseMap(rows: string[]): { W: number; H: number; tiles: Uint8Array } {
  const H = rows.length, W = Math.max(...rows.map((r) => r.length));
  const tiles = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tiles[y * W + x] = CH[rows[y][x] ?? '.'] ?? T.Grass;
  return { W, H, tiles };
}
