import { LevelDef } from '../level';
import { MapB, street, avenue } from './mapgen';

const L52 = new MapB(42, 20, 52).blob(20, 10, 5, 4.5, '~').blob(10, 17, 3, 1.3, 'f').blob(32, 2.5, 3, 1.2, ',').rows();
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

const L46 = (() => {
  const m = new MapB(50, 26, 46).line([[22, -1], [21.5, 13], [22.5, 27]], 2.6, '~', 0.5);
  m.rect(2, 3, 15, 23, '#').blob(44, 1.5, 4, 1.1, 'f').blob(44, 24.5, 4, 1.1, ',');
  return m.rows();
})();
const L47 = (() => {
  const m = new MapB(46, 30, 47).rect(0, 0, 46, 30, '^').line([[-1, 15], [47, 15]], 6, '.', 0.3).line([[23, -1], [23, 31]], 6, '.', 0.3);
  m.rect(0, 0, 10, 30, '.').rect(36, 0, 46, 30, '.').blob(5, 25, 3.5, 2, 'f').blob(41, 4, 3, 1.6, 'f').blob(6, 4, 2.4, 1.3, 'p');
  return m.rows();
})();
const L48 = (() => {
  const m = new MapB(50, 24, 48).line([[24, -1], [23, 12], [25, 25]], 3, '~', 0.5);
  m.blob(10, 21, 4, 1.6, 'f').blob(40, 2, 4, 1.4, 'f').rect(4, 15, 9, 19, '#');
  return m.rows();
})();
const L49 = (() => {
  const m = new MapB(54, 26, 49).line([[17, -1], [18, 13], [16, 27]], 5, '^', 0.8).line([[36, -1], [35, 13], [37, 27]], 5, '^', 0.8).line([[12, 7.5], [23, 7.5]], 2.6, '.', 0.1).line([[30, 18.5], [41, 18.5]], 2.6, '.', 0.1);
  m.blob(8, 22, 4, 1.6, 'f').blob(46, 3, 4, 1.4, 'f');
  return m.rows();
})();
const L50 = (() => {
  const m = new MapB(66, 34, 50);
  m.line([[20, -1], [21, 17], [19, 35]], 3, '~', 0.6);
  m.blob(55, 9, 11, 9, 's').blob(55, 9, 10, 8, '~').blob(57, 8, 5, 3.6, 's').blob(57, 8, 4, 2.8, '.');
  m.line([[40, 20], [42, 28], [41, 35]], 6, '^', 0.8);
  m.blob(30, 4, 5, 2.4, 'f').blob(8, 30, 5, 2, 'f');
  return m.rows();
})();

export const CH5: LevelDef[] = [
  {
    id: 41, chapter: 7, name: 'Gridlock',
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
    id: 42, chapter: 7, name: 'Intercity',
    blurb: 'The new business park is a long way from town. You may run a single train. Make it a fast one.',
    map: L42,
    buildings: [['office', 4, 5.6, 2, 2, 240], ['office', 4, 12.6, 2, 2, 240], ...street('apartment', 50, 6.5, 4, 3, 30, 2, 2), ...street('apartment', 50, 14, 4, 3, 30, 2, 2)],
    limits: { vehicles: 1 },
    budget: 390000, star2: 337000, star3: 310000,
    tools: ['rail', 'intercity', 'station', 'path', 'line', 'erase'],
    features: ['raised'],
    carShare: 0,
    hints: ['A train line that runs only on intercity track gets intercity trains.', 'Intercity trains are faster and carry 260 people.'],
    newThings: ['Intercity track: fast trains with 260 seats'],
    solution: [
      { draw: 'intercity', pts: [[3, 10.25], [62, 10.25]] },
      { stop: 'station', at: [7.5, 10.25] },
      { stop: 'station', at: [52.5, 10.25] },
      { stop: 'station', at: [58.5, 10.25] },
      { line: 'train', stops: [[7.5, 10.25], [52.5, 10.25], [58.5, 10.25]], vehicles: 1 },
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
    id: 43, chapter: 7, name: 'Fly Me Home',
    blurb: 'The village is behind a wall of mountains that no road or railway can cross. There is one way left: up.',
    map: L43,
    buildings: [['office', 5, 9, 2, 2, 180], ...street('house', 46, 8, 6, 2.4, 8), ...street('house', 46, 14, 6, 2.4, 7)],
    budget: 180000, star2: 140000, star3: 120000,
    tools: ['airport', 'path', 'line', 'erase'],
    carShare: 0,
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
    id: 44, chapter: 7, name: 'Twin Cities',
    blurb: 'Two towns face each other across the river. Each has an office, each has homes, and half the people work on the wrong side.',
    map: L44,
    buildings: [['office', 3.2, 5, 2, 2, 160], ['office', 54.8, 5, 2, 2, 160], ...street('apartment', 3, 19, 4, 3, 20, 2, 2), ...street('apartment', 45, 19, 4, 3, 20, 2, 2), ['arena', 22, 15, 4, 3, 0]],
    fans: 140, fanSpread: 20, showTime: 75,
    budget: 320000, star2: 295000, star3: 270000,
    tools: ['road', 'rail', 'station', 'bus', 'line', 'path', 'erase'],
    features: ['raised'],
    carShare: 0.5,
    hints: ['Short trips stay in town. Long ones cross the river.', 'Fans need a stop at their door and one at the arena.'],
    solution: [
      { draw: 'road', pts: [[2, 4], [2, 19]] },
      { draw: 'road', pts: [[2, 19], [15, 19]] },
      { draw: 'road', pts: [[57.8, 4], [57.8, 19]] },
      { draw: 'road', pts: [[44, 19], [57.8, 19]] },
      { draw: 'road', pts: [[15, 19], [44, 19]] },
      { draw: 'rail', pts: [[8, 11.5], [52, 11.5]] },
      { stop: 'station', at: [10, 11.5] },
      { stop: 'station', at: [50, 11.5] },
      { line: 'train', stops: [[10, 11.5], [50, 11.5]], vehicles: 2 },
      { stop: 'bus', at: [7, 19] },
      { stop: 'bus', at: [12, 19] },
      { stop: 'bus', at: [24, 19] },
      { stop: 'bus', at: [48, 19] },
      { stop: 'bus', at: [53, 19] },
      { line: 'bus', stops: [[7, 19], [12, 19], [24, 19]], vehicles: 2 },
      { line: 'bus', stops: [[53, 19], [48, 19], [24, 19]], vehicles: 2 },
    ],
    traps: [[], [
        { draw: 'road', pts: [[2, 4], [2, 19]] },
        { draw: 'road', pts: [[2, 19], [15, 19]] },
        { draw: 'road', pts: [[57.8, 4], [57.8, 19]] },
        { draw: 'road', pts: [[44, 19], [57.8, 19]] },
        { draw: 'road', pts: [[15, 19], [44, 19]] },
        { draw: 'rail', pts: [[8, 11.5], [52, 11.5]] },
        { stop: 'station', at: [10, 11.5] },
        { stop: 'station', at: [50, 11.5] },
        { line: 'train', stops: [[10, 11.5], [50, 11.5]], vehicles: 2 },
    ]],
  },
  {
    id: 45, chapter: 7, name: 'Eco Capital',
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
    carShare: 1, carChoice: true,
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
{
    id: 46, chapter: 7, name: 'Car-free City',
    blurb: 'The old town has gone car free, and the arena by the old gate has a show at 6:00. Four hundred workers ride out to the suburbs while a hundred and fifty fans ride in.',
    map: L46,
    zones: [{ rule: 'noCars', x0: 2, y0: 3, x1: 15, y1: 23 }],
    buildings: [['office', 5, 10, 2, 2, 192], ['office', 5, 14, 2, 2, 192], ['arena', 9.5, 17.5, 4, 3, 0], ...street('house', 28, 5, 6, 2.4, 10), ...street('apartment', 30, 13, 4, 3, 18, 2, 2), ...street('house', 28, 21, 6, 2.4, 10)],
    fans: 150,
    fanSpread: 20,
    budget: 250000, star2: 215000, star3: 198000,
    tools: ['road', 'rail', 'station', 'bus', 'path', 'line', 'erase'],
    features: ['raised'],
    carShare: 0.8,
    hints: ['Nobody can drive in the old town, so everyone needs transit.', 'Fans ride the other way. Give them buses that stop at the arena door.'],
    solution: [
      { draw: 'road', pts: [[8, 3], [8, 23]] },
      { draw: 'road', pts: [[8, 5], [44, 5]] },
      { draw: 'road', pts: [[8, 13], [44, 13]] },
      { draw: 'road', pts: [[8, 21], [44, 21]] },
      { stop: 'bus', at: [11.5, 21] },
      { stop: 'bus', at: [8, 16.5] },
      { stop: 'bus', at: [8, 11] },
      { stop: 'bus', at: [29, 5] },
      { stop: 'bus', at: [34, 5] },
      { stop: 'bus', at: [39, 5] },
      { stop: 'bus', at: [31, 13] },
      { stop: 'bus', at: [36, 13] },
      { stop: 'bus', at: [29, 21] },
      { stop: 'bus', at: [34, 21] },
      { stop: 'bus', at: [39, 21] },
      { line: 'bus', stops: [[11.5, 21], [8, 11], [29, 5], [34, 5], [39, 5]], vehicles: 4 },
      { line: 'bus', stops: [[11.5, 21], [8, 11], [31, 13], [36, 13]], vehicles: 4 },
      { line: 'bus', stops: [[8, 16.5], [11.5, 21], [29, 21], [34, 21], [39, 21]], vehicles: 4 },
      { line: 'bus', stops: [[39, 5], [34, 5], [29, 5], [11.5, 21]], vehicles: 3 },
    ],
    traps: [
      [
        { draw: 'road', pts: [[8, 3], [8, 23]] },
        { draw: 'road', pts: [[8, 5], [44, 5]] },
        { draw: 'road', pts: [[8, 13], [44, 13]] },
        { draw: 'road', pts: [[8, 21], [44, 21]] },
        { stop: 'bus', at: [8, 11] },
        { stop: 'bus', at: [8, 16.5] },
        { stop: 'bus', at: [34, 5] },
        { stop: 'bus', at: [34, 13] },
        { stop: 'bus', at: [34, 21] },
        { line: 'bus', stops: [[8, 16.5], [8, 11], [34, 5]], vehicles: 4 },
        { line: 'bus', stops: [[8, 11], [34, 13]], vehicles: 4 },
        { line: 'bus', stops: [[8, 11], [8, 16.5], [34, 21]], vehicles: 4 },
      ],
      [
        { draw: 'road', pts: [[8, 3], [8, 23]] },
        { draw: 'road', pts: [[8, 5], [44, 5]] },
        { draw: 'road', pts: [[8, 13], [44, 13]] },
        { draw: 'road', pts: [[8, 21], [44, 21]] },
        { stop: 'bus', at: [11.5, 21] },
        { stop: 'bus', at: [8, 16.5] },
        { stop: 'bus', at: [8, 11] },
        { stop: 'bus', at: [29, 5] },
        { stop: 'bus', at: [34, 5] },
        { stop: 'bus', at: [39, 5] },
        { stop: 'bus', at: [31, 13] },
        { stop: 'bus', at: [36, 13] },
        { stop: 'bus', at: [29, 21] },
        { stop: 'bus', at: [34, 21] },
        { stop: 'bus', at: [39, 21] },
        { line: 'bus', stops: [[11.5, 21], [8, 11], [29, 5], [34, 5], [39, 5]], vehicles: 4 },
        { line: 'bus', stops: [[11.5, 21], [8, 11], [31, 13], [36, 13]], vehicles: 4 },
        { line: 'bus', stops: [[8, 16.5], [11.5, 21], [29, 21], [34, 21], [39, 21]], vehicles: 4 },
      ],
    ],
    trapWhy: ['long', 'stop'],
  },
  {
    id: 47, chapter: 4, name: 'Flyover',
    blurb: 'Two business parks in two valleys, and one crossroads where the valleys meet. Everyone wants to go straight on.',
    map: L47,
    buildings: [
      ['tower', 2, 12.6, 2, 2, 85], ['tower', 5.5, 12.6, 2, 2, 85],
      ['tower', 20.4, 1, 2, 2, 85], ['tower', 20.4, 4.5, 2, 2, 85],
      ...street('apartment', 37, 15, 3, 2.9, 29, 2, 2),
      ...avenue('apartment', 23, 19.3, 3, 3.4, 28, 2, 2),
    ],
    budget: 170000, star2: 140000, star3: 115000,
    tools: ['road', 'erase'],
    features: ['raised'],
    carShare: 1,
    departSpread: 16,
    hints: ['Cars crossing each other take turns at a junction.', 'A raised road passes over without a junction.'],
    newThings: ['Junctions: cars crossing each other take turns'],
    solution: [
      { draw: 'road', pts: [[1, 15], [45.5, 15]] },
      { draw: 'road', pts: [[23, 0.6], [23, 29.5]] },
      { draw: 'road', pts: [[11, 15], [13.5, 12.6], [32.5, 12.6], [35, 15]], raised: true },
    ],
    traps: [[
      { draw: 'road', pts: [[1, 15], [45.5, 15]] },
      { draw: 'road', pts: [[23, 0.6], [23, 29.5]] },
    ]],
    trapWhy: ['junction'],
  },
  {
    id: 48, chapter: 7, name: 'Stormy Rush',
    blurb: 'Snow, a cup final and roadworks on the main bridge, all on the same evening. Of course.',
    map: L48,
    weather: 'snow',
    zones: [{ rule: 'closure', x0: 21, y0: 9, x1: 27, y1: 12, from: 30, to: 999 }],
    events: [{ at: 25, office: 1, workers: 150 }],
    buildings: [['office', 9, 8.6, 2, 2, 190], ['tower', 5, 16, 3, 2, 0], ...street('house', 30, 8, 6, 2.4, 12), ...street('apartment', 31, 15, 4, 3, 16, 2, 2)],
    budget: 290000, star2: 240000, star3: 222000,
    tools: ['road', 'rail', 'station', 'bus', 'path', 'line', 'erase'],
    features: ['raised'],
    carShare: 0,
    hints: ['The stadium empties at 5:25.', 'Snow slows everything on the roads. Trains keep running.'],
    newThings: ['Snow: cars slow right down'],
    solution: [
      { draw: 'rail', pts: [[8.5, 20], [8.5, 11.2]] },
      { draw: 'rail', pts: [[8.5, 11.2], [47, 11.2]] },
      { stop: 'station', at: [8.5, 18.5] },
      { stop: 'station', at: [12.5, 11.2] },
      { stop: 'station', at: [33, 11.2] },
      { stop: 'station', at: [40, 11.2] },
      { line: 'train', stops: [[8.5, 18.5], [12.5, 11.2], [33, 11.2], [40, 11.2]], vehicles: 4 },
    ],
    traps: [[]],
  },
  {
    id: 49, chapter: 7, name: 'Mountain Metro',
    blurb: 'Three valleys, two ridges, two gaps that refuse to line up, and a rail budget with nothing to spare.',
    map: L49,
    limits: { tiles: { rail: 64 } },
    buildings: [['office', 25, 9, 2, 2, 150], ['office', 25, 14.4, 2, 2, 150], ...street('apartment', 3, 12.5, 3, 3, 25, 2, 2), ...street('apartment', 43, 12.5, 3, 3, 25, 2, 2)],
    budget: 300000, star2: 255000, star3: 225000,
    tools: ['road', 'rail', 'station', 'bus', 'path', 'line', 'erase'],
    features: ['raised'],
    carShare: 0,
    hints: ['The gaps do not line up. Weave one line through both.', 'Stations need a straight stretch of track.'],
    solution: [
      { draw: 'rail', pts: [[2, 12.5], [12, 12.5], [13.6, 10.5], [14.8, 8.2], [18, 7.5], [21.2, 8.2], [22.4, 10.5], [24, 12.5], [30, 12.5], [31.4, 14.5], [32, 17.2], [35.5, 18.4], [39.2, 17.2], [39.8, 14.5], [41.5, 12.5], [52, 12.5]] },
      { stop: 'station', at: [8, 12.5] },
      { stop: 'station', at: [27, 12.5] },
      { stop: 'station', at: [45, 12.5] },
      { line: 'train', stops: [[8, 12.5], [27, 12.5], [45, 12.5]], vehicles: 2 },
    ],
    traps: [[]],
  },
  {
    id: 54, chapter: 7, name: 'Wind of Change',
    blurb: 'Back at the lake, with more workers and a tighter cap. Bikes get you most of the way. For the last few hundred kilos, the city will let you build clean power.',
    map: L52,
    buildings: [['office', 3, 8.6, 2, 2, 200], ...street('house', 30, 7, 3, 2.8, 17), ...street('house', 30, 14, 3, 2.8, 16)],
    prebuilt: [
      { draw: 'road', pts: [[4, 8.2], [4, 2.5], [39, 2.5], [39, 7]] },
      { draw: 'road', pts: [[39, 7], [39, 14]] },
      { draw: 'road', pts: [[29, 7], [39, 7]] },
      { draw: 'road', pts: [[29, 14], [39, 14]] },
    ],
    maxCo2: 6300,
    budget: 120000, star2: 110000, star3: 98000,
    tools: ['path', 'cycle', 'dock', 'solar', 'wind', 'erase'],
    carShare: 1, carChoice: true,
    bikeShare: 0.1,
    rentShare: 0.6,
    hints: ['Wind turbines stand only on windy ground: pick the turbine tool to see it.', 'An offset costs more per kilo than a good cycleway saves. Build bikes first.'],
    newThings: ['Carbon offsets: solar farms and wind turbines'],
    solution: [
      { draw: 'cycle', pts: [[5.5, 10.5], [28, 10.5], [38, 10.5]] },
      { draw: 'cycle', pts: [[7, 10.5], [7, 17.5]] },
      { draw: 'cycle', pts: [[5.5, 10.5], [5.5, 6]] },
      { stop: 'dock', at: [6.5, 10.5] },
      { stop: 'dock', at: [9, 10.5] },
      { stop: 'dock', at: [10.8, 10.5] },
      { stop: 'dock', at: [5.5, 8.8] },
      { stop: 'dock', at: [5.5, 7] },
      { stop: 'dock', at: [7, 12.6] },
      { stop: 'dock', at: [7, 14.4] },
      { stop: 'dock', at: [7, 16.2] },
      { stop: 'dock', at: [31, 10.5] },
      { stop: 'dock', at: [33, 10.5] },
      { stop: 'dock', at: [35, 10.5] },
      { stop: 'solar', at: [22, 17.5] },
    ],
    traps: [[], [
      { draw: 'cycle', pts: [[5.5, 10.5], [28, 10.5], [38, 10.5]] },
      { draw: 'cycle', pts: [[7, 10.5], [7, 17.5]] },
      { draw: 'cycle', pts: [[5.5, 10.5], [5.5, 6]] },
      { stop: 'dock', at: [6.5, 10.5] },
      { stop: 'dock', at: [9, 10.5] },
      { stop: 'dock', at: [10.8, 10.5] },
      { stop: 'dock', at: [5.5, 8.8] },
      { stop: 'dock', at: [5.5, 7] },
      { stop: 'dock', at: [7, 12.6] },
      { stop: 'dock', at: [7, 14.4] },
      { stop: 'dock', at: [7, 16.2] },
      { stop: 'dock', at: [31, 10.5] },
      { stop: 'dock', at: [33, 10.5] },
      { stop: 'dock', at: [35, 10.5] },
    ]],
  },
  {
    id: 50, chapter: 9, name: 'Grand Finale',
    blurb: 'The whole region in one rush hour: a river city, a harbour island, a mountain town and the suburbs beyond. Bring everything.',
    map: L50,
    zones: [{ rule: 'nature', x0: 25, y0: 1, x1: 35, y1: 8 }],
    buildings: [
      ['tower', 4, 11, 2, 2, 200], ['tower', 8.5, 11, 2, 2, 200], ['office', 4, 16.4, 2, 2, 160],
      ...street('apartment', 55, 8, 2, 3, 30, 2, 1.5), ...street('house', 26, 14.2, 3, 2.4, 12), ...street('house', 37, 14.2, 2, 2.4, 12),
      ...street('apartment', 49, 28, 4, 3, 20, 2, 2), ...street('house', 50, 21.5, 4, 2.4, 10),
    ],
    budget: 480000, star2: 422000, star3: 402000,
    tools: ['road', 'highway', 'rail', 'intercity', 'path', 'bus', 'station', 'pier', 'airport', 'line', 'erase'],
    features: ['raised'],
    carShare: 0,
    hints: ['Every district wants something different. Take them one at a time.'],
    solution: [
      { draw: 'intercity', pts: [[3, 14.5], [45, 14.5]] },
      { stop: 'station', at: [7, 14.5] },
      { stop: 'station', at: [34, 14.5] },
      { stop: 'station', at: [43, 14.5] },
      { line: 'train', stops: [[7, 14.5], [34, 14.5], [43, 14.5]], vehicles: 3 },
      { stop: 'pier', at: [46.5, 13.5] },
      { stop: 'pier', at: [54.5, 10.5] },
      { line: 'ferry', stops: [[46.5, 13.5], [54.5, 10.5]], vehicles: 2 },
      { draw: 'road', pts: [[43.5, 16.2], [47.2, 16.2]] },
      { draw: 'road', pts: [[47.2, 16.2], [47.2, 28]] },
      { draw: 'road', pts: [[47.2, 21.5], [59, 21.5]] },
      { draw: 'road', pts: [[47.2, 28], [61, 28]] },
      { stop: 'bus', at: [44.5, 16.2] },
      { stop: 'bus', at: [53, 21.5] },
      { stop: 'bus', at: [54, 28] },
      { line: 'bus', stops: [[44.5, 16.2], [53, 21.5], [54, 28]], vehicles: 8 },
    ],
    traps: [[]],
  },
];
