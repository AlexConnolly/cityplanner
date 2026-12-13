const path = require('path');
const { ipcRenderer } = require('electron');
require('bytenode');
window.desktop = { quit: () => ipcRenderer.send('quit') };
window.addEventListener('DOMContentLoaded', () => require(path.join(__dirname, '..', 'dist-desktop', 'game.jsc')));
