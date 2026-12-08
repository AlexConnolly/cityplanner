import { LevelDef } from '../level';
import { CH1 } from './ch1';
import { CH2 } from './ch2';
import { CH3 } from './ch3';
import { CH4 } from './ch4';
import { CH5 } from './ch5';

export interface Chapter { id: number; name: string; desc: string; }
export const CHAPTERS: Chapter[] = [
  { id: 1, name: 'Small Town', desc: 'Roads, walking and your first traffic jams.' },
  { id: 2, name: 'Growing City', desc: 'Buses, highways and the joy of lanes.' },
  { id: 3, name: 'On the Rails', desc: 'Trains, stations, tunnels and mountains.' },
  { id: 4, name: 'Coast & Islands', desc: 'Ferries, bridges and protected nature.' },
  { id: 5, name: 'Metropolis', desc: 'Planes, intercity trains and everything at once.' },
];

export const LEVELS: LevelDef[] = [...CH1, ...CH2, ...CH3, ...CH4, ...CH5];
export const levelById = (id: number) => LEVELS.find((l) => l.id === id);
