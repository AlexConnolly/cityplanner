import { describe, expect, it } from 'vitest';
import css from '../src/ui/style.css?raw';

const vars = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})/gi)].map((m) => [m[1], m[2]]));
const rule = (sel: string) => {
  const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.#[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`no rule ${sel}`);
  return m[1];
};
const resolve = (v: string) => {
  const m = v.match(/var\(--([\w-]+)\)/);
  return m ? vars[m[1]] : v.trim();
};
const prop = (sel: string, p: string) => {
  const m = rule(sel).match(new RegExp(`(?:^|;|\\s)${p}:\\s*([^;]+)`));
  if (!m) throw new Error(`${sel} has no ${p}`);
  return resolve(m[1]);
};

const lum = (hex: string) => {
  const h = hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1);
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('UI text contrast (WCAG AA)', () => {
  const cases: [string, string, string, number][] = [
    ['primary button', prop('.btn.primary', 'color'), prop('.btn.primary', 'background'), 4.5],
    ['bad button', prop('.btn.bad', 'color'), prop('.btn.bad', 'background'), 4.5],
    ['NEW tag', prop('.rules li .tag', 'color'), prop('.rules li .tag', 'background'), 4.5],
    ['level badge', prop('.lvl .thumb .badge', 'color'), prop('.lvl .thumb .badge', 'background'), 4.5],
    ['invalid tooltip', prop('#tip', 'color'), prop('#tip.bad', 'background'), 4.5],
    ['modal kicker', prop('.modal .kicker', 'color'), vars.paper, 4.5],
    ['level number', prop('.level-chip .lv-num', 'color'), vars.paper, 4.5],
    ['met goal', prop('.goal.ok', 'color'), vars['paper-2'], 4.5],
    ['good stat (24px bold)', prop('.stat.good .v', 'color'), vars['paper-2'], 3],
    ['bad stat (24px bold)', prop('.stat.bad .v', 'color'), vars['paper-2'], 3],
    ['problem text', vars['bad-d'], vars['paper-2'], 4.5],
    ['link', vars.link, vars['paper-2'], 4.5],
  ];
  for (const [name, fg, bg, min] of cases) {
    it(`${name} ≥ ${min}:1`, () => {
      expect(fg, `${name} colour`).toMatch(/^#/);
      expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
    });
  }
});
