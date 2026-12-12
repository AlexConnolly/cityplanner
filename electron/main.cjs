const { app, BrowserWindow, protocol, net, ipcMain, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const DIST = path.join(__dirname, '..', 'dist');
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
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  const shot = process.env.CF_SHOT;
  if (shot) win.webContents.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, 5000));
    const probe = await win.webContents.executeJavaScript(`Promise.all([fetch('audio/sfx/click.ogg').then((r) => r.status), !!window.desktop, document.querySelectorAll('[data-a=quit]').length, (localStorage.setItem('cf-probe', '1'), localStorage.getItem('cf-probe'))])`);
    require('fs').writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
    console.log('PROBE', JSON.stringify(probe));
    win.webContents.executeJavaScript(`document.querySelector('[data-a=quit]').click()`);
  });
  else win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.on('before-input-event', (_e, i) => {
    if (i.type === 'keyDown' && (i.key === 'F11' || (i.key === 'Enter' && i.alt))) win.setFullScreen(!win.isFullScreen());
  });
  ipcMain.on('quit', () => app.quit());
  win.loadURL('app://game/index.html');
});
app.on('window-all-closed', () => app.quit());
