import './ui/style.css';
import { App } from './ui/app';
import { levelById } from './game/levels';
import { applySteps } from './game/level';

async function boot() {
  try {
    await Promise.all([document.fonts.load('20px Pix'), document.fonts.load('20px Nunito'), document.fonts.load('900 20px Nunito')]);
  } catch {
    /* fonts are optional */
  }
  const app = new App();
  (window as unknown as { app: App }).app = app;
  document.getElementById('loading')?.remove();
  // dev: ?level=N opens a level, &sol=1 also builds its reference solution, &trap=N builds trap N
  const q = new URLSearchParams(location.search);
  const def = levelById(Number(q.get('level')));
  if (def) {
    if (q.get('weather')) def.weather = q.get('weather') as typeof def.weather;
    app.startLevel(def, false);
    const steps = q.has('trap') ? def.traps?.[Number(q.get('trap'))] : q.has('sol') ? def.solution : undefined;
    if (steps) {
      const g = app.game!;
      applySteps(g.world, g.plan, def, steps);
      g.afterEdit();
      app.closeTopModal();
    }
  }
}
boot();
