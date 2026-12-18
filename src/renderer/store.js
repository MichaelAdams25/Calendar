// App data: sections, to-dos, repeating to-dos and reminder bookkeeping.
// Every change is saved to disk at once (through the main process; see
// src/dataStore.js) and listeners are told.
//
// Saved shape (calendar-data.json):
// {
//   "version": 1,
//   "sections": [{ "id", "name", "hue" }],                          // display order
//   "tasks":    [{ "id", "date": "YYYY-MM-DD", "sectionId", "text", "notes",
//                  "importance", "time": "HH:MM" | "", "duration": minutes (0 = not set),
//                  "reminders": [minutesBefore],
//                  "subtasks": [{ "id", "text", "done" }], "focus": bool (see focusMode.js),
//                  "done", "created", "updated" }],
//   "series":   [{ "id", "start": "YYYY-MM-DD", "rule", "end",      // see recurrence.js
//                  "sectionId", "text", "notes", "importance", "time", "duration", "reminders",
//                  "subtasks": [{ "id", "text" }], "focus",
//                  "exceptions": { "YYYY-MM-DD": { done?, deleted?, text?, notes?, importance?, duration?, focus?, subtasks?, subDone?: [ids], updated? } },
//                  "created", "updated" }],
//   "reminderLog": { "<key>": firedAtMs },                           // so a reminder fires once
//   "focusLog": { "<task id>|<date>|<time>": { started, nudged, rested, checked, until, stopped } },  // times in ms
//   "suggestionLog": { "<key>": handledAtMs },                       // a helper's suggestions that were added or dismissed
//   "snoozes":  [{ "id", "taskId", "fireAt" }],
//   "settings": { "art": { "enabled": bool, "opacity": 0-100, "source": "folder"|"windows"|"both", "cycle": minutes (0 = once a day) }, "banner": { "mode": "same"|"own"|"off"|"stars", "image": file name, "opacity": 0-100,
//                             "plain": { "color", "color2", "style", "opacity" } },   // see bannerColors.js
//                 "layout": { "start": "day"|"one"|"month"|"year" },
//                 "cards": { "opacity": 10-100, "sort": "section"|"time", "hideEmpty": bool (Day view only) },
//                 "text": { "font": id, "size": percent }, "googlePush": { "enabled": bool },
//                 "suggestions": { "helperTab": bool },
//                 "stars": { "cards": bool },   // constellations behind the top of the day cards (starsUi.js); banner mode "stars" = night sky
//                 "weather": { "enabled": bool, "unit": "f"|"c" },   // forecast on the day cards (weather.js)
//                 "sky": { "moon": bool, "seasons": bool, "sun": bool, "place": { "label", "lat", "lon" } | null },  // see skyUi.js
//                 "moonlight": { "enabled", "strength" 0-100, "art", "cards", "banner", "timeOfDay", "glow", "glowStrength" 0-100, "candle",
//                                 "overrideArt", "artNew", "artFull", "overrideCards", "cardsNew", "cardsFull", "overrideBanner", "bannerNew", "bannerFull" },  // see moonlight.js
//                 "holidays": { "enabled": bool, "chosen": { "<holiday id>": bool },   // only where the default was changed
//                               "custom": [{ "id", "group", "name", "holidays": [{ "id", "name", "rule" }] }],
//                               "loose": [{ "id", "name", "rule" }] } },  // own holidays in no category; see holidays.js   // false = "From your helper" hidden in Suggested Tasks
//   "hiddenEvents": ["<calendarId>|<eventId>"],  // Google events turned into to-dos (hidden here)
//   Tasks/series may carry "origin": { "type": "google", "eventId", "seriesId"|null } when made from a Google event.
//   "gsync":    { "calendarId", "map": { "<t:id|s:id>": { "eventId", "hash" } }, "lastPush", "lastError" }
//              (what was last sent to Google, so only changes are sent; see googlePush.js)
// }
//
// A repeating to-do's occurrences are not stored one by one. They're worked
// out from the series, with per-day changes kept in `exceptions`. An
// occurrence looks like a normal task with id "<seriesId>@<date>",
// `seriesId` and `recurring: true`.

const Store = (() => {
  const IMPORTANCE = ['none', 'low', 'medium', 'high', 'critical']; // lowest to highest
  const MAX_REMINDER_MINUTES = 365 * 24 * 60;

  const cleanImportance = (v) => (IMPORTANCE.includes(v) ? v : 'none');
  const cleanNotes = (v) => (typeof v === 'string' ? v.trim().slice(0, 2000) : '');
  const cleanText = (v) => String(v == null ? '' : v).trim().slice(0, 300);
  const cleanTime = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
  const cleanReminders = (v) => (Array.isArray(v)
    ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= MAX_REMINDER_MINUTES))].sort((a, b) => a - b).slice(0, 8)
    : []);
  const MAX_SUBTASKS = 50;
  function cleanSubtasks(v) {
    const ids = new Set();
    return (Array.isArray(v) ? v : [])
      .map((s) => ({ id: s && typeof s.id === 'string' && s.id ? s.id : uid(), text: cleanText(s && s.text).slice(0, 200), done: !!(s && s.done) }))
      .filter((s) => s.text && !ids.has(s.id) && ids.add(s.id))
      .slice(0, MAX_SUBTASKS);
  }
  // A series stores the texts only; what's done is kept per day.
  const plainSubtasks = (v) => cleanSubtasks(v).map(({ id, text }) => ({ id, text }));
  const isIsoDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  // Section colours stay between light green and light blue.
  const HUE_MIN = 135;  // light green
  const HUE_MAX = 212;  // light blue
  const SHADE_STEP = 11;
  const DEFAULT_SECTIONS = [['Work', 135], ['School', 160], ['Casual', 186], ['Other', 212]];
  const ANNIVERSARY_GOLD = '#f6b343';
  const percent = (v, min, fallback) => (Number.isFinite(v) ? Math.min(100, Math.max(min, Math.round(v))) : fallback);
  const percentUpTo = (v, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.round(v)) : fallback);
  // A place for sunrise and sunset: { label, lat, lon } or null.
  function cleanPlace(p) {
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return null;
    const label = typeof p.label === 'string' && p.label.trim() ? p.label.trim().slice(0, 80) : `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`;
    return { label, lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 };
  }
  // Moonlight's take-over opacities (new moon -> full moon). Visible even on moonless nights.
  const MOON_DEFAULTS = { strength: 70, artNew: 60, artFull: 100, cardsNew: 60, cardsFull: 35, bannerNew: 60, bannerFull: 100 };

  // Holidays: which are on (only changes from the defaults) and people's own categories.
  const HOLIDAY_GROUPS = ['national', 'religious', 'fun'];
  const cleanLine = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const cleanId = (v) => (typeof v === 'string' && /^[\w.-]{1,80}$/.test(v) ? v : null);
  const intIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  function cleanHolidayRule(r) {
    if (!r || typeof r !== 'object') return null;
    if (r.type === 'yearly' && intIn(r.month, 1, 12) && intIn(r.day, 1, 31)) return { type: 'yearly', month: r.month, day: r.day };
    if (r.type === 'nth' && intIn(r.month, 1, 12) && intIn(r.weekday, 0, 6) && (intIn(r.n, 1, 4) || r.n === -1)) return { type: 'nth', month: r.month, weekday: r.weekday, n: r.n };
    if (r.type === 'once' && isIsoDate(r.date)) return { type: 'once', date: r.date };
    return null;
  }
  // People's own holidays: [{ id 'c.*', name, rule }]
  const cleanOwnHolidays = (list) => (Array.isArray(list) ? list : []).slice(0, 200).map((x) => {
    const hid = cleanId(x && x.id), hname = cleanLine(x && x.name, 80), rule = cleanHolidayRule(x && x.rule);
    return hid && hid.startsWith('c.') && hname && rule ? { id: hid, name: hname, rule } : null;
  }).filter(Boolean);
  function cleanHolidays(h) {
    h = h || {};
    const chosen = {};
    for (const [k, v] of Object.entries(h.chosen && typeof h.chosen === 'object' ? h.chosen : {})) if (cleanId(k) && typeof v === 'boolean') chosen[k] = v;
    const custom = (Array.isArray(h.custom) ? h.custom : []).slice(0, 100).map((c) => {
      const id = cleanId(c && c.id), name = cleanLine(c && c.name, 60);
      if (!id || !id.startsWith('c.') || !name || !HOLIDAY_GROUPS.includes(c.group)) return null;
      return { id, group: c.group, name, holidays: cleanOwnHolidays(c.holidays) };
    }).filter(Boolean);
    return { enabled: h.enabled !== false, chosen, custom, loose: cleanOwnHolidays(h.loose) };
  }
  function cleanSettings(s) {
    const art = (s && s.art) || {};
    const gp = (s && s.googlePush) || {};
    const text = (s && s.text) || {};
    const banner = (s && s.banner) || {};
    const plain = banner.plain || {};
    const layout = (s && s.layout) || {};
    const cards = (s && s.cards) || {};
    const suggestions = (s && s.suggestions) || {};
    const sky = (s && s.sky) || {};
    const weather = (s && s.weather) || {};
    const stars = (s && s.stars) || {};
    const moon = (s && s.moonlight) || {};
    // Older files have "strength" (0-100), which meant 20-85% opacity.
    const oldOpacity = Number.isFinite(art.strength) ? 20 + art.strength * 0.65 : 53;
    return {
      art: {
        enabled: art.enabled !== false, opacity: percent(art.opacity, 0, percent(oldOpacity, 0, 53)),
        // Where pictures come from, and how often they change (minutes; 0 = once a day).
        source: ['folder', 'windows', 'both'].includes(art.source) ? art.source : 'folder',
        cycle: Number.isInteger(art.cycle) && art.cycle >= 0 && art.cycle <= 1440 ? art.cycle : 0,
      },
      cards: { opacity: percent(cards.opacity, 10, 100), sort: cards.sort === 'time' ? 'time' : 'section', hideEmpty: cards.hideEmpty === true },
      googlePush: { enabled: gp.enabled !== false },
      banner: {
        mode: ['same', 'own', 'off', 'stars'].includes(banner.mode) ? banner.mode : 'same',
        image: typeof banner.image === 'string' ? banner.image : '',
        opacity: percent(banner.opacity, 0, 60),
        plain: {
          color: cleanColor(plain.color),
          color2: cleanColor(plain.color2),
          style: ['solid', 'across', 'down', 'diagonal', 'glow'].includes(plain.style) ? plain.style : 'solid',
          opacity: percent(plain.opacity, 0, 100),
        },
      },
      layout: { start: ['day', 'one', 'month', 'year'].includes(layout.start) ? layout.start : 'day' },
      text: { font: typeof text.font === 'string' ? text.font : 'segoe', size: Math.max(80, percentUpTo(text.size, 150, 100)) },
      suggestions: { helperTab: suggestions.helperTab !== false },
      stars: { cards: stars.cards === true },
      weather: { enabled: weather.enabled === true, unit: weather.unit === 'c' ? 'c' : 'f' },
      sky: { moon: sky.moon === true, seasons: sky.seasons === true, sun: sky.sun === true, place: cleanPlace(sky.place) },
      holidays: cleanHolidays(s && s.holidays),
      moonlight: {
        enabled: moon.enabled === true, strength: percent(moon.strength, 0, 70),
        art: moon.art !== false, cards: moon.cards !== false, banner: moon.banner !== false, timeOfDay: moon.timeOfDay !== false,
        glow: moon.glow === true, glowStrength: percent(moon.glowStrength, 0, 50), candle: moon.candle !== false,
        // Take over from Background and Images: the moon sets these opacities (new moon -> full moon).
        overrideArt: moon.overrideArt === true, artNew: percent(moon.artNew, 0, MOON_DEFAULTS.artNew), artFull: percent(moon.artFull, 0, MOON_DEFAULTS.artFull),
        overrideCards: moon.overrideCards === true, cardsNew: percent(moon.cardsNew, 10, MOON_DEFAULTS.cardsNew), cardsFull: percent(moon.cardsFull, 10, MOON_DEFAULTS.cardsFull),
        overrideBanner: moon.overrideBanner === true, bannerNew: percent(moon.bannerNew, 0, MOON_DEFAULTS.bannerNew), bannerFull: percent(moon.bannerFull, 0, MOON_DEFAULTS.bannerFull),
      },
    };
  }
  function cleanGsync(g) {
    const map = {};
    for (const [k, v] of Object.entries((g && g.map) || {})) {
      if (/^[ts]:/.test(k) && v && typeof v.eventId === 'string' && typeof v.hash === 'string') map[k] = { eventId: v.eventId, hash: v.hash };
    }
    return {
      calendarId: g && typeof g.calendarId === 'string' ? g.calendarId : null,
      map,
      lastPush: g && Number.isFinite(g.lastPush) ? g.lastPush : null,
      lastError: g && typeof g.lastError === 'string' ? g.lastError : null,
    };
  }
  // Link from a to-do back to the Google event it was made from.
  const cleanOrigin = (o) => (o && o.type === 'google' && typeof o.eventId === 'string'
    ? { type: 'google', eventId: o.eventId, seriesId: typeof o.seriesId === 'string' ? o.seriesId : null }
    : null);
  const cleanColor = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);

  // One-time changes to existing data, applied once and remembered in `migrations`.
  const MIGRATIONS = [
    {
      id: 'add-anniversaries-section',
      run(d) {
        if (d.sections.some((s) => /^anniversar/i.test(s.name))) return;
        d.sections.push({ id: uid(), name: 'Anniversaries', hue: HUE_MIN, color: ANNIVERSARY_GOLD });
      },
    },
    {
      // The first moonlight defaults left pictures nearly invisible on moonless nights. Values
      // still on those first defaults move to the new ones; values the person chose stay.
      id: 'moonlight-brighter-defaults',
      run(d) {
        const m = d.settings && d.settings.moonlight;
        if (!m) return;
        const FIRST = { strength: 60, artNew: 10, artFull: 70, cardsNew: 90, cardsFull: 45, bannerNew: 20, bannerFull: 75 };
        for (const [k, v] of Object.entries(FIRST)) if (m[k] === v) m[k] = MOON_DEFAULTS[k];
      },
    },
  ];

  let data = null;
  let version = 0;
  const listeners = new Set();
  const dayCache = new Map(); // iso -> tasks for that day (cleared on every change)

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clampHue = (h) => Math.min(HUE_MAX, Math.max(HUE_MIN, Math.round(h)));

  function fresh() {
    const d = {
      version: 1,
      sections: DEFAULT_SECTIONS.map(([name, hue]) => ({ id: uid(), name, hue, color: null })),
      tasks: [],
      series: [],
      reminderLog: {},
      focusLog: {},
      suggestionLog: {},
      snoozes: [],
      migrations: [],
      hiddenEvents: [],
      settings: cleanSettings(null),
      gsync: cleanGsync(null),
    };
    applyMigrations(d);
    return d;
  }

  function applyMigrations(d) {
    let ran = false;
    for (const m of MIGRATIONS) {
      if (d.migrations.includes(m.id)) continue;
      m.run(d);
      d.migrations.push(m.id);
      ran = true;
    }
    return ran;
  }

  // ---- Loading / saving ----

  // Accept saved data only if it has the expected shape; drop broken entries.
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections) || !Array.isArray(raw.tasks)) return null;
    const sections = raw.sections
      .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
      .map((s) => ({ id: s.id, name: s.name, hue: clampHue(Number.isFinite(s.hue) ? s.hue : HUE_MIN), color: cleanColor(s.color) }));
    const ids = new Set(sections.map((s) => s.id));
    const migrations = Array.isArray(raw.migrations) ? raw.migrations.filter((m) => typeof m === 'string') : [];

    const tasks = raw.tasks
      .filter((t) => t && typeof t.id === 'string' && isIsoDate(t.date) && ids.has(t.sectionId) && typeof t.text === 'string')
      .map((t) => ({
        id: t.id, date: t.date, sectionId: t.sectionId, text: t.text,
        notes: cleanNotes(t.notes), importance: cleanImportance(t.importance),
        time: cleanTime(t.time), duration: Durations.clean(t.duration), reminders: cleanReminders(t.reminders), origin: cleanOrigin(t.origin),
        subtasks: cleanSubtasks(t.subtasks), focus: !!t.focus,
        done: !!t.done, created: t.created || Date.now(), updated: t.updated || t.created || Date.now(),
      }));

    const series = (Array.isArray(raw.series) ? raw.series : [])
      .filter((s) => s && typeof s.id === 'string' && isIsoDate(s.start) && ids.has(s.sectionId) && typeof s.text === 'string' && Recurrence.cleanRule(s.rule))
      .map((s) => ({
        id: s.id, start: s.start, rule: Recurrence.cleanRule(s.rule), end: Recurrence.cleanEnd(s.end),
        sectionId: s.sectionId, text: s.text, notes: cleanNotes(s.notes), importance: cleanImportance(s.importance),
        time: cleanTime(s.time), duration: Durations.clean(s.duration), reminders: cleanReminders(s.reminders),
        subtasks: plainSubtasks(s.subtasks), focus: !!s.focus,
        exceptions: cleanExceptions(s.exceptions), origin: cleanOrigin(s.origin),
        created: s.created || Date.now(), updated: s.updated || s.created || Date.now(),
      }));

    // Forget reminder records older than 90 days.
    const cutoff = Date.now() - 90 * 86400000;
    const reminderLog = {};
    for (const [k, v] of Object.entries(raw.reminderLog || {})) if (Number(v) > cutoff) reminderLog[k] = Number(v);

    const suggestionLog = {};
    for (const [k, v] of Object.entries(raw.suggestionLog || {})) if (Number(v) > Date.now() - 400 * 86400000) suggestionLog[k] = Number(v);

    const focusLog = {};
    for (const [k, v] of Object.entries(raw.focusLog || {})) {
      if (!v || typeof v !== 'object') continue;
      const kept = Object.fromEntries(['started', 'nudged', 'rested', 'checked', 'until', 'stopped'].filter((f) => Number.isFinite(v[f])).map((f) => [f, v[f]]));
      if (Math.max(0, ...Object.values(kept)) > cutoff) focusLog[k] = kept;
    }

    const snoozes = (Array.isArray(raw.snoozes) ? raw.snoozes : [])
      .filter((s) => s && typeof s.taskId === 'string' && Number.isFinite(s.fireAt))
      .map((s) => ({ id: s.id || uid(), taskId: s.taskId, fireAt: s.fireAt }));

    const hiddenEvents = Array.isArray(raw.hiddenEvents) ? [...new Set(raw.hiddenEvents.filter((x) => typeof x === 'string'))] : [];
    return { ...raw, version: 1, sections, tasks, series, reminderLog, focusLog, suggestionLog, snoozes, migrations, hiddenEvents, settings: cleanSettings(raw.settings), gsync: cleanGsync(raw.gsync) };
  }

  function cleanExceptions(ex) {
    const out = {};
    if (!ex || typeof ex !== 'object') return out;
    for (const [iso, e] of Object.entries(ex)) {
      if (!isIsoDate(iso) || !e || typeof e !== 'object') continue;
      const c = {};
      if (e.done) c.done = true;
      if (e.deleted) c.deleted = true;
      if (typeof e.text === 'string' && e.text.trim()) c.text = cleanText(e.text);
      if (typeof e.notes === 'string') c.notes = cleanNotes(e.notes);
      if (IMPORTANCE.includes(e.importance)) c.importance = e.importance;
      if ('duration' in e) c.duration = Durations.clean(e.duration);
      if ('focus' in e) c.focus = !!e.focus;
      if (Array.isArray(e.subtasks)) c.subtasks = plainSubtasks(e.subtasks);
      if (Array.isArray(e.subDone)) c.subDone = e.subDone.filter((x) => typeof x === 'string');
      if (Number.isFinite(e.updated)) c.updated = e.updated;
      if (Object.keys(c).length) out[iso] = c;
    }
    return out;
  }

  async function load() {
    let raw = null;
    try {
      raw = window.calendarApi
        ? await window.calendarApi.loadData()
        : JSON.parse(localStorage.getItem('calendar-data') || 'null'); // plain-browser preview
    } catch (err) {
      console.error('Could not load data:', err);
    }
    data = normalize(raw);
    if (!data) { data = fresh(); persist(); return; }
    if (applyMigrations(data)) persist();
  }

  function persist() {
    const json = JSON.stringify(data, null, 2);
    if (!window.calendarApi) { try { localStorage.setItem('calendar-data', json); } catch { /* ignore */ } return; }
    window.calendarApi.saveData(json).catch((err) => console.error('Could not save data:', err));
  }

  function changed() {
    version++;
    dayCache.clear();
    persist();
    for (const fn of listeners) fn();
  }

  // ---- Sections ----

  const sections = () => data.sections;
  const section = (id) => data.sections.find((s) => s.id === id);
  // A section's colour: its own chosen colour, or else its automatic green-blue shade.
  const autoColor = (s) => `hsl(${s.hue} 65% 72%)`;
  const sectionColor = (s) => s.color || autoColor(s);

  // Pick the automatic shade furthest from the ones already in use.
  function freeHue() {
    const auto = data.sections.filter((s) => !s.color);
    let best = HUE_MIN, bestGap = -1;
    for (let h = HUE_MIN; h <= HUE_MAX; h++) {
      const gap = Math.min(Infinity, ...auto.map((s) => Math.abs(s.hue - h)));
      if (gap > bestGap) { best = h; bestGap = gap; }
    }
    return best;
  }

  function addSection(name, color = null) {
    const clean = name.trim().slice(0, 40);
    if (!clean) return null;
    const s = { id: uid(), name: clean, hue: freeHue(), color: cleanColor(color) };
    data.sections.push(s);
    changed();
    return s;
  }

  // color: '#rrggbb', or null to go back to the automatic green-blue shade.
  function setSectionColor(id, color) {
    const s = section(id);
    if (!s) return;
    s.color = cleanColor(color);
    changed();
  }

  function renameSection(id, name) {
    const s = section(id);
    const clean = name.trim().slice(0, 40);
    if (!s || !clean || clean === s.name) return;
    s.name = clean;
    changed();
  }

  // Step to the next automatic shade in the green-blue range, wrapping around
  // (and switch back to automatic if a custom colour was chosen).
  function cycleSectionShade(id) {
    const s = section(id);
    if (!s) return;
    s.color = null;
    let next = s.hue + SHADE_STEP;
    if (next > HUE_MAX) next = HUE_MIN + (next - HUE_MAX - 1);
    s.hue = clampHue(next);
    changed();
  }

  function moveSection(id, delta) {
    const i = data.sections.findIndex((s) => s.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= data.sections.length) return;
    [data.sections[i], data.sections[j]] = [data.sections[j], data.sections[i]];
    changed();
  }

  // Deletes the section and its to-dos (repeating ones too). The last section can't be deleted.
  // Google events that were turned into those to-dos show again.
  function deleteSection(id) {
    if (data.sections.length <= 1) return;
    for (const t of [...data.tasks, ...data.series]) if (t.sectionId === id) unhideOrigin(t.origin);
    data.sections = data.sections.filter((s) => s.id !== id);
    data.tasks = data.tasks.filter((t) => t.sectionId !== id);
    data.series = data.series.filter((s) => s.sectionId !== id);
    changed();
  }

  const taskCountInSection = (id) =>
    data.tasks.filter((t) => t.sectionId === id).length + data.series.filter((s) => s.sectionId === id).length;

  // ---- Reading tasks (one-off + repeating) ----

  function occurrence(s, iso) {
    const ex = s.exceptions[iso] || {};
    if (ex.deleted) return null;
    return {
      id: `${s.id}@${iso}`, seriesId: s.id, recurring: true, date: iso,
      sectionId: s.sectionId, text: ex.text || s.text,
      notes: 'notes' in ex ? ex.notes : s.notes,
      importance: ex.importance || s.importance,
      time: s.time, duration: 'duration' in ex ? ex.duration : s.duration,
      reminders: s.reminders, origin: s.origin,
      focus: 'focus' in ex ? ex.focus : s.focus,
      subtasks: (ex.subtasks || s.subtasks).map((x) => ({ ...x, done: !!ex.subDone && ex.subDone.includes(x.id) })),
      done: !!ex.done, created: s.created, updated: Math.max(s.updated, ex.updated || 0),
    };
  }

  function tasksFor(iso) {
    if (dayCache.has(iso)) return dayCache.get(iso);
    const day = Recurrence.parse(iso);
    const list = data.tasks.filter((t) => t.date === iso);
    for (const s of data.series) {
      if (Recurrence.occursOn(s, day)) {
        const occ = occurrence(s, iso);
        if (occ) list.push(occ);
      }
    }
    dayCache.set(iso, list);
    return list;
  }

  const splitId = (id) => { const at = id.lastIndexOf('@'); return at < 0 ? null : [id.slice(0, at), id.slice(at + 1)]; };
  const seriesById = (id) => data.series.find((s) => s.id === id);

  function task(id) {
    const parts = splitId(id);
    if (!parts) return data.tasks.find((t) => t.id === id) || null;
    const s = seriesById(parts[0]);
    return s ? occurrence(s, parts[1]) : null;
  }

  // Highest importance among a day's unfinished to-dos ('none' if there are none).
  function topImportance(iso) {
    let best = 0;
    for (const t of tasksFor(iso)) if (!t.done) best = Math.max(best, IMPORTANCE.indexOf(t.importance));
    return IMPORTANCE[best];
  }

  // ---- Changing one-off tasks ----

  function makeTask(iso, sectionId, text, { notes = '', importance = 'none', time = '', duration = 0, reminders = [], subtasks = [], focus = false, origin = null } = {}) {
    const clean = cleanText(text);
    if (!clean || !section(sectionId) || !isIsoDate(iso)) return null;
    const now = Date.now();
    return {
      id: uid(), date: iso, sectionId, text: clean,
      notes: cleanNotes(notes), importance: cleanImportance(importance),
      time: cleanTime(time), duration: Durations.clean(duration), reminders: cleanReminders(reminders), origin: cleanOrigin(origin),
      subtasks: cleanSubtasks(subtasks), focus: !!focus,
      done: false, created: now, updated: now,
    };
  }

  function addTask(iso, sectionId, text, fields) {
    const t = makeTask(iso, sectionId, text, fields);
    if (!t) return null;
    data.tasks.push(t);
    changed();
    return t;
  }

  // patch may contain: text, notes, importance, done, date, sectionId, time, duration, reminders,
  // subtasks (the whole list), focus.
  // For a repeating occurrence, only text/notes/importance/duration/subtasks/focus/done apply (to that day only).
  function updateTask(id, patch) {
    const parts = splitId(id);
    if (parts) return updateOccurrence(parts[0], parts[1], patch);
    const t = data.tasks.find((x) => x.id === id);
    if (!t) return;
    let content = false;
    if ('text' in patch) { const clean = cleanText(patch.text); if (clean) { t.text = clean; content = true; } }
    if ('notes' in patch) { t.notes = cleanNotes(patch.notes); content = true; }
    if ('importance' in patch) t.importance = cleanImportance(patch.importance);
    if ('done' in patch) t.done = !!patch.done;
    if ('date' in patch && isIsoDate(patch.date)) { t.date = patch.date; content = true; }
    if ('sectionId' in patch && section(patch.sectionId)) t.sectionId = patch.sectionId;
    if ('time' in patch) { t.time = cleanTime(patch.time); content = true; }
    if ('duration' in patch) t.duration = Durations.clean(patch.duration);
    if ('subtasks' in patch) t.subtasks = cleanSubtasks(patch.subtasks);
    if ('focus' in patch && t.focus !== !!patch.focus) { t.focus = !!patch.focus; content = true; }
    if ('reminders' in patch) { t.reminders = cleanReminders(patch.reminders); content = true; }
    if (content) t.updated = Date.now();
    changed();
  }

  function deleteTask(id) {
    const parts = splitId(id);
    if (parts) return deleteOccurrence(id);
    const gone = data.tasks.find((t) => t.id === id);
    if (gone) unhideOrigin(gone.origin);
    data.tasks = data.tasks.filter((t) => t.id !== id);
    data.snoozes = data.snoozes.filter((s) => s.taskId !== id);
    changed();
  }

  // ---- Sub-tasks (for a repeating to-do: that day only) ----

  function addSubtask(taskId, text) {
    const t = task(taskId);
    if (t && cleanText(text)) updateTask(taskId, { subtasks: [...t.subtasks, { text }] });
  }
  // patch: { text } or { done }; null removes it.
  function updateSubtask(taskId, subId, patch) {
    const t = task(taskId);
    if (!t) return;
    updateTask(taskId, {
      subtasks: patch ? t.subtasks.map((s) => (s.id === subId ? { ...s, ...patch } : s)) : t.subtasks.filter((s) => s.id !== subId),
    });
  }

  // ---- Focus mode progress (see focusMode.js) ----

  const focusKey = (t) => `${t.id}|${t.date}|${t.time}`; // moving a to-do starts afresh
  const focusState = (t) => data.focusLog[focusKey(t)] || {};
  function setFocusState(t, patch, { quiet = false } = {}) {
    data.focusLog[focusKey(t)] = { ...focusState(t), ...patch };
    if (quiet) persist(); else changed();
  }

  // ---- Repeating tasks ----

  function addSeries({ start, rule, end, sectionId, text, notes = '', importance = 'none', time = '', duration = 0, reminders = [], subtasks = [], focus = false, origin = null }) {
    const r = Recurrence.cleanRule(rule);
    const clean = cleanText(text);
    if (!r || !clean || !section(sectionId) || !isIsoDate(start)) return null;
    const now = Date.now();
    const s = {
      id: uid(), start, rule: r, end: Recurrence.cleanEnd(end),
      sectionId, text: clean, notes: cleanNotes(notes), importance: cleanImportance(importance),
      time: cleanTime(time), duration: Durations.clean(duration), reminders: cleanReminders(reminders), origin: cleanOrigin(origin),
      subtasks: plainSubtasks(subtasks), focus: !!focus,
      exceptions: {}, created: now, updated: now,
    };
    data.series.push(s);
    changed();
    return s;
  }

  // Change the whole series (all occurrences).
  function updateSeries(id, patch) {
    const s = seriesById(id);
    if (!s) return;
    const before = { start: s.start, rule: s.rule };
    if ('text' in patch) { const clean = cleanText(patch.text); if (clean) s.text = clean; }
    if ('notes' in patch) s.notes = cleanNotes(patch.notes);
    if ('importance' in patch) s.importance = cleanImportance(patch.importance);
    if ('sectionId' in patch && section(patch.sectionId)) s.sectionId = patch.sectionId;
    if ('time' in patch) s.time = cleanTime(patch.time);
    if ('duration' in patch) s.duration = Durations.clean(patch.duration);
    if ('subtasks' in patch) s.subtasks = plainSubtasks(patch.subtasks);
    if ('focus' in patch) s.focus = !!patch.focus;
    if ('reminders' in patch) s.reminders = cleanReminders(patch.reminders);
    if ('start' in patch && isIsoDate(patch.start)) s.start = patch.start;
    if ('rule' in patch) { const r = Recurrence.cleanRule(patch.rule); if (r) s.rule = r; }
    if ('end' in patch) s.end = Recurrence.cleanEnd(patch.end);
    // Moved to other days? Ticks and deleted days move along.
    s.exceptions = Recurrence.moveDates(before, s, s.exceptions);
    // Applying to all occurrences replaces one-day changes (ticks are kept).
    for (const ex of Object.values(s.exceptions)) { delete ex.text; delete ex.notes; delete ex.importance; delete ex.duration; delete ex.focus; delete ex.subtasks; }
    s.updated = Date.now();
    changed();
  }

  function deleteSeries(id) {
    const gone = seriesById(id);
    if (gone) unhideOrigin(gone.origin);
    data.series = data.series.filter((s) => s.id !== id);
    data.snoozes = data.snoozes.filter((z) => !z.taskId.startsWith(`${id}@`));
    changed();
  }

  function updateOccurrence(seriesId, iso, patch) {
    const s = seriesById(seriesId);
    if (!s) return;
    const ex = s.exceptions[iso] || (s.exceptions[iso] = {});
    if ('done' in patch) { if (patch.done) ex.done = true; else delete ex.done; }
    if ('text' in patch) { const clean = cleanText(patch.text); if (clean) { ex.text = clean; ex.updated = Date.now(); } }
    if ('notes' in patch) { ex.notes = cleanNotes(patch.notes); ex.updated = Date.now(); }
    if ('importance' in patch) ex.importance = cleanImportance(patch.importance);
    if ('duration' in patch) ex.duration = Durations.clean(patch.duration);
    if ('focus' in patch) ex.focus = !!patch.focus;
    if ('subtasks' in patch) {
      const list = cleanSubtasks(patch.subtasks);
      const plain = plainSubtasks(list);
      if (JSON.stringify(plain) === JSON.stringify(s.subtasks)) delete ex.subtasks; else ex.subtasks = plain;
      ex.subDone = list.filter((x) => x.done).map((x) => x.id);
    }
    changed();
  }

  function deleteOccurrence(occId) {
    const [seriesId, iso] = splitId(occId);
    const s = seriesById(seriesId);
    if (!s) return;
    s.exceptions[iso] = { deleted: true };
    data.snoozes = data.snoozes.filter((z) => z.taskId !== occId);
    changed();
  }

  // Take one occurrence out of the series and make it a normal to-do
  // (used when one occurrence gets a different date, time or section).
  function detachOccurrence(occId, fields) {
    const [seriesId, iso] = splitId(occId);
    const s = seriesById(seriesId);
    if (!s) return null;
    const t = makeTask(fields.date || iso, fields.sectionId || s.sectionId, fields.text || s.text, { ...fields, origin: null });
    if (!t) return null;
    t.done = !!(s.exceptions[iso] && s.exceptions[iso].done);
    s.exceptions[iso] = { deleted: true };
    data.tasks.push(t);
    changed();
    return t;
  }

  // Turn a one-off task into a repeating one, or a series back into a single task.
  function replaceTaskWithSeries(taskId, seriesFields) {
    const t = data.tasks.find((x) => x.id === taskId);
    const r = Recurrence.cleanRule(seriesFields.rule);
    if (!t || !r) return null;
    const origin = seriesFields.origin || t.origin || null;
    if (origin && origin.seriesId) hideEvent(origin.seriesId); // now repeating: hide all the Google repeats
    data.tasks = data.tasks.filter((x) => x.id !== taskId);
    return addSeries({ ...seriesFields, origin });
  }

  function replaceSeriesWithTask(seriesId, iso, fields) {
    const s = seriesById(seriesId);
    if (!s) return null;
    const origin = fields.origin || s.origin || null;
    const t = makeTask(iso, fields.sectionId, fields.text, { ...fields, origin });
    if (!t) return null;
    if (origin) { unhideOrigin(origin); hideEvent(origin.eventId); } // single again: other Google days come back
    data.series = data.series.filter((x) => x.id !== seriesId);
    data.tasks.push(t);
    changed();
    return t;
  }

  // ---- Settings (saved; told to settings listeners only, so cards don't redraw) ----

  const settingsListeners = new Set();
  const settings = () => data.settings;
  function updateArtSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, art: { ...data.settings.art, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateCardSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, cards: { ...data.settings.cards, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateBannerSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, banner: { ...data.settings.banner, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  const updateBannerPlain = (patch) => updateBannerSettings({ plain: { ...data.settings.banner.plain, ...patch } });
  function updateLayoutSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, layout: { ...data.settings.layout, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateTextSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, text: { ...data.settings.text, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateGooglePushSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, googlePush: { ...data.settings.googlePush, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateStarsSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, stars: { ...data.settings.stars, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateWeatherSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, weather: { ...data.settings.weather, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateSkySettings(patch) {
    data.settings = cleanSettings({ ...data.settings, sky: { ...data.settings.sky, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateMoonlightSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, moonlight: { ...data.settings.moonlight, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateHolidaySettings(patch) {
    data.settings = cleanSettings({ ...data.settings, holidays: { ...data.settings.holidays, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }
  function updateSuggestionSettings(patch) {
    data.settings = cleanSettings({ ...data.settings, suggestions: { ...data.settings.suggestions, ...patch } });
    persist();
    for (const fn of settingsListeners) fn(data.settings);
  }

  // What was last sent to Google (saved without redrawing anything).
  const gsync = () => data.gsync;
  function setGsync(patch) { data.gsync = cleanGsync({ ...data.gsync, ...patch }); persist(); }

  // ---- Google events turned into to-dos ----

  // ev: an event from GCal ({ id, seriesId }). Hidden if it (or its whole repeating series) became a to-do.
  const isEventHidden = (ev) => data.hiddenEvents.includes(ev.id) || (!!ev.seriesId && data.hiddenEvents.includes(ev.seriesId));
  function hideEvent(id) { if (id && !data.hiddenEvents.includes(id)) data.hiddenEvents.push(id); }
  function unhideOrigin(origin) {
    if (!origin) return;
    data.hiddenEvents = data.hiddenEvents.filter((x) => x !== origin.eventId && x !== origin.seriesId);
  }

  // Make a to-do (or repeating to-do) from a Google event and hide the original here.
  // fields: as for addTask / addSeries; repeating: { start, rule, end } or null.
  function adoptEvent(ev, iso, fields, repeating) {
    const origin = { type: 'google', eventId: ev.id, seriesId: ev.seriesId || null };
    // Made repeating here? Hide every instance of the Google series; otherwise just this one.
    hideEvent(repeating && ev.seriesId ? ev.seriesId : ev.id);
    return repeating
      ? addSeries({ ...fields, ...repeating, origin })
      : addTask(iso, fields.sectionId, fields.text, { ...fields, origin });
  }

  // ---- Reminder bookkeeping (saved, but doesn't redraw anything) ----

  const allTasks = () => data.tasks;
  const allSeries = () => data.series;
  const suggestionHandled = (key) => Object.hasOwn(data.suggestionLog, key);
  function setSuggestionHandled(key, handled) {
    if (handled) data.suggestionLog[key] = Date.now(); else delete data.suggestionLog[key];
    persist();
  }
  const wasFired = (key) => key in data.reminderLog;
  function markFired(key) { data.reminderLog[key] = Date.now(); persist(); }
  const snoozes = () => data.snoozes;
  function addSnooze(taskId, fireAt) { data.snoozes.push({ id: uid(), taskId, fireAt }); persist(); }
  function removeSnooze(id) { data.snoozes = data.snoozes.filter((s) => s.id !== id); persist(); }

  // ---- Syncing between devices (see syncMerge.js, deviceSync.js) ----

  // The part both devices share: categories, to-dos, repeating to-dos, hidden Google events.
  const sharedSnapshot = () => JSON.parse(JSON.stringify({ sections: data.sections, tasks: data.tasks, series: data.series, hiddenEvents: data.hiddenEvents }));

  // Take in a merged shared copy. It goes through the same checks as loading the file
  // (broken entries are dropped); everything else (settings, reminders, ...) stays.
  function applySynced(shared) {
    if (!shared || !Array.isArray(shared.sections) || !shared.sections.length) return false;
    const next = normalize({ ...data, sections: shared.sections, tasks: shared.tasks, series: shared.series, hiddenEvents: shared.hiddenEvents });
    if (!next || !next.sections.length) return false;
    data = next;
    changed();
    return true;
  }

  return {
    load,
    onChange: (fn) => listeners.add(fn),
    get version() { return version; },
    sections, section, sectionColor, autoColor, addSection, renameSection, setSectionColor, cycleSectionShade, moveSection, deleteSection, taskCountInSection,
    tasksFor, task, addTask, updateTask, deleteTask, topImportance,
    suggestionHandled, setSuggestionHandled,
    addSubtask, updateSubtask, focusState, setFocusState,
    series: seriesById, addSeries, updateSeries, deleteSeries, detachOccurrence, replaceTaskWithSeries, replaceSeriesWithTask,
    allTasks, allSeries, wasFired, markFired, snoozes, addSnooze, removeSnooze,
    settings, updateArtSettings, updateCardSettings, updateBannerSettings, updateBannerPlain, updateLayoutSettings, updateTextSettings, updateGooglePushSettings, updateSuggestionSettings, updateSkySettings, updateHolidaySettings, updateMoonlightSettings, updateWeatherSettings, updateStarsSettings, onSettingsChange: (fn) => settingsListeners.add(fn),
    gsync, setGsync,
    isEventHidden, adoptEvent,
    sharedSnapshot, applySynced,
    IMPORTANCE,
  };
})();
