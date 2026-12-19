// Google Calendar integration for the main process: IPC for the page,
// background syncing every 15 minutes and after the PC wakes up.

const { app, ipcMain, dialog, shell, powerMonitor } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createAuth, DEFAULT_ENDPOINTS, AuthError } = require('./auth');
const { createDrive } = require('./drive');
const { createSync } = require('./sync');
const { createPush } = require('./push');

const SYNC_EVERY_MS = 15 * 60 * 1000;

// Links the page may ask us to open. Nothing else is opened from the page.
const SAFE_LINKS = {
  console: 'https://console.cloud.google.com/',
  permissions: 'https://myaccount.google.com/permissions',
};

function registerGoogle({ getWindow, endpoints = DEFAULT_ENDPOINTS, openExternal = (url) => shell.openExternal(url), dataDir, fetchImpl, bundledClient } = {}) {
  const auth = createAuth({ openExternal, endpoints, dataDir, fetchImpl, bundledClient });
  const sync = createSync({ auth, endpoints, dataDir, fetchImpl, onUpdate: (withEvents) => push(withEvents) });
  const pusher = createPush({ auth, endpoints, fetchImpl });
  const drive = createDrive({ auth, endpoints, fetchImpl });
  let actionError = null; // errors from import / sign-in (sync errors live in sync.info())
  let connecting = false;
  let timer = null;

  function status() {
    const info = sync.info();
    return {
      configured: auth.isConfigured(),
      clientSource: auth.clientSource(),
      connected: auth.isConnected(),
      canWrite: auth.canWrite(),
      canSync: auth.canSync(),
      loginPending: connecting,
      ...info,
      error: actionError || info.error,
    };
  }

  function push(withEvents = false) {
    const win = getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('google:update', { status: status(), data: withEvents ? sync.events() : undefined });
  }

  function startTimer() {
    clearInterval(timer);
    timer = setInterval(() => sync.syncNow(), SYNC_EVERY_MS);
  }

  ipcMain.handle('google:status', async () => { await auth.ready; return status(); });
  ipcMain.handle('google:events', () => sync.events());

  ipcMain.handle('google:importClient', async () => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Choose the OAuth client file you downloaded from Google Cloud',
      filters: [{ name: 'Google client file', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (!result.canceled && result.filePaths[0]) {
      try { auth.importClient(result.filePaths[0]); actionError = null; } catch (err) { actionError = err.message; }
    }
    push();
    return status();
  });

  ipcMain.handle('google:connect', async () => {
    if (connecting) return status();
    actionError = null;
    sync.clearError();
    connecting = true;
    push();
    try {
      await auth.login();
      connecting = false;
      startTimer();
      await sync.syncNow();
    } catch (err) {
      actionError = err.message;
    } finally {
      connecting = false;
    }
    push(true);
    return status();
  });

  // Sending to-dos to Google: the page sends only what changed.
  ipcMain.handle('google:push', (_e, payload) => pusher.push(payload || {}));
  ipcMain.handle('google:removePushCalendar', (_e, calendarId) => pusher.removeCalendar(calendarId));

  ipcMain.handle('google:cancel', () => { auth.cancelLogin(); return status(); });

  ipcMain.handle('google:disconnect', async () => {
    clearInterval(timer);
    await auth.logout();
    sync.clearCache();
    actionError = null;
    sync.clearError();
    push(true);
    return status();
  });

  ipcMain.handle('google:syncNow', async () => {
    actionError = null;
    await sync.syncNow();
    return status();
  });

  // ---- Syncing the PC and phone through the app's Drive folder (off by default) ----
  // The page does the merging (deviceSync.js); this keeps the settings, the last agreed
  // copy ("base") and the Drive file.
  const dir = () => (dataDir ? dataDir() : app.getPath('userData'));
  const syncFile = () => path.join(dir(), 'sync.json');
  const baseFile = () => path.join(dir(), 'sync-base.json');
  const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
  const writeAtomic = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); };
  let syncConfig = { enabled: false, deviceId: null, lastSync: null, error: null, ...readJson(syncFile(), {}) };
  if (!syncConfig.deviceId) { syncConfig.deviceId = `pc-${crypto.randomBytes(4).toString('hex')}`; writeAtomic(syncFile(), JSON.stringify(syncConfig)); }
  const saveSync = (patch) => { syncConfig = { ...syncConfig, ...patch }; writeAtomic(syncFile(), JSON.stringify(syncConfig)); return syncStatus(); };
  const syncStatus = () => ({ device: 'pc', connected: auth.isConnected(), canSync: auth.canSync(), enabled: syncConfig.enabled, deviceId: syncConfig.deviceId, lastSync: syncConfig.lastSync, error: syncConfig.error });
  const syncCall = async (fn) => {
    try { return await fn(); } catch (err) { return { error: err.message, signIn: err instanceof AuthError }; }
  };

  ipcMain.handle('sync:status', async () => { await auth.ready; return syncStatus(); });
  ipcMain.handle('sync:setEnabled', (_e, on) => {
    if (on && !syncConfig.enabled) {
      // A copy of the to-dos as they were before the first sync, just in case.
      try {
        const data = path.join(dir(), 'calendar-data.json');
        if (fs.existsSync(data)) fs.copyFileSync(data, path.join(dir(), 'calendar-data.before-sync.json'));
      } catch (err) { console.error('[sync] could not make the backup:', err.message); }
    }
    return saveSync({ enabled: !!on, error: null });
  });
  ipcMain.handle('sync:pull', () => syncCall(() => drive.pull()));
  ipcMain.handle('sync:push', (_e, payload) => syncCall(() => drive.push(payload || {})));
  ipcMain.handle('sync:removeShared', () => syncCall(() => drive.removeShared()));
  ipcMain.handle('sync:loadBase', () => { try { return fs.readFileSync(baseFile(), 'utf8'); } catch { return null; } });
  ipcMain.handle('sync:saveBase', (_e, text) => {
    if (text === null) { try { fs.unlinkSync(baseFile()); } catch { /* none */ } return true; }
    if (typeof text === 'string') writeAtomic(baseFile(), text);
    return true;
  });
  ipcMain.handle('sync:record', (_e, { lastSync, error } = {}) => saveSync({ ...(lastSync ? { lastSync } : {}), error: error || null }));

  ipcMain.handle('google:openLink', (_e, which) => {
    if (Object.prototype.hasOwnProperty.call(SAFE_LINKS, which)) openExternal(SAFE_LINKS[which]);
  });

  // Sync at startup, on a timer, and after sleep.
  auth.ready.then(() => {
    if (!auth.isConnected()) return;
    startTimer();
    setTimeout(() => sync.syncNow(), 3000);
  });
  powerMonitor.on('resume', () => setTimeout(() => sync.syncNow(), 5000));

  return { auth, sync, status };
}

module.exports = { registerGoogle };
