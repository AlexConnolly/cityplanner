import { LevelDef } from '../level';
import { MapB, street, avenue } from './mapgen';

const L57 = (() => {
  const m = new MapB(46, 30, 57).blob(6, 25, 3.5, 2, 'f').blob(40, 4, 3, 1.6, 'f').blob(38, 25, 3, 1.5, 'p').blob(6, 5, 2.4, 1.3, 'p');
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
];
