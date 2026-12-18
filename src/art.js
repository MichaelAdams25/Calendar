// Background artwork: images in the "artwork" folder next to the app.
//
// The folder lives beside the app (this project folder while unpackaged; next
// to Calendar.exe once packaged), so you can drop images straight in. The page
// loads them through a private "calendar-art://" address that only serves
// image files from that one folder. The folder is watched, so added or removed
// images show up without a restart.
//
// Pictures can also come from the Windows desktop background (windowsBackground.js):
// served as calendar-art://win/<n>, only for files that scan found.

const { app, protocol, net, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { scanWindowsBackground } = require('./windowsBackground');

const SCHEME = 'calendar-art';
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

const README = `Background artwork for Daystar Calendar
========================================

Put pictures in this folder and they appear, softly greyed, behind the day
cards. The app picks one per day and goes through all of them before repeating.

- Formats: PNG, JPG, WebP, GIF, AVIF or SVG.
- Wide landscape pictures look best (for example 1920 x 1080).
- Changes show up automatically; no restart needed.
- A picture whose name starts with "banner" is only offered for the banner at
  the top of the app, not used behind the cards.
- The "placeholder-..." pictures are examples. Delete them whenever you like.
`;

// Must run before the app is ready.
function registerArtScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
}

function defaultArtDir() {
  const base = app.isPackaged ? path.dirname(process.execPath) : path.resolve(app.getAppPath());
  return path.join(base, 'artwork');
}

function registerArt({ getWindow, artDir = defaultArtDir() }) {
  const dir = path.resolve(artDir);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const readme = path.join(dir, 'README.txt');
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, README);
  } catch (err) {
    console.error('[art] could not prepare the artwork folder:', err.message);
  }

  // Windows desktop background pictures: found by scanWindowsBackground(), re-checked every
  // two minutes; only those exact files can be served.
  let windows = { pictures: [], info: { type: 'none', label: '' } };
  let winFiles = [];
  async function rescanWindows() {
    let next;
    try { next = await scanWindowsBackground(); } catch (err) { console.error('[art] Windows background:', err.message); return false; }
    const before = JSON.stringify(windows);
    winFiles = next.pictures.map((p) => p.file);
    windows = {
      info: next.info,
      pictures: next.pictures.map((p, i) => ({ name: `Windows: ${p.label}`, url: `${SCHEME}://win/${i}?v=${p.mtime}`, source: 'windows' })),
    };
    return JSON.stringify(windows) !== before;
  }

  function payload() {
    return { folder: dir, images: list(), windows: windows.pictures, windowsInfo: windows.info };
  }

  function list() {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => IMAGE_EXT.test(n)); } catch { /* folder missing */ }
    return names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((name) => {
      let mtime = 0;
      try { mtime = Math.round(fs.statSync(path.join(dir, name)).mtimeMs); } catch { /* gone */ }
      return { name, url: `${SCHEME}://art/${encodeURIComponent(name)}?v=${mtime}`, source: 'folder' };
    });
  }

  // calendar-art://art/<file name>  ->  that image, only from the artwork folder.
  // calendar-art://win/<n>          ->  the n-th Windows background picture found.
  protocol.handle(SCHEME, (request) => {
    try {
      const u = new URL(request.url);
      if (u.host === 'win') {
        const file = winFiles[Number(u.pathname.replace(/^\/+/, ''))];
        if (!file) return new Response('Not found', { status: 404 });
        // Windows' own copy of the background (TranscodedWallpaper) has no file extension.
        if (!IMAGE_EXT.test(file)) return new Response(fs.readFileSync(file), { headers: { 'content-type': 'image/jpeg' } });
        return net.fetch(pathToFileURL(file).toString());
      }
      const name = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
      const file = path.resolve(dir, name);
      if (u.host !== 'art' || !IMAGE_EXT.test(name) || path.dirname(file) !== dir) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  ipcMain.handle('art:list', async () => { await windowsReady; return payload(); });
  ipcMain.handle('art:rescan', async () => { await rescanWindows(); return payload(); });
  ipcMain.handle('art:openFolder', async () => {
    fs.mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(dir);
    return err || null;
  });

  // Tell the page when the folder's contents change (debounced).
  let timer = null;
  const notify = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const win = getWindow();
      if (win && !win.isDestroyed()) win.webContents.send('art:changed', payload());
    }, 400);
  };
  const windowsReady = rescanWindows();
  setInterval(async () => { if (await rescanWindows()) notify(); }, 2 * 60 * 1000);
  try {
    fs.watch(dir, notify);
  } catch (err) {
    console.error('[art] could not watch the artwork folder:', err.message);
  }

  return { dir, list };
}

module.exports = { registerArtScheme, registerArt, defaultArtDir, SCHEME };
