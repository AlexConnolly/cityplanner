import { LevelDef } from '../level';
import { MapB, street } from './mapgen';

const L31 = new MapB(44, 18, 31).line([[21, -1], [22, 9], [21, 19]], 12, 's', 0.6).line([[21, -1], [22, 9], [21, 19]], 9.5, '~', 0.6).blob(6, 15, 4, 1.6, 'f').blob(38, 2, 4, 1.4, 'f').rows();
const L32 = new MapB(50, 20, 32).line([[25, -1], [24, 10], [26, 21]], 15.5, 's', 0.6).line([[25, -1], [24, 10], [26, 21]], 14, '~', 0.6).blob(6, 16, 4, 2, 'f').blob(44, 2, 4, 1.4, ',').rows();
const L33 = (() => {
  const m = new MapB(50, 22, 33, '~');
  m.blob(2, 11, 11.5, 15, 's').blob(2, 11, 10.5, 14, '.').blob(24, 8, 6.5, 4.5, 's').blob(24, 8, 5.5, 3.6, '.').blob(41, 14, 8, 5.5, 's').blob(41, 14, 7, 4.6, '.');
  m.blob(4, 19, 3, 1.5, 'f').blob(44, 11, 2, 1, 'f');
  return m.rows();
})();

const L34 = new MapB(46, 20, 34).line([[23, 9.5], [22, 14], [23.5, 21]], 12, 'f', 0.8).blob(8, 17, 3, 1.3, ',').blob(40, 3, 3, 1.2, 'f').rows();
const L35 = (() => {
  const m = new MapB(50, 22, 35);
  m.line([[25, -1], [24.5, 6], [25, 11]], 4.5, 's', 0.5).blob(25, 21, 13, 10, 's').line([[25, -1], [24.5, 6], [25, 11]], 3, '~', 0.5).blob(25, 21, 12, 9.5, '~');
  m.blob(6, 3, 4, 1.6, 'f').blob(44, 3, 4, 1.4, ',');
  return m.rows();
})();
const L36 = (() => {
  const m = new MapB(46, 22, 36, '~');
  m.blob(0, 11, 21, 16, 's').blob(0, 11, 20, 15, '.').blob(35, 11, 10, 9, 's').blob(35, 11, 9, 8, '.');
  m.blob(6, 18, 3, 1.5, 'f').blob(40, 6, 2.5, 1.5, 'p').blob(41, 16, 2.5, 1.4, 'f');
  return m.rows();
})();
const L37 = (() => {
  const m = new MapB(50, 24, 37);
  m.blob(24, -3, 11.5, 20.5, 's').blob(24, -3, 10.5, 19.5, '~').blob(44, 5, 3, 2, 'f').blob(6, 19, 4, 1.5, 'f').blob(26, 21, 4, 1.3, ',');
  return m.rows();
})();
const L38 = new MapB(46, 20, 38).line([[23, -1], [22.5, 10], [23.5, 21]], 6.5, 's', 0.4).line([[23, -1], [22.5, 10], [23.5, 21]], 5, '~', 0.4).blob(8, 16, 4, 1.8, 'f').blob(38, 3, 4, 1.3, 'f').rows();
const L39 = (() => {
  const m = new MapB(52, 26, 39, '~');
  m.blob(-2, 13, 11, 18, 's').blob(-2, 13, 10, 17, '.');
  m.blob(23, 5, 6, 3.6, 's').blob(23, 5, 5, 2.8, '.');
  m.blob(41, 10, 7, 4, 's').blob(41, 10, 6, 3.2, '.');
  m.blob(28, 20, 7, 4, 's').blob(28, 20, 6, 3.2, '.');
  m.blob(3, 22, 3, 2, 'f').blob(44, 9, 1.5, 1, 'f');
  return m.rows();
})();
const L40 = (() => {
  const m = new MapB(56, 28, 40);
  m.blob(46, 9, 11, 9, 's').blob(46, 9, 10, 8, '~').blob(48, 8, 5.5, 4, 's').blob(48, 8, 4.5, 3.2, '.');
  m.line([[30, 18], [42, 22], [57, 21]], 2.4, '~', 0.5);
  m.blob(22, 6, 6, 3, 'f').blob(12, 23, 5, 2, 'f');
  return m.rows();
})();

export const CH4: LevelDef[] = [
  {
    id: 31, chapter: 4, name: 'First Ferry',
    blurb: 'The office is on one side of the bay, everyone lives on the other. No bridge, no problem: piers and a ferry.',
    map: L31,
    buildings: [['office', 11, 7, 2, 2, 102], ...street('apartment', 30, 9, 3, 3, 17, 2, 2)],
    budget: 30000, star2: 24000, star3: 20000,
    tools: ['path', 'pier', 'line', 'erase'],
    carShare: 0,
    hints: ['Place a pier on each shore, then join them with the Lines tool.', 'Each ferry carries 50 people.'],
    newThings: ['Piers and ferries'],
    solution: [
      { stop: 'pier', at: [16.5, 8.5] },
      { stop: 'pier', at: [27.5, 8.5] },
      { line: 'ferry', stops: [[16.5, 8.5], [27.5, 8.5]], vehicles: 1 },
    ],
    traps: [[]],
  },
  {
    id: 32, chapter: 4, name: 'Bridge or Boat',
    blurb: 'A wide estuary, and nobody here drives. A bridge would carry walkers, but bridges over water cost three times as much. Ferries are cheap, if a little slow.',
    map: L32,
    buildings: [['office', 11, 8, 2, 2, 160], ...street('house', 35, 7, 5, 2.4, 8), ...street('house', 35, 13, 5, 2.4, 8)],
    budget: 60000, star2: 45000, star3: 39000,
    tools: ['road', 'path', 'pier', 'line', 'erase'],
    carShare: 0,
    hints: ['Roads over water become bridges automatically.', 'Count the cost: piers and boats against a long bridge.'],
    solution: [
      { stop: 'pier', at: [16.5, 9.5] },
      { stop: 'pier', at: [31.5, 10.5] },
      { line: 'ferry', stops: [[16.5, 9.5], [31.5, 10.5]], vehicles: 3 },
      { draw: 'path', pts: [[32, 10.3], [47, 10.3]] },
    ],
    traps: [[], [{ draw: 'road', pts: [[12, 10.6], [47, 10.3]] }]],
  },
  {
    id: 33, chapter: 4, name: 'Island Hopping',
    blurb: 'Two little islands, one ferry company. One line must call at both.',
    map: L33,
    buildings: [['office', 5, 10, 2, 2, 140], ...street('apartment', 21.5, 8.5, 2, 3, 16, 2, 2), ...street('apartment', 37, 14.5, 2, 3, 19, 2, 2)],
    limits: { lines: 1 },
    budget: 48000, star2: 39000, star3: 33000,
    tools: ['path', 'pier', 'line', 'erase'],
    carShare: 0,
    hints: ['A line can call at as many piers as you like, in order.'],
    solution: [
      { stop: 'pier', at: [11.5, 10.5] },
      { stop: 'pier', at: [20.5, 11.5] },
      { stop: 'pier', at: [33.5, 13.5] },
      { line: 'ferry', stops: [[11.5, 10.5], [20.5, 11.5], [33.5, 13.5]], vehicles: 2 },
    ],
    traps: [[]],
  },
{
    id: 34, chapter: 4, name: 'Old Forest',
    blurb: 'An ancient wood stands between the office and the village. The council will let you fell a handful of trees, no more.',
    map: L34,
    buildings: [['office', 4, 9, 2, 2, 140], ...street('house', 33, 9, 5, 2.4, 7), ...street('house', 33, 15, 5, 2.4, 7)],
    maxTrees: 8,
    budget: 110000, star2: 90000, star3: 78000,
    tools: ['road', 'bus', 'line', 'erase'],
    features: ['raised'],
    carShare: 0.7,
    hints: ['Cutting straight through is cheap but fells far too many trees.', 'The wood thins out at its northern end.'],
    newThings: ['Tree limits: protect the forest'],
    solution: [
      { draw: 'road', pts: [[7, 11.6], [7, 1.2]] },
      { draw: 'road', pts: [[7, 1.2], [31, 1.2]] },
      { draw: 'road', pts: [[31, 1.2], [31, 15]] },
      { draw: 'road', pts: [[31, 9], [45, 9]] },
      { draw: 'road', pts: [[31, 15], [45, 15]] },
      { stop: 'bus', at: [7, 9] },
      { stop: 'bus', at: [37, 9] },
      { stop: 'bus', at: [37, 15] },
      { line: 'bus', stops: [[7, 9], [37, 9], [37, 15]], vehicles: 2 },
    ],
    traps: [[], [
      { draw: 'road', pts: [[7, 11.6], [7, 9]] },
      { draw: 'road', pts: [[7, 9], [45, 9]] },
      { draw: 'road', pts: [[31, 9], [31, 15]] },
      { draw: 'road', pts: [[31, 15], [45, 15]] },
      { stop: 'bus', at: [7, 10.5] },
      { stop: 'bus', at: [37, 9] },
      { stop: 'bus', at: [37, 15] },
      { line: 'bus', stops: [[7, 10.5], [37, 9], [37, 15]], vehicles: 2 },
    ]],
  },
  {
    id: 35, chapter: 4, name: 'Harbour Mouth',
    blurb: 'Tall ships use the harbour, so nothing can be built across it. Upstream the river is narrow, but it is a long way round.',
    map: L35,
    zones: [{ rule: 'noBuild', x0: 15, y0: 12, x1: 37, y1: 22 }],
    buildings: [['office', 5, 14, 2, 2, 224], ...street('apartment', 38, 13, 3, 3.2, 20, 2, 2), ...street('house', 39, 19.2, 4, 2.2, 13, 1, 1)],
    limits: { vehicles: 3 },
    budget: 150000, star2: 125000, star3: 113000,
    tools: ['road', 'path', 'pier', 'line', 'erase'],
    carShare: 0.8, carChoice: true,
    hints: ['Ferries can sail where bridges cannot.', 'Only two boats are allowed. Drivers can take the long way round.'],
    solution: [
      { draw: 'road', pts: [[7.6, 16.5], [7.6, 3]] },
      { draw: 'road', pts: [[7.6, 3], [48.5, 3]] },
      { draw: 'road', pts: [[48.5, 3], [48.5, 19.2]] },
      { draw: 'road', pts: [[37.2, 13], [48.5, 13]] },
      { draw: 'road', pts: [[38.2, 19.2], [48.5, 19.2]] },
      { stop: 'pier', at: [13.5, 16.5] },
      { stop: 'pier', at: [37.5, 17.5] },
      { line: 'ferry', stops: [[13.5, 16.5], [37.5, 17.5]], vehicles: 3 },
    ],
    traps: [[]],
  },
  {
    id: 36, chapter: 4, name: 'Car-free Island',
    blurb: 'The islanders banned cars years ago. They still need to get home from work on the mainland.',
    map: L36,
    zones: [{ rule: 'noCars', x0: 24, y0: 1, x1: 46, y1: 21 }],
    buildings: [['office', 6, 9, 2, 2, 152], ...street('house', 30, 9, 4, 2.4, 9), ...street('house', 30, 14, 4, 2.4, 10)],
    budget: 95000, star2: 76000, star3: 66000,
    tools: ['road', 'bus', 'path', 'pier', 'line', 'erase'],
    carShare: 0.7,
    hints: ['Car owners take the ferry or the bus when they cannot drive.', 'Buses are allowed in no-car zones.'],
    solution: [
      { draw: 'road', pts: [[8.6, 9], [40, 9]] },
      { draw: 'road', pts: [[27, 9], [27, 14]] },
      { draw: 'road', pts: [[27, 14], [40, 14]] },
      { stop: 'bus', at: [10, 9] },
      { stop: 'bus', at: [32, 9] },
      { stop: 'bus', at: [32, 14] },
      { line: 'bus', stops: [[10, 9], [32, 9], [32, 14]], vehicles: 3 },
    ],
    traps: [[]],
  },
  {
    id: 37, chapter: 4, name: 'Storm Coast',
    blurb: 'A storm is rolling in off the sea, and the harbour arena has a show at 6:10. Workers ferry home across the bay while a hundred and fifty fans ferry the other way. Once the rain starts, nobody wants to walk far.',
    map: L37,
    forecast: [[0, 'clear'], [30, 'rain']],
    newThings: ['Weather can change during rush hour: check the forecast'],
    buildings: [['office', 11, 4.4, 2, 2, 200], ['arena', 11.5, 0.6, 4, 3, 0], ...street('house', 38, 14, 4, 2.4, 12), ...street('house', 38, 19, 4, 2.4, 13)],
    fans: 150,
    fanSpread: 20,
    showTime: 70,
    budget: 130000, star2: 115000, star3: 106000,
    tools: ['road', 'bus', 'path', 'pier', 'line', 'erase'],
    carShare: 0,
    hints: ['People change between ferry and bus when the stops are close together.', 'In the rain every step counts: put stops beside the doors, the arena door too.'],
    solution: [
      { draw: 'road', pts: [[35.5, 8.5], [36.6, 8.5]] },
      { draw: 'road', pts: [[36.6, 8.5], [36.6, 19]] },
      { draw: 'road', pts: [[36.6, 14], [47, 14]] },
      { draw: 'road', pts: [[36.6, 19], [47, 19]] },
      { stop: 'pier', at: [14.5, 4.5] },
      { stop: 'pier', at: [15.5, 6.5] },
      { stop: 'pier', at: [34.5, 7.5] },
      { line: 'ferry', stops: [[14.5, 4.5], [15.5, 6.5], [34.5, 7.5]], vehicles: 4 },
      { stop: 'bus', at: [36.6, 9.2] },
      { stop: 'bus', at: [39.5, 14] },
      { stop: 'bus', at: [44, 14] },
      { stop: 'bus', at: [39.5, 19] },
      { stop: 'bus', at: [44, 19] },
      { line: 'bus', stops: [[36.6, 9.2], [39.5, 14], [44, 14]], vehicles: 3 },
      { line: 'bus', stops: [[36.6, 9.2], [39.5, 19], [44, 19]], vehicles: 3 },
    ],
    traps: [[
        { stop: 'pier', at: [15.5, 6.5] },
        { stop: 'pier', at: [34.5, 7.5] },
        { line: 'ferry', stops: [[15.5, 6.5], [34.5, 7.5]], vehicles: 3 },
        { draw: 'road', pts: [[35.5, 8.5], [36.6, 8.5]] },
        { draw: 'road', pts: [[36.6, 8.5], [36.6, 19]] },
        { draw: 'road', pts: [[36.6, 14], [47, 14]] },
        { draw: 'road', pts: [[36.6, 19], [47, 19]] },
        { stop: 'bus', at: [36.6, 10] },
        { stop: 'bus', at: [41, 14] },
        { stop: 'bus', at: [41, 19] },
        { line: 'bus', stops: [[36.6, 10], [41, 14], [41, 19]], vehicles: 6 },
    ]],
    trapWhy: ['stop'],
  },
  {
    id: 38, chapter: 4, name: 'Lifting Bridge',
    blurb: 'A tall ship comes up the river at quarter past five and the bridge lifts to let it through. It will not come down for a long time.',
    map: L38,
    zones: [
      { rule: 'closure', x0: 19, y0: 9, x1: 27, y1: 12, from: 15, to: 75 },
      { rule: 'noBuild', x0: 20, y0: 0, x1: 25, y1: 9 },
      { rule: 'noBuild', x0: 20, y0: 12, x1: 25, y1: 20 },
    ],
    buildings: [['office', 12, 7.6, 2, 2, 200], ...street('apartment', 28, 10.5, 5, 3, 20, 2, 2)],
    prebuilt: [{ draw: 'road', pts: [[3, 10.5], [45, 10.5]] }],
    budget: 45000, star2: 33000, star3: 28000,
    tools: ['road', 'path', 'pier', 'line', 'erase'],
    carShare: 0.6, carChoice: true,
    hints: ['The road and bridge are already built. Plan for the hour when the bridge is up.'],
    newThings: ['Some roads are already built'],
    solution: [
      { stop: 'pier', at: [19.5, 8.5] },
      { stop: 'pier', at: [25.5, 8.5] },
      { line: 'ferry', stops: [[19.5, 8.5], [25.5, 8.5]], vehicles: 2 },
    ],
    traps: [[]],
  },
  {
    id: 39, chapter: 4, name: 'Archipelago',
    blurb: 'Three islands, one office, and the ferry company can only run two routes.',
    map: L39,
    buildings: [['office', 3, 12, 2, 2, 204], ...street('apartment', 20.5, 5.5, 2, 3, 17, 2, 1.5), ...street('apartment', 38, 10.5, 2, 3, 17, 2, 1.5), ...street('apartment', 25, 20.5, 2, 3, 17, 2, 1.5)],
    limits: { lines: 2, vehicles: 5 },
    budget: 85000, star2: 72000, star3: 62000,
    tools: ['path', 'pier', 'line', 'erase'],
    carShare: 0,
    hints: ['Two routes, three islands: one route has to call at two of them.'],
    solution: [
      { stop: 'pier', at: [8.5, 12.5] },
      { stop: 'pier', at: [19.5, 7.5] },
      { stop: 'pier', at: [34.5, 10.5] },
      { stop: 'pier', at: [21.5, 19.5] },
      { line: 'ferry', stops: [[8.5, 12.5], [19.5, 7.5], [34.5, 10.5]], vehicles: 3 },
      { line: 'ferry', stops: [[8.5, 12.5], [21.5, 19.5]], vehicles: 2 },
    ],
    traps: [[]],
  },
  {
    id: 40, chapter: 4, name: 'Coastal Capital',
    blurb: 'The capital wraps around a bay: suburbs to the south, an island quarter across the water and an old forest in the middle. Everything you have learned, all at once.',
    map: L40,
    maxTrees: 10,
    buildings: [
      ['office', 4, 8, 2, 2, 180], ['office', 4, 13, 2, 2, 160],
      ...street('apartment', 45.5, 8.5, 2, 3, 28, 2, 1.5), ...street('house', 30, 25, 6, 2.4, 12), ...street('apartment', 14, 25, 3, 3, 14, 2, 1.5),
    ],
    budget: 220000, star2: 178000, star3: 157000,
    tools: ['road', 'highway', 'rail', 'path', 'bus', 'station', 'pier', 'line', 'erase'],
    features: ['raised'],
    carShare: 0.5,
    hints: ['Split the city: each district wants a different kind of transport.'],
    solution: [
      { draw: 'road', pts: [[7, 7], [7, 19]] },
      { draw: 'road', pts: [[7, 11.5], [51, 11.5]] },
      { draw: 'road', pts: [[7, 19], [26, 19]] },
      { draw: 'road', pts: [[26, 19], [26, 25]] },
      { draw: 'road', pts: [[12.5, 25], [44, 25]] },
      { draw: 'road', pts: [[51.4, 11.5], [51.4, 8.5], [44.6, 8.5]] },
      { stop: 'bus', at: [7, 12.5] },
      { stop: 'bus', at: [47, 11.5] },
      { line: 'bus', stops: [[7, 12.5], [47, 11.5]], vehicles: 3 },
      { stop: 'bus', at: [7, 16] },
      { stop: 'bus', at: [18, 25] },
      { stop: 'bus', at: [32, 25] },
      { stop: 'bus', at: [41, 25] },
      { line: 'bus', stops: [[7, 16], [18, 25], [32, 25], [41, 25]], vehicles: 5 },
    ],
    traps: [[]],
  },
];
