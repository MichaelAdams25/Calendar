// Sends to-dos to Google Calendar automatically, and only what changed.
//
// How "only the changes" works:
//  - For every to-do the app builds the Google event it should look like and
//    takes a short fingerprint (hash) of it.
//  - Store.gsync().map remembers, per to-do, the Google event id and the
//    fingerprint last sent.
//  - About 2 seconds after you stop changing things, the app compares the two.
//    Only to-dos whose fingerprint differs (or that are new) are sent, and
//    to-dos that disappeared are deleted in Google. Nothing else is touched.
//  - Because the comparison is against what Google last received, changes
//    made offline or while Google was unreachable are sent when it's back
//    (retries after 1, 5, 15 and 60 minutes, and when the network returns).
//
// What is sent:
//  - One-off to-dos -> single events (all-day, or at the task's time for as
//    long as its duration; 30 minutes if it has none).
//    Done to-dos get a check mark in front of the title.
//  - Repeating to-dos -> one repeating event (RRULE). Deleted or moved
//    occurrences are left out (EXDATE).
//  - Importance -> event colour. Reminders -> Google pop-up reminders (Google
//    allows at most 5, no more than 4 weeks ahead).
//  - To-dos older than 30 days are only sent if they were sent before.
//  - Events are marked "free", so to-dos don't block your time.
//
// Not sent (yet): per-day ticks or renames on repeating to-dos. Changes made
// in Google are not copied back.

const GooglePush = (() => {
  const api = window.calendarApi && window.calendarApi.google;
  const DEBOUNCE_MS = 2000;
  const HISTORY_DAYS = 30;
  const BATCH = 25;
  const RETRY_MS = [60e3, 5 * 60e3, 15 * 60e3, 60 * 60e3];
  const DEFAULT_MINUTES = 30; // event length for timed to-dos without a duration
  const GOOGLE_MAX_REMINDER = 40320; // minutes (4 weeks)
  const COLOR_FOR = { low: '10', medium: '5', high: '6', critical: '11' }; // Basil, Banana, Tangerine, Tomato
  const WEEKDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

  let timer = null;
  let running = false;
  let again = false;
  let retryStep = 0;
  const listeners = new Set();

  const enabled = () => !!(api && Store.settings().googlePush.enabled && GCal.status.connected && GCal.status.canWrite);

  // ---- Building events ----

  function fingerprint(str) { // FNV-1a, 32-bit
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }

  const pad = (n) => String(n).padStart(2, '0');
  const localStamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  const utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  const compact = (iso) => iso.replace(/-/g, '');

  function timing(iso, time, duration) {
    if (!time) return { start: { date: iso }, end: { date: Dates.iso(Dates.addDays(Recurrence.parse(iso), 1)) } };
    const start = Reminders.dueAt(iso, time);
    return {
      start: { dateTime: localStamp(start), timeZone: TZ },
      end: { dateTime: localStamp(new Date(start.getTime() + (duration || DEFAULT_MINUTES) * 60000)), timeZone: TZ },
    };
  }

  function reminders(mins) {
    return {
      useDefault: false,
      overrides: mins.filter((m) => m <= GOOGLE_MAX_REMINDER).sort((a, b) => a - b).slice(0, 5).map((minutes) => ({ method: 'popup', minutes })),
    };
  }

  function baseEvent(f, key) {
    const sec = Store.section(f.sectionId);
    const lines = [];
    if (f.notes) lines.push(f.notes, '');
    if (f.subtasks.length) lines.push(...f.subtasks.map((s) => `${s.done ? '☑' : '☐'} ${s.text}`), '');
    lines.push(`Category: ${sec ? sec.name : '-'}${f.importance !== 'none' ? ` · Importance: ${DayTheme.level(f.importance).label}` : ''}`);
    // All-day events can't show a length, so write it down.
    if (f.duration && !f.time) lines.push(`Estimated time: ${Durations.label(f.duration)}`);
    lines.push('Added by the Calendar app. Edit it there; changes made here are not copied back.');
    const ev = {
      summary: f.text,
      description: lines.join('\n'),
      transparency: 'transparent',
      reminders: reminders(f.reminders),
      extendedProperties: { private: { calendarAppKey: key } },
    };
    if (COLOR_FOR[f.importance]) ev.colorId = COLOR_FOR[f.importance];
    return ev;
  }

  function taskEvent(t) {
    const ev = { ...baseEvent(t, `t:${t.id}`), ...timing(t.date, t.time, t.duration) };
    if (t.done) ev.summary = `✓ ${t.text}`;
    return ev;
  }

  function seriesEvent(s) {
    // Google counts the start as the first occurrence, so start at the first real one.
    const start = Recurrence.parse(s.start);
    const first = Recurrence.between(s, start, Dates.addDays(start, 800))[0];
    if (!first) return null;
    const ev = { ...baseEvent(s, `s:${s.id}`), ...timing(first, s.time, s.duration) };

    const rule = [`FREQ=${s.rule.freq.toUpperCase()}`];
    if (s.rule.interval > 1) rule.push(`INTERVAL=${s.rule.interval}`);
    if (s.rule.freq === 'weekly') {
      const days = s.rule.weekdays && s.rule.weekdays.length ? s.rule.weekdays : [start.getDay()];
      rule.push(`BYDAY=${days.map((w) => WEEKDAY[w]).join(',')}`);
    } else if (Recurrence.byWeekday(s.rule)) {
      // "1st and 3rd Sunday" -> BYDAY=1SU,3SU ("last" is -1).
      const days = s.rule.weekdays && s.rule.weekdays.length ? s.rule.weekdays : [start.getDay()];
      rule.push(`BYDAY=${s.rule.nth.flatMap((k) => days.map((w) => `${k}${WEEKDAY[w]}`)).join(',')}`);
    }
    if (s.end.type === 'until') {
      rule.push(`UNTIL=${s.time ? utcStamp(new Date(`${s.end.until}T23:59:59`)) : compact(s.end.until)}`);
    } else if (s.end.type === 'count') {
      rule.push(`COUNT=${s.end.count}`);
    }
    ev.recurrence = [`RRULE:${rule.join(';')}`];

    const skipped = Object.entries(s.exceptions).filter(([, ex]) => ex.deleted).map(([iso]) => iso).sort();
    if (skipped.length) {
      ev.recurrence.push(s.time
        ? `EXDATE;TZID=${TZ}:${skipped.map((iso) => `${compact(iso)}T${s.time.replace(':', '')}00`).join(',')}`
        : `EXDATE;VALUE=DATE:${skipped.map(compact).join(',')}`);
    }
    return ev;
  }

  // Every to-do that should be in Google right now: key -> event.
  function desired() {
    const sent = Store.gsync().map;
    const cutoff = Dates.iso(Dates.addDays(new Date(), -HISTORY_DAYS));
    const want = new Map();
    // To-dos made from Google events aren't sent back: Google already has the original.
    // Sample to-dos (tools/sample-tasks.js) stay on this PC.
    for (const t of Store.allTasks()) {
      if (t.origin || t.id.startsWith('sample-')) continue;
      const key = `t:${t.id}`;
      if (t.date >= cutoff || sent[key]) want.set(key, taskEvent(t));
    }
    for (const s of Store.allSeries()) {
      if (s.origin) continue;
      const key = `s:${s.id}`;
      if (s.end.type === 'until' && s.end.until < cutoff && !sent[key]) continue;
      const ev = seriesEvent(s);
      if (ev) want.set(key, ev);
    }
    return want;
  }

  // The operations needed to bring Google up to date (only differences).
  function plan() {
    const sent = Store.gsync().map;
    const want = desired();
    const ops = [];
    for (const [key, event] of want) {
      const hash = fingerprint(JSON.stringify(event));
      const prev = sent[key];
      if (!prev || prev.hash !== hash) ops.push({ op: 'upsert', key, eventId: prev ? prev.eventId : undefined, event, hash });
    }
    for (const [key, prev] of Object.entries(sent)) {
      if (!want.has(key)) ops.push({ op: 'delete', key, eventId: prev.eventId });
    }
    return ops;
  }

  // ---- Sending ----

  function schedule(ms = DEBOUNCE_MS) {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  }

  function retryLater() {
    schedule(RETRY_MS[Math.min(retryStep, RETRY_MS.length - 1)]);
    retryStep++;
  }

  async function run() {
    timer = null;
    if (!enabled()) { emit(); return; }
    if (running) { again = true; return; }
    running = true;
    let recreated = false;
    try {
      for (let round = 0; round < 100; round++) {
        const ops = plan();
        if (!ops.length) { retryStep = 0; break; }
        const batch = ops.slice(0, BATCH);
        const res = await api.push({
          calendarId: Store.gsync().calendarId,
          timeZone: TZ,
          ops: batch.map(({ hash, ...op }) => op),
        });

        if (res.calendarGone) {
          // The to-dos calendar was deleted in Google: start a fresh one (once per run).
          if (recreated) { Store.setGsync({ lastError: 'The to-dos calendar keeps disappearing in Google.' }); retryLater(); break; }
          recreated = true;
          Store.setGsync({ calendarId: null, map: {} });
          continue;
        }

        const map = { ...Store.gsync().map };
        let failed = null;
        for (const r of res.results || []) {
          const op = batch.find((o) => o.key === r.key);
          if (!op) continue;
          if (!r.ok) { failed = failed || r.error; continue; }
          if (op.op === 'delete') delete map[r.key];
          else map[r.key] = { eventId: r.eventId, hash: op.hash };
        }
        const error = res.error === 'needs-permission'
          ? 'Reconnect Google and allow the app to manage its own calendar.'
          : (res.error || failed || null);
        Store.setGsync({ calendarId: res.calendarId || Store.gsync().calendarId, map, lastPush: Date.now(), lastError: error });
        if (error) { if (res.error !== 'needs-permission') retryLater(); break; }
      }
    } catch (err) {
      Store.setGsync({ lastError: err.message });
      retryLater();
    } finally {
      running = false;
      emit();
      if (again) { again = false; schedule(500); }
    }
  }

  function emit() { for (const fn of listeners) fn(); }

  function status() {
    const g = Store.gsync();
    let waiting = 0;
    try { waiting = enabled() ? plan().length : 0; } catch { /* ignore */ }
    return {
      enabled: Store.settings().googlePush.enabled,
      active: enabled(),
      calendarId: g.calendarId,
      sentCount: Object.keys(g.map).length,
      waiting,
      lastPush: g.lastPush,
      lastError: g.lastError,
      running,
    };
  }

  // Delete the app's calendar from Google and stop sending.
  async function removeFromGoogle() {
    const g = Store.gsync();
    Store.updateGooglePushSettings({ enabled: false });
    if (g.calendarId && api) {
      const res = await api.removePushCalendar(g.calendarId);
      if (!res.ok) { Store.setGsync({ lastError: res.error }); emit(); return false; }
    }
    Store.setGsync({ calendarId: null, map: {}, lastError: null });
    emit();
    return true;
  }

  function init() {
    Store.onChange(() => schedule());
    Store.onSettingsChange(() => schedule(300));
    GCal.onChange(() => schedule());
    window.addEventListener('online', () => schedule(500));
    if (window.calendarApi) window.calendarApi.onClockResync(() => schedule(1500));
    schedule(3000);
  }

  return {
    init,
    status,
    pushNow: () => { retryStep = 0; schedule(0); },
    removeFromGoogle,
    onChange: (fn) => listeners.add(fn),
    // for tests
    plan, taskEvent, seriesEvent,
  };
})();
