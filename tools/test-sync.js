// Two devices syncing through a stand-in Google Drive: node tools/test-sync.js
// Runs the real page code (Store, SyncMerge, DeviceSync) once per device, and the
// desktop's real Drive code (src/google/drive.js) against a fake Drive server.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const http = require('http');
const { createDrive } = require('../src/google/drive.js');

const R = path.join(__dirname, '..', 'src', 'renderer');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };

// ---- Fake Drive (appDataFolder only) ----
let files = {}; let nextId = 1; const calls = [];
const server = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const u = new URL(req.url, 'http://x'); calls.push(`${req.method} ${u.pathname}`);
  const send = (code, obj, text) => { res.writeHead(code, { 'Content-Type': text != null ? 'application/json' : 'application/json' }); res.end(text != null ? text : obj ? JSON.stringify(obj) : ''); };
  if (req.headers.authorization !== 'Bearer t') return send(401, { error: { message: 'no' } });
  if (u.pathname === '/drive/v3/files' && req.method === 'GET') {
    ok(u.searchParams.get('spaces') === 'appDataFolder', 'Drive: only the app folder is searched'); return send(200, { files: Object.values(files).map(({ id, version, modifiedTime }) => ({ id, version, modifiedTime })) });
  }
  let m;
  if ((m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/)) && req.method === 'GET') return send(200, null, files[m[1]].content);
  if ((m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/)) && req.method === 'DELETE') { delete files[m[1]]; return send(204); }
  if (u.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
    const meta = JSON.parse(body.split('\r\n\r\n')[1].split('\r\n--')[0]);
    const content = body.split('\r\n\r\n')[2].split('\r\n--')[0];
    ok(meta.parents[0] === 'appDataFolder' && meta.name === 'daystar-sync.json', 'Drive: created in the app folder');
    const id = `f${nextId++}`; files[id] = { id, version: '1', modifiedTime: new Date().toISOString(), content }; return send(200, { id, version: '1' });
  }
  if ((m = u.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/)) && req.method === 'PATCH') {
    const f = files[m[1]]; f.content = body; f.version = String(Number(f.version) + 1); f.modifiedTime = new Date().toISOString(); return send(200, { id: f.id, version: f.version });
  }
  send(404, { error: { message: 'unknown' } });
});

// ---- One device: its own page code, data file, base and settings ----
function device(name, drive) {
  const disk = { data: null, base: null, config: { enabled: false, lastSync: null, error: null } };
  const listeners = [];
  const syncApi = {
    status: async () => ({ device: name === 'phone' ? 'phone' : 'pc', connected: true, canSync: true, deviceId: name, ...disk.config }),
    setEnabled: async (on) => { disk.config.enabled = on; return syncApi.status(); },
    pull: () => drive.pull().catch((e) => ({ error: e.message })),
    push: (p) => drive.push(p).catch((e) => ({ error: e.message })),
    removeShared: () => drive.removeShared(),
    loadBase: async () => disk.base,
    saveBase: async (t) => { disk.base = t; return true; },
    record: async (r) => { if (r.lastSync) disk.config.lastSync = r.lastSync; disk.config.error = r.error || null; return syncApi.status(); },
  };
  const document = { getElementById: () => null, addEventListener: () => {}, createElement: () => ({}) };
  const window = { calendarApi: { loadData: async () => disk.data, saveData: async (j) => { disk.data = JSON.parse(j); }, sync: syncApi, onClockResync: () => {} }, confirm: () => true };
  const ctx = vm.createContext({ window, document, console, setTimeout, clearTimeout, setInterval: () => 0, Intl, Date, Math, JSON, Map, Set, Array, Object, Number, String, Promise, Error, localStorage: { getItem: () => null, setItem() {} },
    SettingsDialog: { addPage() {} }, GoogleDialog: {} });
  for (const f of ['dates.js', 'durations.js', 'recurrence.js', 'syncMerge.js', 'store.js', 'deviceSync.js']) {
    vm.runInContext(`${fs.readFileSync(path.join(R, f), 'utf8')}\n;globalThis.__x = typeof DeviceSync !== 'undefined' ? { Store, DeviceSync, SyncMerge } : null;`, ctx, { filename: f });
  }
  return { name, disk, ...ctx.__x, ctx };
}

server.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { ready: Promise.resolve(), isConnected: () => true, accessToken: async () => 't' };
  const drive = createDrive({ auth, endpoints: { drive: `${base}/drive/v3`, upload: `${base}/upload/drive/v3` }, fetchImpl: fetch });
  const pc = device('pc', drive);
  const phone = device('phone', drive);
  await pc.Store.load(); await phone.Store.load();
  await pc.DeviceSync.init(); await phone.DeviceSync.init();
  const texts = (d) => d.Store.allTasks().map((t) => t.text).sort().join(' | ');
  const sec = (d, name) => d.Store.sections().find((s) => s.name === name).id;
  const today = '2026-12-14';

  // Off by default: nothing happens.
  pc.Store.addTask(today, sec(pc, 'Work'), 'PC task');
  await pc.DeviceSync.run();
  ok(calls.length === 0 && Object.keys(files).length === 0, 'off by default: nothing sent');

  // PC switches on first: its to-dos become the shared copy.
  await pc.ctx.window.calendarApi.sync.setEnabled(true);
  await pc.DeviceSync.run();
  ok(Object.keys(files).length === 1 && pc.disk.config.lastSync && !pc.disk.config.error, 'PC: first sync creates the shared copy');
  const doc = JSON.parse(Object.values(files)[0].content);
  ok(doc.format === 1 && doc.shared.tasks.length === 1 && !doc.shared.settings && !('reminderLog' in doc.shared), 'shared copy holds to-dos, not settings or reminder history');

  // Phone (with its own to-do and its own default categories) switches on: combined.
  phone.Store.addTask(today, sec(phone, 'Casual'), 'Phone task');
  await phone.ctx.window.calendarApi.sync.setEnabled(true);
  await phone.DeviceSync.run();
  await pc.DeviceSync.run();
  ok(texts(phone) === 'PC task | Phone task' && texts(pc) === 'PC task | Phone task', 'first sync on the phone combines both, PC gets the phone\'s');
  ok(pc.Store.sections().length === 5 && phone.Store.sections().length === 5, 'default categories not doubled (matched by name)');
  ok(phone.Store.allTasks().find((t) => t.text === 'Phone task').sectionId === sec(pc, 'Casual'), 'the phone\'s to-do moved to the shared Casual category');

  // Edits on both sides, different details.
  const id = pc.Store.allTasks().find((t) => t.text === 'PC task').id;
  phone.Store.updateTask(id, { done: true });
  pc.Store.updateTask(id, { text: 'PC task (renamed)' });
  await phone.DeviceSync.run(); await pc.DeviceSync.run(); await phone.DeviceSync.run();
  const pt = phone.Store.task(id), ct = pc.Store.task(id);
  ok(pt.done && ct.done && pt.text === 'PC task (renamed)' && ct.text === 'PC task (renamed)', 'ticked on the phone + renamed on the PC: both devices have both');

  // Delete on one side.
  const pid = phone.Store.allTasks().find((t) => t.text === 'Phone task').id;
  pc.Store.deleteTask(pid);
  await pc.DeviceSync.run(); await phone.DeviceSync.run();
  ok(!phone.Store.task(pid) && texts(phone) === texts(pc), 'deleted on the PC: gone on the phone too');

  // Repeating to-do, per-day ticks from both devices.
  const s = pc.Store.addSeries({ start: '2026-12-01', rule: { freq: 'weekly', interval: 1 }, end: { type: 'never' }, sectionId: sec(pc, 'Other'), text: 'Bins' });
  await pc.DeviceSync.run(); await phone.DeviceSync.run();
  phone.Store.updateTask(`${s.id}@2026-12-08`, { done: true });
  pc.Store.updateTask(`${s.id}@2026-12-15`, { done: true });
  await phone.DeviceSync.run(); await pc.DeviceSync.run(); await phone.DeviceSync.run();
  ok(['2026-12-08', '2026-12-15'].every((d) => pc.Store.task(`${s.id}@${d}`).done && phone.Store.task(`${s.id}@${d}`).done), 'repeating to-do: a tick on each device reaches both');

  // The other device synced in between: no change lost.
  phone.Store.addTask(today, sec(phone, 'Work'), 'Race phone');
  pc.Store.addTask(today, sec(pc, 'Work'), 'Race PC');
  const pull = drive.pull; let first = true;
  drive.pull = async () => { const r = await pull(); if (first) { first = false; await phone.DeviceSync.run(); } return r; }; // phone syncs while the PC is mid-sync
  await pc.DeviceSync.run();
  drive.pull = pull;
  await phone.DeviceSync.run();
  ok(/Race phone/.test(texts(pc)) && /Race PC/.test(texts(phone)), 'both synced at once: the PC noticed, merged again, nothing lost');

  // Settings stay per device.
  pc.Store.updateCardSettings({ opacity: 40 });
  await pc.DeviceSync.run(); await phone.DeviceSync.run();
  ok(phone.Store.settings().cards.opacity === 100, 'settings stay per device');

  // A damaged shared copy is never overwritten or taken in.
  Object.values(files)[0].content = '{not json';
  const before = texts(phone);
  await phone.DeviceSync.run();
  ok(texts(phone) === before && /damaged/.test(phone.disk.config.error) && Object.values(files)[0].content === '{not json', 'damaged shared copy: nothing changed, explained');
  console.log(`\n${pass} passed, ${fail} failed`);
  server.close();
  process.exitCode = fail ? 1 : 0;
});
