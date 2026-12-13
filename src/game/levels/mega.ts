import { LevelDef, BSpec, SolStep } from '../level';
import { MapB, street, avenue } from './mapgen';

const W = 110, H = 60;
const L62 = (() => {
  const m = new MapB(W, H, 62).line([[84, -1], [83, 30], [85, 61]], 3, '~', 0.6);
  m.blob(15, 8, 6, 2.5, 'f').blob(95, 52, 6, 2.5, 'f').blob(30, 52, 5, 2, 'p');
  return m.rows();
})();

const grid: SolStep[] = [];
for (let y = 6; y < H; y += 12) grid.push({ draw: 'road', pts: [[1, y], [W - 0.5, y]] });
for (let x = 10; x < W; x += 20) grid.push({ draw: 'road', pts: [[x, 0.6], [x, H - 0.5]] });

const towers: BSpec[] = [];
for (const x of [34, 37.5, 41, 44.5, 53.5, 57, 60.5, 64]) for (const y of [27.2, 30.8]) towers.push(['tower', x, y, 2, 2, 60]);
const homes: BSpec[] = [];
for (const y of [6, 18, 42, 54]) for (const x0 of [12, 32, 72, 92]) homes.push(...street('apartment', x0, y, 3, 2.8, 20, 2, 1.4));

const L63 = (() => {
  const m = new MapB(112, 40, 63).line([[70, -1], [71, 20], [69, 41]], 3, '~', 0.6);
  m.blob(30, 4, 6, 2.2, 'f').blob(82, 36, 6, 2.2, 'f').blob(50, 36, 5, 2, 'p').blob(52, 4, 4, 1.6, 'p');
  return m.rows();
})();
const subs: BSpec[] = [];
for (const y of [14, 30]) for (const x0 of [4, 92]) subs.push(...street('apartment', x0, y, 6, 2.8, 20, 2, 1.4));

const L64 = (() => {
  const m = new MapB(66, 40, 64).line([[33, -1], [32, 20], [34, 41]], 14, '~', 0.8);
  m.blob(4, 3, 3, 1.6, 'f').blob(62, 37, 3, 1.6, 'f').blob(56, 4, 3, 1.5, 'p');
  return m.rows();
})();
const harbour: BSpec[] = [
  ...[2, 23].flatMap((y0) => avenue('apartment', 19, y0, 5, 3, 18, 1.4, 2)),
  ...[3, 23].flatMap((y0) => avenue('tower', 45, y0, 4, 4, 22, 2, 2)),
];

const L65 = (() => {
  const m = new MapB(80, 60, 65);
  m.blob(14, 10, 6, 3, 'f').blob(66, 50, 6, 3, 'f').blob(14, 50, 5, 2.5, 'p').blob(66, 10, 5, 2.5, 'p');
  return m.rows();
})();
const corners: BSpec[] = [
  ...[4, 66].flatMap((x0) => [26, 34].flatMap((y) => street('apartment', x0, y, 4, 2.8, 17, 2, 1.4))),
  ...[3, 46].flatMap((y0) => [36, 44].flatMap((x) => avenue('apartment', x, y0, 4, 2.8, 17, 1.4, 2))),
  ...[28, 46.5].flatMap((x0) => [26, 34].flatMap((y) => street('tower', x0, y, 2, 3.5, 68, 2, 2))),
];

const ewLine = (n: number): SolStep[] => [
  { draw: 'rail', pts: [[1, 30], [79, 30]], raised: true },
  ...[9, 31, 49, 71].map((x): SolStep => ({ stop: 'station', at: [x, 30] })),
  { line: 'train', stops: [[9, 30], [31, 30], [49, 30], [71, 30]], vehicles: n },
];
const nsLine = (n: number): SolStep[] => [
  { draw: 'rail', pts: [[40, 0.6], [40, 59.4]], raised: true },
  ...[8, 24, 36, 52].map((y): SolStep => ({ stop: 'station', at: [40, y] })),
  { line: 'train', stops: [[40, 8], [40, 24], [40, 36], [40, 52]], vehicles: n },
];
const rb4: SolStep[] = [[36, 26], [44, 26], [36, 34], [44, 34]].map(([x, y]): SolStep => ({ stop: 'roundabout', at: [x, y] }));

export const CHM: LevelDef[] = [
  {
    id: 62, chapter: 9, name: 'Downtown',
    blurb: 'Sixteen towers on one avenue, and every driver tries to leave by the front door.',
    map: L62,
    buildings: [...towers, ...homes],
    prebuilt: grid,
    budget: 170000, star2: 110000, star3: 70000,
    tools: ['road', 'roundabout', 'erase'],
    carShare: 1,
    hints: ['Cars leave a tower by every road it touches.', 'Give both rows of towers a back street.'],
    newThings: ['Mega cities: thousands of commuters'],
    solution: [
      { draw: 'road', pts: [[30, 26.2], [70, 26.2]] },
      { draw: 'road', pts: [[30, 33.8], [70, 33.8]] },
    ],
    traps: [[], [{ draw: 'road', pts: [[10, 26.2], [90, 26.2]] }]],
  },
  {
    id: 63, chapter: 9, name: 'Metro',
    blurb: 'Two big suburbs at either end of one long avenue, and the towers in the middle. The avenue will never carry them all.',
    map: L63,
    buildings: [
      ...[40, 43.5, 47, 53, 56.5, 60].flatMap((x): BSpec[] => [['tower', x, 17.2, 2, 2, 75], ['tower', x, 20.8, 2, 2, 75]]),
      ...subs,
    ],
    prebuilt: [
      { draw: 'road', pts: [[1, 20], [111.5, 20]] },
      { draw: 'road', pts: [[2, 14], [22, 14]] },
      { draw: 'road', pts: [[2, 30], [22, 30]] },
      { draw: 'road', pts: [[90, 14], [110, 14]] },
      { draw: 'road', pts: [[90, 30], [110, 30]] },
      { draw: 'road', pts: [[2, 14], [2, 30]] },
      { draw: 'road', pts: [[22, 14], [22, 30]] },
      { draw: 'road', pts: [[90, 14], [90, 30]] },
      { draw: 'road', pts: [[110, 14], [110, 30]] },
    ],
    budget: 800000, star2: 770000, star3: 745000,
    tools: ['road', 'highway', 'rail', 'station', 'bus', 'line', 'erase'],
    features: ['raised'],
    carShare: 0.3,
    hints: ['Rail crosses roads only when raised.', 'Most people here have no car. Put a station at each end of downtown.', 'One line end to end uses its trains both ways.'],
    solution: [
      { draw: 'rail', pts: [[3, 24.5], [109, 24.5]], raised: true },
      { stop: 'station', at: [12, 24.5] },
      { stop: 'station', at: [43, 24.5] },
      { stop: 'station', at: [58, 24.5] },
      { stop: 'station', at: [100, 24.5] },
      { line: 'train', stops: [[12, 24.5], [43, 24.5], [58, 24.5], [100, 24.5]], vehicles: 4 },
    ],
    newThings: ['Metro: one long line, many trains'],
    traps: [[], [
      { draw: 'rail', pts: [[3, 24.5], [109, 24.5]], raised: true },
      { stop: 'station', at: [12, 24.5] },
      { stop: 'station', at: [50, 24.5] },
      { stop: 'station', at: [100, 24.5] },
      { line: 'train', stops: [[12, 24.5], [50, 24.5], [100, 24.5]], vehicles: 3 },
    ]],
  },
  {
    id: 64, chapter: 9, name: 'Harbour City',
    blurb: 'Homes on the west shore, towers on the east, and one bridge between them.',
    map: L64,
    buildings: harbour,
    prebuilt: [
      { draw: 'road', pts: [[1, 20], [65, 20]] },
      { draw: 'road', pts: [[19, 0.6], [19, 39.5]] },
      { draw: 'road', pts: [[45, 0.6], [45, 39.5]] },
    ],
    budget: 150000, star2: 115000, star3: 90000,
    tools: ['road', 'pier', 'line', 'erase'],
    carShare: 1, carChoice: true,
    hints: ['Roads over water become bridges.', 'One bridge cannot carry the whole shore.'],
    solution: [
      { draw: 'road', pts: [[19, 1.2], [45, 1.2]] },
      { draw: 'road', pts: [[19, 38.8], [45, 38.8]] },
    ],
    traps: [
      [],
      [{ draw: 'road', pts: [[19, 1.2], [45, 1.2]] }],
      [
        { stop: 'pier', at: [24.5, 14] }, { stop: 'pier', at: [40.5, 14] }, { line: 'ferry', stops: [[24.5, 14], [40.5, 14]], vehicles: 2 },
        { stop: 'pier', at: [24.5, 26] }, { stop: 'pier', at: [40.5, 26] }, { line: 'ferry', stops: [[24.5, 26], [40.5, 26]], vehicles: 2 },
      ],
    ],
  },
  {
    id: 65, chapter: 9, name: 'Four Corners',
    blurb: 'Four suburbs, one downtown in the middle. Every road into town fills up at once.',
    map: L65,
    buildings: corners,
    prebuilt: [
      { draw: 'road', pts: [[1, 26], [79, 26]] },
      { draw: 'road', pts: [[1, 34], [79, 34]] },
      { draw: 'road', pts: [[36, 0.6], [36, 59.5]] },
      { draw: 'road', pts: [[44, 0.6], [44, 59.5]] },
    ],
    budget: 1100000, star2: 1040000, star3: 1000000,
    tools: ['road', 'roundabout', 'rail', 'station', 'line', 'erase'],
    features: ['raised'],
    carShare: 1, carChoice: true,
    hints: ['Two raised lines that cross meet at a junction.', 'Drivers still crowd the middle: help the four crossings there.'],
    solution: [...ewLine(3), ...nsLine(3), ...rb4],
    traps: [[], rb4, ewLine(4), [...ewLine(3), ...nsLine(3)]],
  },
];
