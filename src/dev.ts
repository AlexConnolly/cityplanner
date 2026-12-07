import { Renderer, DynSprite } from './render/renderer';
import { World } from './sim/world';
import { parseMap } from './sim/mapparse';
import { splineResample, sampleAt } from './sim/geom';
import { toScreen, LAND_H } from './render/iso';
import { vehicleSprites, dirIndex } from './render/sprites';
import { Pt3, LineKind } from './sim/types';

const rows = [
  '................~~~~~.......^^^^^^......',
  '.....ffff.......~~~~~......^^^^^^^^.....',
  '....ffffff.......~~~~~....^^^^^^^^^^....',
  '...fffffff.......~~~~~.....^^^^^^^^.....',
  '....fffff.........~~~~~.....^^^^^^......',
  '.........,,,,,....~~~~~......^^^........',
  '........,,,,,,,...~~~~~.................',
  '........,,,,,,,....~~~~~.....pppp.......',
  '...................~~~~~....pppppp......',
  '....................~~~~~....pppp.......',
  '....................~~~~~...............',
  '.....................~~~~~..............',
  '.....................~~~~~~.............',
  '......................~~~~~~~...........',
  '.......................~~~~~~~~~........',
  '.........................~~~~~~~~~~.....',
  '...........................~~~~~~~~~~~..',
  '..............................~~~~~~~~~~',
  '................................~~~~~~~~',
  '..................................~~~~~~',
];
const m = parseMap(rows);
const w = new World(m.W, m.H, m.tiles, 42);
const bspec: [string, number, number, number, number][] = [
  ['office', 2, 9, 2, 2], ['tower', 5, 9, 2, 2], ['office', 2, 12, 2, 2], ['tower', 5, 12, 2, 2], ['apartment', 8, 12, 2, 1],
  ['house', 30, 13, 1, 1], ['house', 32, 13, 1, 1], ['house', 34, 12, 1, 1], ['house', 30, 15, 1, 1], ['terrace', 32, 15, 2, 1], ['house', 36, 11, 1, 1],
  ['house', 26, 2, 1, 1], ['house', 24, 4, 1, 1], ['shop', 9, 9, 1, 1], ['apartment', 11, 12, 2, 2],
];
bspec.forEach(([k, x, y, ww, d], i) => w.addBuilding({ kind: k as any, x, y, w: ww, d, seed: i + 3, workers: 0, residents: 0, door: { x: x + ww / 2, y: y + d } }));
w.generateDecor();
const net = w.net;
function line(kind: LineKind, ctrl: [number, number][], hFn: (t: number) => number = () => 0) {
  const pts = splineResample(ctrl.map(([x, y]) => ({ x, y })));
  const p3: Pt3[] = pts.map((p, i) => ({ ...p, h: hFn(i / (pts.length - 1)) }));
  const a = net.findNode(p3[0].x, p3[0].y, p3[0].h, 0.3) ?? net.addNode(p3[0].x, p3[0].y, p3[0].h);
  const L = p3[p3.length - 1];
  const b = net.findNode(L.x, L.y, L.h, 0.3) ?? net.addNode(L.x, L.y, L.h);
  return net.addEdge(kind, p3, a.id, b.id);
}
const ramp = (t: number) => { const r = 0.25; const s = t < r ? t / r : t > 1 - r ? (1 - t) / r : 1; return 0.8 * s * s * (3 - 2 * s); };
line('road', [[1, 11], [8, 11]]);
line('road', [[8, 11], [14, 11]]);
line('road', [[8, 8], [8, 11]]);
line('road', [[8, 11], [8, 15]]);
line('road', [[14, 11], [18, 12], [26, 13], [29, 14]], (t) => (t > 0.25 && t < 0.62 ? 0.25 : 0));
line('road', [[29, 14], [36, 14]]);
line('road', [[29, 14], [29, 10], [31, 8]]);
line('highway', [[2, 17], [12, 16], [20, 8], [34, 3]], ramp);
line('rail', [[0, 6], [10, 5], [20, 3], [26, 7]], (t) => (t > 0.3 && t < 0.75 ? 0.8 : t > 0.2 && t <= 0.3 ? 0.8 * (t - 0.2) / 0.1 : t >= 0.75 && t < 0.85 ? 0.8 * (0.85 - t) / 0.1 : 0));
line('path', [[10, 14], [14, 16], [18, 17]]);
const r = new Renderer(document.getElementById('c') as HTMLCanvasElement);
const q = new URLSearchParams(location.search);
r.resize(innerWidth, innerHeight, devicePixelRatio);
r.setWorld(w);
r.cam = { x: 18, y: 9, zoom: Number(q.get('zoom') ?? 2) };
const tod = Number(q.get('tod') ?? 10);
const vs = vehicleSprites();
const edges = [...net.edges.values()];
const people = new Float32Array(6 * 200);
let t0 = performance.now(), frames = 0, fps = 0;
function loop() {
  const time = performance.now() / 1000;
  const dyn: DynSprite[] = [];
  let k = 0;
  for (const e of edges) {
    if (e.kind === 'path') continue;
    const n = e.kind === 'rail' ? 1 : Math.ceil(e.len / 1.2);
    for (let i = 0; i < n; i++) {
      const s = ((time * (e.kind === 'highway' ? 1.6 : 0.9) + i * 1.2) % e.len);
      const p = sampleAt(e.pts, e.cum, s);
      const lane = e.kind === 'highway' ? 0.36 : 0.13;
      const fwd = i % 2 === 0;
      const ang = fwd ? p.ang : p.ang + Math.PI;
      const x = p.x + Math.sin(p.ang) * lane * (fwd ? 1 : -1), y = p.y - Math.cos(p.ang) * lane * (fwd ? 1 : -1);
      const [sx, sy] = toScreen(r.P, x, y, LAND_H + p.h);
      const set = e.kind === 'rail' ? vs.train : (i % 7 === 3 ? vs.bus : vs.cars[(k++) % vs.cars.length]);
      dyn.push({ key: x + y + (p.h > 0.3 ? 0.5 : 0), spr: set.dirs[dirIndex(ang)], x: sx, y: sy });
    }
  }
  let pc = 0;
  for (let i = 0; i < 120; i++) {
    const x = 3 + (i % 12) * 0.9 + Math.sin(time * 0.3 + i) * 0.5, y = 14 + Math.floor(i / 12) * 0.25 + ((time * 0.2 + i * 0.37) % 2);
    const [sx, sy] = toScreen(r.P, x, y, LAND_H);
    people.set([sx, sy, x + y, i % 8, i, 1], pc++ * 6);
  }
  r.frame(tod, time, dyn, people, pc);
  frames++;
  if (performance.now() - t0 > 1000) { fps = frames; frames = 0; t0 = performance.now(); (window as any).fps = fps; }
  requestAnimationFrame(loop);
}
loop();
