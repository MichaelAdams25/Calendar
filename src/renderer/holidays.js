// US holidays, calculated from their rules so they work offline for any year.
//
//   Holidays.forDate(date) -> [{ name, type, observed }]
//     type: 'federal'    - US federal holiday (5 U.S.C. 6103)
//           'observance' - widely marked day that isn't a day off
//     observed: true when this is the weekday a federal holiday is moved to
//               because the actual date falls on a weekend.
//
// To add a holiday, add a line to FEDERAL or OBSERVANCES below.
// No dependencies, so it can also be loaded in Node for testing.

const Holidays = (() => {
  // ---- Date rule helpers (month is 1-12) ----
  const fixed = (month, day) => (y) => new Date(y, month - 1, day);

  // nth weekday of a month: weekday 0 = Sunday ... 6 = Saturday; n = -1 for "last".
  const nthWeekday = (month, weekday, n) => (y) => {
    if (n > 0) {
      const first = new Date(y, month - 1, 1);
      const shift = (weekday - first.getDay() + 7) % 7;
      return new Date(y, month - 1, 1 + shift + (n - 1) * 7);
    }
    const last = new Date(y, month, 0);
    const shift = (last.getDay() - weekday + 7) % 7;
    return new Date(y, month - 1, last.getDate() - shift);
  };

  // Western (Gregorian) Easter Sunday, anonymous Gregorian algorithm.
  const easter = (y) => {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100;
    const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  };
  const easterOffset = (days) => (y) => { const e = easter(y); return new Date(y, e.getMonth(), e.getDate() + days); };

  // ---- Holiday lists ----
  // `since`: first year the holiday applies.
  const FEDERAL = [
    { name: "New Year's Day", rule: fixed(1, 1) },
    { name: 'Martin Luther King Jr. Day', rule: nthWeekday(1, 1, 3), since: 1986 },
    { name: "Presidents' Day", rule: nthWeekday(2, 1, 3) },
    { name: 'Memorial Day', rule: nthWeekday(5, 1, -1) },
    { name: 'Juneteenth', rule: fixed(6, 19), since: 2021 },
    { name: 'Independence Day', rule: fixed(7, 4) },
    { name: 'Labor Day', rule: nthWeekday(9, 1, 1) },
    { name: "Columbus Day / Indigenous Peoples' Day", rule: nthWeekday(10, 1, 2) },
    { name: 'Veterans Day', rule: fixed(11, 11) },
    { name: 'Thanksgiving', rule: nthWeekday(11, 4, 4) },
    { name: 'Christmas Day', rule: fixed(12, 25) },
  ];

  const OBSERVANCES = [
    { name: 'Groundhog Day', rule: fixed(2, 2) },
    { name: "Valentine's Day", rule: fixed(2, 14) },
    { name: 'Daylight Saving Time begins', rule: nthWeekday(3, 0, 2), since: 2007 },
    { name: "St. Patrick's Day", rule: fixed(3, 17) },
    { name: "April Fools' Day", rule: fixed(4, 1) },
    { name: 'Good Friday', rule: easterOffset(-2) },
    { name: 'Easter Sunday', rule: easter },
    { name: 'Earth Day', rule: fixed(4, 22), since: 1970 },
    { name: 'Cinco de Mayo', rule: fixed(5, 5) },
    { name: "Mother's Day", rule: nthWeekday(5, 0, 2) },
    { name: 'Flag Day', rule: fixed(6, 14) },
    { name: "Father's Day", rule: nthWeekday(6, 0, 3) },
    { name: 'Halloween', rule: fixed(10, 31) },
    { name: 'Daylight Saving Time ends', rule: nthWeekday(11, 0, 1), since: 2007 },
    { name: 'Black Friday', rule: (y) => { const t = nthWeekday(11, 4, 4)(y); return new Date(y, 10, t.getDate() + 1); } },
    { name: 'Christmas Eve', rule: fixed(12, 24) },
    { name: "New Year's Eve", rule: fixed(12, 31) },
  ];

  // ---- Lookup ----
  const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const cache = new Map(); // year -> Map(dateKey -> holiday[])

  function entriesFor(y) {
    const out = [];
    for (const h of FEDERAL) {
      if (h.since && y < h.since) continue;
      const date = h.rule(y);
      out.push({ date, name: h.name, type: 'federal', observed: false });
      // Weekend federal holidays are observed on the nearest weekday.
      const dow = date.getDay();
      if (dow === 6 || dow === 0) {
        const obs = new Date(date.getFullYear(), date.getMonth(), date.getDate() + (dow === 6 ? -1 : 1));
        out.push({ date: obs, name: h.name, type: 'federal', observed: true });
      }
    }
    for (const h of OBSERVANCES) {
      if (h.since && y < h.since) continue;
      out.push({ date: h.rule(y), name: h.name, type: 'observance', observed: false });
    }
    return out;
  }

  function indexYear(y) {
    if (cache.has(y)) return cache.get(y);
    const index = new Map();
    // Neighbouring years too: e.g. New Year's Day on a Saturday is observed on Dec 31 of the year before.
    for (const e of [...entriesFor(y - 1), ...entriesFor(y), ...entriesFor(y + 1)]) {
      if (e.date.getFullYear() !== y) continue;
      const k = key(e.date);
      if (!index.has(k)) index.set(k, []);
      index.get(k).push({ name: e.name, type: e.type, observed: e.observed });
    }
    // Federal first, then actual dates before observed ones.
    for (const list of index.values()) {
      list.sort((a, b) => (a.type === b.type ? Number(a.observed) - Number(b.observed) : a.type === 'federal' ? -1 : 1));
    }
    cache.set(y, index);
    return index;
  }

  function forDate(date) {
    return indexYear(date.getFullYear()).get(key(date)) || [];
  }

  function label(h) {
    return h.observed ? `${h.name} (observed)` : h.name;
  }

  return { forDate, label, easter };
})();

if (typeof module !== 'undefined') module.exports = Holidays;
