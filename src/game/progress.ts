import { PlanJSON } from './level';
import { LEVELS } from './levels';

export interface LevelProgress {
  stars: number;
  bestCost: number;
  done: boolean;
}

export interface Settings {
  music: number;
  sfx: number;
  edgePan: boolean;
  showFps: boolean;
}

interface Save {
  levels: Record<number, LevelProgress>;
  designs: Record<number, PlanJSON>;
  settings: Settings;
  seenIntro: boolean;
  /** The level played last: the career map opens on it, or on the next open one once it is cleared. */
  last?: number;
}

const KEY = 'cityplanner.save.v1';

function load(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.levels) return { designs: {}, seenIntro: false, ...s, settings: { ...defaults(), ...s.settings } };
  } catch {
    /* corrupt save: start fresh */
  }
  return { levels: {}, designs: {}, settings: defaults(), seenIntro: false };
}

function defaults(): Settings {
  return { music: 0.6, sfx: 0.8, edgePan: false, showFps: false };
}

export const save: Save = load();

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* storage full or blocked */
  }
}

export function record(id: number, stars: number, cost: number) {
  const p = save.levels[id] ?? { stars: 0, bestCost: Infinity, done: false };
  const firstClear = !p.done && stars > 0;
  if (stars > 0) p.done = true;
  p.stars = Math.max(p.stars, stars);
  if (stars > 0) p.bestCost = Math.min(p.bestCost, cost);
  save.levels[id] = p;
  persist();
  return firstClear;
}

export function totalStars() {
  return Object.values(save.levels).reduce((s, p) => s + p.stars, 0);
}

/** A level is open once one of the two before it in play order is cleared (you may skip one). */
export function unlocked(id: number) {
  const i = LEVELS.findIndex((l) => l.id === id);
  if (i < 2) return true;
  return !!(save.levels[LEVELS[i - 1].id]?.done || save.levels[LEVELS[i - 2].id]?.done);
}

export const RANKS: [number, string][] = [
  [0, 'Intern Planner'],
  [6, 'Junior Planner'],
  [18, 'Transport Planner'],
  [36, 'Senior Planner'],
  [60, 'Lead Planner'],
  [90, 'Chief Planner'],
  [120, 'City Architect'],
  [145, 'Living Legend'],
];

export function rank(stars = totalStars()) {
  let r = RANKS[0][1];
  for (const [n, name] of RANKS) if (stars >= n) r = name;
  return r;
}

export function nextRank(stars = totalStars()) {
  for (const [n, name] of RANKS) if (stars < n) return { at: n, name };
  return null;
}
