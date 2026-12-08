// npx tsx tools/ascii.ts <level>  — prints the level map with buildings (O office, H home) and the solution's lines (=)
import { LEVELS } from '../src/game/levels';
import { makeWorld, applySteps } from '../src/game/level';
import { Plan } from '../src/sim/plan';

const def = LEVELS[Number(process.argv[2]) - 1];
const w = makeWorld(def);
const g = def.map.map((r) => r.split(''));
for (const b of w.buildings) for (let y = Math.floor(b.y); y < b.y + b.d; y++) for (let x = Math.floor(b.x); x < b.x + b.w; x++) if (g[y]?.[x]) g[y][x] = b.workers ? 'O' : 'H';
if (process.argv[3] === 'sol') {
  const plan = new Plan();
  try { applySteps(w, plan, def, def.solution); } catch (e) { console.log(String(e)); }
  const used: Record<string, number> = {};
  for (const e of plan.net.edges.values()) used[e.kind] = (used[e.kind] ?? 0) + e.len;
  console.log('length by kind', Object.fromEntries(Object.entries(used).map(([k, v]) => [k, v.toFixed(1)])));
  for (const e of plan.net.edges.values()) for (const p of e.pts) { const r = g[Math.floor(p.y)]; if (r && r[Math.floor(p.x)] !== undefined) r[Math.floor(p.x)] = p.h > 0.3 ? '#' : '='; }
}
console.log(`L${def.id} ${def.name} ${w.W}x${w.H}`);
console.log('   ' + Array.from({ length: w.W }, (_, i) => (i % 10 === 0 ? String(i / 10) : ' ')).join(''));
g.forEach((r, y) => console.log(String(y).padStart(2) + ' ' + r.join('')));
