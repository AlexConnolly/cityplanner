import { vehicleSprites } from '../render/sprites';
import { propSprite, treeSprite } from '../render/sprites';
import { lineColor, Near } from '../render/ground';
import { LineKind, NetEdge } from '../sim/types';
import { Sprite } from '../render/voxel';

// Hand-drawn pixel icons. '.' is transparent.
export const PIX: Record<string, string[]> = {
  star: [
    '....##....',
    '....##....',
    '...####...',
    '##########',
    '.########.',
    '..######..',
    '..######..',
    '.###..###.',
    '.##....##.',
  ],
  lock: [
    '..####..',
    '.#....#.',
    '.#....#.',
    '########',
    '###..###',
    '###..###',
    '########',
    '########',
  ],
  play: ['#.....', '###...', '#####.', '######', '#####.', '###...', '#.....'],
  pause: ['##.##', '##.##', '##.##', '##.##', '##.##', '##.##', '##.##'],
  ff: ['#...#...', '##..##..', '###.###.', '########', '###.###.', '##..##..', '#...#...'],
  fff: ['#..#..#..', '##.##.##.', '#########', '##.##.##.', '#..#..#..'],
  stop: ['######', '######', '######', '######', '######', '######'],
  undo: ['..#.....', '.##.....', '#######.', '.##....#', '..#....#', '.......#', '..#####.'],
  bin: ['..####..', '########', '.######.', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.######.'],
  redo: ['.....#..', '.....##.', '.#######', '#....##.', '#....#..', '#.......', '.#####..'],
  person: ['.##.', '.##.', '####', '####', '.##.', '.#.#', '.#.#'],
  clock: ['..####..', '.#....#.', '#...#..#', '#...#..#', '#...###.', '#......#', '.#....#.', '..####..'],
  coin: ['..####..', '.######.', '###..###', '##.####.', '###..###', '.####.##', '.######.', '..####..'],
  leaf: ['.....###', '...#####', '..######', '.######.', '.#####..', '.####...', '#.......'],
  check: ['......##', '.....##.', '#...##..', '##.##...', '.###....', '..#.....'],
  cross: ['##...##', '.##.##.', '..###..', '.##.##.', '##...##'],
  gear: ['...##...', '.#.##.#.', '.######.', '###..###', '###..###', '.######.', '.#.##.#.', '...##...'],
  pencil: ['.....##', '....###', '...###.', '..###..', '.###...', '##.....', '###....'],
  plus: ['..##..', '..##..', '######', '######', '..##..', '..##..'],
  minus: ['......', '......', '######', '######', '......', '......'],
  car: ['..####..', '.#....#.', '########', '########', '.##..##.'],
  warn: ['...##...', '...##...', '..####..', '..#..#..', '.##..##.', '.######.', '###..###', '########'],
  back: ['...#....', '..##....', '.#######', '########', '.#######', '..##....', '...#....'],
  info: ['.####.', '##..##', '######', '##..##', '##..##', '.####.'],
  fire: ['...#....', '..##....', '..###.#.', '.######.', '.###.##.', '###..###', '.##..##.', '..####..'],
  bike: ['....##..', '.....#..', '.##.###.', '#..##..#', '#..#...#', '.##...##'],
  sun: ['...#....', '.#...#..', '..###...', '#.###.#.', '..###...', '.#...#..', '...#....'],
  cloud: ['........', '..###...', '.#####..', '.######.', '########', '########', '.######.'],
  rain: ['..###...', '.#####..', '########', '.######.', '........', '.#..#..#', '#..#..#.'],
  snow: ['..###...', '.#####..', '########', '.######.', '........', '#..#..#.', '..#..#..'],
  house: ['...##...', '..####..', '.######.', '########', '.##..##.', '.##..##.', '.##..##.'],
  grid: ['###.###', '###.###', '###.###', '.......', '###.###', '###.###', '###.###'],
  flag: ['#######', '#####..', '####...', '#####..', '#######', '#......', '#......'],
  speaker: ['...#..#.', '..##...#', '####.#.#', '####.#.#', '####.#.#', '..##...#', '...#..#.'],
};

const cache = new Map<string, string>();

export function pixIcon(name: keyof typeof PIX | string, color = '#24324a', scale = 3): string {
  const k = `${name}:${color}:${scale}`;
  const c0 = cache.get(k);
  if (c0) return c0;
  const rows = PIX[name];
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') g.fillRect(x * scale, y * scale, scale, scale); }));
  const url = c.toDataURL();
  cache.set(k, url);
  return url;
}

export function pixImg(name: string, color?: string, scale?: number, cls = 'pix') {
  return `<img class="${cls}" src="${pixIcon(name, color, scale)}" alt="" draggable="false">`;
}

function spriteURL(s: Sprite, scale: number, pad = 2) {
  const c = document.createElement('canvas');
  c.width = (s.w + pad * 2) * scale;
  c.height = (s.h + pad * 2) * scale;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(s.canvas as CanvasImageSource, pad * scale, pad * scale, s.w * scale, s.h * scale);
  return c.toDataURL();
}

/** Isometric tile with a line piece across it, using the in-game line shader. */
function lineTileURL(kind: LineKind, raised: boolean, scale: number) {
  const W = 34, H = 26;
  const img = new ImageData(W, H);
  const e = { id: -1, kind, a: 0, b: 1, pts: [{ x: -1, y: 0.5, h: 0 }, { x: 2, y: 0.5, h: 0 }], cum: [0, 3], len: 3 } as NetEdge;
  const near = new Map<LineKind, Near>();
  const lift = raised ? 6 : 0;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const sx = px - 17, sy = py - 4 - (raised ? 0 : 3);
    const x = (sx / 16 + sy / 8) / 2, y = (sy / 8 - sx / 16) / 2;
    const o = (py * W + px) * 4;
    const inTile = x >= 0 && y >= 0 && x <= 1 && y <= 1;
    let col: number[] | null = null;
    if (inTile) {
      near.clear();
      near.set(kind, { e, d: y - 0.5, s: x + 1, h: 0 });
      col = lineColor(near, x, y, px, py, { junctionNodes: [], shadowIdx: null }) ?? [112, 168, 78];
      if (raised && !lineColor(near, x, y, px, py, { junctionNodes: [], shadowIdx: null })) col = null;
    }
    if (!col && !raised) {
      // tile side faces
      const [x2, y2] = [((sx) / 16 + (sy - 3) / 8) / 2, ((sy - 3) / 8 - sx / 16) / 2];
      if (x2 >= 0 && y2 >= 0 && x2 <= 1 && y2 <= 1) col = sx < 0 ? [120, 88, 62] : [96, 70, 50];
    }
    if (col) { img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255; }
  }
  const c = document.createElement('canvas');
  c.width = W * scale;
  c.height = (H + 4) * scale;
  const t = document.createElement('canvas');
  t.width = W; t.height = H;
  t.getContext('2d')!.putImageData(img, 0, 0);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (raised) {
    // pillars under the deck
    g.fillStyle = '#9a958e';
    g.fillRect(14 * scale, 15 * scale, 2 * scale, (lift + 4) * scale);
    g.fillRect(20 * scale, 12 * scale, 2 * scale, (lift + 4) * scale);
  }
  g.drawImage(t, 0, 0, W * scale, H * scale);
  return c.toDataURL();
}

export type ToolIcon = 'road' | 'highway' | 'roundabout' | 'rail' | 'ictrack' | 'path' | 'cycle' | 'dock' | 'solar' | 'wind' | 'raised' | 'bus' | 'station' | 'pier' | 'airport' | 'line' | 'erase' | 'train' | 'intercity' | 'ferry' | 'plane' | 'tree';

export function toolIcon(t: ToolIcon, scale = 2): string {
  const k = 'tool:' + t + scale;
  const c0 = cache.get(k);
  if (c0) return c0;
  let url: string;
  const vs = vehicleSprites();
  switch (t) {
    case 'road': case 'highway': case 'rail': case 'path': case 'cycle': url = lineTileURL(t, false, scale); break;
    case 'ictrack': url = lineTileURL('intercity', false, scale); break;
    case 'dock': url = spriteURL(propSprite('dock', Math.PI / 2), scale); break;
    case 'solar': url = spriteURL(propSprite('solar'), scale * 0.45); break;
    case 'roundabout': url = spriteURL(propSprite('roundabout'), scale * 0.5); break;
    case 'wind': url = spriteURL(propSprite('wind0'), scale * 0.55); break;
    case 'raised': url = lineTileURL('road', true, scale); break;
    case 'bus': url = spriteURL(vs.bus.dirs[28], scale); break;
    case 'train': url = spriteURL(vs.train.dirs[28], scale); break;
    case 'intercity': url = spriteURL(vs.intercity.dirs[28], scale); break;
    case 'ferry': url = spriteURL(vs.boat.dirs[28], scale); break;
    case 'plane': url = spriteURL(vs.plane.dirs[28], scale * 0.7); break;
    case 'station': url = spriteURL(propSprite('station'), scale * 0.6); break;
    case 'pier': url = spriteURL(propSprite('pier'), scale * 0.8); break;
    case 'airport': url = spriteURL(propSprite('airport'), scale * 0.45); break;
    case 'tree': url = spriteURL(treeSprite('round', 1), scale); break;
    case 'line': url = lineToolURL(); break;
    case 'erase': url = pixIcon('eraser', '#24324a', scale * 2); break;
    default: url = '';
  }
  cache.set(k, url);
  return url;
}

PIX.bus = ['#########', '#.#.#.#.#', '#.#.#.#.#', '#########', '#########', '.##...##.'];
PIX.train = ['.#######.', '##.#.#.##', '#########', '#########', '.#.#.#.#.', '#.......#'];
PIX.ferry = ['...##....', '..####...', '#########', '.#######.', '..#####..'];
PIX.plane = ['.....#...', '#....##..', '#########', '#....##..', '.....#...'];

/** Two stops joined by a line with a bus on it. */
function lineToolURL() {
  const bus = PIX.bus.flatMap((r, y) => [...r].map((c, x) => (c === '#' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : ''))).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="36" viewBox="0 0 52 36"><path d="M8,26 C18,26 20,10 30,10 L44,10" fill="none" stroke="#f28c38" stroke-width="6" stroke-linecap="round"/><circle cx="8" cy="26" r="6" fill="#fff" stroke="#24324a" stroke-width="3"/><circle cx="44" cy="10" r="6" fill="#fff" stroke="#24324a" stroke-width="3"/><g transform="translate(18.5,12) scale(1.7)" fill="#24324a" shape-rendering="crispEdges">${bus}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
PIX.eraser = ['....###.', '...#####', '..######', '.#####.#', '####...#', '.##...#.', '..####..'];
