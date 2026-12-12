// Finds AI helper programs on this PC (Claude, ChatGPT) and asks each for its
// version and whether it's signed in. Nothing here reads email, credentials or
// the helpers' settings.
//
// What other programs can start is Claude Code (claude.exe) and, for ChatGPT,
// Codex (codex.exe). Both come with their desktop apps and can be installed
// separately. Looked for in this order: the file the user pointed to, a
// separate install, then the desktop app's copy (its folder changes with every
// update, so it is looked up each time).
//
// Only .exe files are used: a .cmd would have to go through the Windows shell.
// No dependency on Electron, so it can be run on its own:
//   node src/helperPrograms.js

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const folders = (dir) => {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
};
const modified = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
const byVersion = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((y[i] || 0) !== (x[i] || 0)) return (y[i] || 0) - (x[i] || 0);
  return 0;
};

// <root>/<version>/claude.exe or <root>/<version>/<id>/claude.exe, newest version first
function inVersionFolders(root, exe) {
  const out = [];
  for (const v of folders(root).filter((n) => /^\d+(\.\d+)+$/.test(n)).sort(byVersion)) {
    const dir = path.join(root, v);
    out.push(path.join(dir, exe), ...folders(dir).map((id) => path.join(dir, id, exe)));
  }
  return out.filter(isFile);
}

const KINDS = {
  claude: {
    label: 'Claude',
    program: 'Claude Code',
    exe: 'claude.exe',
    proof: /Claude Code/i, // what its --version says
    authArgs: ['auth', 'status'],
    signedIn: ({ out }) => { try { const s = JSON.parse(out).loggedIn; return typeof s === 'boolean' ? s : null; } catch { return null; } },
    installed: ({ home }) => [path.join(home, '.local', 'bin', 'claude.exe')],
    desktop({ local, roaming }) {
      const data = path.join(local, 'Claude-Data');
      const roots = [...folders(data).map((d) => path.join(data, d, 'claude-code')), path.join(roaming, 'Claude', 'claude-code')];
      return roots.flatMap((r) => inVersionFolders(r, 'claude.exe'));
    },
  },
  chatgpt: {
    label: 'ChatGPT',
    program: 'Codex',
    exe: 'codex.exe',
    proof: /codex/i,
    authArgs: ['login', 'status'],
    signedIn: ({ out, code }) => (/not logged in/i.test(out) ? false : code === 0 && /logged in/i.test(out) ? true : null),
    installed: ({ local }) => [path.join(local, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe')],
    desktop({ local }) {
      const bin = path.join(local, 'OpenAI', 'Codex', 'bin');
      return folders(bin).map((d) => path.join(bin, d, 'codex.exe')).filter(isFile).sort((a, b) => modified(b) - modified(a));
    },
  },
};

// -> { file, args: [], source: 'chosen' | 'installed' | 'desktop' } or null
function find(kind, { home = os.homedir(), env = process.env, chosen = null } = {}) {
  const k = KINDS[kind];
  if (chosen && isFile(chosen)) return { file: chosen, args: [], source: 'chosen' };
  const places = {
    home,
    local: env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'),
    roaming: env.APPDATA || path.join(home, 'AppData', 'Roaming'),
  };
  const onPath = String(env.PATH || env.Path || '').split(path.delimiter).filter((p) => path.isAbsolute(p)).map((p) => path.join(p, k.exe));
  const installed = [...k.installed(places), ...onPath].find(isFile);
  if (installed) return { file: installed, args: [], source: 'installed' };
  const copy = k.desktop(places)[0];
  return copy ? { file: copy, args: [], source: 'desktop' } : null;
}

// Start a helper as the user's own program: without keys or settings that
// another program (such as a desktop app) may have passed along.
function cleanEnv(env = process.env) {
  const keep = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME'];
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|CODEX|OPENAI)/i.test(k) || keep.includes(k.toUpperCase())));
}

function ask(command, args) {
  return new Promise((resolve) => {
    try {
      const child = execFile(command.file, [...command.args, ...args], { env: cleanEnv(), windowsHide: true, timeout: 20000, shell: false },
        (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out: `${stdout || ''}${stderr || ''}` }));
      if (child.stdin) { child.stdin.on('error', () => {}); child.stdin.end(); }
    } catch { resolve({ code: -1, out: '' }); }
  });
}

// -> { version: '2.1.345' | null, signedIn: true | false | null (unknown) }
async function inspect(kind, command) {
  const k = KINDS[kind];
  const [version, auth] = await Promise.all([ask(command, ['--version']), ask(command, k.authArgs)]);
  return { version: (/\d+(\.\d+)+/.exec(version.out) || [null])[0], signedIn: k.signedIn(auth) };
}

// Is the file the user pointed to really this helper? -> null if so, else why not.
async function problemWith(kind, file) {
  const k = KINDS[kind];
  if (!/\.exe$/i.test(file) || !isFile(file)) return `Choose a program file (${k.exe}).`;
  // A desktop app would open its window instead of answering, so don't start it.
  // (Listed by name: Electron shows .asar files as folders.)
  let resources = [];
  try { resources = fs.readdirSync(path.join(path.dirname(file), 'resources')); } catch { /* none */ }
  if (resources.includes('app.asar')) {
    return `That's the ${k.label} desktop app's window. Calendar needs ${k.program} (${k.exe}), the part that other programs can start.`;
  }
  const { out } = await ask({ file, args: [] }, ['--version']);
  return k.proof.test(out) ? null : `That doesn't look like ${k.program}. The file is usually called ${k.exe}.`;
}

module.exports = { KINDS, find, inspect, problemWith, cleanEnv };

if (require.main === module) {
  (async () => {
    for (const kind of Object.keys(KINDS)) {
      const found = find(kind);
      console.log(`${KINDS[kind].label}: ${found ? JSON.stringify({ file: found.file, source: found.source, ...await inspect(kind, found) }) : 'not found'}`);
    }
  })();
}
