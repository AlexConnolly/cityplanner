import { LevelDef } from '../level';

export const CH1: LevelDef[] = [
  {
    id: 1, chapter: 1, name: 'First Commute',
    blurb: 'A brand new office opened across the river. Everyone drives, but there is no road yet. Drag from the office to the houses to build one.',
    map: [
      '..............~~..............',
      '.....ff.......~~.......ff.....',
      '....fff.......~~~......fff....',
      '...............~~.............',
      '...............~~.............',
      '...............~~.............',
      '...............~~.............',
      '...............~~.............',
      '..............~~..............',
      '..............~~..............',
      '..............~~..............',
      '.............~~...............',
      '.............~~......ff.......',
      '....ff.......~~.....fff.......',
      '...fff.......~~...............',
      '.............~~...............',
    ],
    buildings: [
      ['office', 3, 6, 2, 2, 30],
      ['house', 22, 5, 1, 1, 5], ['house', 24, 5, 1, 1, 5], ['house', 26, 5, 1, 1, 5],
      ['house', 22, 8, 1, 1, 5], ['house', 24, 8, 1, 1, 5], ['house', 26, 8, 1, 1, 5],
    ],
    budget: 40000, star2: 32000, star3: 26000,
    tools: ['road', 'erase'],
    carShare: 1,
    hints: ['Hold the left mouse button and drag from the office to the houses.', 'Right-click and drag to erase.', 'Press Start when you are ready.'],
    solution: [{ draw: 'road', pts: [[5.6, 7], [27.5, 7]] }],
  },
];
