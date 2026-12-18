// How the window opens (Settings > Layout and Startup): a normal window, maximized, or full screen,
// kept in window.json in the data folder because the main process needs it before the
// page has loaded. F11 switches full screen on and off at any time.
//
//   readStart()                      'normal' | 'maximized' | 'fullscreen'
//   applyStart(win)                  call right after creating the window
//   registerWindowMode({ getWindow }) IPC:
//     window:getStart -> mode         window:setStart mode -> mode
//     window:isFullScreen -> bool     window:setFullScreen bool -> bool
//     sends window:fullScreen bool to the page when it changes

const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const MODES = ['normal', 'maximized', 'fullscreen'];
const file = () => path.join(app.getPath('userData'), 'window.json');

function readStart() {
  try {
    const saved = JSON.parse(fs.readFileSync(file(), 'utf8'));
    return MODES.includes(saved.start) ? saved.start : 'normal';
  } catch { return 'normal'; }
}

function applyStart(win) {
  const mode = readStart();
  if (mode === 'fullscreen') win.setFullScreen(true);
  else if (mode === 'maximized') win.maximize();
}

function registerWindowMode({ getWindow }) {
  const tell = () => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('window:fullScreen', w.isFullScreen()); };

  ipcMain.handle('window:getStart', () => readStart());
  ipcMain.handle('window:setStart', (_e, mode) => {
    const start = MODES.includes(mode) ? mode : 'normal';
    try { fs.writeFileSync(file(), JSON.stringify({ start }, null, 2)); } catch (err) { console.error('[window] could not save', err.message); }
    return start;
  });
  ipcMain.handle('window:isFullScreen', () => { const w = getWindow(); return !!(w && w.isFullScreen()); });
  ipcMain.handle('window:setFullScreen', (_e, on) => { const w = getWindow(); if (w) w.setFullScreen(on === true); return !!(w && w.isFullScreen()); });

  // F11 anywhere in the window, even while typing.
  app.on('browser-window-created', (_e, win) => {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F11' && !input.control && !input.alt && !input.meta) {
        event.preventDefault();
        win.setFullScreen(!win.isFullScreen());
      }
    });
    win.on('enter-full-screen', tell);
    win.on('leave-full-screen', tell);
  });
}

module.exports = { registerWindowMode, applyStart, readStart };
