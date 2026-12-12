// Finds Claude Code on this PC and asks it for its version and whether it's
// signed in. Nothing here reads email, credentials or any Claude settings.
//
// Looks, in this order, for:
//  1. a separately installed Claude Code (its usual folder, or on the PATH)
//  2. the copy that comes with the Claude desktop app (newest version first;
//     its folder changes with every update, so it is looked up each time)
//
// Only .exe files are used: a .cmd would have to go through the Windows shell.
// No dependency on Electron, so it can be run on its own:
//   node src/claudeCode.js

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const folders = (dir) => {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
};
const byVersion = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((y[i] || 0) !== (x[i] || 0)) return (y[i] || 0) - (x[i] || 0);
  return 0;
};

// <root>/<version>/claude.exe or <root>/<version>/<id>/claude.exe, newest version first
function inVersionFolders(root) {
  const out = [];
  for (const v of folders(root).filter((n) => /^\d+(\.\d+)+$/.test(n)).sort(byVersion)) {
    const dir = path.join(root, v);
    out.push(path.join(dir, 'claude.exe'), ...folders(dir).map((id) => path.join(dir, id, 'claude.exe')));
  }
  return out.filter(isFile);
}

function findClaude({ home = os.homedir(), env = process.env } = {}) {
  const installed = [path.join(home, '.local', 'bin', 'claude.exe'),
    ...String(env.PATH || env.Path || '').split(path.delimiter).filter((p) => path.isAbsolute(p)).map((p) => path.join(p, 'claude.exe'))].find(isFile);
  if (installed) return { file: installed, args: [], source: 'installed' };

  const data = path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Claude-Data');
  const roots = folders(data).map((d) => path.join(data, d, 'claude-code'));
  roots.push(path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude-code'));
  const copy = roots.flatMap(inVersionFolders)[0];
  return copy ? { file: copy, args: [], source: 'desktop' } : null;
}

// Start it as the user's own program: without keys or settings that another
// program (such as the Claude desktop app) may have passed along.
function cleanEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k) || k.toUpperCase() === 'CLAUDE_CONFIG_DIR'));
}

// -> { version: '2.1.345' | null, signedIn: true | false | null (unknown) }
async function inspect(command) {
  const ask = (args) => new Promise((resolve) => {
    execFile(command.file, [...command.args, ...args], { env: cleanEnv(), windowsHide: true, timeout: 20000, shell: false }, (_err, stdout) => resolve(String(stdout || '')))
      .stdin?.end();
  });
  const [version, auth] = await Promise.all([ask(['--version']), ask(['auth', 'status'])]);
  let signedIn = null;
  try { const s = JSON.parse(auth); if (typeof s.loggedIn === 'boolean') signedIn = s.loggedIn; } catch { /* unknown */ }
  return { version: (/\d+(\.\d+)+/.exec(version) || [null])[0], signedIn };
}

module.exports = { findClaude, inspect, cleanEnv };

if (require.main === module) {
  const found = findClaude();
  if (!found) console.log('Claude Code was not found.');
  else inspect(found).then((i) => console.log(JSON.stringify({ ...found, ...i }, null, 2)));
}
