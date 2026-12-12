// Fill a day with sample to-dos (4 per section) to see how a busy day looks,
// and take them away again. Quit Calendar first (tray icon > Quit Calendar):
// while it runs, it would overwrite the change.
//
//   node tools/sample-tasks.js add [YYYY-MM-DD]   (default: tomorrow)
//   node tools/sample-tasks.js remove
//
// Sample to-dos have ids starting with "sample-"; they are never sent to
// Google, and "remove" deletes only those. Set CALENDAR_DATA_DIR to use a
// different data folder, as for the app itself.

const fs = require('fs');
const path = require('path');

const PREFIX = 'sample-';
const dir = process.env.CALENDAR_DATA_DIR || path.join(process.env.APPDATA, 'Calendar');
const file = path.join(dir, 'calendar-data.json');

// [text, importance, time, minutes, notes]
const SAMPLES = {
  work: [
    ['Prepare slides for the quarterly planning review', 'high', '09:00', 90, 'Use last quarter\'s template and update the numbers.'],
    ['Reply to outstanding emails', 'none', '', 30],
    ['Project check-in with the team', 'medium', '11:00', 45],
    ['File expense report', 'low', '', 15],
  ],
  school: [
    ['Finish reading chapter 7', 'medium', '', 60],
    ['Submit lab write-up', 'critical', '17:00', 120, 'Include the graphs and the error analysis.'],
    ['Study group', 'none', '14:00', 90],
    ['Return library books', 'low', '', 20],
  ],
  casual: [
    ['Call a friend to catch up', 'none', '19:00', 30],
    ['Try the new noodle place', 'none', '18:00', 75],
    ['Water the plants', 'low', '', 10],
    ['Pick a film for movie night', 'none', '', 15],
  ],
  doctor: [
    ['Book annual check-up', 'high', '', 10],
    ['Pick up prescription', 'medium', '12:30', 20],
    ['Go for a walk', 'none', '07:30', 45],
    ['Update insurance details', 'low', '', 30, 'Card number is on the letter in the drawer.'],
  ],
  anniversar: [
    ['Order flowers', 'high', '', 15],
    ['Write a card', 'medium', '', 20],
    ['Reserve a table for dinner', 'none', '10:00', 10],
    ['Wrap the present', 'none', '', 25],
  ],
  other: [
    ['Take out the recycling', 'none', '', 5],
    ['Compare quotes for the car service and choose a garage', 'medium', '', 40],
    ['Groceries', 'none', '16:00', 60, 'Milk, eggs, bread, coffee, vegetables for the week.'],
    ['Back up photos', 'low', '', 180],
  ],
};

function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const [action, date = tomorrow()] = process.argv.slice(2);
if (!['add', 'remove'].includes(action) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error('Use: node tools/sample-tasks.js add [YYYY-MM-DD]  or  node tools/sample-tasks.js remove');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const before = data.tasks.length;
data.tasks = data.tasks.filter((t) => !t.id.startsWith(PREFIX));
const removed = before - data.tasks.length;

if (action === 'add') {
  const now = Date.now();
  data.sections.forEach((sec, s) => {
    const key = Object.keys(SAMPLES).find((k) => sec.name.toLowerCase().includes(k)) || 'other';
    SAMPLES[key].forEach(([text, importance, time, duration, notes = ''], i) => {
      data.tasks.push({
        id: `${PREFIX}${s}-${i}`, date, sectionId: sec.id, text, notes, importance, time, duration,
        reminders: [], origin: null, done: i === 3 && s % 2 === 1, created: now + s * 10 + i, updated: now,
      });
    });
  });
}

fs.copyFileSync(file, path.join(dir, 'calendar-data.before-samples.json'));
fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2));
fs.renameSync(`${file}.tmp`, file);
console.log(action === 'add'
  ? `Added ${data.tasks.length - before + removed} sample to-dos on ${date}.`
  : `Removed ${removed} sample to-dos.`);
