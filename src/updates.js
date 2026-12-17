// IPC for "a new version is available" (logic in updateCheck.js).
//   updates:status            -> { current, disabled, lastChecked, latest, newer, skipped, error }
//   updates:check { force }   -> same, after asking GitHub (at most once a day unless forced;
//                                never while the user has turned checks off)
//   updates:setDisabled bool  -> same ("Prevent the app from updating or looking for updates.")
//   updates:skip version      -> same (don't mention that version again)
//   updates:open              opens the newest release's page on GitHub in the browser
//   updates:install           "Update now": downloads and installs the newest release into this
//                             copy's folder, then the app closes and reopens (updateInstall.js);
//                             progress arrives as updates:progress { phase, pct }
// status() also has canInstall (an installed copy and a release with a download) and
// justUpdated ({ version, ok } right after an update, once).
// Settings are kept in updates.json in the data folder (this PC only).

const { app, ipcMain, shell } = require('electron');
const path = require('path');
const { createUpdates, ENDPOINT, DOWNLOAD_PREFIX } = require('./updateCheck');
const updateInstall = require('./updateInstall');

// endpoint: where to ask (test mode can use a local stand-in; downloads must then come from
// the same place). quitApp: closes the app for real once the installer has taken over.
function registerUpdates({ fetchImpl, endpoint = ENDPOINT, openExternal = (url) => shell.openExternal(url), getWindow = () => null, quitApp = () => app.quit() } = {}) {
  const updates = createUpdates({
    current: app.getVersion(),
    file: path.join(app.getPath('userData'), 'updates.json'),
    fetchImpl,
    endpoint,
    downloadPrefix: endpoint === ENDPOINT ? DOWNLOAD_PREFIX : `${new URL(endpoint).origin}/`,
  });
  let justUpdated = updateInstall.finished(); // shown once after an update
  let installing = false;
  const status = () => {
    const s = updates.status();
    const canInstall = !s.disabled && updateInstall.canInstall() && !!(s.latest && s.latest.download);
    const extra = { canInstall, needsPermission: canInstall && updateInstall.needsPermission(), installing, justUpdated };
    return { ...s, ...extra };
  };
  ipcMain.handle('updates:status', () => status());
  ipcMain.handle('updates:check', async (_e, opts) => { await updates.check({ force: !!(opts && opts.force) }); return status(); });
  ipcMain.handle('updates:setDisabled', (_e, on) => { updates.setDisabled(on === true); return status(); });
  ipcMain.handle('updates:skip', (_e, version) => { updates.skip(typeof version === 'string' ? version : ''); return status(); });
  ipcMain.handle('updates:seen', () => { justUpdated = null; return status(); });
  ipcMain.handle('updates:install', async () => {
    const s = updates.status();
    if (s.disabled) return { ok: false, error: 'Update checks are turned off in Settings > Updates.' };
    if (installing) return { ok: false, error: 'Already updating.' };
    if (!s.newer) return { ok: false, error: 'There is no newer version to install.' };
    installing = true;
    const send = (p) => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('updates:progress', p); };
    try {
      await updateInstall.install(s.latest, { onProgress: send, quitApp, fetchImpl });
      return { ok: true };
    } catch (err) {
      console.error('[update]', err.message);
      installing = false;
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('updates:open', () => { openExternal(updates.link()); return true; });
  return updates;
}

module.exports = { registerUpdates };
