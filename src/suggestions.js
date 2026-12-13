// Suggestions from a helper (an AI assistant, a script, ...).
//
// Any helper can put JSON files in the "suggestions" folder next to the app.
// The app shows what's in them in the "Suggested Tasks" window, where the user
// adds or dismisses each one. Nothing is ever added by itself, and the app
// never changes the files. The format is described in the folder's README.
//
// The contents are untrusted: files are only read as JSON here, and the page
// keeps just the fields it knows, as plain text (see suggestDialog.js).

const { app, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const MAX_FILES = 20;
const MAX_BYTES = 512 * 1024;

const README = `Suggested tasks from a helper
=============================

An AI assistant or a script can suggest to-dos by writing .json files in this
folder. They show up in Daystar Calendar under "Suggested Tasks > From your
helper", where you add or dismiss each one. Nothing is added by itself.

Format (UTF-8), for example "email.json":

{
  "source": "Email helper",
  "suggestions": [
    {
      "id": "email-2026-12-14-dentist",
      "text": "Confirm the dentist appointment",
      "reason": "The dentist's email from Monday asks for a reply by Friday",
      "date": "2026-12-18",
      "time": "09:00",
      "duration": 10,
      "importance": "medium",
      "section": "Doctor/Health",
      "notes": "Reply to the email or call the office.",
      "subtasks": ["Check the calendar", "Reply"]
    }
  ]
}

- Only "text" is required. Keep it short, like a to-do.
- "id": anything that stays the same for the same suggestion. It's how the app
  remembers that you added or dismissed it, so it isn't offered again.
- "reason": why it's suggested. Shown to you, not saved in the to-do.
- "duration": minutes. "importance": none, low, medium, high or critical.
- "section": the name of one of your categories (Work, School...). "category" works too.
- A helper may replace its own file whenever it likes. Use one file per helper.
- Leave out passwords, codes, account numbers and other private details.
`;

function defaultDir() {
  const base = app.isPackaged ? path.dirname(process.execPath) : path.resolve(app.getAppPath());
  return path.join(base, 'suggestions');
}

function registerSuggestions({ getWindow, dir = defaultDir() }) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const readme = path.join(dir, 'README.txt');
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, README);
  } catch (err) {
    console.error('[suggestions] could not prepare the folder:', err.message);
  }

  // -> { folder, files: [{ name, data }], problems: [file names that can't be read] }
  function list() {
    const files = [];
    const problems = [];
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /\.json$/i.test(n)).sort().slice(0, MAX_FILES); } catch { /* folder missing */ }
    for (const name of names) {
      try {
        const file = path.join(dir, name);
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('not a file, or too large');
        files.push({ name, data: JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) });
      } catch (err) {
        problems.push(name);
        console.error(`[suggestions] skipped ${name}: ${err.message}`);
      }
    }
    return { folder: dir, files, problems };
  }

  ipcMain.handle('suggestions:list', () => list());
  ipcMain.handle('suggestions:openFolder', async () => {
    fs.mkdirSync(dir, { recursive: true });
    return (await shell.openPath(dir)) || null;
  });

  // Tell the page when a helper has written something (debounced, so files are complete).
  let timer = null;
  try {
    fs.watch(dir, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const win = getWindow();
        if (win && !win.isDestroyed()) win.webContents.send('suggestions:changed', list());
      }, 600);
    });
  } catch (err) {
    console.error('[suggestions] could not watch the folder:', err.message);
  }

  return { dir };
}

module.exports = { registerSuggestions };
