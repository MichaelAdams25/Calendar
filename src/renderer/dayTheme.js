// Per-day card colouring, driven by to-do importance.
//
// A day's card takes the colour of its most important *unfinished* to-do.
// When everything is done (or nothing is marked important), it goes back to
// the default blue. The carousel's distance fog is applied on top, so far-away
// cards still dull automatically.

const DayTheme = {
  defaultAccent: '#5b9dff',

  // Importance levels, lowest to highest (ids match Store.IMPORTANCE).
  levels: [
    { id: 'none', label: 'None', color: '#5b9dff' },
    { id: 'low', label: 'Low', color: '#4cc38a' },
    { id: 'medium', label: 'Medium', color: '#ffd166' },
    { id: 'high', label: 'High', color: '#ff9f43' },
    { id: 'critical', label: 'Critical', color: '#ff5d5d' },
  ],

  level(id) {
    return DayTheme.levels.find((l) => l.id === id) || DayTheme.levels[0];
  },

  /** @returns {string|null} a CSS colour for this day, or null for the default. */
  accentFor(date) {
    const top = Store.topImportance(Dates.iso(date));
    return top === 'none' ? null : DayTheme.level(top).color;
  },

  resolve(date) {
    return DayTheme.accentFor(date) || DayTheme.defaultAccent;
  },
};
