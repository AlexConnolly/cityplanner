import { LevelDef, BSpec, SolStep } from '../level';
import { MapB, street } from './mapgen';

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
];
