// The list of AI helpers in Settings: what was found on this PC, and files the
// user pointed to by hand (kept in ai-helpers.json in the data folder).
// The page can only ask for the file window to open; it never passes a path.

const { app, dialog, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const programs = require('./helperPrograms');

// Which helpers may be given the user's email. A helper belongs here only once
// it can be held to "search and read Gmail, nothing else" and that has been tested.
const EMAIL_READY = ['claude'];

function registerAiHelpers({ getWindow, dataDir = () => app.getPath('userData') }) {
  const file = () => path.join(dataDir(), 'ai-helpers.json');
  let chosen = {};
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
    for (const k of Object.keys(programs.KINDS)) if (typeof raw[k] === 'string') chosen[k] = raw[k];
  } catch { /* none chosen */ }

  const find = (kind) => programs.find(kind, { chosen: chosen[kind] });

  function save() {
    fs.writeFileSync(`${file()}.tmp`, JSON.stringify(chosen, null, 2));
    fs.renameSync(`${file()}.tmp`, file());
  }

  function list() {
    return Promise.all(Object.entries(programs.KINDS).map(async ([id, k]) => {
      const found = find(id);
      return {
        id, label: k.label, program: k.program, emailReady: EMAIL_READY.includes(id),
        found: !!found, source: found ? found.source : null, file: found ? found.file : null,
        missing: !!chosen[id] && !(found && found.source === 'chosen'), // the chosen file is gone
        ...(found ? await programs.inspect(id, found) : { version: null, signedIn: null }),
      };
    }));
  }

  const known = (kind) => Object.hasOwn(programs.KINDS, kind);

  ipcMain.handle('helpers:list', () => list());
  ipcMain.handle('helpers:locate', async (_e, kind) => {
    if (!known(kind)) return { problem: null, helpers: await list() };
    const k = programs.KINDS[kind];
    const result = await dialog.showOpenDialog(getWindow(), {
      title: `Find ${k.program} (${k.exe})`,
      filters: [{ name: 'Programs', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    let problem = null;
    if (!result.canceled && result.filePaths[0]) {
      problem = await programs.problemWith(kind, result.filePaths[0]);
      if (!problem) { chosen[kind] = result.filePaths[0]; save(); }
    }
    return { problem, helpers: await list() };
  });
  ipcMain.handle('helpers:automatic', async (_e, kind) => {
    if (known(kind)) { delete chosen[kind]; save(); }
    return { problem: null, helpers: await list() };
  });

  return { find, list };
}

module.exports = { registerAiHelpers, EMAIL_READY };
