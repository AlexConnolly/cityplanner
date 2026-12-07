import './ui/style.css';
import { App } from './ui/app';

async function boot() {
  try {
    await Promise.all([document.fonts.load('20px Pix'), document.fonts.load('20px Nunito'), document.fonts.load('900 20px Nunito')]);
  } catch {
    /* fonts are optional */
  }
  const app = new App();
  (window as unknown as { app: App }).app = app;
  document.getElementById('loading')?.remove();
}
boot();
