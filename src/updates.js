// IPC for "a new version is available" (logic in updateCheck.js).
//   updates:status            -> { current, disabled, lastChecked, latest, newer, skipped, error }
//   updates:check { force }   -> same, after asking GitHub (at most once a day unless forced;
//                                never while the user has turned checks off)
//   updates:setDisabled bool  -> same ("Prevent the app from updating or looking for updates.")
//   updates:skip version      -> same (don't mention that version again)
//   updates:open              opens the newest release's page on GitHub in the browser
// Settings are kept in updates.json in the data folder (this PC only).

const { app, ipcMain, shell } = require('electron');
const path = require('path');
const { createUpdates, ENDPOINT } = require('./updateCheck');

function registerUpdates({ fetchImpl, endpoint = ENDPOINT, openExternal = (url) => shell.openExternal(url) } = {}) {
  const updates = createUpdates({
    current: app.getVersion(),
    file: path.join(app.getPath('userData'), 'updates.json'),
    fetchImpl,
    endpoint,
  });
  ipcMain.handle('updates:status', () => updates.status());
  ipcMain.handle('updates:check', (_e, opts) => updates.check({ force: !!(opts && opts.force) }));
  ipcMain.handle('updates:setDisabled', (_e, on) => updates.setDisabled(on === true));
  ipcMain.handle('updates:skip', (_e, version) => updates.skip(typeof version === 'string' ? version : ''));
  ipcMain.handle('updates:open', () => { openExternal(updates.link()); return true; });
  return updates;
}

module.exports = { registerUpdates };
