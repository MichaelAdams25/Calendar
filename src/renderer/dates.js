// Small date helpers shared by all views. All dates are local (PC clock / time zone).
const Dates = {
  startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); },
  addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); },
  firstOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); },
  key(d) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; },
  // YYYY-MM-DD, used when saving to-dos.
  iso(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
  sameDay(a, b) { return Dates.key(a) === Dates.key(b); },
  // Whole days from a to b (DST-safe because both are local midnights).
  diffDays(a, b) { return Math.round((Dates.startOfDay(b) - Dates.startOfDay(a)) / 86400000); },
  relativeLabel(date, today) {
    const n = Dates.diffDays(today, date);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    return n > 0 ? `In ${n} days` : `${-n} days ago`;
  },
};
