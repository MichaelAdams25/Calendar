// How long a to-do is expected to take, in whole minutes (0 = not set).
const Durations = {
  MAX: 7 * 24 * 60, // a week
  PRESETS: [15, 30, 45, 60, 90, 120, 180, 240],

  clean(v) {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 && n <= Durations.MAX ? n : 0;
  },

  // 45 -> "45m", 60 -> "1h", 90 -> "1h 30m", 0 -> ""
  label(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ');
  },
};
