import { LevelDef } from '../level';
import { MapB, street, avenue } from './mapgen';

const L57 = (() => {
  const m = new MapB(46, 30, 57).blob(6, 25, 3.5, 2, 'f').blob(40, 4, 3, 1.6, 'f').blob(38, 25, 3, 1.5, 'p').blob(6, 5, 2.4, 1.3, 'p');
  return m.rows();
})();

const L58 = (() => {
  const m = new MapB(60, 30, 58).blob(6, 25, 3.5, 2, 'f').blob(55, 4, 3, 1.6, 'f').blob(25, 25, 2.5, 1.4, 'p').blob(25, 5, 2.5, 1.3, 'p').blob(52, 25, 3, 1.5, 'f');
  return m.rows();
})();

const L67 = (() => {
  const m = new MapB(46, 30, 67).blob(6, 25, 3.5, 2, 'f').blob(40, 25, 3, 1.6, 'f').blob(38, 4, 3, 1.5, 'p').blob(10, 4, 2.4, 1.3, 'p');
  return m.rows();
})();

export const CHJ: LevelDef[] = [
  {
    id: 57, chapter: 4, name: 'Town Square',
    blurb: 'Four streets meet in the old town square, and the council will not have a flyover spoiling it. Everyone wants to go straight on.',
    map: L57,
    zones: [{ rule: 'noRaised', x0: 15, y0: 8, x1: 31, y1: 22 }],
    buildings: [
      ['tower', 2, 12.6, 2, 2, 85], ['tower', 5.5, 12.6, 2, 2, 85],
      ['tower', 20.4, 1, 2, 2, 85], ['tower', 20.4, 4.5, 2, 2, 85],
      ...street('apartment', 37, 15, 3, 2.9, 29, 2, 2),
      ...avenue('apartment', 23, 19.3, 3, 3.4, 28, 2, 2),
    ],
    prebuilt: [
      { draw: 'road', pts: [[1, 15], [45.5, 15]] },
      { draw: 'road', pts: [[23, 0.6], [23, 29.5]] },
    ],
    budget: 12000, star2: 8000, star3: 4000,
    tools: ['road', 'roundabout', 'erase'],
    features: ['raised'],
    carShare: 1,
    departSpread: 16,
    hints: ['At a crossroads, cars crossing each other take turns.', 'Click the crossing with the roundabout tool.'],
    newThings: ['Roundabouts: crossing flows keep moving'],
    solution: [{ stop: 'roundabout', at: [23, 15] }],
    traps: [[]],
  },
  {
    id: 58, chapter: 4, name: 'Three Crossings',
    blurb: 'Main Street crosses three side roads, and offices sit at both ends of town. Only one crossing really jams. Find it.',
    map: L58,
    buildings: [
      ['tower', 2, 12.6, 2, 2, 64], ['tower', 5.5, 12.6, 2, 2, 64],
      ['tower', 15.4, 1, 2, 2, 64], ['tower', 15.4, 4.5, 2, 2, 64],
      ['tower', 41.4, 1, 2, 2, 64], ['tower', 41.4, 4.5, 2, 2, 64],
      ...street('apartment', 49, 15, 3, 2.9, 15, 2, 2),
      ...avenue('apartment', 18, 19.3, 3, 3.4, 15, 2, 2),
      ...avenue('apartment', 31, 19.3, 3, 3.4, 15, 2, 2),
      ...avenue('apartment', 31, 1.5, 3, 3.4, 15, 2, 2),
      ...avenue('apartment', 44, 19.3, 3, 3.4, 15, 2, 2),
    ],
    prebuilt: [
      { draw: 'road', pts: [[1, 15], [59.5, 15]] },
      { draw: 'road', pts: [[18, 0.6], [18, 29.5]] },
      { draw: 'road', pts: [[31, 0.6], [31, 29.5]] },
      { draw: 'road', pts: [[44, 0.6], [44, 29.5]] },
    ],
    budget: 9000, star2: 6000, star3: 3000,
    tools: ['road', 'roundabout', 'erase'],
    carShare: 1,
    departSpread: 16,
    hints: ['Run it once, then open the heat view: the slow crossing glows.', 'The jam is where two big flows of offices meet head on.'],
    solution: [{ stop: 'roundabout', at: [18, 15] }],
    traps: [[], [{ stop: 'roundabout', at: [44, 15] }], [{ stop: 'roundabout', at: [31, 15] }, { stop: 'roundabout', at: [44, 15] }]],
  },
  {
    id: 67, chapter: 4, name: 'Left Turn',
    blurb: 'Half of town drives straight through the junction. The other half has to turn across them.',
    map: L67,
    buildings: [
      ['tower', 40.4, 12.2, 2, 2, 90], ['tower', 43.9, 12.2, 2, 2, 90],
      ...street('apartment', 2, 15, 3, 3, 30, 2, 2),
      ['tower', 2, 22, 2, 2, 90], ['tower', 5.5, 22, 2, 2, 90],
      ...avenue('apartment', 23, 1.5, 3, 3.4, 30, 2, 2),
    ],
    prebuilt: [
      { draw: 'road', pts: [[1, 15], [45.5, 15]] },
      { draw: 'road', pts: [[23, 0.6], [23, 15]] },
      { draw: 'road', pts: [[12, 15], [12, 21], [1, 21]] },
    ],
    budget: 12000, star2: 8000, star3: 4000,
    tools: ['road', 'roundabout', 'erase'],
    carShare: 1,
    departSpread: 16,
    hints: ['Cars turning across oncoming traffic wait for a gap.', 'On a roundabout, nobody waits to turn.'],
    newThings: ['Turning across traffic means waiting for a gap'],
    solution: [{ stop: 'roundabout', at: [23, 15] }],
    traps: [[]],
  },
];
