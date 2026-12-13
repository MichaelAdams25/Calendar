// Tests src/renderer/syncMerge.js: node tools/test-sync-merge.js
const M = require('../src/renderer/syncMerge.js');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; if (!c) console.log('FAIL ' + m); };
const sec = (id, name) => ({ id, name, hue: 150, color: null });
const task = (id, text, extra = {}) => ({ id, date: '2026-12-14', sectionId: 'work', text, notes: '', importance: 'none', time: '', duration: 0, reminders: [], origin: null, subtasks: [], focus: false, done: false, created: 1, updated: 1, ...extra });
const data = (o = {}) => ({ sections: [sec('work', 'Work'), sec('home', 'Home')], tasks: [], series: [], hiddenEvents: [], settings: { x: 1 }, ...o });
const T = (d, id) => d.tasks.find((t) => t.id === id);

// First device: its copy becomes the shared one.
let base = data({ tasks: [task('a', 'Milk')] });
ok(M.equal(M.merge(null, base, null), base), 'first sync: local becomes shared');
ok(!('settings' in M.merge(null, base, null)), 'settings are never shared');

// Edits on one side only.
let local = data({ tasks: [task('a', 'Milk and eggs', { updated: 5 })] });
let m = M.merge(base, local, base);
ok(T(m, 'a').text === 'Milk and eggs', 'local edit kept');
m = M.merge(base, base, local);
ok(T(m, 'a').text === 'Milk and eggs', 'remote edit taken');

// Different details changed on each side: both kept.
local = data({ tasks: [task('a', 'Milk', { done: true })] });
let remote = data({ tasks: [task('a', 'Oat milk', { updated: 9 })] });
m = M.merge(base, local, remote);
ok(T(m, 'a').done === true && T(m, 'a').text === 'Oat milk', 'ticked on phone + renamed on PC: both kept');

// Same detail changed on both: newest wins.
local = data({ tasks: [task('a', 'Local name', { updated: 20 })] });
remote = data({ tasks: [task('a', 'Remote name', { updated: 10 })] });
ok(T(M.merge(base, local, remote), 'a').text === 'Local name', 'conflict: newer local wins');
local.tasks[0].updated = 5;
ok(T(M.merge(base, local, remote), 'a').text === 'Remote name', 'conflict: newer remote wins');

// Additions on both sides.
local = data({ tasks: [task('a', 'Milk'), task('b', 'Bread', { created: 2 })] });
remote = data({ tasks: [task('a', 'Milk'), task('c', 'Cheese', { created: 3 })] });
m = M.merge(base, local, remote);
ok(['a', 'b', 'c'].every((id) => T(m, id)), 'additions from both devices kept');

// Deletions.
local = data({ tasks: [] });
ok(!T(M.merge(base, local, base), 'a'), 'deleted here, untouched there: deleted');
ok(!T(M.merge(base, base, local), 'a'), 'deleted there, untouched here: deleted');
remote = data({ tasks: [task('a', 'Milk!', { updated: 7 })] });
ok(T(M.merge(base, local, remote), 'a').text === 'Milk!', 'deleted here but changed there: kept');
ok(T(M.merge(base, remote, local), 'a').text === 'Milk!', 'changed here but deleted there: kept');

// First sync on a second device (no base): nothing counts as deleted.
local = data({ tasks: [task('p', 'Phone task')] });
remote = data({ tasks: [task('a', 'Milk')] });
m = M.merge(null, local, remote);
ok(T(m, 'p') && T(m, 'a'), 'first sync on another device combines both');

// Repeating to-dos: per-day records merged day by day.
const series = (ex, extra = {}) => ({ id: 's1', start: '2026-12-01', rule: { freq: 'weekly', interval: 1 }, end: { type: 'never' }, sectionId: 'home', text: 'Bins', notes: '', importance: 'none', time: '', duration: 0, reminders: [], subtasks: [], focus: false, exceptions: ex, origin: null, created: 1, updated: 1, ...extra });
base = data({ series: [series({})] });
local = data({ series: [series({ '2026-12-08': { done: true } })] });
remote = data({ series: [series({ '2026-12-15': { done: true } }, { text: 'Bins out', updated: 4 })] });
m = M.merge(base, local, remote);
ok(m.series[0].exceptions['2026-12-08'].done && m.series[0].exceptions['2026-12-15'].done && m.series[0].text === 'Bins out', 'repeat: ticks on different days from both devices, plus a rename');
local = data({ series: [series({ '2026-12-08': { done: true }, '2026-12-22': { deleted: true } })] });
m = M.merge(data({ series: [series({ '2026-12-08': { done: true } })] }), data({ series: [series({})] }), local);
ok(!m.series[0].exceptions['2026-12-08'] && m.series[0].exceptions['2026-12-22'].deleted, 'repeat: un-tick here + skipped day there');

// Categories.
base = data();
local = data({ sections: [sec('home', 'Home'), sec('work', 'Work')] }); // reordered
remote = data({ sections: [sec('work', 'Job'), sec('home', 'Home'), sec('new', 'Gym')] }); // renamed + added
m = M.merge(base, local, remote);
ok(m.sections.map((s) => s.id).join() === 'home,work,new' && m.sections.find((s) => s.id === 'work').name === 'Job', 'categories: reorder here, rename and add there');
local = data({ sections: [sec('work', 'Work')] }); // home deleted locally
remote = data({ tasks: [task('h', 'Hoover', { sectionId: 'home', created: 4 })] }); // a to-do added to home there
m = M.merge(base, local, remote);
ok(T(m, 'h') && m.sections.some((s) => s.id === 'home'), 'a category still used by a new to-do is kept');

// Hidden Google events.
base = data({ hiddenEvents: ['e1', 'e2'] });
local = data({ hiddenEvents: ['e1', 'e2', 'e3'] });
remote = data({ hiddenEvents: ['e2'] });
ok(M.merge(base, local, remote).hiddenEvents.join() === 'e2,e3', 'hidden events: added here, un-hidden there');

// Converges: syncing the result again changes nothing on either side.
base = data({ tasks: [task('a', 'Milk')] });
local = data({ tasks: [task('a', 'Milk', { done: true }), task('b', 'Bread', { created: 2 })] });
remote = data({ tasks: [task('a', 'Oat milk', { updated: 3 }), task('c', 'Cheese', { created: 3 })] });
const first = M.merge(base, local, remote);
ok(M.equal(M.merge(first, first, first), first), 'stable after a sync');
const other = M.merge(remote, remote, first); // the other device catches up
ok(M.equal(other, first), 'the other device ends up with the same');

// First sync on a device: same-name categories matched.
local = { sections: [{ id: 'p-work', name: 'Work' }, { id: 'p-gym', name: 'Gym' }], tasks: [task('pt', 'Run', { sectionId: 'p-work' })], series: [], hiddenEvents: [] };
remote = data({ tasks: [task('a', 'Milk')] });
m = M.merge(null, local, remote);
ok(m.sections.map((s) => s.id).join() === 'work,home,p-gym' && T(m, 'pt').sectionId === 'work', 'first sync: categories matched by name, others kept');
ok(local.sections.length === 2 && local.tasks[0].sectionId === 'p-work', 'the device\'s own data object is left untouched');

console.log(`${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
