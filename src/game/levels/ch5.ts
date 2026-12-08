import { LevelDef } from '../level';
import { MapB, street } from './mapgen';

const L41 = new MapB(46, 26, 41).line([[19, -1], [20, 13], [18.5, 27]], 2.4, '~', 0.5).blob(12, 24, 4, 1.4, 'f').blob(36, 1.5, 4, 1.1, 'p').rows();
const L42 = (() => {
  const m = new MapB(64, 20, 42).line([[31, -1], [30, 10], [32, 21]], 3, '~', 0.5);
  m.blob(20, 3, 5, 2.2, '^').blob(42, 17, 5, 2, '^').blob(14, 17, 4, 1.5, 'f').blob(44, 3, 4, 1.5, 'f');
  return m.rows();
})();
const L43 = (() => {
  const m = new MapB(62, 22, 43).line([[30, -2], [31, 11], [29.5, 24]], 17, '^', 1);
  m.blob(8, 18, 4, 1.6, 'f').blob(55, 3, 4, 1.4, 'f').blob(52, 19, 3, 1.3, ',');
  return m.rows();
})();
const L44 = (() => {
  const m = new MapB(60, 26, 44).line([[30, -1], [29, 13], [31, 27]], 3.2, '~', 0.5);
  m.blob(16, 12, 4, 2, 'p').blob(44, 12, 4, 2, 'p').blob(22, 24, 4, 1.4, 'f').blob(38, 1.5, 4, 1.2, 'f');
  return m.rows();
})();
const L45 = (() => {
  const m = new MapB(50, 24, 45).line([[26, -1], [25, 12], [27, 25]], 2.4, '~', 0.5);
  m.blob(15, 4, 5, 2.5, 'f').blob(15, 19, 5, 2.5, 'f').blob(40, 21.5, 3, 1.6, 'f');
  return m.rows();
})();

export const CH5: LevelDef[] = [
  {
    id: 41, chapter: 5, name: 'Gridlock',
    blurb: 'Four office towers, nearly five hundred people and most of them drive. One road will not do. One road will not even come close.',
    map: L41,
    buildings: [
      ['tower', 3, 3, 2, 2, 120], ['tower', 3, 8.5, 2, 2, 120], ['tower', 3, 14, 2, 2, 120], ['tower', 3, 19.5, 2, 2, 120],
      ...street('apartment', 28, 6, 5, 3, 16, 2, 2), ...street('apartment', 28, 13, 5, 3, 16, 2, 2), ...street('apartment', 28, 20, 5, 3, 16, 2, 2),
    ],
    budget: 320000, star2: 260000, star3: 227000,
    tools: ['road', 'highway', 'bus', 'line', 'erase'],
    features: ['raised'],
    carShare: 0.8,
    hints: ['A highway carries far more cars than a road.', 'Roads on both sides of a tower let cars leave twice as fast.'],
    solution: [
      { draw: 'road', pts: [[6, 2], [6, 22.7]] },
      { draw: 'highway', pts: [[6, 13], [26, 13]] },
      { draw: 'road', pts: [[26, 2], [26, 22.7]] },
      { draw: 'road', pts: [[1.8, 2], [26, 2]] },
      { draw: 'road', pts: [[1.8, 22.7], [26, 22.7]] },
      { draw: 'road', pts: [[1.8, 2], [1.8, 22.7]] },
      { draw: 'road', pts: [[26, 6], [44, 6]] },
      { draw: 'road', pts: [[26, 13], [44, 13]] },
      { draw: 'road', pts: [[26, 20], [44, 20]] },
      { stop: 'bus', at: [6, 7] },
      { stop: 'bus', at: [6, 11.5] },
      { stop: 'bus', at: [6, 17] },
      { stop: 'bus', at: [34, 6] },
      { stop: 'bus', at: [34, 13] },
      { stop: 'bus', at: [34, 20] },
      { line: 'bus', stops: [[6, 7], [34, 6]], vehicles: 2 },
      { line: 'bus', stops: [[6, 11.5], [34, 13]], vehicles: 2 },
      { line: 'bus', stops: [[6, 17], [34, 20]], vehicles: 2 },
    ],
    traps: [[], [
      { draw: 'road', pts: [[6, 2], [6, 22.7]] },
      { draw: 'road', pts: [[6, 13], [26, 13]] },
      { draw: 'road', pts: [[26, 6], [26, 20]] },
      { draw: 'road', pts: [[26, 6], [44, 6]] },
      { draw: 'road', pts: [[26, 13], [44, 13]] },
      { draw: 'road', pts: [[26, 20], [44, 20]] },
      { stop: 'bus', at: [6, 7] },
      { stop: 'bus', at: [6, 11.5] },
      { stop: 'bus', at: [6, 17] },
      { stop: 'bus', at: [34, 6] },
      { stop: 'bus', at: [34, 13] },
      { stop: 'bus', at: [34, 20] },
      { line: 'bus', stops: [[6, 7], [34, 6]], vehicles: 2 },
      { line: 'bus', stops: [[6, 11.5], [34, 13]], vehicles: 2 },
      { line: 'bus', stops: [[6, 17], [34, 20]], vehicles: 2 },
    ]],
  },
  {
    id: 42, chapter: 5, name: 'Intercity',
    blurb: 'The new business park is a long way from town. You may run a single train. Make it a fast one.',
    map: L42,
    buildings: [['office', 4, 5.6, 2, 2, 240], ['office', 4, 12.6, 2, 2, 240], ...street('apartment', 50, 6.5, 4, 3, 30, 2, 2), ...street('apartment', 50, 14, 4, 3, 30, 2, 2)],
    limits: { vehicles: 1 },
    budget: 300000, star2: 245000, star3: 216000,
    tools: ['rail', 'station', 'path', 'line', 'erase'],
    features: ['raised', 'intercity'],
    carShare: 0.2,
    hints: ['Upgrade a train line to intercity in the transit panel.', 'Intercity trains are faster and carry 260 people.'],
    newThings: ['Intercity trains'],
    solution: [
      { draw: 'rail', pts: [[3, 10.25], [62, 10.25]] },
      { stop: 'station', at: [7.5, 10.25] },
      { stop: 'station', at: [52.5, 10.25] },
      { stop: 'station', at: [58.5, 10.25] },
      { line: 'intercity', stops: [[7.5, 10.25], [52.5, 10.25], [58.5, 10.25]], vehicles: 1 },
    ],
    traps: [[], [
      { draw: 'rail', pts: [[3, 10.25], [62, 10.25]] },
      { stop: 'station', at: [7.5, 10.25] },
      { stop: 'station', at: [52.5, 10.25] },
      { stop: 'station', at: [58.5, 10.25] },
      { line: 'train', stops: [[7.5, 10.25], [52.5, 10.25], [58.5, 10.25]], vehicles: 1 },
    ]],
  },
  {
    id: 43, chapter: 5, name: 'Fly Me Home',
    blurb: 'The village is behind a wall of mountains and the tunnel company has gone bust. There is one way left: up.',
    map: L43,
    buildings: [['office', 5, 9, 2, 2, 180], ...street('house', 46, 8, 6, 2.4, 8), ...street('house', 46, 14, 6, 2.4, 7)],
    budget: 180000, star2: 140000, star3: 120000,
    tools: ['airport', 'path', 'line', 'erase'],
    carShare: 0.5,
    hints: ['Airports need a clear 3×2 space.', 'A plane carries 90 people and flies over anything.'],
    newThings: ['Airports and planes'],
    solution: [
      { stop: 'airport', at: [10, 9] },
      { stop: 'airport', at: [44, 11] },
      { line: 'air', stops: [[10, 9], [44, 11]], vehicles: 1 },
    ],
    traps: [[]],
  },
  {
    id: 44, chapter: 5, name: 'Twin Cities',
    blurb: 'Two towns face each other across the river. Each has an office, each has homes, and half the people work on the wrong side.',
    map: L44,
    buildings: [['office', 3.2, 5, 2, 2, 160], ['office', 54.8, 5, 2, 2, 160], ...street('apartment', 3, 19, 4, 3, 20, 2, 2), ...street('apartment', 45, 19, 4, 3, 20, 2, 2)],
    budget: 290000, star2: 235000, star3: 205000,
    tools: ['road', 'rail', 'station', 'bus', 'line', 'path', 'erase'],
    features: ['raised'],
    carShare: 0.5,
    hints: ['Short trips stay in town. Long ones cross the river.', 'Use a different answer for each.'],
    solution: [
      { draw: 'road', pts: [[2, 4], [2, 19]] },
      { draw: 'road', pts: [[2, 19], [15, 19]] },
      { draw: 'road', pts: [[57.8, 4], [57.8, 19]] },
      { draw: 'road', pts: [[44, 19], [57.8, 19]] },
      { draw: 'rail', pts: [[8, 11.5], [52, 11.5]] },
      { stop: 'station', at: [10, 11.5] },
      { stop: 'station', at: [50, 11.5] },
      { line: 'train', stops: [[10, 11.5], [50, 11.5]], vehicles: 1 },
    ],
    traps: [[]],
  },
  {
    id: 45, chapter: 5, name: 'Eco Capital',
    blurb: 'The capital has promised clean air and untouched woods. Everybody owns a car. Make them not want it.',
    map: L45,
    maxCo2: 9000,
    maxTrees: 6,
    buildings: [['office', 4, 8.6, 2, 2, 160], ['office', 8.6, 8.6, 2, 2, 160], ...street('apartment', 33, 7, 5, 3, 16, 2, 2), ...street('apartment', 33, 16, 5, 3, 16, 2, 2)],
    prebuilt: [
      { draw: 'road', pts: [[2.9, 10], [2.9, 1]] },
      { draw: 'road', pts: [[2.9, 7.4], [11.5, 7.4]] },
      { draw: 'road', pts: [[2.9, 1], [48.5, 1]] },
      { draw: 'road', pts: [[48.5, 1], [48.5, 16]] },
      { draw: 'road', pts: [[31.5, 7], [48.5, 7]] },
      { draw: 'road', pts: [[31.5, 16], [48.5, 16]] },
    ],
    budget: 290000, star2: 235000, star3: 202000,
    tools: ['road', 'rail', 'station', 'bus', 'line', 'path', 'erase'],
    features: ['raised'],
    carShare: 1,
    hints: ['Emissions and fallen trees both count. Trains are clean and fast.'],
    solution: [
      { draw: 'rail', pts: [[4, 11.6], [46, 11.6]] },
      { stop: 'station', at: [7.3, 11.6] },
      { stop: 'station', at: [34.5, 11.6] },
      { stop: 'station', at: [40, 11.6] },
      { stop: 'station', at: [45.5, 11.6] },
      { line: 'train', stops: [[7.3, 11.6], [34.5, 11.6], [40, 11.6], [45.5, 11.6]], vehicles: 3 },
    ],
    traps: [[]],
  },
];
