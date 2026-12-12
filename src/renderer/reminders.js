// Reminders: checks every 30 seconds (and after the PC wakes) for reminders
// that are due, then shows a Windows notification (through the main process)
// and a pop-up inside the app with Open / Snooze / Dismiss.
//
// A reminder fires once (recorded in Store's reminderLog). Reminders missed
// while the PC was off or asleep still fire if they were due within the last
// 24 hours. A reminder that was already in the past when the task was created
// or changed is skipped, so new tasks don't immediately trigger old reminders.

const Reminders = (() => {
  const DEFAULT_TIME = '09:00'; // reminders count back from this when a task has no time
  const CATCH_UP_MS = 24 * 3600 * 1000;
  const CHECK_EVERY_MS = 30 * 1000;
  const SNOOZE_MS = 10 * 60 * 1000;
  const JUST_NOW_MS = 5 * 60 * 1000; // later than this counts as missed

  // Said when a task is due to begin. Add or change lines freely.
  const READY_LINES = [
    'Task ready and waiting',
    'Your chariot awaits! (Task begin)',
    "Oi, look 'ere, stuff to be done!",
    'Hear ye, hear ye! A task begins!',
    'The stars have aligned. So has your schedule.',
    'Ding! Fresh out of the oven: one task',
    'Adventure calls! (It says it\'s this task)',
    'Places, everyone! Curtain up!',
    'Psst... it\'s time',
    'A wild task appears!',
    'Ahoy! Task off the starboard bow!',
    'Your future self says thanks in advance',
    'Ready when you are, captain',
    'Three, two, one... lift-off!',
    'Tea down, sleeves up. Off we go!',
    'This task has been looking forward to meeting you',
  ];
  let lastLine = -1;
  function readyLine() { // random, but never the same one twice in a row
    let i;
    do { i = Math.floor(Math.random() * READY_LINES.length); } while (i === lastLine && READY_LINES.length > 1);
    lastLine = i;
    return READY_LINES[i];
  }

  // Buttons offered in the task form (minutes before).
  const OPTIONS = [
    { minutes: 0, label: 'At time' },
    { minutes: 60, label: '1 hour' },
    { minutes: 180, label: '3 hours' },
    { minutes: 1440, label: '1 day' },
    { minutes: 4320, label: '3 days' },
    { minutes: 7200, label: '5 days' },
    { minutes: 10080, label: '1 week' },
    { minutes: 20160, label: '2 weeks' },
    { minutes: 30240, label: '3 weeks' },
    { minutes: 40320, label: '4 weeks' },
  ];
  const UNITS = [
    { id: 'minutes', label: 'minutes', minutes: 1 },
    { id: 'hours', label: 'hours', minutes: 60 },
    { id: 'days', label: 'days', minutes: 1440 },
    { id: 'weeks', label: 'weeks', minutes: 10080 },
  ];

  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  function label(minutes) {
    if (minutes === 0) return 'At the time';
    for (const [unit, size] of [['week', 10080], ['day', 1440], ['hour', 60]]) {
      if (minutes % size === 0) { const n = minutes / size; return `${n} ${unit}${n === 1 ? '' : 's'} before`; }
    }
    return `${minutes} minute${minutes === 1 ? '' : 's'} before`;
  }

  function dueAt(iso, time) {
    const [y, m, d] = iso.split('-').map(Number);
    const [hh, mm] = (time || DEFAULT_TIME).split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm);
  }

  const keyFor = (t, minutes) => `${t.id}|${t.date}|${t.time || ''}|${minutes}`;

  // Reminders whose fire time is within [from, to].
  function dueBetween(from, to) {
    const out = [];
    const consider = (t) => {
      if (!t || t.done || !t.reminders || !t.reminders.length) return;
      const due = dueAt(t.date, t.time);
      for (const minutes of t.reminders) {
        const fireAt = due.getTime() - minutes * 60000;
        if (fireAt >= from && fireAt <= to) out.push({ task: t, due, minutes, fireAt, key: keyFor(t, minutes) });
      }
    };
    for (const t of Store.allTasks()) consider(t);
    for (const s of Store.allSeries()) {
      if (!s.reminders.length) continue;
      const longest = Math.max(...s.reminders) * 60000;
      // Occurrence days whose reminders could fall in the window.
      const firstDay = Dates.addDays(new Date(from), -1);
      const lastDay = Dates.addDays(new Date(to + longest), 1);
      for (const iso of Recurrence.between(s, firstDay, lastDay)) consider(Store.task(`${s.id}@${iso}`));
    }
    return out.sort((a, b) => a.fireAt - b.fireAt);
  }

  // Before it starts: "Due tomorrow at 3:00 PM" / "Due Sun, Dec 13 (in 3 days)"
  // Once it has:      "3:00 PM" / "Since 3:00 PM" / "Since yesterday at 3:00 PM"
  function whenText(task, due, now) {
    const days = Dates.diffDays(new Date(now), due);
    const day = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : dayFmt.format(due);
    if (due.getTime() <= now) {
      if (!task.time) return `Planned for ${day}`;
      const time = timeFmt.format(due);
      if (now - due.getTime() < JUST_NOW_MS) return time;
      return `Since ${days === 0 ? time : `${day} at ${time}`}`;
    }
    let text = `Due ${day}`;
    if (task.time) text += ` at ${timeFmt.format(due)}`;
    if (days > 1) text += ` (in ${days} days)`;
    return text;
  }

  function fire(task, due, now, { missed = false } = {}) {
    const sec = Store.section(task.sectionId);
    const title = task.text;
    const opener = missed ? 'While you were away' : due.getTime() <= now ? readyLine() : null;
    const body = [opener, whenText(task, due, now), sec ? sec.name : null].filter(Boolean).join(' · ');
    const api = window.calendarApi;
    if (api && api.notify) api.notify({ title, body, date: task.date }).catch(() => {});
    Toasts.show({ taskId: task.id, date: task.date, title, body, importance: task.importance });
  }

  function check(now = Date.now()) {
    if (!Store.allTasks) return;
    for (const r of dueBetween(now - CATCH_UP_MS, now)) {
      if (Store.wasFired(r.key)) continue;
      if (r.fireAt < (r.task.updated || 0) - 1000) { Store.markFired(r.key); continue; } // was already past when set
      Store.markFired(r.key);
      fire(r.task, r.due, now, { missed: now - r.fireAt > JUST_NOW_MS });
    }
    for (const z of Store.snoozes().slice()) {
      if (z.fireAt > now) continue;
      Store.removeSnooze(z.id);
      const t = Store.task(z.taskId);
      if (t && !t.done) fire(t, dueAt(t.date, t.time), now);
    }
  }

  function snooze(taskId, now = Date.now()) { Store.addSnooze(taskId, now + SNOOZE_MS); }

  function init() {
    check();
    setInterval(() => check(), CHECK_EVERY_MS);
    if (window.calendarApi) window.calendarApi.onClockResync(() => check());
  }

  return { init, check, dueBetween, label, dueAt, snooze, READY_LINES, OPTIONS, UNITS, DEFAULT_TIME };
})();

// In-app reminder pop-ups (bottom-right), shown alongside the Windows notification.
const Toasts = (() => {
  const box = document.getElementById('toasts');
  const MAX = 5;

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function show({ taskId, date, title, body, importance }) {
    // Replace an existing pop-up for the same task.
    for (const el of box.querySelectorAll('.toast')) if (el.dataset.taskId === taskId) el.remove();

    const t = make('div', 'toast');
    t.dataset.taskId = taskId;
    t.setAttribute('role', 'alert');
    t.style.setProperty('--toast-color', DayTheme.level(importance).color);

    const head = make('div', 'toast-head');
    head.append(make('span', 'icon icon-bell'), make('span', 'toast-title', title));
    const close = make('button', 'toast-close', '×');
    close.title = 'Dismiss';
    close.addEventListener('click', () => t.remove());
    head.append(close);

    const actions = make('div', 'toast-actions');
    const open = make('button', 'toast-btn', 'Open day');
    open.addEventListener('click', () => { openDay(date); t.remove(); });
    const snooze = make('button', 'toast-btn', 'Snooze 10 min');
    snooze.addEventListener('click', () => { Reminders.snooze(taskId); t.remove(); });
    actions.append(open, snooze);

    t.append(head, make('div', 'toast-body', body), actions);
    box.prepend(t);
    while (box.children.length > MAX) box.lastElementChild.remove();
  }

  function openDay(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    document.getElementById('show-day').click();
    DayView.setFocus(new Date(y, m - 1, d));
  }

  return { show, openDay };
})();
