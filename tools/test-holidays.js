// Checks src/renderer/holidays.js against published dates, and that the default choices
// give exactly the holidays the app showed before holidays could be chosen.
//   node tools/test-holidays.js
const path = require('path');
const { execFileSync } = require('child_process');
const Holidays = require('../src/renderer/holidays.js');

let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { failed++; console.log(`FAIL ${msg}`); } };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

// Everything on, so each holiday can be looked up by name.
function allOn(extra = {}) {
  const chosen = {};
  for (const g of Holidays.groups()) for (const c of g.categories) for (const h of c.holidays) chosen[h.id] = true;
  Holidays.configure({ chosen, ...extra });
}

// [holiday id, expected date, (optional) also accepted]
const EXPECT = [
  ['us.thanksgiving', '2026-11-26'], ['us.mlk', '2026-01-19'], ['us.election', '2026-11-03'],
  ['chr.easter', '2025-04-20'], ['chr.easter', '2026-04-05'], ['chr.ash', '2026-02-18'], ['chr.pentecost', '2026-05-24'], ['chr.advent', '2026-11-29'], ['chr.advent', '2025-11-30'],
  ['orth.easter', '2024-05-05'], ['orth.easter', '2025-04-20'], ['orth.easter', '2026-04-12'], ['orth.christmas', '2026-01-07'], ['orth.theophany', '2026-01-19'],
  ['jew.roshhashanah', '2024-10-03'], ['jew.roshhashanah', '2025-09-23'], ['jew.roshhashanah', '2026-09-12'],
  ['jew.yomkippur', '2025-10-02'], ['jew.sukkot', '2025-10-07'], ['jew.passover', '2025-04-13'], ['jew.passover', '2026-04-02'],
  ['jew.hanukkah', '2024-12-26'], ['jew.hanukkah', '2025-12-15'], ['jew.hanukkah', '2026-12-05'],
  ['jew.purim', '2024-03-24'], ['jew.purim', '2025-03-14'], ['jew.purim', '2026-03-03'], ['jew.shavuot', '2025-06-02'], ['jew.shavuot', '2026-05-22'],
  ['jew.tishabav', '2025-08-03'],
  ['isl.ramadan', '2024-03-11'], ['isl.ramadan', '2025-03-01'], ['isl.ramadan', '2026-02-18'],
  ['isl.fitr', '2024-04-10'], ['isl.fitr', '2025-03-30'], ['isl.fitr', '2026-03-20'],
  ['isl.adha', '2024-06-16'], ['isl.adha', '2025-06-06'], ['isl.adha', '2026-05-27'], ['isl.newyear', '2025-06-26'],
  ['lun.newyear', '2023-01-22'], ['lun.newyear', '2024-02-10'], ['lun.newyear', '2025-01-29'], ['lun.newyear', '2026-02-17'],
  ['lun.dragonboat', '2024-06-10'], ['lun.dragonboat', '2025-05-31'], ['lun.dragonboat', '2026-06-19'],
  ['lun.midautumn', '2024-09-17'], ['lun.midautumn', '2025-10-06'], ['lun.midautumn', '2026-09-25'],
  ['hin.holi', '2023-03-08'], ['hin.holi', '2024-03-25'], ['hin.holi', '2025-03-14'], ['hin.holi', '2026-03-04'],
  ['hin.diwali', '2023-11-12'], ['hin.diwali', '2024-11-01', '2024-10-31'], ['hin.diwali', '2025-10-20', '2025-10-21'], ['hin.diwali', '2026-11-08'],
  ['ca.victoria', '2025-05-19'], ['ca.victoria', '2026-05-18'], ['ca.thanksgiving', '2026-10-12'],
  ['mx.constitution', '2026-02-02'], ['mx.juarez', '2026-03-16'], ['mx.revolution', '2026-11-16'], ['mx.inauguration', '2030-10-01'],
  ['uk.earlymay', '2026-05-04'], ['uk.spring', '2026-05-25'], ['uk.summer', '2026-08-31'], ['uk.mothering', '2026-03-15'],
  ['pag.yule', '2026-12-21'], ['pag.ostara', '2026-03-20'], ['pag.samhain', '2026-10-31'],
  ['fun.programmers', '2024-09-12'], ['fun.programmers', '2026-09-13'], ['food.donut', '2026-06-05'],
];

allOn();
for (const [id, want, alt] of EXPECT) {
  const d = parse(want);
  const got = Holidays.nextDate(id, new Date(d.getFullYear(), 0, 1));
  ok(got && (iso(got) === want || iso(got) === alt), `${id} ${d.getFullYear()}: expected ${want}${alt ? ` or ${alt}` : ''}, got ${got && iso(got)}`);
}

// Leap day only in leap years, Friday the 13th more than once a year (2026: Feb, Mar, Nov).
const has = (date, id) => Holidays.forDate(parse(date)).some((h) => h.id === id);
ok(has('2028-02-29', 'fun.leap') && Holidays.nextDate('fun.leap', parse('2026-03-01')).getFullYear() === 2028, 'leap day only in leap years');
ok(['2026-02-13', '2026-03-13', '2026-11-13'].every((d) => has(d, 'fun.friday13')), 'Friday the 13th, 2026');

// Weekend rules.
const observed = (date) => Holidays.forDate(parse(date)).filter((h) => h.observed).map(Holidays.label);
ok(observed('2026-07-03').includes('Independence Day (observed)'), 'US: July 4 2026 (Sat) observed Fri Jul 3');
ok(observed('2027-12-31').includes("New Year's Day (observed)"), "US: New Year's Day 2028 (Sat) observed Dec 31 2027");
ok(observed('2027-12-27').includes('Christmas Day (substitute day)') && observed('2027-12-28').includes('Boxing Day (substitute day)'), 'UK: Christmas 2027 (Sat) -> Mon 27, Boxing (Sun) -> Tue 28');
ok(observed('2022-12-27').includes('Christmas Day (substitute day)') && !observed('2022-12-26').includes('Boxing Day (substitute day)'), 'UK: Christmas 2022 (Sun) -> Tue 27, Boxing Day Mon 26 stays');

// The same holiday from two lists shows once (Christmas Day: U.S., Canada, UK, Mexico differ in name).
const xmas = Holidays.forDate(parse('2026-12-25')).filter((h) => h.name === 'Christmas Day');
ok(xmas.length === 1 && xmas[0].type === 'federal', 'Christmas Day shows once, as a public holiday');

// Southern hemisphere turns the wheel.
allOn({ south: true });
ok(iso(Holidays.nextDate('pag.yule', parse('2026-01-01'))) === '2026-06-21', 'south: Yule at the June solstice');
ok(iso(Holidays.nextDate('pag.samhain', parse('2026-01-01'))) === '2026-05-01', 'south: Samhain on May 1');

// Own categories and switching off.
Holidays.configure({
  custom: [{ id: 'c.fam', group: 'national', name: 'Family', holidays: [
    { id: 'c.fam.1', name: "Grandma's Day", rule: { type: 'yearly', month: 9, day: 14 } },
    { id: 'c.fam.2', name: 'Reunion', rule: { type: 'once', date: '2027-07-10' } },
    { id: 'c.fam.3', name: 'Second Tuesday', rule: { type: 'nth', month: 3, weekday: 2, n: 2 } },
  ] }],
});
ok(has('2026-09-14', 'c.fam.1') && has('2030-09-14', 'c.fam.1'), 'own: yearly');
ok(has('2027-07-10', 'c.fam.2') && !has('2028-07-10', 'c.fam.2'), 'own: one date only');
ok(has('2026-03-10', 'c.fam.3'), 'own: 2nd Tuesday of March');
ok(Holidays.groups().find((g) => g.id === 'national').categories.some((c) => c.custom && c.name === 'Family'), 'own category listed under its group');
Holidays.configure({ loose: [{ id: 'c.l1', name: 'Gotcha Day', rule: { type: 'yearly', month: 4, day: 2 } }] });
ok(has('2027-04-02', 'c.l1') && Holidays.isOn('c.l1'), 'own holiday without a category: shown, on by default');
ok(Holidays.forDate(parse('2027-04-02')).find((h) => h.id === 'c.l1').category === 'My holidays', 'own holiday without a category: described as My holidays');
Holidays.configure({ loose: [{ id: 'c.l1', name: 'Gotcha Day', rule: { type: 'yearly', month: 4, day: 2 } }], chosen: { 'c.l1': false } });
ok(!has('2027-04-02', 'c.l1'), 'own holiday without a category: can be switched off');
Holidays.configure({ chosen: { 'us.thanksgiving': false } });
ok(!has('2026-11-26', 'us.thanksgiving') && has('2026-11-27', 'us.blackfriday'), 'one holiday switched off');
Holidays.configure({ enabled: false });
ok(!Holidays.forDate(parse('2026-12-25')).length, 'all holidays off');

// Defaults = the old app, every day 2000-2040.
const old = execFileSync('git', ['show', '313a018:src/renderer/holidays.js'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
const Old = new Function(`${old.replace(/if \(typeof module[^\n]*/, '')}; return Holidays;`)();
Holidays.configure({});
let same = 0, diffs = [];
for (let d = new Date(2000, 0, 1); d.getFullYear() <= 2040; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
  const a = Old.forDate(d).map((h) => `${Old.label(h)}|${h.type}`).sort().join(', ');
  const b = Holidays.forDate(d).map((h) => `${Holidays.label(h)}|${h.type}`).sort().join(', ');
  if (a === b) same++; else if (diffs.length < 5) diffs.push(`${iso(d)}: was [${a}] now [${b}]`);
}
ok(!diffs.length, `defaults match the old holidays (${same} days the same)\n  ${diffs.join('\n  ')}`);

console.log(`test-holidays: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
