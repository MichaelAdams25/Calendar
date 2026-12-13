// Repeat rules for recurring to-dos.
//
// rule: { freq: 'daily'|'weekly'|'monthly'|'yearly', interval: 1-99,
//         weekdays?: [0-6] (weekly, or monthly with nth),
//         nth?: [1-4 | -1] (monthly only: which weeks of the month; -1 = last) }
// end:  { type: 'never' } | { type: 'until', until: 'YYYY-MM-DD' } | { type: 'count', count: 1-999 }
//
// Monthly repeats on the start date's day number (months without that day are
// skipped, e.g. the 31st), or, with `nth`, on the chosen weekdays of those weeks
// of the month: nth [1, 3] + weekdays [0] = the 1st and 3rd Sunday. Yearly repeats on the same month and day (Feb 29
// only in leap years). Weekly repeats on the chosen weekdays, every N weeks
// counted from the week of the start date.

const Recurrence = (() => {
  const FREQS = ['daily', 'weekly', 'monthly', 'yearly'];
  const UNIT = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
  const weekdayShort = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const weekdayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
  const monthDay = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' });
  const fullDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const dayDiff = (a, b) => Math.round((b - a) / 86400000); // both local midnights
  const weekStart = (d) => Dates.addDays(d, -d.getDay());
  const ordinal = (n) => {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };

  function weekdaysOf(rule, start) {
    return rule.weekdays && rule.weekdays.length ? rule.weekdays : [start.getDay()];
  }

  const NTH = [1, 2, 3, 4, -1];
  const byWeekday = (rule) => rule.freq === 'monthly' && Array.isArray(rule.nth) && rule.nth.length > 0;
  const daysInMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  // Which "nth" values day d counts as: [2] for the 2nd Tuesday, [4, -1] for a 4th that is also the last.
  function nthOf(d) {
    const out = [Math.ceil(d.getDate() / 7)];
    if (d.getDate() + 7 > daysInMonth(d)) out.push(-1);
    return out;
  }
  const nthWord = (n) => (n === -1 ? 'last' : ordinal(n));
  const listWords = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

  // Does the rule (ignoring its end) produce an occurrence on day d?
  function matchesRule(rule, start, d) {
    if (d < start) return false;
    const n = rule.interval || 1;
    switch (rule.freq) {
      case 'daily':
        return dayDiff(start, d) % n === 0;
      case 'weekly':
        if (!weekdaysOf(rule, start).includes(d.getDay())) return false;
        return Math.round(dayDiff(weekStart(start), weekStart(d)) / 7) % n === 0;
      case 'monthly': {
        if (((d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth()) % n !== 0) return false;
        if (!byWeekday(rule)) return d.getDate() === start.getDate();
        return weekdaysOf(rule, start).includes(d.getDay()) && nthOf(d).some((k) => rule.nth.includes(k));
      }
      case 'yearly':
        return d.getDate() === start.getDate() && d.getMonth() === start.getMonth()
          && (d.getFullYear() - start.getFullYear()) % n === 0;
      default:
        return false;
    }
  }

  // For "after N times": the date of the last occurrence (cached).
  const lastDateCache = new Map();
  function lastDate(series) {
    const key = `${series.start}|${JSON.stringify(series.rule)}|${series.end.count}`;
    if (lastDateCache.has(key)) return lastDateCache.get(key);
    const start = parse(series.start);
    let found = 0;
    let last = start;
    for (let i = 0, d = start; i < 366 * 30 && found < series.end.count; i++, d = Dates.addDays(start, i)) {
      if (matchesRule(series.rule, start, d)) { found++; last = d; }
    }
    lastDateCache.set(key, last);
    return last;
  }

  function occursOn(series, d) {
    const start = parse(series.start);
    if (!matchesRule(series.rule, start, d)) return false;
    if (series.end.type === 'until') return d <= parse(series.end.until);
    if (series.end.type === 'count') return d <= lastDate(series);
    return true;
  }

  // Occurrence dates (ISO) between two dates, inclusive.
  function between(series, from, to) {
    const out = [];
    const start = parse(series.start);
    let d = from < start ? start : Dates.startOfDay(from);
    for (let i = 0; d <= to && i < 3660; i++, d = Dates.addDays(d, 1)) {
      if (occursOn(series, d)) out.push(Dates.iso(d));
    }
    return out;
  }

  // When a series moves (e.g. Mondays -> Tuesdays), carry its per-day records
  // ({ iso: value }) over to the matching new days. Records stay on their date
  // if the series still falls on the old days, or if it now repeats so
  // differently that days can't be matched up.
  function moveDates(before, after, byDate) {
    const shape = (s) => [s.rule.freq, s.rule.interval || 1,
      s.rule.freq === 'weekly' || byWeekday(s.rule) ? weekdaysOf(s.rule, parse(s.start)).length : 0,
      byWeekday(s.rule) ? s.rule.nth.join('/') : ''].join();
    const firstFrom = (s, from) => between({ ...s, end: { type: 'never' } }, from, Dates.addDays(from, 800))[0];
    const newStart = parse(after.start);
    const fits = (d) => matchesRule(after.rule, newStart, d);

    if (!Object.keys(byDate).length || shape(before) !== shape(after)) return byDate;
    const oldFirst = firstFrom(before, parse(before.start));
    const newFirst = firstFrom(after, newStart);
    if (!oldFirst || !newFirst || oldFirst === newFirst) return byDate;
    const later = oldFirst > newFirst ? oldFirst : newFirst;
    const shared = firstFrom(before, parse(later));
    if (shared && fits(parse(shared))) return byDate;

    const shift = dayDiff(parse(oldFirst), parse(newFirst));
    const out = {};
    for (const iso of Object.keys(byDate).sort()) {
      const target = Dates.addDays(parse(iso), shift);
      // Months differ in length, so the matching day can be up to 3 days off.
      const near = [0, -1, 1, -2, 2, -3, 3].map((n) => Dates.addDays(target, n)).find((d) => fits(d) && !(Dates.iso(d) in out));
      if (near) out[Dates.iso(near)] = byDate[iso];
    }
    return out;
  }

  // Ready-made choices for the form, labelled for the chosen date.
  function presets(date) {
    const wd = date.getDay();
    return [
      { id: 'none', label: 'Does not repeat', rule: null },
      { id: 'daily', label: 'Every day', rule: { freq: 'daily', interval: 1 } },
      { id: 'weekdays', label: 'Every weekday (Mon–Fri)', rule: { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] } },
      { id: 'weekly', label: `Every week on ${weekdayLong.format(date)}`, rule: { freq: 'weekly', interval: 1, weekdays: [wd] } },
      { id: 'biweekly', label: `Every 2 weeks on ${weekdayLong.format(date)}`, rule: { freq: 'weekly', interval: 2, weekdays: [wd] } },
      { id: 'monthly', label: `Every month on the ${ordinal(date.getDate())}`, rule: { freq: 'monthly', interval: 1 } },
      // A 5th weekday is always the last one, so it's only offered as "last".
      ...(nthOf(date)[0] <= 4 ? [{ id: 'monthly-nth', label: `Every month on the ${ordinal(nthOf(date)[0])} ${weekdayLong.format(date)}`, rule: { freq: 'monthly', interval: 1, nth: [nthOf(date)[0]], weekdays: [wd] } }] : []),
      ...(nthOf(date).includes(-1) ? [{ id: 'monthly-last', label: `Every month on the last ${weekdayLong.format(date)}`, rule: { freq: 'monthly', interval: 1, nth: [-1], weekdays: [wd] } }] : []),
      { id: 'yearly', label: `Every year on ${monthDay.format(date)}`, rule: { freq: 'yearly', interval: 1 } },
      { id: 'custom', label: 'Custom…', rule: null },
    ];
  }

  const usesWeekdays = (r) => r.freq === 'weekly' || byWeekday(r);
  const sameRule = (a, b) => !!a && !!b && a.freq === b.freq && (a.interval || 1) === (b.interval || 1)
    && JSON.stringify(usesWeekdays(a) ? (a.weekdays || []) : []) === JSON.stringify(usesWeekdays(b) ? (b.weekdays || []) : [])
    && JSON.stringify(byWeekday(a) ? a.nth : []) === JSON.stringify(byWeekday(b) ? b.nth : []);

  // Which preset (if any) a rule equals for a given date.
  function presetFor(rule, date) {
    if (!rule) return 'none';
    const p = presets(date).find((x) => x.rule && sameRule(x.rule, rule));
    return p ? p.id : 'custom';
  }

  // "Every 2 weeks on Mon, Wed · until Jan 5, 2027"
  function describe(rule, end, startIso) {
    if (!rule) return '';
    const start = parse(startIso);
    const n = rule.interval || 1;
    let text = n === 1 ? `Every ${UNIT[rule.freq]}` : `Every ${n} ${UNIT[rule.freq]}s`;
    if (rule.freq === 'weekly') {
      const days = weekdaysOf(rule, start);
      const names = days.map((w) => weekdayShort.format(Dates.addDays(start, w - start.getDay())));
      text += ` on ${days.join() === '1,2,3,4,5' ? 'weekdays' : names.join(', ')}`;
    } else if (byWeekday(rule)) {
      const days = weekdaysOf(rule, start).map((w) => (rule.weekdays && rule.weekdays.length > 1 ? weekdayShort : weekdayLong).format(Dates.addDays(start, w - start.getDay())));
      text += ` on the ${listWords(rule.nth.map(nthWord))} ${listWords(days)}`;
    } else if (rule.freq === 'monthly') {
      text += ` on the ${ordinal(start.getDate())}`;
    } else if (rule.freq === 'yearly') {
      text += ` on ${monthDay.format(start)}`;
    }
    if (end && end.type === 'until') text += ` · until ${fullDate.format(parse(end.until))}`;
    if (end && end.type === 'count') text += ` · ${end.count} time${end.count === 1 ? '' : 's'}`;
    return text;
  }

  // Validate/clean a rule from saved data or the form.
  function cleanRule(r) {
    if (!r || !FREQS.includes(r.freq)) return null;
    const rule = { freq: r.freq, interval: Math.min(99, Math.max(1, parseInt(r.interval, 10) || 1)) };
    if (r.freq === 'weekly' && Array.isArray(r.weekdays)) {
      const days = [...new Set(r.weekdays.map(Number).filter((w) => Number.isInteger(w) && w >= 0 && w <= 6))].sort();
      if (days.length) rule.weekdays = days;
    }
    if (r.freq === 'monthly' && Array.isArray(r.nth)) {
      const nth = NTH.filter((k) => r.nth.map(Number).includes(k));
      if (nth.length) {
        rule.nth = nth;
        const days = [...new Set((Array.isArray(r.weekdays) ? r.weekdays : []).map(Number).filter((w) => Number.isInteger(w) && w >= 0 && w <= 6))].sort();
        if (days.length) rule.weekdays = days;
      }
    }
    return rule;
  }

  function cleanEnd(e) {
    if (e && e.type === 'until' && /^\d{4}-\d{2}-\d{2}$/.test(e.until)) return { type: 'until', until: e.until };
    if (e && e.type === 'count') return { type: 'count', count: Math.min(999, Math.max(1, parseInt(e.count, 10) || 1)) };
    return { type: 'never' };
  }

  return { occursOn, between, moveDates, presets, presetFor, describe, cleanRule, cleanEnd, parse, nthOf, nthWord, byWeekday, UNIT, NTH };
})();
