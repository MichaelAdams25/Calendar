// Holidays, calculated from their rules so they work offline for any year.
//
// They are arranged in groups (National, Religious & cultural, Fun & unofficial), each with
// categories (United States, Canada, ... / Christian, Jewish, ... / ...), and every holiday,
// category and group can be switched on or off in Settings > Holidays (holidaySettings.js).
// People can add their own categories (with their own holidays) under any group.
//
//   Holidays.configure({ enabled, chosen, custom, loose, south })   from Store.settings().holidays
//     loose: people's own holidays that aren't in any category (group 'mine', category 'mine')
//   Holidays.forDate(date) -> [{ id, name, type, observed, observedText, category, note, approx }]
//     type: 'federal'    - a public holiday (a day off): U.S. federal, Canadian statutory,
//                          Mexican official, UK bank holiday. Shown in gold.
//           'observance' - everything else (shown in grey).
//     observed: true for the weekday a public holiday is moved to when it falls on a weekend.
//   Holidays.groups()           the whole tree, own categories included (for the settings page)
//   Holidays.isOn(id), Holidays.defaultOn(id), Holidays.nextDate(id, from)
//   Holidays.label(h), Holidays.describe(h)
//
// To add a holiday, add a line to a category below and give it a new, stable id (the id is
// what the settings remember). `on: true` means it is shown until the person turns it off;
// those are the holidays the app showed before holidays could be chosen.
// Only needs Sky (sky.js) for the moon-based calendars; it can be loaded in Node for testing.

const Holidays = (() => {
  const sky = () => (typeof Sky !== 'undefined' ? Sky : require('./sky.js'));
  const DAY = 86400000;

  // ---- Date rule helpers (month is 1-12; every rule returns a local Date, a list, or null) ----
  const fixed = (month, day) => (y) => {
    const d = new Date(y, month - 1, day);
    return d.getMonth() === month - 1 ? d : null; // Feb 29 only in leap years
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  // nth weekday of a month: weekday 0 = Sunday ... 6 = Saturday; n = -1 for "last".
  const nthWeekday = (month, weekday, n) => (y) => {
    if (n > 0) {
      const first = new Date(y, month - 1, 1);
      const shift = (weekday - first.getDay() + 7) % 7;
      const d = new Date(y, month - 1, 1 + shift + (n - 1) * 7);
      return d.getMonth() === month - 1 ? d : null;
    }
    const last = new Date(y, month, 0);
    const shift = (last.getDay() - weekday + 7) % 7;
    return new Date(y, month - 1, last.getDate() - shift);
  };
  // The last `weekday` on or before month/day (Victoria Day: the Monday before May 25).
  const weekdayOnOrBefore = (month, day, weekday) => (y) => {
    const d = new Date(y, month - 1, day);
    return addDays(d, -((d.getDay() - weekday + 7) % 7));
  };
  const since = (year, rule, before) => (y) => (y >= year ? rule(y) : before ? before(y) : null);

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
  const easterOffset = (days) => (y) => addDays(easter(y), days);

  // Orthodox Easter: the Julian computus, moved to the Gregorian calendar.
  const orthodoxEaster = (y) => {
    const a = y % 4, b = y % 7, c = y % 19;
    const d = (19 * c + 15) % 30;
    const e = (2 * a + 4 * b - d + 34) % 7;
    const month = Math.floor((d + e + 114) / 31);
    const day = ((d + e + 114) % 31) + 1;
    const julianToGregorian = Math.floor(y / 100) - Math.floor(y / 400) - 2;
    return new Date(y, month - 1, day + julianToGregorian);
  };
  const orthodoxOffset = (days) => (y) => addDays(orthodoxEaster(y), days);
  // A Julian calendar date (Orthodox Christmas is Julian Dec 25) in the Gregorian calendar.
  const julianFixed = (month, day) => (y) => new Date(y, month - 1, day + Math.floor(y / 100) - Math.floor(y / 400) - 2);

  // ---- Calendar day numbers (R.D.: day 1 = Jan 1, year 1) <-> local dates ----
  const RD_1970 = 719163;
  const fromRd = (rd) => { const t = new Date((rd - RD_1970) * DAY); return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()); };
  // The calendar date at a fixed UTC offset (hours) for a moment, as a local Date.
  const dateAt = (moment, offsetHours) => { const t = new Date(moment.getTime() + offsetHours * 3600000); return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()); };
  const hourAt = (moment, offsetHours) => { const t = new Date(moment.getTime() + offsetHours * 3600000); return t.getUTCHours() + t.getUTCMinutes() / 60; };
  const phases = (id, from, to) => sky().majorPhases(from, to).filter((p) => p.id === id).map((p) => p.at);

  // ---- Hebrew calendar (Dershowitz & Reingold, "Calendrical Calculations") ----
  // Months: 1 Nisan ... 6 Elul, 7 Tishri, 8 Heshvan, 9 Kislev, 10 Tevet, 11 Shevat, 12 Adar (Adar I), 13 Adar II.
  const HEBREW_EPOCH = -1373427;
  const hebrewLeap = (y) => (7 * y + 1) % 19 < 7;
  function hebrewElapsed(y) {
    const months = Math.floor((235 * y - 234) / 19);
    const parts = 12084 + 13753 * months;
    const days = 29 * months + Math.floor(parts / 25920);
    return (3 * (days + 1)) % 7 < 3 ? days + 1 : days;
  }
  function hebrewNewYear(y) {
    const ny0 = hebrewElapsed(y - 1), ny1 = hebrewElapsed(y), ny2 = hebrewElapsed(y + 1);
    const correction = ny2 - ny1 === 356 ? 2 : ny1 - ny0 === 382 ? 1 : 0;
    return HEBREW_EPOCH + ny1 + correction;
  }
  function hebrewMonthLength(m, y) {
    const yearLength = hebrewNewYear(y + 1) - hebrewNewYear(y);
    if ([2, 4, 6, 10, 13].includes(m)) return 29;
    if (m === 12 && !hebrewLeap(y)) return 29;
    if (m === 8 && yearLength % 10 !== 5) return 29; // Heshvan is long only in 355/385-day years
    if (m === 9 && yearLength % 10 === 3) return 29; // Kislev is short in 353/383-day years
    return 30;
  }
  function hebrewToRd(y, m, d) {
    let rd = hebrewNewYear(y) + d - 1;
    const last = hebrewLeap(y) ? 13 : 12;
    if (m < 7) {
      for (let k = 7; k <= last; k++) rd += hebrewMonthLength(k, y);
      for (let k = 1; k < m; k++) rd += hebrewMonthLength(k, y);
    } else {
      for (let k = 7; k < m; k++) rd += hebrewMonthLength(k, y);
    }
    return rd;
  }
  // A Hebrew date in Gregorian year gy. Tishri-Adar months fall in the Hebrew year that starts
  // in the autumn of gy (or, for Tevet-Adar, the autumn before); Nisan-Elul in gy + 3760.
  const hebrew = (month, day) => (gy) => {
    const out = [];
    for (const hy of [gy + 3760, gy + 3761]) {
      const m = month === 'adar' ? (hebrewLeap(hy) ? 13 : 12) : month;
      const date = fromRd(hebrewToRd(hy, m, day));
      if (date.getFullYear() === gy) out.push(date);
    }
    return out;
  };

  // ---- Islamic calendar (approximate) ----
  // The tabular calendar finds the right month; the month then starts the day after the new
  // moon if it happens before sunset in Mecca (about 18:00, UTC+3), otherwise a day later.
  // Real dates follow moon sightings and can differ by a day from place to place.
  const ISLAMIC_EPOCH = 227015; // R.D. of 1 Muharram AH 1 (July 16, 622, Julian)
  const islamicTabular = (y, m, d) => ISLAMIC_EPOCH - 1 + (y - 1) * 354 + Math.floor((3 + 11 * y) / 30) + 29 * (m - 1) + Math.floor(m / 2) + d;
  function islamicMonthStart(hy, m) {
    const tab = fromRd(islamicTabular(hy, m, 1));
    const moons = phases('new', addDays(tab, -12), addDays(tab, 8));
    if (!moons.length) return tab;
    const aim = addDays(tab, -1).getTime();
    const nm = moons.reduce((a, b) => (Math.abs(b - aim) < Math.abs(a - aim) ? b : a));
    return addDays(dateAt(nm, 3), hourAt(nm, 3) < 18 ? 1 : 2);
  }
  const islamic = (month, day) => (gy) => {
    const out = [];
    const base = Math.floor(((gy - 622) * 33) / 32);
    for (let hy = base - 1; hy <= base + 2; hy++) {
      const date = addDays(islamicMonthStart(hy, month), day - 1);
      if (date.getFullYear() === gy) out.push(date);
    }
    return out;
  };

  // ---- Chinese lunar calendar (dates in China, UTC+8) ----
  // Lunar New Year: the new moon between Jan 21 and Feb 20. Month 5 holds the June solstice
  // and month 8 the September equinox, which places the Dragon Boat and Mid-Autumn festivals.
  function lunarNewYear(y) {
    const nm = phases('new', new Date(Date.UTC(y, 0, 19)), new Date(Date.UTC(y, 1, 22)))
      .map((m) => dateAt(m, 8)).find((d) => d >= new Date(y, 0, 21) && d <= new Date(y, 1, 20));
    return nm || null;
  }
  const lunarMonthHolding = (termId, day) => (y) => {
    const term = sky().seasons(y).find((s) => s.id === termId);
    const termDate = dateAt(term.at, 8);
    const starts = phases('new', new Date(term.at.getTime() - 32 * DAY), new Date(term.at.getTime() + 2 * DAY)).map((m) => dateAt(m, 8));
    const start = starts.filter((d) => d <= termDate).pop();
    return start ? addDays(start, day - 1) : null;
  };

  // ---- Hindu festivals (approximate; dates for India, UTC+5:30) ----
  // Holi: the day after Phalguna Purnima, the full moon before the new moon that starts Chaitra
  // (the last new moon before the sun enters Aries, about April 14).
  // Diwali (Lakshmi Puja): the evening of the new moon that ends Ashvin (the last new moon
  // before the sun enters Scorpio, about November 16).
  function holi(y) {
    const nm = phases('new', new Date(Date.UTC(y, 2, 1)), new Date(Date.UTC(y, 3, 13, 18, 30))).pop();
    if (!nm) return null;
    const fm = phases('full', new Date(nm.getTime() - 30 * DAY), nm).pop();
    return fm ? addDays(dateAt(new Date(fm.getTime() - 16 * 3600000), 5.5), 1) : null;
  }
  function diwali(y) {
    const nm = phases('new', new Date(Date.UTC(y, 9, 1)), new Date(Date.UTC(y, 10, 15, 18, 30))).pop();
    return nm ? dateAt(new Date(nm.getTime() - 18 * 3600000), 5.5) : null;
  }

  // ---- Wheel of the Year (solstices and equinoxes from Sky, in this PC's time zone) ----
  // South of the equator (the Sun and Moon place), the wheel is turned half a year.
  let south = false;
  const season = (id) => (y) => { const s = sky().seasons(y).find((x) => x.id === id); return new Date(s.at.getFullYear(), s.at.getMonth(), s.at.getDate()); };
  const wheel = (north, southern) => (y) => (south ? southern : north)(y);

  // ---- Weekend rules for public holidays ----
  // U.S. federal: Saturday -> Friday, Sunday -> Monday.
  const usObserved = (d) => (d.getDay() === 6 ? addDays(d, -1) : d.getDay() === 0 ? addDays(d, 1) : null);
  // UK: a weekend bank holiday moves to the next free weekday (Christmas and Boxing Day: +2 days).
  const ukMonday = (d) => (d.getDay() === 6 ? addDays(d, 2) : d.getDay() === 0 ? addDays(d, 1) : null);
  const ukPlusTwo = (d) => (d.getDay() === 6 || d.getDay() === 0 ? addDays(d, 2) : null);

  // ---- The catalogue ----
  // Category fields: id, name, publicLabel (what its public holidays are called), note (shown
  // under the name in Settings). Holiday fields: id, name, rule, type ('federal' = public
  // holiday; default 'observance'), on (shown by default), observed (weekend rule), approx, note.
  const SUNDOWN = 'Begins at sundown the evening before.';
  const GROUPS = [
    {
      id: 'national', name: 'National',
      categories: [
        {
          id: 'us', name: 'United States', publicLabel: 'U.S. federal holiday',
          holidays: [
            { id: 'us.newyear', name: "New Year's Day", rule: fixed(1, 1), type: 'federal', on: true, observed: usObserved },
            { id: 'us.mlk', name: 'Martin Luther King Jr. Day', rule: since(1986, nthWeekday(1, 1, 3)), type: 'federal', on: true, observed: usObserved },
            { id: 'us.presidents', name: "Presidents' Day", rule: nthWeekday(2, 1, 3), type: 'federal', on: true, observed: usObserved },
            { id: 'us.memorial', name: 'Memorial Day', rule: nthWeekday(5, 1, -1), type: 'federal', on: true, observed: usObserved },
            { id: 'us.juneteenth', name: 'Juneteenth', rule: since(2021, fixed(6, 19)), type: 'federal', on: true, observed: usObserved },
            { id: 'us.independence', name: 'Independence Day', rule: fixed(7, 4), type: 'federal', on: true, observed: usObserved },
            { id: 'us.labor', name: 'Labor Day', rule: nthWeekday(9, 1, 1), type: 'federal', on: true, observed: usObserved },
            { id: 'us.columbus', name: "Columbus Day / Indigenous Peoples' Day", rule: nthWeekday(10, 1, 2), type: 'federal', on: true, observed: usObserved },
            { id: 'us.veterans', name: 'Veterans Day', rule: fixed(11, 11), type: 'federal', on: true, observed: usObserved },
            { id: 'us.thanksgiving', name: 'Thanksgiving', rule: nthWeekday(11, 4, 4), type: 'federal', on: true, observed: usObserved },
            { id: 'us.christmas', name: 'Christmas Day', rule: fixed(12, 25), type: 'federal', on: true, observed: usObserved },
            { id: 'us.groundhog', name: 'Groundhog Day', rule: fixed(2, 2), on: true },
            { id: 'us.valentine', name: "Valentine's Day", rule: fixed(2, 14), on: true },
            { id: 'us.dst-begins', name: 'Daylight Saving Time begins', rule: since(2007, nthWeekday(3, 0, 2)), on: true },
            { id: 'us.stpatrick', name: "St. Patrick's Day", rule: fixed(3, 17), on: true },
            { id: 'us.aprilfools', name: "April Fools' Day", rule: fixed(4, 1), on: true },
            { id: 'us.earth', name: 'Earth Day', rule: since(1970, fixed(4, 22)), on: true },
            { id: 'us.cinco', name: 'Cinco de Mayo', rule: fixed(5, 5), on: true },
            { id: 'us.mother', name: "Mother's Day", rule: nthWeekday(5, 0, 2), on: true },
            { id: 'us.flag', name: 'Flag Day', rule: fixed(6, 14), on: true },
            { id: 'us.father', name: "Father's Day", rule: nthWeekday(6, 0, 3), on: true },
            { id: 'us.halloween', name: 'Halloween', rule: fixed(10, 31), on: true },
            { id: 'us.dst-ends', name: 'Daylight Saving Time ends', rule: since(2007, nthWeekday(11, 0, 1)), on: true },
            { id: 'us.blackfriday', name: 'Black Friday', rule: (y) => addDays(nthWeekday(11, 4, 4)(y), 1), on: true },
            { id: 'us.newyearseve', name: "New Year's Eve", rule: fixed(12, 31), on: true },
            { id: 'us.election', name: 'Election Day', rule: (y) => addDays(nthWeekday(11, 1, 1)(y), 1) },
            { id: 'us.tax', name: 'Tax Day', rule: (y) => { const d = new Date(y, 3, 15); return d.getDay() === 6 ? addDays(d, 2) : d.getDay() === 0 ? addDays(d, 1) : d; } },
            { id: 'us.patriot', name: 'Patriot Day', rule: since(2002, fixed(9, 11)) },
          ],
        },
        {
          id: 'ca', name: 'Canada', publicLabel: 'Canadian statutory holiday',
          holidays: [
            { id: 'ca.newyear', name: "New Year's Day", rule: fixed(1, 1), type: 'federal' },
            { id: 'ca.goodfriday', name: 'Good Friday', rule: easterOffset(-2), type: 'federal' },
            { id: 'ca.victoria', name: 'Victoria Day', rule: weekdayOnOrBefore(5, 24, 1), type: 'federal' },
            { id: 'ca.canada', name: 'Canada Day', rule: fixed(7, 1), type: 'federal' },
            { id: 'ca.labour', name: 'Labour Day', rule: nthWeekday(9, 1, 1), type: 'federal' },
            { id: 'ca.truth', name: 'National Day for Truth and Reconciliation', rule: since(2021, fixed(9, 30)), type: 'federal' },
            { id: 'ca.thanksgiving', name: 'Thanksgiving (Canada)', rule: nthWeekday(10, 1, 2), type: 'federal' },
            { id: 'ca.remembrance', name: 'Remembrance Day', rule: fixed(11, 11), type: 'federal' },
            { id: 'ca.christmas', name: 'Christmas Day', rule: fixed(12, 25), type: 'federal' },
            { id: 'ca.boxing', name: 'Boxing Day', rule: fixed(12, 26), type: 'federal' },
            { id: 'ca.family', name: 'Family Day', rule: nthWeekday(2, 1, 3), note: 'In most provinces.' },
            { id: 'ca.stjean', name: 'Saint-Jean-Baptiste Day', rule: fixed(6, 24), note: 'Quebec.' },
            { id: 'ca.civic', name: 'Civic Holiday', rule: nthWeekday(8, 1, 1), note: 'In most provinces.' },
          ],
        },
        {
          id: 'mx', name: 'Mexico', publicLabel: 'Mexican official holiday',
          holidays: [
            { id: 'mx.newyear', name: "New Year's Day (Año Nuevo)", rule: fixed(1, 1), type: 'federal' },
            { id: 'mx.constitution', name: 'Constitution Day (Día de la Constitución)', rule: since(2006, nthWeekday(2, 1, 1), fixed(2, 5)), type: 'federal' },
            { id: 'mx.juarez', name: "Benito Juárez's Birthday", rule: since(2006, nthWeekday(3, 1, 3), fixed(3, 21)), type: 'federal' },
            { id: 'mx.labour', name: 'Labour Day (Día del Trabajo)', rule: fixed(5, 1), type: 'federal' },
            { id: 'mx.independence', name: 'Independence Day (Día de la Independencia)', rule: fixed(9, 16), type: 'federal' },
            { id: 'mx.inauguration', name: 'Presidential Inauguration', rule: (y) => (y >= 2024 && (y - 2024) % 6 === 0 ? new Date(y, 9, 1) : null), type: 'federal' },
            { id: 'mx.revolution', name: 'Revolution Day (Día de la Revolución)', rule: since(2006, nthWeekday(11, 1, 3), fixed(11, 20)), type: 'federal' },
            { id: 'mx.christmas', name: 'Christmas Day (Navidad)', rule: fixed(12, 25), type: 'federal' },
            { id: 'mx.children', name: "Children's Day (Día del Niño)", rule: fixed(4, 30) },
            { id: 'mx.puebla', name: 'Battle of Puebla (Cinco de Mayo)', rule: fixed(5, 5) },
            { id: 'mx.mothers', name: "Mother's Day (Día de las Madres)", rule: fixed(5, 10) },
            { id: 'mx.dead1', name: 'Day of the Dead begins (Día de Muertos)', rule: fixed(11, 1) },
            { id: 'mx.dead2', name: 'Day of the Dead (Día de Muertos)', rule: fixed(11, 2) },
            { id: 'mx.guadalupe', name: 'Our Lady of Guadalupe', rule: fixed(12, 12) },
          ],
        },
        {
          id: 'uk', name: 'United Kingdom', publicLabel: 'UK bank holiday', note: 'Bank holidays for England and Wales.',
          holidays: [
            { id: 'uk.newyear', name: "New Year's Day", rule: fixed(1, 1), type: 'federal', observed: ukMonday },
            { id: 'uk.goodfriday', name: 'Good Friday', rule: easterOffset(-2), type: 'federal' },
            { id: 'uk.eastermonday', name: 'Easter Monday', rule: easterOffset(1), type: 'federal' },
            { id: 'uk.earlymay', name: 'Early May bank holiday', rule: nthWeekday(5, 1, 1), type: 'federal' },
            { id: 'uk.spring', name: 'Spring bank holiday', rule: nthWeekday(5, 1, -1), type: 'federal' },
            { id: 'uk.summer', name: 'Summer bank holiday', rule: nthWeekday(8, 1, -1), type: 'federal' },
            { id: 'uk.christmas', name: 'Christmas Day', rule: fixed(12, 25), type: 'federal', observed: ukPlusTwo },
            { id: 'uk.boxing', name: 'Boxing Day', rule: fixed(12, 26), type: 'federal', observed: ukPlusTwo },
            { id: 'uk.burns', name: 'Burns Night', rule: fixed(1, 25) },
            { id: 'uk.stdavid', name: "St David's Day", rule: fixed(3, 1) },
            { id: 'uk.mothering', name: 'Mothering Sunday', rule: easterOffset(-21) },
            { id: 'uk.stgeorge', name: "St George's Day", rule: fixed(4, 23) },
            { id: 'uk.father', name: "Father's Day (UK)", rule: nthWeekday(6, 0, 3) },
            { id: 'uk.bonfire', name: 'Bonfire Night', rule: fixed(11, 5) },
            { id: 'uk.remembrance', name: 'Remembrance Sunday', rule: nthWeekday(11, 0, 2) },
            { id: 'uk.standrew', name: "St Andrew's Day", rule: fixed(11, 30), note: 'A bank holiday in Scotland.' },
          ],
        },
        {
          id: 'intl', name: 'International days', note: 'Days marked by the United Nations.',
          holidays: [
            { id: 'intl.women', name: "International Women's Day", rule: fixed(3, 8) },
            { id: 'intl.happiness', name: 'International Day of Happiness', rule: fixed(3, 20) },
            { id: 'intl.health', name: 'World Health Day', rule: fixed(4, 7) },
            { id: 'intl.environment', name: 'World Environment Day', rule: fixed(6, 5) },
            { id: 'intl.oceans', name: 'World Oceans Day', rule: fixed(6, 8) },
            { id: 'intl.friendship', name: 'International Day of Friendship', rule: fixed(7, 30) },
            { id: 'intl.youth', name: 'International Youth Day', rule: fixed(8, 12) },
            { id: 'intl.peace', name: 'International Day of Peace', rule: fixed(9, 21) },
            { id: 'intl.mental', name: 'World Mental Health Day', rule: fixed(10, 10) },
            { id: 'intl.un', name: 'United Nations Day', rule: fixed(10, 24) },
            { id: 'intl.men', name: "International Men's Day", rule: fixed(11, 19) },
            { id: 'intl.human', name: 'Human Rights Day', rule: fixed(12, 10) },
          ],
        },
      ],
    },
    {
      id: 'religious', name: 'Religious & cultural',
      categories: [
        {
          id: 'christian', name: 'Christian',
          holidays: [
            { id: 'chr.epiphany', name: 'Epiphany', rule: fixed(1, 6) },
            { id: 'chr.shrove', name: 'Shrove Tuesday (Mardi Gras)', rule: easterOffset(-47) },
            { id: 'chr.ash', name: 'Ash Wednesday', rule: easterOffset(-46) },
            { id: 'chr.palm', name: 'Palm Sunday', rule: easterOffset(-7) },
            { id: 'chr.maundy', name: 'Maundy Thursday', rule: easterOffset(-3) },
            { id: 'chr.goodfriday', name: 'Good Friday', rule: easterOffset(-2), on: true },
            { id: 'chr.easter', name: 'Easter Sunday', rule: easter, on: true },
            { id: 'chr.ascension', name: 'Ascension Day', rule: easterOffset(39) },
            { id: 'chr.pentecost', name: 'Pentecost', rule: easterOffset(49) },
            { id: 'chr.allsaints', name: "All Saints' Day", rule: fixed(11, 1) },
            { id: 'chr.advent', name: 'First Sunday of Advent', rule: (y) => addDays(weekdayOnOrBefore(12, 24, 0)(y), -21) },
            { id: 'chr.christmaseve', name: 'Christmas Eve', rule: fixed(12, 24), on: true },
            { id: 'chr.christmas', name: 'Christmas Day', rule: fixed(12, 25) },
          ],
        },
        {
          id: 'orthodox', name: 'Orthodox Christian',
          holidays: [
            { id: 'orth.christmas', name: 'Orthodox Christmas', rule: (y) => julianFixed(12, 25)(y - 1) }, // Julian Dec 25 = Jan 7
            { id: 'orth.theophany', name: 'Theophany', rule: julianFixed(1, 6) },
            { id: 'orth.goodfriday', name: 'Orthodox Good Friday', rule: orthodoxOffset(-2) },
            { id: 'orth.easter', name: 'Orthodox Easter', rule: orthodoxEaster },
            { id: 'orth.pentecost', name: 'Orthodox Pentecost', rule: orthodoxOffset(49) },
          ],
        },
        {
          id: 'jewish', name: 'Jewish', note: 'Each holiday begins at sundown the evening before the day shown.',
          holidays: [
            { id: 'jew.tubishvat', name: "Tu BiShvat", rule: hebrew(11, 15), note: SUNDOWN },
            { id: 'jew.purim', name: 'Purim', rule: hebrew('adar', 14), note: SUNDOWN },
            { id: 'jew.passover', name: 'Passover (first day)', rule: hebrew(1, 15), note: SUNDOWN },
            { id: 'jew.shavuot', name: 'Shavuot', rule: hebrew(3, 6), note: SUNDOWN },
            { id: 'jew.tishabav', name: "Tisha B'Av", rule: (y) => hebrew(5, 9)(y).map((d) => (d.getDay() === 6 ? addDays(d, 1) : d)), note: SUNDOWN },
            { id: 'jew.roshhashanah', name: 'Rosh Hashanah', rule: hebrew(7, 1), note: SUNDOWN },
            { id: 'jew.yomkippur', name: 'Yom Kippur', rule: hebrew(7, 10), note: SUNDOWN },
            { id: 'jew.sukkot', name: 'Sukkot (first day)', rule: hebrew(7, 15), note: SUNDOWN },
            { id: 'jew.simchat', name: 'Simchat Torah', rule: hebrew(7, 23), note: SUNDOWN },
            { id: 'jew.hanukkah', name: 'Hanukkah (first day)', rule: hebrew(9, 25), note: SUNDOWN },
          ],
        },
        {
          id: 'islamic', name: 'Islamic', note: 'Calculated, so a date can be a day off from the local moon sighting. Each begins at sundown the evening before.',
          holidays: [
            { id: 'isl.newyear', name: 'Islamic New Year', rule: islamic(1, 1), approx: true },
            { id: 'isl.ashura', name: 'Ashura', rule: islamic(1, 10), approx: true },
            { id: 'isl.mawlid', name: 'Mawlid (the Prophet\'s Birthday)', rule: islamic(3, 12), approx: true },
            { id: 'isl.isra', name: "Isra and Mi'raj", rule: islamic(7, 27), approx: true },
            { id: 'isl.ramadan', name: 'Ramadan begins', rule: islamic(9, 1), approx: true },
            { id: 'isl.qadr', name: 'Laylat al-Qadr', rule: islamic(9, 27), approx: true },
            { id: 'isl.fitr', name: 'Eid al-Fitr', rule: islamic(10, 1), approx: true },
            { id: 'isl.arafah', name: 'Day of Arafah', rule: islamic(12, 9), approx: true },
            { id: 'isl.adha', name: 'Eid al-Adha', rule: islamic(12, 10), approx: true },
          ],
        },
        {
          id: 'hindu', name: 'Hindu', note: 'Calculated from the moon for India, so local calendars can differ by a day.',
          holidays: [
            { id: 'hin.holi', name: 'Holi', rule: holi, approx: true },
            { id: 'hin.diwali', name: 'Diwali', rule: diwali, approx: true },
          ],
        },
        {
          id: 'lunar', name: 'Lunar calendar (Chinese)', note: 'Worked out from the moon for China time.',
          holidays: [
            { id: 'lun.newyear', name: 'Lunar New Year', rule: lunarNewYear },
            { id: 'lun.lantern', name: 'Lantern Festival', rule: (y) => { const d = lunarNewYear(y); return d ? addDays(d, 14) : null; } },
            { id: 'lun.dragonboat', name: 'Dragon Boat Festival', rule: lunarMonthHolding('june', 5) },
            { id: 'lun.midautumn', name: 'Mid-Autumn Festival', rule: lunarMonthHolding('september', 15) },
          ],
        },
        {
          id: 'pagan', name: 'Wiccan & Pagan', note: 'The Wheel of the Year. If your Sun and Moon place is south of the equator, the southern dates are used.',
          holidays: [
            { id: 'pag.imbolc', name: 'Imbolc', rule: wheel(fixed(2, 1), fixed(8, 1)) },
            { id: 'pag.ostara', name: 'Ostara', rule: wheel(season('march'), season('september')) },
            { id: 'pag.beltane', name: 'Beltane', rule: wheel(fixed(5, 1), fixed(10, 31)) },
            { id: 'pag.litha', name: 'Litha (Midsummer)', rule: wheel(season('june'), season('december')) },
            { id: 'pag.lughnasadh', name: 'Lughnasadh (Lammas)', rule: wheel(fixed(8, 1), fixed(2, 1)) },
            { id: 'pag.mabon', name: 'Mabon', rule: wheel(season('september'), season('march')) },
            { id: 'pag.samhain', name: 'Samhain', rule: wheel(fixed(10, 31), fixed(5, 1)) },
            { id: 'pag.yule', name: 'Yule', rule: wheel(season('december'), season('june')) },
          ],
        },
      ],
    },
    {
      id: 'fun', name: 'Fun & unofficial',
      categories: [
        {
          id: 'internet', name: 'Internet and fun days',
          holidays: [
            { id: 'fun.hug', name: 'National Hugging Day', rule: fixed(1, 21) },
            { id: 'fun.opposite', name: 'Opposite Day', rule: fixed(1, 25) },
            { id: 'fun.leap', name: 'Leap Day', rule: fixed(2, 29) },
            { id: 'fun.mario', name: 'Mario Day (MAR10)', rule: fixed(3, 10) },
            { id: 'fun.pi', name: 'Pi Day', rule: fixed(3, 14) },
            { id: 'fun.starwars', name: 'Star Wars Day (May the 4th)', rule: fixed(5, 4) },
            { id: 'fun.towel', name: 'Towel Day / Geek Pride Day', rule: fixed(5, 25) },
            { id: 'fun.ufo', name: 'World UFO Day', rule: fixed(7, 2) },
            { id: 'fun.emoji', name: 'World Emoji Day', rule: fixed(7, 17) },
            { id: 'fun.piapprox', name: 'Pi Approximation Day', rule: fixed(7, 22) },
            { id: 'fun.cat', name: 'International Cat Day', rule: fixed(8, 8) },
            { id: 'fun.dog', name: 'National Dog Day', rule: fixed(8, 26) },
            { id: 'fun.programmers', name: "Programmers' Day", rule: (y) => new Date(y, 0, 256) },
            { id: 'fun.pirate', name: 'Talk Like a Pirate Day', rule: fixed(9, 19) },
            { id: 'fun.mole', name: 'Mole Day', rule: fixed(10, 23) },
            { id: 'fun.kindness', name: 'World Kindness Day', rule: fixed(11, 13) },
            { id: 'fun.friday13', name: 'Friday the 13th', rule: (y) => { const out = []; for (let m = 0; m < 12; m++) { const d = new Date(y, m, 13); if (d.getDay() === 5) out.push(d); } return out; } },
          ],
        },
        {
          id: 'food', name: 'Food days',
          holidays: [
            { id: 'food.pizza', name: 'National Pizza Day', rule: fixed(2, 9) },
            { id: 'food.pancake', name: 'Pancake Day', rule: easterOffset(-47) },
            { id: 'food.donut', name: 'National Donut Day', rule: nthWeekday(6, 5, 1) },
            { id: 'food.chocolate', name: 'World Chocolate Day', rule: fixed(7, 7) },
            { id: 'food.icecream', name: 'National Ice Cream Day', rule: nthWeekday(7, 0, 3) },
            { id: 'food.coffee', name: 'International Coffee Day', rule: fixed(10, 1) },
            { id: 'food.taco', name: 'National Taco Day', rule: fixed(10, 4) },
            { id: 'food.sandwich', name: 'National Sandwich Day', rule: fixed(11, 3) },
          ],
        },
      ],
    },
  ];
  const GROUP_IDS = GROUPS.map((g) => g.id);

  // ---- People's own categories ----
  // custom: [{ id, group, name, holidays: [{ id, name, rule }] }]
  //   rule: { type: 'yearly', month, day } | { type: 'nth', month, weekday, n (1-4 or -1) } | { type: 'once', date: 'YYYY-MM-DD' }
  function customRule(r) {
    if (!r) return () => null;
    if (r.type === 'yearly') return fixed(r.month, r.day);
    if (r.type === 'nth') return nthWeekday(r.month, r.weekday, r.n);
    if (r.type === 'once') {
      const [y, m, d] = String(r.date).split('-').map(Number);
      return (year) => (year === y ? new Date(y, m - 1, d) : null);
    }
    return () => null;
  }

  // ---- Settings ----
  let enabled = true;
  let chosen = {};  // id -> true/false, only where the person changed the default
  let custom = [];
  let loose = [];
  const listeners = new Set();
  const cache = new Map(); // year -> Map(dateKey -> holiday[])
  const ruleCache = new Map(); // `${id}|${year}` -> Date[]

  // Everything, built-in and own, as one list of categories per group.
  const ownHolidays = (list) => list.map((h) => ({ id: h.id, name: h.name, custom: h.rule, rule: customRule(h.rule) }));
  function groups() {
    const mine = { id: 'mine', name: 'My holidays', categories: [{ id: 'mine', name: 'My holidays', custom: true, loose: true, holidays: ownHolidays(loose) }] };
    return [mine, ...GROUPS.map((g) => ({
      ...g,
      categories: [
        ...g.categories,
        ...custom.filter((c) => c.group === g.id).map((c) => ({
          id: c.id, name: c.name, custom: true,
          holidays: ownHolidays(c.holidays),
        })),
      ],
    }))];
  }
  let tree = groups();
  const byId = () => {
    const map = new Map();
    for (const g of tree) for (const c of g.categories) for (const h of c.holidays) map.set(h.id, { h, c, g });
    return map;
  };
  let index = byId();

  const defaultOn = (id) => { const e = index.get(id); return !!(e && (e.h.on || e.c.custom)); };
  const isOn = (id) => (Object.prototype.hasOwnProperty.call(chosen, id) ? chosen[id] === true : defaultOn(id));

  function configure(s) {
    s = s || {};
    const nextSouth = !!s.south;
    if (nextSouth !== south) ruleCache.clear();
    south = nextSouth;
    enabled = s.enabled !== false;
    chosen = s.chosen && typeof s.chosen === 'object' ? { ...s.chosen } : {};
    custom = Array.isArray(s.custom) ? s.custom : [];
    loose = Array.isArray(s.loose) ? s.loose : [];
    for (const k of [...ruleCache.keys()]) if (k.startsWith('c.')) ruleCache.delete(k); // own holidays may have changed
    tree = groups();
    index = byId();
    cache.clear();
    for (const fn of listeners) fn();
  }

  // ---- Lookup ----
  function datesFor(h, y) {
    const k = `${h.id}|${y}`;
    if (ruleCache.has(k)) return ruleCache.get(k);
    let out;
    try { out = h.rule(y); } catch (err) { console.error('[holidays]', h.id, err); out = null; }
    out = (Array.isArray(out) ? out : [out]).filter((d) => d instanceof Date && !Number.isNaN(d.getTime()));
    ruleCache.set(k, out);
    return out;
  }

  const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

  function entriesFor(y) {
    const out = [];
    let order = 0;
    for (const g of tree) {
      for (const c of g.categories) {
        for (const h of c.holidays) {
          order++;
          if (!isOn(h.id)) continue;
          const base = { id: h.id, name: h.name, type: h.type || 'observance', category: c.name, publicLabel: c.publicLabel || '', note: h.note || '', approx: !!h.approx, order };
          for (const date of datesFor(h, y)) {
            out.push({ ...base, date, observed: false });
            const moved = h.observed && h.observed(date);
            if (moved) out.push({ ...base, date: moved, observed: true, observedText: c.id === 'uk' ? 'substitute day' : 'observed' });
          }
        }
      }
    }
    return out;
  }

  function indexYear(y) {
    if (cache.has(y)) return cache.get(y);
    const days = new Map();
    // Neighbouring years too: e.g. New Year's Day on a Saturday is observed on Dec 31 of the year before.
    if (enabled) {
      for (const e of [...entriesFor(y - 1), ...entriesFor(y), ...entriesFor(y + 1)]) {
        if (e.date.getFullYear() !== y) continue;
        const k = key(e.date);
        if (!days.has(k)) days.set(k, []);
        const { date, ...h } = e;
        days.get(k).push(h);
      }
    }
    for (const [k, list] of days) {
      // Public holidays first, then actual dates before observed ones, then catalogue order.
      list.sort((a, b) => (a.type !== b.type ? (a.type === 'federal' ? -1 : 1) : Number(a.observed) - Number(b.observed) || a.order - b.order));
      // The same holiday from two categories (Christmas Day in the U.S. and Christian lists) shows once.
      const seen = new Set();
      days.set(k, list.filter((h) => { const id = `${h.name.toLowerCase()}|${h.observed}`; if (seen.has(id)) return false; seen.add(id); return true; }));
    }
    cache.set(y, days);
    return days;
  }

  function forDate(date) {
    return indexYear(date.getFullYear()).get(key(date)) || [];
  }

  // The next date (from `from`, that day included) a holiday falls on, within two years, or null.
  function nextDate(id, from = new Date()) {
    const e = index.get(id);
    if (!e) return null;
    const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    for (let y = start.getFullYear(); y <= start.getFullYear() + 2; y++) {
      const hit = datesFor(e.h, y).filter((d) => d >= start).sort((a, b) => a - b)[0];
      if (hit) return hit;
    }
    return null;
  }

  function label(h) {
    return h.observed ? `${h.name} (${h.observedText || 'observed'})` : h.name;
  }

  // "U.S. federal holiday", "Jewish · Begins at sundown the evening before.", ...
  function describe(h) {
    const what = h.type === 'federal' && h.publicLabel ? h.publicLabel : h.category || (h.type === 'federal' ? 'Public holiday' : 'Observance');
    return [what, h.approx ? 'approximate date' : '', h.note].filter(Boolean).join(' · ');
  }

  return {
    configure, groups: () => tree, isOn, defaultOn, nextDate, forDate, label, describe, easter,
    onChange: (fn) => listeners.add(fn), GROUP_IDS,
    // For tests:
    _hebrewToRd: hebrewToRd, _fromRd: fromRd,
  };
})();

if (typeof module !== 'undefined') module.exports = Holidays;
