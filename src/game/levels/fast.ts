import { LevelDef, BSpec, SolStep } from '../level';
import { MapB, street, avenue } from './mapgen';

const L60 = (() => {
  const m = new MapB(66, 30, 60).line([[29, -1], [28, 15], [30, 31]], 3, '~', 0.5);
  m.blob(18, 5, 5, 2.2, '^').blob(40, 25, 5, 2, '^').blob(12, 25, 4, 1.5, 'f').blob(40, 5, 4, 1.5, 'f').line([[57.5, -1], [57, 15], [58, 31]], 2.2, '~', 0.4).blob(64, 15, 1.5, 4, 'f');
  return m.rows();
})();

const L61 = (() => {
  const m = new MapB(70, 24, 61).line([[42, -1], [41, 12], [43, 25]], 3, '~', 0.5);
  m.blob(16, 3, 4, 1.5, 'f').blob(30, 21, 5, 1.6, 'f').blob(55, 3, 5, 1.6, 'f').blob(64, 21, 3, 1.2, 'p').blob(34, 3, 3, 1.4, '^');
  return m.rows();
})();

const L68 = (() => {
  const m = new MapB(72, 30, 68).blob(14, 4, 5, 2, 'f').blob(60, 26, 5, 2, 'f').blob(64, 4, 3, 1.5, 'p').blob(8, 26, 3, 1.5, 'p');
  return m.rows();
})();

const L69 = (() => {
  const m = new MapB(84, 30, 69).blob(18, 26, 5, 2, 'f').blob(74, 4, 4, 2, 'f').blob(36, 4, 3, 1.5, 'p').blob(80, 26, 2.5, 1.5, 'p');
  return m.rows();
})();
/** A row of houses both sides of Main Street, then a side street running south with houses along it. */
const town = (x0: number, n: number): BSpec[] => [
  ...street('house', x0, 15, n, 2.2, 5),
  ...avenue('house', x0 + n * 2.2 + 0.6, 17.2, 2, 2.2, 5),
];
const townStreet = (x0: number, n: number): SolStep => ({ draw: 'road', pts: [[x0 + n * 2.2 + 0.6, 15], [x0 + n * 2.2 + 0.6, 22]] });

export const CHF: LevelDef[] = [
  {
    id: 60, chapter: 8, name: 'Express Lane',
    blurb: 'A far-off town, and two villages across the river beyond it. The budget will not stretch to intercity track everywhere. Make the long run fast.',
    map: L60,
    buildings: [
      ['office', 4, 10.35, 2, 2, 224], ['office', 4, 17.35, 2, 2, 224],
      ...street('apartment', 44, 11.25, 4, 3, 20, 2, 2),
      ...street('apartment', 44, 18.75, 4, 3, 20, 2, 2),
      ...avenue('house', 61, 1.5, 3, 2.2, 8),
      ...avenue('house', 61, 22.5, 3, 2.2, 8),
    ],
    limits: { vehicles: 2 },
    budget: 430000, star2: 410000, star3: 395000,
    tools: ['rail', 'intercity', 'station', 'line', 'erase'],
    features: ['raised'],
    carShare: 0,
    hints: ['Only a line on intercity track all the way gets intercity trains.', 'Split the trip: a fast line to town, a local line on to the villages. People change at the shared station.'],
    solution: [
      { draw: 'intercity', pts: [[3, 15], [51, 15]] },
      { draw: 'rail', pts: [[51, 15], [61, 15]] },
      { draw: 'rail', pts: [[61, 2], [61, 15]] },
      { draw: 'rail', pts: [[61, 15], [61, 28]] },
      { stop: 'station', at: [7.5, 15] },
      { stop: 'station', at: [48, 15] },
      { stop: 'station', at: [61, 4] },
      { stop: 'station', at: [61, 26] },
      { line: 'train', stops: [[7.5, 15], [48, 15]], vehicles: 1 },
      { line: 'train', stops: [[61, 4], [48, 15], [61, 26]], vehicles: 1 },
    ],
    newThings: ['Split lines: change trains at a shared station'],
    traps: [[], [
      { draw: 'rail', pts: [[3, 15], [51, 15]] },
      { draw: 'rail', pts: [[51, 15], [61, 15]] },
      { draw: 'rail', pts: [[61, 2], [61, 15]] },
      { draw: 'rail', pts: [[61, 15], [61, 28]] },
      { stop: 'station', at: [7.5, 15] },
      { stop: 'station', at: [48, 15] },
      { stop: 'station', at: [61, 4] },
      { stop: 'station', at: [61, 26] },
      { line: 'train', stops: [[7.5, 15], [48, 15]], vehicles: 1 },
      { line: 'train', stops: [[61, 4], [48, 15], [61, 26]], vehicles: 1 },
    ], [
      { draw: 'intercity', pts: [[3, 15], [51, 15]] },
      { stop: 'station', at: [7.5, 15] },
      { stop: 'station', at: [48, 15] },
      { line: 'train', stops: [[7.5, 15], [48, 15]], vehicles: 2 },
    ]],
  },
  {
    id: 61, chapter: 8, name: 'Zero Carbon',
    blurb: 'The council wants the cleanest rush hour yet. Bikes for the near town, a train for the far one, and clean power for the rest.',
    map: L61,
    buildings: [
      ['office', 4, 8.7, 2, 2, 120], ['office', 4, 12.3, 2, 2, 120],
      ...street('house', 20, 8, 6, 2.6, 10),
      ...street('apartment', 55, 8, 3, 3, 20, 2, 2),
    ],
    prebuilt: [
      { draw: 'road', pts: [[2, 11.5], [67, 11.5]] },
      { draw: 'road', pts: [[53, 8], [53, 11.5]] },
      { draw: 'road', pts: [[53, 8], [64, 8]] },
      { draw: 'road', pts: [[19, 8], [35, 8]] },
      { draw: 'road', pts: [[19, 8], [19, 11.5]] },
    ],
    maxCo2: 6750,
    limits: { vehicles: 1 },
    budget: 255000, star2: 246000, star3: 238000,
    tools: ['cycle', 'rail', 'station', 'line', 'solar', 'erase'],
    carShare: 1, carChoice: true,
    bikeShare: 0.5,
    hints: ['Bikes suit short trips, trains long ones.', 'Every bike takes a car off the busy road.', 'A solar farm cancels 600 kg.'],
    solution: [
      { draw: 'cycle', pts: [[3, 8.6], [3, 4.6]] },
      { draw: 'cycle', pts: [[3, 4.6], [35, 4.6]] },
      { draw: 'rail', pts: [[3, 16], [64, 16]] },
      { stop: 'station', at: [7, 16] },
      { stop: 'station', at: [58, 16] },
      { line: 'train', stops: [[7, 16], [58, 16]], vehicles: 1 },
      { stop: 'solar', at: [30, 20] },
    ],
    traps: [[], [
      { draw: 'rail', pts: [[3, 16], [64, 16]] },
      { stop: 'station', at: [7, 16] },
      { stop: 'station', at: [58, 16] },
      { line: 'train', stops: [[7, 16], [58, 16]], vehicles: 1 },
      { stop: 'solar', at: [30, 20] },
    ], [
      { draw: 'cycle', pts: [[3, 8.6], [3, 4.6]] },
      { draw: 'cycle', pts: [[3, 4.6], [35, 4.6]] },
      { draw: 'rail', pts: [[3, 16], [64, 16]] },
      { stop: 'station', at: [7, 16] },
      { stop: 'station', at: [58, 16] },
      { line: 'train', stops: [[7, 16], [58, 16]], vehicles: 1 },
    ]],
  },
  {
    id: 68, chapter: 8, name: 'Bypass',
    blurb: 'Everyone from the office park drives home through the middle of a busy little town, where the speed limit is low.',
    map: L68,
    zones: [{ rule: 'slow', x0: 18, y0: 3, x1: 52, y1: 23 }],
    buildings: [
      ['tower', 2, 12, 2, 2, 80], ['tower', 5.5, 12, 2, 2, 80], ['tower', 9, 12, 2, 2, 80],
      ...street('apartment', 56, 15, 4, 3, 30, 2, 2),
      ['office', 27.4, 5, 2, 2, 50], ['office', 40.8, 5, 2, 2, 50],
      ...[19, 32.4, 43].flatMap((x0) => street('house', x0, 15, x0 === 32.4 ? 3 : 4, 2.2, 5)),
      ...[30, 40].flatMap((x) => avenue('house', x, 17.2, 2, 2.2, 5)),
    ],
    prebuilt: [
      { draw: 'road', pts: [[1, 15], [71.5, 15]] },
      { draw: 'road', pts: [[1, 11], [13, 11]] },
      { draw: 'road', pts: [[30, 4], [30, 22]] },
      { draw: 'road', pts: [[40, 4], [40, 22]] },
    ],
    budget: 180000, star2: 155000, star3: 140000,
    tools: ['road', 'highway', 'erase'],
    carShare: 1,
    hints: ['Roads in the yellow zone are slow, even new ones.', 'Start from the back road behind the offices and go round the town.'],
    newThings: ['Slow zones: half speed on town roads'],
    solution: [{ draw: 'highway', pts: [[13, 11], [16, 7], [16, 1.5], [53, 1.5], [55, 4], [55, 15]] }],
    traps: [
      [],
      [{ draw: 'road', pts: [[13, 11], [51, 11], [53, 15]] }],
    ],
  },
  {
    id: 69, chapter: 8, name: 'Two Towns',
    blurb: 'The road home runs through a small town and then a big one. Both have low speed limits.',
    map: L69,
    zones: [{ rule: 'slow', x0: 19, y0: 6, x1: 31, y1: 23 }, { rule: 'slow', x0: 38, y0: 6, x1: 67, y1: 23 }],
    buildings: [
      ['tower', 4, 12, 2, 2, 78], ['tower', 7.5, 12, 2, 2, 78], ['tower', 11, 12, 2, 2, 78],
      ...street('apartment', 71, 15, 4, 3, 30, 2, 2),
      ...town(20, 4),
      ...town(40, 5), ...town(53, 5),
    ],
    prebuilt: [
      { draw: 'road', pts: [[1, 15], [83.5, 15]] },
      { draw: 'road', pts: [[3, 11], [14, 11]] },
      townStreet(20, 4), townStreet(40, 5), townStreet(53, 5),
    ],
    budget: 210000, star2: 190000, star3: 170000,
    tools: ['road', 'highway', 'erase'],
    carShare: 1,
    hints: ['A slow stretch holds up the whole road, however short it is.', 'Go round both towns, not just the big one.'],
    solution: [{ draw: 'highway', pts: [[14, 11], [16.5, 8], [16.5, 3], [67, 3], [69, 10], [69, 15]] }],
    traps: [
      [],
      [{ draw: 'highway', pts: [[34, 15], [36, 10], [36, 3], [67, 3], [69, 10], [69, 15]] }],
      [{ draw: 'highway', pts: [[14, 11], [16.5, 8], [16.5, 3], [33, 3], [35, 8], [35, 15]] }],
    ],
  },
];
