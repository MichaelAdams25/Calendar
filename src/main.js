// Main process: window, tray, launch at Windows login, and the background
// services (saving data, Google Calendar, reminder notifications).
//
// Closing the window hides it to the system tray so reminders keep working.
// "Quit Daystar Calendar" in the tray menu really exits.

const { app, BrowserWindow, Notification, powerMonitor, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { registerDataIpc, dataFile } = require('./dataStore');
const { registerGoogle } = require('./google');
const { registerNotifications, createTray, ensureStartMenuShortcut, appIcon, APP_NAME } = require('./notify');
const { registerSuggestions } = require('./suggestions');
const { registerAiHelpers } = require('./aiHelpers');
const { registerEmailHelper } = require('./emailHelper');
const { registerArtScheme, registerArt } = require('./art');
const { registerWeather } = require('./weather');
const { registerUpdates } = require('./updates');
const { registerWindowMode, applyStart } = require('./windowMode');

registerArtScheme(); // must happen before the app is ready

// Optional: point the app at a different data folder (used for testing
// without touching your real to-dos). Must be set before anything else.
const TEST_MODE = !!process.env.CALENDAR_DATA_DIR;
if (TEST_MODE) app.setPath('userData', path.resolve(process.env.CALENDAR_DATA_DIR));
// The app was called "Calendar" until it became Daystar Calendar: its data stays in
// %APPDATA%\Calendar (Electron would otherwise follow the new name to a new, empty folder).
else app.setPath('userData', path.join(app.getPath('appData'), 'Calendar'));

let mainWindow = null;
let tray = null;
let quitting = false;

// Only allow one copy of the app; a second launch just shows the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function showWindow() {
  if (!mainWindow) { createWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function quit() {
  quitting = true;
  app.quit();
}

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });

// Launch at login. When running unpackaged (`npm start`), Windows must start
// electron.exe with this project folder as its argument; a packaged build
// just starts its own exe.
function registerStartup() {
  // Remove the entry from the very first run, before the startup entry had a name.
  app.setLoginItemSettings({ openAtLogin: false, name: 'electron.app.Electron' });

  // "name" is what shows in Task Manager > Startup apps.
  const where = app.isPackaged ? {} : { path: process.execPath, args: [path.resolve(app.getAppPath())] };

  // The entry from before the app was renamed ("Calendar"), so it doesn't start twice.
  // Only ours: Windows lists the entries that start this same program.
  try {
    const old = (app.getLoginItemSettings(where).launchItems || []).find((i) => i.name === 'Calendar');
    if (old) app.setLoginItemSettings({ ...where, openAtLogin: false, name: 'Calendar' });
  } catch (err) {
    console.error('[startup] could not check the old startup entry:', err.message);
  }

  app.setLoginItemSettings({ ...where, openAtLogin: true, name: APP_NAME });
}

// The first time the window is closed, explain that the app is still running.
const uiStateFile = () => path.join(app.getPath('userData'), 'ui-state.json');
function tellAboutTrayOnce() {
  let state = {};
  try { state = JSON.parse(fs.readFileSync(uiStateFile(), 'utf8')); } catch { /* first time */ }
  if (state.trayHintShown) return;
  state.trayHintShown = true;
  try { fs.writeFileSync(uiStateFile(), JSON.stringify(state)); } catch { /* not important */ }
  if (Notification.isSupported()) {
    new Notification({
      title: `${APP_NAME} is still running`,
      body: `It stays in the system tray so your reminders still appear. Right-click the tray icon and choose Quit ${APP_NAME} to exit.`,
      icon: appIcon(),
    }).show();
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 720,
    minHeight: 540,
    title: APP_NAME,
    icon: appIcon(),
    backgroundColor: '#1e1f24',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep reminder checks on time while hidden in the tray
    },
  });

  // Surface page problems in the terminal while developing.
  const wc = mainWindow.webContents;
  wc.on('did-fail-load', (_e, code, desc, url) => console.error(`[load failed] ${code} ${desc} ${url}`));
  wc.on('render-process-gone', (_e, details) => console.error('[renderer gone]', details.reason));
  wc.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') console.log(`[page ${e.level}] ${e.message}`);
  });
  wc.on('did-finish-load', () => console.log('[page loaded]'));

  applyStart(mainWindow); // normal, maximized or full screen (Settings > Layout and Startup)

  // Closing hides to the tray instead of quitting.
  mainWindow.on('close', (e) => {
    if (quitting || !tray) return;
    e.preventDefault();
    mainWindow.hide();
    tellAboutTrayOnce();
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  if (!TEST_MODE) {
    registerStartup();
    ensureStartMenuShortcut();
  }
  registerDataIpc();
  ipcMain.handle('app:version', () => app.getVersion());
  registerWindowMode({ getWindow: () => mainWindow }); // before the window is made, for its F11 key
  // A Google client file shipped with the app (next to the exe once packaged, the project folder
  // otherwise) means people can connect without setting up Google Cloud themselves.
  registerGoogle({
    getWindow: () => mainWindow,
    bundledClient: () => path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'google-client.json'),
  });
  registerNotifications({ showWindow, getWindow: () => mainWindow });
  registerArt({ getWindow: () => mainWindow });
  registerWeather();
  // In test mode CALENDAR_UPDATE_URL can stand in for GitHub (e.g. a local fake release).
  registerUpdates({
    ...(TEST_MODE && process.env.CALENDAR_UPDATE_URL ? { endpoint: process.env.CALENDAR_UPDATE_URL } : {}),
    getWindow: () => mainWindow,
    quitApp: quit, // really quit (not to the tray) so the installer can replace the files
  });
  const suggestions = registerSuggestions({ getWindow: () => mainWindow });
  const aiHelpers = registerAiHelpers({ getWindow: () => mainWindow });
  registerEmailHelper({ getWindow: () => mainWindow, suggestionsDir: suggestions.dir, find: () => aiHelpers.find('claude') });
  console.log(`[data] ${dataFile()}`);

  createWindow();
  tray = createTray({ showWindow, getWindow: () => mainWindow, quit });

  // After sleep/hibernate or a clock change, tell the page to re-sync (clock + reminders).
  const resync = () => mainWindow && mainWindow.webContents.send('clock:resync');
  powerMonitor.on('resume', resync);
  powerMonitor.on('unlock-screen', resync);
});

app.on('window-all-closed', () => { if (quitting || !tray) app.quit(); });
