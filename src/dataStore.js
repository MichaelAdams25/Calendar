// Saves and loads the app's data (sections, to-dos) as one JSON file in the
// app's user-data folder, e.g. %APPDATA%\Calendar\calendar-data.json.
//
// Writes are atomic (write a temp file, then rename) and the previous version
// is kept as calendar-data.json.bak, so a crash mid-save can't wipe your data.

const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const FILE_NAME = 'calendar-data.json';
const dataFile = () => path.join(app.getPath('userData'), FILE_NAME);

async function readJson(file) {
  return JSON.parse(await fs.promises.readFile(file, 'utf8'));
}

async function load() {
  const file = dataFile();
  try {
    return await readJson(file);
  } catch (err) {
    if (err.code === 'ENOENT') return null; // first run
    console.error(`[data] could not read ${file}: ${err.message}`);
    // Keep the unreadable file for inspection, then fall back to the backup.
    const aside = file.replace(/\.json$/, `.unreadable-${Date.now()}.json`);
    try { await fs.promises.rename(file, aside); console.error(`[data] moved it to ${aside}`); } catch { /* ignore */ }
    try {
      const backup = await readJson(`${file}.bak`);
      console.error('[data] loaded the backup copy instead');
      return backup;
    } catch {
      return null;
    }
  }
}

// Saves run one after another, in the order they were requested.
let queue = Promise.resolve();
let pending = 0;

function save(json) {
  if (typeof json !== 'string') return Promise.reject(new Error('save expects a JSON string'));
  JSON.parse(json); // refuse to write anything that isn't valid JSON
  pending++;
  const run = queue.catch(() => {}).then(async () => {
    const file = dataFile();
    const tmp = `${file}.tmp`;
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(tmp, json, 'utf8');
    try { await fs.promises.copyFile(file, `${file}.bak`); } catch { /* no previous file yet */ }
    await fs.promises.rename(tmp, file);
  }).finally(() => { pending--; });
  queue = run;
  return run;
}

function registerDataIpc() {
  ipcMain.handle('data:load', () => load());
  ipcMain.handle('data:save', (_e, json) => save(json));

  // Don't let the app exit while a save is still being written.
  app.on('will-quit', (e) => {
    if (pending > 0) {
      e.preventDefault();
      queue.finally(() => app.quit());
    }
  });
}

module.exports = { registerDataIpc, dataFile };
