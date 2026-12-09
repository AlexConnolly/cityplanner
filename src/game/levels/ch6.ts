import { LevelDef } from '../level';
import { MapB, street } from './mapgen';

const L52 = new MapB(42, 20, 52).blob(20, 10, 5, 4.5, '~').blob(10, 17, 3, 1.3, 'f').blob(32, 2.5, 3, 1.2, ',').rows();
const L51 = new MapB(40, 18, 51).blob(14, 3, 4, 1.4, 'f').blob(14, 15, 4, 1.4, ',').blob(30, 9, 2.5, 1, ',').rows();

export const CH6: LevelDef[] = [
  {
    id: 51, chapter: 6, name: 'Pedal Power',
    blurb: 'Everyone here drives the short hop home, and the town has an emissions cap. Plenty of them own a bike. Give them a cycleway and they will leave the car.',
    map: L51,
    buildings: [['office', 3, 6.6, 2, 2, 200], ...street('house', 21, 5, 6, 2.8, 9), ...street('house', 21, 13, 6, 2.8, 8)],
    prebuilt: [
      { draw: 'road', pts: [[2.5, 9], [19, 9]] },
      { draw: 'road', pts: [[19, 9], [19, 5], [38, 5]] },
      { draw: 'road', pts: [[19, 9], [19, 13], [38, 13]] },
    ],
    maxCo2: 4600,
    budget: 40000, star2: 24000, star3: 18000,
    tools: ['road', 'path', 'cycle', 'erase'],
    carShare: 1, carChoice: true,
    bikeShare: 0.45,
    hints: ['Riders go three times walking pace on a cycleway. They still have to reach it from the door.', 'A rider picks the bike only when it beats the car, queue and all.'],
    newThings: ['Cycleways: bike owners ride when it is dry'],
    solution: [
      { draw: 'cycle', pts: [[3.5, 6], [18, 6.2], [21, 9], [30, 9]] },
    ],
    traps: [[], [{ draw: 'path', pts: [[3.5, 6], [18, 6.2], [21, 9], [38, 9]] }]],
  },
  {
    id: 52, chapter: 6, name: 'Dock Life',
    blurb: 'The road home loops all the way round the lake, and the office car park has one way out. Few people own a bike, but plenty would hire one. Mind the docks: they run dry.',
    map: L52,
    buildings: [['office', 3, 8.6, 2, 2, 180], ...street('house', 30, 7, 3, 2.8, 15), ...street('house', 30, 14, 3, 2.8, 15)],
    prebuilt: [
      { draw: 'road', pts: [[4, 8.2], [4, 2.5], [39, 2.5], [39, 7]] },
      { draw: 'road', pts: [[39, 7], [39, 14]] },
      { draw: 'road', pts: [[29, 7], [39, 7]] },
      { draw: 'road', pts: [[29, 14], [39, 14]] },
    ],
    maxCo2: 7350,
    budget: 70000, star2: 56000, star3: 50000,
    tools: ['road', 'path', 'cycle', 'dock', 'erase'],
    carShare: 1, carChoice: true,
    bikeShare: 0.1,
    rentShare: 0.6,
    hints: ['Docks near the office empty as rush hour goes on. A dock holds 10 bikes.', 'Hired bikes end up at the dock nearest home.'],
    newThings: ['Bike docks: hire bikes for people without one'],
    solution: [
      { draw: 'cycle', pts: [[5.5, 10.5], [28, 10.5], [38, 10.5]] },
      { stop: 'dock', at: [6.5, 10.5] },
      { stop: 'dock', at: [8.3, 10.5] },
      { stop: 'dock', at: [10.1, 10.5] },
      { stop: 'dock', at: [11.9, 10.5] },
      { stop: 'dock', at: [31, 10.5] },
      { stop: 'dock', at: [35, 10.5] },
    ],
    traps: [[], [
      { draw: 'cycle', pts: [[5.5, 10.5], [28, 10.5], [38, 10.5]] },
      { stop: 'dock', at: [6.5, 10.5] },
      { stop: 'dock', at: [31, 10.5] },
      { stop: 'dock', at: [35, 10.5] },
    ]],
  },
];
