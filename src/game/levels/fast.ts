import { LevelDef } from '../level';
import { MapB, street, avenue } from './mapgen';

const L60 = (() => {
  const m = new MapB(66, 30, 60).line([[29, -1], [28, 15], [30, 31]], 3, '~', 0.5);
  m.blob(18, 5, 5, 2.2, '^').blob(40, 25, 5, 2, '^').blob(12, 25, 4, 1.5, 'f').blob(40, 5, 4, 1.5, 'f').line([[57.5, -1], [57, 15], [58, 31]], 2.2, '~', 0.4).blob(64, 15, 1.5, 4, 'f');
  return m.rows();
})();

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
];
