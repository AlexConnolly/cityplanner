import { LevelDef } from '../level';
import { CH1 } from './ch1';
import { CH2 } from './ch2';
import { CH3 } from './ch3';
import { CH4 } from './ch4';
import { CH5 } from './ch5';
import { CH6 } from './ch6';
import { CHJ } from './junctions';
import { CHF } from './fast';
import { CHM } from './mega';

export interface Chapter { id: number; name: string; desc: string; }
export const CHAPTERS: Chapter[] = [
  { id: 1, name: 'Small Town', desc: 'Roads, walking and your first traffic jams.' },
  { id: 2, name: 'Two Wheels', desc: 'Cycleways, bike docks and cleaner air.' },
  { id: 3, name: 'Growing City', desc: 'Buses, highways and the joy of lanes.' },
  { id: 4, name: 'Junctions', desc: 'Crossroads, flyovers and roundabouts.' },
  { id: 5, name: 'On the Rails', desc: 'Trains, stations, and mountain gaps.' },
  { id: 6, name: 'Coast & Islands', desc: 'Ferries, bridges and protected nature.' },
  { id: 7, name: 'Metropolis', desc: 'Planes, intercity trains, clean power and everything at once.' },
  { id: 8, name: 'Fast Lines', desc: 'Express trains, split lines and zero carbon.' },
  { id: 9, name: 'Mega Cities', desc: 'Thousands of commuters, and the grand finale.' },
];

/** Play order. A level's id only keys its save and seeds its world; the number players see is its place here. */
/** Web demo build (VITE_DEMO=1): only chapters 1-2 are compiled in; the rest never reach the bundle. */
export const DEMO = import.meta.env?.VITE_DEMO === '1';
export const LEVELS: LevelDef[] = DEMO ? [...CH1, ...CH6] : [...CH1, ...CH6, ...CH2, ...CH5.filter((l) => l.chapter === 4), ...CHJ, ...CH3, ...CH4, ...CH5.slice(0, -1).filter((l) => l.chapter !== 4), ...CHF, ...CHM, ...CH5.slice(-1)];
export const levelById = (id: number) => LEVELS.find((l) => l.id === id);
export const levelNum = (def: LevelDef) => LEVELS.indexOf(def) + 1;
export const nextLevel = (def: LevelDef): LevelDef | undefined => LEVELS[LEVELS.indexOf(def) + 1];
