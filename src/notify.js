// Windows notifications for reminders, the tray icon, and the Start Menu
// shortcut that Windows needs before it reliably shows an app's notifications.

const { app, Notification, Tray, Menu, nativeImage, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_ID = 'com.calendarproject.calendar'; // Windows "AppUserModelID"
const ICON_PNG = path.join(__dirname, 'assets', 'icon.png');
const ICON_ICO = path.join(__dirname, 'assets', 'icon.ico');

const appIcon = () => nativeImage.createFromPath(ICON_PNG);

// Shortcuts that start the app:
//  - Start Menu: %APPDATA%\Microsoft\Windows\Start Menu\Programs\Calendar.lnk
//    (Windows also ties notifications to this shortcut's app ID).
//  - The app's own folder: Calendar.lnk next to package.json (unpackaged only),
//    so there's a double-click way to open it from the project folder.
// Both are refreshed at every start, so they follow the folder if it moves.
function ensureStartMenuShortcut() {
  app.setAppUserModelId(APP_ID);
  if (process.platform !== 'win32') return;
  const options = {
    target: process.execPath,
    args: app.isPackaged ? '' : `"${path.resolve(app.getAppPath())}"`,
    cwd: app.isPackaged ? path.dirname(process.execPath) : path.resolve(app.getAppPath()),
    description: 'Calendar: to-dos, reminders and your schedule',
    icon: ICON_ICO,
    iconIndex: 0,
    appUserModelId: APP_ID,
  };
  const places = [path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Calendar.lnk')];
  if (!app.isPackaged) places.push(path.join(path.resolve(app.getAppPath()), 'Calendar.lnk'));
  for (const lnk of places) {
    try {
      shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', options);
    } catch (err) {
      console.error(`[notify] could not create the shortcut ${lnk}:`, err.message);
    }
  }
}

// Focus mode: show the window without taking the keyboard away from what the user is typing in.
function bringUp(win) {
  if (!win || win.isDestroyed() || win.isFocused()) return;
  win.showInactive();
  win.moveTop();
  win.flashFrame(true);
  win.once('focus', () => win.flashFrame(false));
}

function registerNotifications({ showWindow, getWindow, NotificationImpl = Notification }) {
  const live = new Set(); // keep notifications referenced until they're closed (otherwise clicks can be lost)

  ipcMain.handle('reminder:notify', (_e, payload) => {
    const { title, body, date, popUp, taskId, kind } = payload || {};
    if (popUp) bringUp(getWindow());
    if (!NotificationImpl.isSupported()) return false;
    // Only one reminder at a time: a new one covers everything still open (see reminders.js).
    for (const old of [...live]) old.close();
    const n = new NotificationImpl({
      title: String(title || 'Reminder').slice(0, 120),
      body: String(body || '').slice(0, 300),
      icon: appIcon(),
      timeoutType: 'never', // stays in view until dismissed
    });
    live.add(n);
    const done = () => live.delete(n);
    n.on('click', () => {
      showWindow();
      const win = getWindow();
      if (win && typeof date === 'string') win.webContents.send('reminder:open', { date, taskId, kind });
      done();
    });
    n.on('close', done);
    n.on('failed', (_ev, err) => { console.error('[notify] notification failed:', err); done(); });
    n.show();
    return true;
  });
}

function createTray({ showWindow, getWindow, quit }) {
  const tray = new Tray(appIcon().resize({ width: 16, height: 16 }));
  tray.setToolTip('Calendar');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Calendar', click: showWindow },
    {
      label: 'Create Task…',
      click: () => { showWindow(); const w = getWindow(); if (w) w.webContents.send('app:createTask'); },
    },
    { type: 'separator' },
    { label: 'Quit Calendar', click: quit },
  ]));
  tray.on('click', showWindow);
  return tray;
}

module.exports = { registerNotifications, createTray, ensureStartMenuShortcut, appIcon, APP_ID };
