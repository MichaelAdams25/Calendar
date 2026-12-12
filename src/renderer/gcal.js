// Google Calendar events on the page (read-only copy kept by the main process).
//   GCal.eventsFor(date) -> events touching that local day, all-day first, then by start time.

const GCal = (() => {
  const api = window.calendarApi && window.calendarApi.google;
  let status = { configured: false, connected: false };
  let calendars = new Map(); // id -> { name, color }
  let byDay = new Map();     // 'YYYY-MM-DD' -> events
  let version = 0;
  const listeners = new Set();

  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  // Parse 'YYYY-MM-DD' as a local date (not UTC).
  function localDate(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function setData(data) {
    calendars = new Map((data.calendars || []).map((c) => [c.id, c]));
    byDay = new Map();
    for (const raw of data.events || []) {
      const cal = calendars.get(raw.calendarId) || { name: '', color: '#7aa7ff' };
      const ev = { ...raw, color: cal.color, calendarName: cal.name };
      ev.duration = 0; // minutes; all-day events have none
      let first, endExclusive;
      if (ev.allDay) {
        first = localDate(ev.start);
        endExclusive = localDate(ev.end);
        ev.startTime = first;
      } else {
        ev.startTime = new Date(ev.start);
        ev.endTime = new Date(ev.end);
        ev.duration = Durations.clean(Math.round((ev.endTime - ev.startTime) / 60000));
        first = Dates.startOfDay(ev.startTime);
        // A timed event shows on every day it overlaps (an event ending at midnight doesn't spill over).
        endExclusive = ev.endTime > ev.startTime ? ev.endTime : Dates.addDays(first, 1);
      }
      if (endExclusive <= first) endExclusive = Dates.addDays(first, 1); // always show on at least one day
      let day = first;
      for (let i = 0; i < 400 && day < endExclusive; i++) {
        const key = Dates.iso(day);
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(ev);
        day = Dates.addDays(day, 1);
      }
    }
    for (const list of byDay.values()) {
      list.sort((a, b) => (a.allDay === b.allDay ? a.startTime - b.startTime : a.allDay ? -1 : 1));
    }
    changed();
  }

  function changed() {
    version++;
    for (const fn of listeners) fn();
  }

  // Short time label for an event on a given day.
  function timeLabel(ev, date) {
    if (ev.allDay) return 'All day';
    const day = Dates.startOfDay(date);
    const startsToday = Dates.sameDay(ev.startTime, day);
    const endsToday = ev.endTime && Dates.sameDay(ev.endTime, day) && ev.endTime > day;
    if (startsToday) return timeFmt.format(ev.startTime);
    if (endsToday) return `Until ${timeFmt.format(ev.endTime)}`;
    return 'All day';
  }

  async function init() {
    if (!api) return;
    api.onUpdate((payload) => {
      if (payload.status) status = payload.status;
      if (payload.data) setData(payload.data);
      else changed();
    });
    try {
      status = await api.status();
      setData(await api.events());
    } catch (err) {
      console.error('Google Calendar data unavailable:', err);
    }
  }

  return {
    init,
    onChange: (fn) => listeners.add(fn),
    get version() { return version; },
    get status() { return status; },
    setStatus: (s) => { status = s; changed(); },
    get calendars() { return [...calendars.values()]; },
    // Leaves out events that were turned into to-dos (see Store.adoptEvent).
    eventsFor: (date) => (byDay.get(Dates.iso(date)) || []).filter((ev) => !Store.isEventHidden(ev)),
    timeLabel,
    api,
  };
})();
