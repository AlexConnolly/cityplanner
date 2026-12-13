// Turns dist-desktop/game.js into V8 bytecode. V8 only accepts bytecode made under the same flags, so it is compiled inside a hidden Electron renderer like the one that runs it.
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '..', 'dist-desktop');
const src = path.join(out, 'game.js');
const jsc = path.join(out, 'game.jsc');

if (!process.versions.electron) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
    .replace(/<script type="module"[^>]*><\/script>/, '')
    .replace('</head>', '<link rel="stylesheet" href="game.css">\n</head>');
  fs.writeFileSync(path.join(out, 'index.html'), html);
  const r = require('child_process').spawnSync(require('electron'), [__filename], { stdio: 'inherit' });
  if (r.status !== 0 || !fs.existsSync(jsc)) process.exit(1);
  fs.unlinkSync(src);
  console.log('compiled', fs.statSync(jsc).size, 'bytes of bytecode');
} else {
  const { app, BrowserWindow } = require('electron');
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false } });
    await win.loadURL('data:text/html,<p>');
    await win.webContents.executeJavaScript(`require(${JSON.stringify(require.resolve('bytenode'))}).compileFile({ filename: ${JSON.stringify(src)}, output: ${JSON.stringify(jsc)} })`);
    app.exit(0);
  });
}
