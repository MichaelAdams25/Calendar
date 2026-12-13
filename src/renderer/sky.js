// Sun, moon and seasons, worked out offline for any date.
//
//   Sky.seasons(year)        -> [{ id: 'march'|'june'|'september'|'december', name, at: Date }]
//                               equinoxes and solstices (Meeus, Astronomical Algorithms ch. 27;
//                               about a minute off at most for years 1000-3000)
//   Sky.majorPhases(from, to)-> [{ id: 'new'|'first'|'full'|'last', name, at: Date }]
//                               exact moments of the four main moon phases (Meeus ch. 49;
//                               within a couple of minutes)
//   Sky.moon(date)           -> { age (0-1 through the cycle), lit (0-1 of the disc), waxing,
//                                 phase: id of the phase for that local day, name }
//                               for the local day `date` falls on, at local noon
//   Sky.sun(date, lat, lon)  -> { rise, set, noon: Date|null, length: minutes, always: 'up'|'down'|null }
//                               for the local day `date` falls on (NOAA solar position
//                               formulas, standard 0.833 degree horizon; about a minute off)
//   Sky.forDay(date)         -> { season, majorPhase } events that happen on that local day
//
// Local day = the PC's time zone, like the rest of the app. No dependencies, so it
// can be loaded in Node for testing.

const Sky = (() => {
  const RAD = Math.PI / 180;
  const sin = (d) => Math.sin(d * RAD);
  const cos = (d) => Math.cos(d * RAD);
  const norm = (d) => ((d % 360) + 360) % 360;
  const DAY_MS = 86400000;

  // Julian Day <-> Date (UTC)
  const toDate = (jd) => new Date((jd - 2440587.5) * DAY_MS);
  const toJd = (date) => date.getTime() / DAY_MS + 2440587.5;

  // Terrestrial Time - Universal Time, in seconds (Espenak & Meeus polynomials, 1986-2150).
  function deltaT(year) {
    if (year >= 2005 && year < 2050) { const t = year - 2000; return 62.92 + 0.32217 * t + 0.005589 * t * t; }
    if (year >= 1986 && year < 2005) { const t = year - 2000; return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5; }
    if (year >= 2050 && year <= 2150) return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
    const u = (year - 1820) / 100; // rough, outside 1986-2150
    return -20 + 32 * u * u;
  }
  // A moment given in TT (Julian Ephemeris Day) as a Date.
  const fromJde = (jde) => {
    const year = 2000 + (jde - 2451545) / 365.25;
    return toDate(jde - deltaT(year) / 86400);
  };

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const isoKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // ---- Equinoxes and solstices ----

  const SEASON_TERMS = [ // [A, B, C] from Meeus table 27.C
    [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
    [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
    [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
    [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
    [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
    [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
  ];
  const SEASON_MEAN = { // Meeus table 27.B (years 1000-3000), Y = (year - 2000) / 1000
    march: [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
    june: [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.00030],
    september: [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
    december: [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
  };
  // Names as seen from the northern hemisphere; seasonName() swaps them for the south.
  const SEASON_NAMES = { march: 'March Equinox', june: 'June Solstice', september: 'September Equinox', december: 'December Solstice' };

  function seasonMoment(year, id) {
    const Y = (year - 2000) / 1000;
    const [a, b, c, d, e] = SEASON_MEAN[id];
    const jde0 = a + b * Y + c * Y * Y + d * Y ** 3 + e * Y ** 4;
    const T = (jde0 - 2451545) / 36525;
    const W = 35999.373 * T - 2.47;
    const dl = 1 + 0.0334 * cos(W) + 0.0007 * cos(2 * W);
    let S = 0;
    for (const [A, B, C] of SEASON_TERMS) S += A * cos(B + C * T);
    return fromJde(jde0 + (0.00001 * S) / dl);
  }

  const seasonCache = new Map();
  function seasons(year) {
    if (!seasonCache.has(year)) {
      seasonCache.set(year, Object.keys(SEASON_MEAN).map((id) => ({ id, name: SEASON_NAMES[id], at: seasonMoment(year, id) })));
    }
    return seasonCache.get(year);
  }

  // ---- Moon phases ----

  const PHASES = [
    { id: 'new', name: 'New Moon', q: 0 },
    { id: 'first', name: 'First Quarter', q: 0.25 },
    { id: 'full', name: 'Full Moon', q: 0.5 },
    { id: 'last', name: 'Last Quarter', q: 0.75 },
  ];

  // Moment of a main phase for lunation number k (k = integer + 0, .25, .5 or .75; k = 0 is the new moon of 6 Jan 2000).
  function phaseMoment(k) {
    const T = k / 1236.85;
    const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
    let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    const M = norm(2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3);
    const Mp = norm(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
    const F = norm(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
    const Om = norm(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);
    const frac = Math.round((k - Math.floor(k)) * 4) / 4;

    let c;
    if (frac === 0 || frac === 0.5) {
      const nw = frac === 0;
      c = (nw ? -0.4072 : -0.40614) * sin(Mp) + (nw ? 0.17241 : 0.17302) * E * sin(M)
        + (nw ? 0.01608 : 0.01614) * sin(2 * Mp) + (nw ? 0.01039 : 0.01043) * sin(2 * F)
        + (nw ? 0.00739 : 0.00734) * E * sin(Mp - M) - (nw ? 0.00514 : 0.00515) * E * sin(Mp + M)
        + (nw ? 0.00208 : 0.00209) * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F)
        - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp)
        + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * Mp - M)
        - 0.00017 * sin(Om) - 0.00007 * sin(Mp + 2 * M) + 0.00004 * sin(2 * Mp - 2 * F)
        + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(2 * Mp + 2 * F)
        - 0.00003 * sin(Mp + M + 2 * F) + 0.00003 * sin(Mp - M + 2 * F) - 0.00002 * sin(Mp - M - 2 * F)
        - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
    } else {
      c = -0.62801 * sin(Mp) + 0.17172 * E * sin(M) - 0.01183 * E * sin(Mp + M) + 0.00862 * sin(2 * Mp)
        + 0.00804 * sin(2 * F) + 0.00454 * E * sin(Mp - M) + 0.00204 * E * E * sin(2 * M)
        - 0.0018 * sin(Mp - 2 * F) - 0.0007 * sin(Mp + 2 * F) - 0.0004 * sin(3 * Mp)
        - 0.00034 * E * sin(2 * Mp - M) + 0.00032 * E * sin(M + 2 * F) + 0.00032 * E * sin(M - 2 * F)
        - 0.00028 * E * E * sin(Mp + 2 * M) + 0.00027 * E * sin(2 * Mp + M) - 0.00017 * sin(Om)
        - 0.00005 * sin(Mp - M - 2 * F) + 0.00004 * sin(2 * Mp + 2 * F) - 0.00004 * sin(Mp + M + 2 * F)
        + 0.00004 * sin(Mp - 2 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(3 * M)
        + 0.00002 * sin(2 * Mp - 2 * F) + 0.00002 * sin(Mp - M + 2 * F) - 0.00002 * sin(3 * Mp + M);
      const W = 0.00306 - 0.00038 * E * cos(M) + 0.00026 * cos(Mp) - 0.00002 * cos(Mp - M)
        + 0.00002 * cos(Mp + M) + 0.00002 * cos(2 * F);
      c += frac === 0.25 ? W : -W;
    }
    // Planetary arguments (small corrections, all phases).
    const A = [
      [0.000325, 299.77 + 0.107408 * k - 0.009173 * T2], [0.000165, 251.88 + 0.016321 * k], [0.000164, 251.83 + 26.651886 * k],
      [0.000126, 349.42 + 36.412478 * k], [0.00011, 84.66 + 18.206239 * k], [0.000062, 141.74 + 53.303771 * k],
      [0.00006, 207.14 + 2.453732 * k], [0.000056, 154.84 + 7.30686 * k], [0.000047, 34.52 + 27.261239 * k],
      [0.000042, 207.19 + 0.121824 * k], [0.00004, 291.34 + 1.844379 * k], [0.000037, 161.72 + 24.198154 * k],
      [0.000035, 239.56 + 25.513099 * k], [0.000023, 331.55 + 3.592518 * k],
    ];
    for (const [coef, arg] of A) c += coef * sin(arg);
    jde += c;
    return fromJde(jde);
  }

  // Lunation index (k = 0: Jan 2000) near a date.
  const lunationNear = (date) => Math.floor((date.getFullYear() + date.getMonth() / 12 + date.getDate() / 365 - 2000) * 12.3685);

  const phaseCache = new Map(); // integer k -> [4 moments]
  function lunation(k) {
    if (!phaseCache.has(k)) phaseCache.set(k, PHASES.map((p) => phaseMoment(k + p.q)));
    return phaseCache.get(k);
  }

  function majorPhases(from, to) {
    const out = [];
    for (let k = lunationNear(from) - 2; k <= lunationNear(to) + 1; k++) {
      lunation(k).forEach((at, i) => { if (at >= from && at < to) out.push({ ...PHASES[i], at }); });
    }
    return out.sort((a, b) => a.at - b.at).map(({ id, name, at }) => ({ id, name, at }));
  }

  // Events on each local day, cached per day.
  const dayCache = new Map();
  function forDay(date) {
    const key = isoKey(date);
    if (!dayCache.has(key)) {
      const start = startOfDay(date);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
      const season = seasons(start.getFullYear()).find((s) => s.at >= start && s.at < end) || null;
      const majorPhase = majorPhases(start, end)[0] || null;
      if (dayCache.size > 5000) dayCache.clear();
      dayCache.set(key, { season, majorPhase });
    }
    return dayCache.get(key);
  }

  // The moon at local noon: how far through its cycle (from the new moons on either side) and how much is lit.
  const DAILY = [ // names between the main phases
    { id: 'waxing-crescent', name: 'Waxing Crescent' }, { id: 'waxing-gibbous', name: 'Waxing Gibbous' },
    { id: 'waning-gibbous', name: 'Waning Gibbous' }, { id: 'waning-crescent', name: 'Waning Crescent' },
  ];
  function moon(date) {
    const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    let k = lunationNear(noon) + 1;
    while (lunation(k)[0] > noon) k--;
    const moments = [...lunation(k), lunation(k + 1)[0]]; // new, first, full, last, next new
    // Piecewise between the main phases, so quarters are exactly half lit.
    let i = 0;
    while (i < 3 && moments[i + 1] <= noon) i++;
    const age = (i + (noon - moments[i]) / (moments[i + 1] - moments[i])) / 4;
    const lit = (1 - Math.cos(2 * Math.PI * age)) / 2;
    const major = forDay(date).majorPhase;
    const named = major ? PHASES.find((p) => p.id === major.id) : DAILY[i];
    return { age, lit, waxing: age < 0.5, phase: named.id, name: named.name, major };
  }

  // ---- Sunrise and sunset (NOAA) ----

  // Sun's declination (deg) and equation of time (minutes) at a moment.
  function solar(date) {
    const T = (toJd(date) - 2451545) / 36525;
    const L0 = norm(280.46646 + T * (36000.76983 + T * 0.0003032));
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sin(2 * M) * (0.019993 - 0.000101 * T) + sin(3 * M) * 0.000289;
    const trueLong = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = trueLong - 0.00569 - 0.00478 * sin(omega);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * cos(omega);
    const decl = Math.asin(sin(eps) * sin(lambda)) / RAD;
    const y = Math.tan((eps / 2) * RAD) ** 2;
    const eqTime = 4 / RAD * (y * sin(2 * L0) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L0)
      - 0.5 * y * y * sin(4 * L0) - 1.25 * e * e * sin(2 * M));
    return { decl, eqTime };
  }

  // UTC minutes after midnight (of the UTC day `utcMidnight`) for noon, rise (-1) or set (+1).
  function eventMinutes(utcMidnight, lat, lon, which, guess) {
    let minutes = guess;
    for (let i = 0; i < 3; i++) { // recompute at the found moment for precision
      const { decl, eqTime } = solar(new Date(utcMidnight + minutes * 60000));
      const noon = 720 - 4 * lon - eqTime;
      if (!which) { minutes = noon; continue; }
      const cosH = (cos(90.833) - sin(lat) * sin(decl)) / (cos(lat) * cos(decl));
      if (cosH > 1) return { always: 'down' };
      if (cosH < -1) return { always: 'up' };
      minutes = noon + which * 4 * (Math.acos(cosH) / RAD);
    }
    return { minutes };
  }

  const sunCache = new Map();
  function sun(date, lat, lon) {
    const key = `${isoKey(date)}|${lat}|${lon}`;
    if (sunCache.has(key)) return sunCache.get(key);
    // The UTC day around this place's local solar noon for this calendar date.
    const localNoon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    const utcMidnight = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const solarNoonGuess = 720 - 4 * lon;
    // Keep the answer on the local calendar day the user asked about.
    let base = utcMidnight;
    const approxNoon = new Date(base + solarNoonGuess * 60000);
    if (approxNoon - localNoon > 12 * 3600000) base -= DAY_MS;
    if (localNoon - approxNoon > 12 * 3600000) base += DAY_MS;

    const at = (m) => new Date(base + m * 60000);
    const noon = at(eventMinutes(base, lat, lon, 0, solarNoonGuess).minutes);
    const rise = eventMinutes(base, lat, lon, -1, solarNoonGuess - 360);
    const set = eventMinutes(base, lat, lon, 1, solarNoonGuess + 360);
    let out;
    if (rise.always || set.always) {
      const always = rise.always || set.always;
      out = { rise: null, set: null, noon, length: always === 'up' ? 1440 : 0, always };
    } else {
      const r = at(rise.minutes), s = at(set.minutes);
      out = { rise: r, set: s, noon, length: Math.round((s - r) / 60000), always: null };
    }
    if (sunCache.size > 5000) sunCache.clear();
    sunCache.set(key, out);
    return out;
  }

  return { seasons, majorPhases, moon, sun, forDay, PHASES, SEASON_NAMES };
})();

if (typeof module !== 'undefined') module.exports = Sky;
