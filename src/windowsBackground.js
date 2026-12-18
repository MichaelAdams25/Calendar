// Which pictures the Windows desktop background is using, for "Pictures from: My Windows
// desktop background" (Settings > Background and Images). Read-only: it only reads the
// registry values Windows keeps for Settings > Personalization > Background and lists image
// files; nothing is copied or sent anywhere.
//
//   scanWindowsBackground() -> { info: { type, label }, pictures: [{ file, label, mtime }] }
//     type 'picture'   - one picture; if it belongs to an installed theme (…\Themes\<name>\
//                        DesktopBackground), all of that theme's pictures
//     type 'slideshow' - the slideshow folder's pictures
//     type 'spotlight' - Windows Spotlight's pictures (what it has downloaded so far)
//     type 'solid'     - a plain colour: no pictures
//     type 'none'      - not Windows, or nothing found
//
// No Electron here: `node src/windowsBackground.js` prints what it finds.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
const MAX = 200;

const regValue = (key, name) => new Promise((resolve) => {
  execFile('reg.exe', ['query', key, '/v', name], { windowsHide: true }, (err, stdout) => {
    if (err) return resolve(null);
    const line = stdout.split(/\r?\n/).find((l) => l.trim().startsWith(name));
    if (!line) return resolve(null);
    const m = /\s(REG_\w+)\s+(.*)$/.exec(line.trim().slice(name.length));
    if (!m) return resolve(null);
    resolve(m[1] === 'REG_DWORD' ? parseInt(m[2], 16) : m[2].trim());
  });
});

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const mtimeOf = (f) => { try { return Math.round(fs.statSync(f).mtimeMs); } catch { return 0; } };

function imagesIn(dir, depth = 0) {
  let out = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isFile() && IMAGE_EXT.test(e.name)) out.push(full);
    else if (e.isDirectory() && depth > 0) out = out.concat(imagesIn(full, depth - 1));
    if (out.length >= MAX) break;
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

// The slideshow folder, from Windows' slideshow.ini (ImagesRootPath=…), when it's readable.
function slideshowFolder() {
  const ini = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'slideshow.ini');
  try {
    const text = fs.readFileSync(ini).toString(fs.readFileSync(ini)[0] === 0xff ? 'utf16le' : 'utf8');
    const m = /ImagesRootPath=(.+)/i.exec(text);
    if (m && fs.existsSync(m[1].trim())) return m[1].trim();
  } catch { /* none */ }
  return null;
}

// "…\Themes\Autumn Co\DesktopBackground\01.jpg" -> { dir, name: 'Autumn Co' }
function themeOf(file) {
  const parts = path.resolve(file).split(path.sep);
  const i = parts.findIndex((p, k) => p.toLowerCase() === 'desktopbackground' && k > 1 && parts[k - 2].toLowerCase() === 'themes');
  return i > 0 ? { dir: parts.slice(0, i + 1).join(path.sep), name: parts[i - 1] } : null;
}

const spotlightImages = () => {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const cache = path.join(local, 'Packages', 'MicrosoftWindows.Client.CBS_cw5n1h2txyewy', 'LocalCache', 'Microsoft', 'IrisService');
  const assets = path.join(process.env.SystemRoot || 'C:\\Windows', 'SystemApps', 'MicrosoftWindows.Client.CBS_cw5n1h2txyewy', 'DesktopSpotlight', 'Assets', 'Images');
  return [...imagesIn(cache, 3), ...imagesIn(assets)];
};

async function scanWindowsBackground() {
  const empty = { info: { type: 'none', label: '' }, pictures: [] };
  if (process.platform !== 'win32') return empty;
  const [wallpaper, kind] = await Promise.all([
    regValue('HKCU\\Control Panel\\Desktop', 'WallPaper'),
    regValue('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Wallpapers', 'BackgroundType'),
  ]);
  const transcoded = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
  const current = wallpaper && isFile(wallpaper) ? wallpaper : isFile(transcoded) ? transcoded : null;

  let type = 'picture', label = '', files = [];
  if (kind === 1) return { info: { type: 'solid', label: 'a plain colour' }, pictures: [] };
  if (kind === 3) {
    type = 'spotlight';
    files = spotlightImages();
    label = 'Windows Spotlight';
    if (!files.length && current) files = [current];
  } else if (kind === 2) {
    type = 'slideshow';
    const dir = slideshowFolder() || (current && current !== transcoded ? path.dirname(current) : null);
    files = dir ? imagesIn(dir, 1) : [];
    label = dir ? `the slideshow in ${path.basename(dir)}` : 'the slideshow';
    if (!files.length && current) files = [current];
  } else if (current) {
    const theme = current !== transcoded && themeOf(current);
    files = theme ? imagesIn(theme.dir) : [current];
    label = theme ? `the theme "${theme.name}"` : 'your desktop picture';
  }
  if (!files.length) return empty;
  const pictures = files.slice(0, MAX).map((file) => ({
    file,
    label: file === transcoded ? 'Desktop background' : path.basename(file),
    mtime: mtimeOf(file),
  }));
  return { info: { type, label }, pictures };
}

module.exports = { scanWindowsBackground, themeOf };

if (require.main === module) {
  scanWindowsBackground().then((r) => {
    console.log(`Type: ${r.info.type} (${r.info.label || 'nothing'}), ${r.pictures.length} picture(s)`);
    for (const p of r.pictures.slice(0, 5)) console.log(`  ${p.label}`);
    if (r.pictures.length > 5) console.log(`  … and ${r.pictures.length - 5} more`);
  });
}
