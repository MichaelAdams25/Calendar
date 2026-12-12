// Google Calendar integration for the main process: IPC for the page,
// background syncing every 15 minutes and after the PC wakes up.

const { ipcMain, dialog, shell, powerMonitor } = require('electron');
const { createAuth, DEFAULT_ENDPOINTS } = require('./auth');
const { createSync } = require('./sync');
const { createPush } = require('./push');

const SYNC_EVERY_MS = 15 * 60 * 1000;

// Links the page may ask us to open. Nothing else is opened from the page.
const SAFE_LINKS = {
  console: 'https://console.cloud.google.com/',
  permissions: 'https://myaccount.google.com/permissions',
};

function registerGoogle({ getWindow, endpoints = DEFAULT_ENDPOINTS, openExternal = (url) => shell.openExternal(url), dataDir, fetchImpl } = {}) {
  const auth = createAuth({ openExternal, endpoints, dataDir, fetchImpl });
  const sync = createSync({ auth, endpoints, dataDir, fetchImpl, onUpdate: (withEvents) => push(withEvents) });
  const pusher = createPush({ auth, endpoints, fetchImpl });
  let actionError = null; // errors from import / sign-in (sync errors live in sync.info())
  let connecting = false;
  let timer = null;

  function status() {
    const info = sync.info();
    return {
      configured: auth.isConfigured(),
      connected: auth.isConnected(),
      canWrite: auth.canWrite(),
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
