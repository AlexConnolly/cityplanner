const { app, BrowserWindow, protocol, net, ipcMain, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const DIST = path.join(__dirname, '..', 'dist-desktop');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1024, minHeight: 640,
    backgroundColor: '#24324a', title: 'Commuter Fever', show: false,
    // the game runs from the preload as V8 bytecode, so the preload shares the page's world; only bundled app:// files are ever loaded
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: false, sandbox: false, backgroundThrottling: !process.env.CF_PERF },
  });
  // CF_PERF=65,63: play each level's reference design at top speed in the hidden window and print frame times
  const perf = process.env.CF_PERF;
  if (perf) {
    (async () => {
      for (const id of perf.split(',')) {
        await win.loadURL(`app://game/index.html?level=${id}&sol=1`);
        await new Promise((r) => setTimeout(r, 2500));
        const r = await win.webContents.executeJavaScript(`(async () => {
          const s = (ms) => new Promise((r) => setTimeout(r, ms));
          document.querySelector('.modal [data-a=go]')?.click(); await s(400);
          const g = app.game, js = [], gap = [];
          const u = g.update.bind(g), rd = g.render.bind(g);
          let t0 = 0, last = 0;
          g.update = (dt) => { t0 = performance.now(); u(dt); };
          g.render = () => { rd(); const n = performance.now(); js.push(n - t0); if (last) gap.push(n - last); last = n; };
          document.querySelector('[data-a=start]').click(); await s(1500);
          g.speed = 8; js.length = 0; gap.length = 0; last = 0; await s(8000);
          const q = (a) => { a.sort((x, y) => x - y); return [a[a.length >> 1], a[Math.floor(a.length * 0.95)], a[a.length - 1]].map((v) => +v.toFixed(1)); };
          return { frames: gap.length, js: q(js), gap: q(gap), over20: js.filter((v) => v > 20).length, gpu: (() => { const c = document.createElement('canvas').getContext('webgl'); const d = c && c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; })() };
        })()`);
        console.log('PERF', id, JSON.stringify(r));
      }
      app.quit();
    })();
  }
  const shot = process.env.CF_SHOT;
  if (shot) win.webContents.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, 5000));
    const probe = await win.webContents.executeJavaScript(`Promise.all([fetch('audio/sfx/click.ogg').then((r) => r.status), !!window.desktop, document.querySelectorAll('[data-a=quit]').length, (localStorage.setItem('cf-probe', '1'), localStorage.getItem('cf-probe'))])`);
    require('fs').writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
    const sheet = await win.webContents.executeJavaScript(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); document.querySelector('[data-a=play]').click(); await s(4000); document.querySelector('[data-a=all]').click(); await s(800); return document.querySelectorAll('.sheet .at').length; })()`);
    require('fs').writeFileSync(shot.replace(/\.png$/, '-sheet.png'), (await win.webContents.capturePage()).toPNG());
    probe.push(sheet);
    console.log('PROBE', JSON.stringify(probe));
    app.quit();
  });
  else win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.on('before-input-event', (_e, i) => {
    if (i.type === 'keyDown' && (i.key === 'F11' || (i.key === 'Enter' && i.alt))) win.setFullScreen(!win.isFullScreen());
  });
  ipcMain.on('quit', () => app.quit());
  if (!perf) win.loadURL('app://game/index.html');
});
app.on('window-all-closed', () => app.quit());
