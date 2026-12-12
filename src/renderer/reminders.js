// Reminders: checks every 30 seconds (and after the PC wakes) for reminders
// that are due, then shows a Windows notification (through the main process)
// and a pop-up inside the app with Open / Snooze / Dismiss. Reminders that are
// waiting at the same time are combined into one notice.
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

  function makeItem(task, due, now, { missed = false } = {}) {
    const sec = Store.section(task.sectionId);
    const opener = missed ? 'While you were away' : due.getTime() <= now ? readyLine() : null;
    return {
      taskId: task.id, date: task.date, title: task.text, importance: task.importance,
      due, time: task.time, opener, section: sec ? sec.name : null,
    };
  }

  // Everything that comes due in one check is announced together, along with
  // any earlier reminders that haven't been dealt with yet.
  function check(now = Date.now()) {
    if (!Store.allTasks) return;
    const items = new Map(); // task id -> item; a task with several missed reminders counts once
    const add = (task, due, opts) => { items.delete(task.id); items.set(task.id, makeItem(task, due, now, opts)); };

    for (const r of dueBetween(now - CATCH_UP_MS, now)) {
      if (Store.wasFired(r.key)) continue;
      Store.markFired(r.key);
      if (r.fireAt < (r.task.updated || 0) - 1000) continue; // was already past when set
      add(r.task, r.due, { missed: now - r.fireAt > JUST_NOW_MS });
    }
    for (const z of Store.snoozes().slice()) {
      if (z.fireAt > now) continue;
      Store.removeSnooze(z.id);
      const t = Store.task(z.taskId);
      if (t && !t.done) add(t, dueAt(t.date, t.time));
    }
    for (const f of Focus.due(now)) {
      items.delete(f.task.id); // says more than a plain reminder for the same to-do
      items.set(f.task.id, { ...makeItem(f.task, new Date(f.start), now, { missed: true }), kind: f.kind, start: f.start, end: f.end, text: f.text });
    }
    if (!items.size) return;

    const notice = Toasts.add([...items.values()].reverse(), now); // latest first
    const api = window.calendarApi;
    if (api && api.notify) api.notify(notice).catch(() => {});
  }

  function snooze(taskId, now = Date.now()) { Store.addSnooze(taskId, now + SNOOZE_MS); }

  function init() {
    Toasts.init();
    check();
    setInterval(() => check(), CHECK_EVERY_MS);
    if (window.calendarApi) window.calendarApi.onClockResync(() => check());
  }

  return { init, check, dueBetween, label, dueAt, snooze, whenText, READY_LINES, OPTIONS, UNITS, DEFAULT_TIME };
})();

// The in-app reminder pop-up (bottom-right), shown alongside the Windows
// notification. There is only ever one for reminders: a single reminder shows on its own,
// several are listed together until each is opened, done, snoozed or dismissed.
// Focus mode to-dos get a pop-up of their own above it.
const Toasts = (() => {
  const box = document.getElementById('toasts');
  const MAX_ROWS = 6;
  const MAX_IN_WINDOWS = 3;

  // Said when several reminders are waiting. Add or change lines freely.
  const GROUP_LINES = [
    (n) => `You have ${n} tasks that need resolving`,
    (n) => `Your tasks have formed an orderly queue (${n} so far)`,
    (n) => `${n} tasks would like a word with you`,
    (n) => `The Council of Tasks is in session: ${n} attending`,
    (n) => `Roll up, roll up! ${n} tasks await`,
    (n) => `A wild horde appears! ${n} tasks strong`,
    (n) => `${n} tasks walk into a calendar...`,
    (n) => `Captain, we're being hailed by ${n} tasks`,
  ];

  let waiting = []; // reminders not dealt with yet, latest first
  let line = GROUP_LINES[0];

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (cls, text, onClick, title) => {
    const b = make('button', cls, text);
    b.type = 'button';
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    b.addEventListener('click', onClick);
    return b;
  };

  const bodyOf = (i) => [i.opener, i.when, i.section].filter(Boolean).join(' · ');

  const focusTitle = (i) => ({ start: `Focus: ${i.title}`, break: "Don't forget to take breaks!", end: `Time's up: ${i.title}` }[i.kind]);

  // Adds reminders and returns the Windows notification that covers all that are waiting.
  function add(items, now) {
    const fresh = new Set(items.map((i) => i.taskId));
    waiting = [...items, ...waiting.filter((i) => !fresh.has(i.taskId))];
    for (const i of waiting) i.when = Reminders.whenText(i, i.due, now); // "tomorrow" may be today by now
    const others = GROUP_LINES.filter((l) => l !== line);
    line = others[Math.floor(Math.random() * others.length)];
    render();

    const focus = items.find((i) => i.kind && i.kind !== 'break') || items.find((i) => i.kind);
    if (focus) {
      const others = waiting.length - 1;
      return {
        title: focusTitle(focus),
        body: [focus.text, focus.kind === 'start' ? 'Click to open the task.' : '', others ? `(${others} other reminder${others === 1 ? '' : 's'} waiting)` : ''].filter(Boolean).join('\n'),
        date: focus.date,
        taskId: focus.taskId,
        kind: focus.kind,
        popUp: focus.kind !== 'break', // bring the app into view too
      };
    }
    if (waiting.length === 1) return { title: waiting[0].title, body: bodyOf(waiting[0]), date: waiting[0].date, taskId: waiting[0].taskId };
    const names = waiting.slice(0, MAX_IN_WINDOWS).map((i) => `${i.title.length > 45 ? `${i.title.slice(0, 44)}…` : i.title} · ${i.when}`);
    const more = waiting.length - names.length;
    if (more > 0) names.push(`and ${more} more`);
    return { title: line(waiting.length), body: names.join('\n') }; // no date: clicking just opens the app
  }

  function resolve(ids) {
    waiting = waiting.filter((i) => !ids.includes(i.taskId));
    render();
  }

  function snooze(items) {
    for (const i of items) Reminders.snooze(i.taskId);
    resolve(items.map((i) => i.taskId));
  }

  function openItem(i) { openDay(i.date); resolve([i.taskId]); }

  function render() {
    const plain = waiting.filter((i) => !i.kind);
    box.replaceChildren(...waiting.filter((i) => i.kind).map(focusToast), ...(plain.length ? [reminderToast(plain)] : []));
  }

  function focusToast(i) {
    const t = make('div', 'toast focus');
    t.setAttribute('role', 'alert');
    t.style.setProperty('--toast-color', DayTheme.level(i.importance).color);
    const head = make('div', 'toast-head');
    head.append(
      make('span', 'icon icon-bell'),
      make('span', 'toast-title', focusTitle(i)),
      button('toast-close', '×', () => resolve([i.taskId]), i.kind === 'start' ? 'Close (asks again in a few minutes)' : 'Close'),
    );
    const act = (fn) => () => { const task = Store.task(i.taskId); if (task) fn(task); resolve([i.taskId]); };
    const actions = make('div', 'toast-actions');
    if (i.kind === 'start') {
      actions.append(button('toast-btn primary', 'In Progress', act((task) => Focus.setInProgress(task, true))));
    } else if (i.kind === 'break') {
      actions.append(button('toast-btn primary', 'Thanks!', () => resolve([i.taskId])));
    } else {
      actions.append(button('toast-btn primary', "Yes, it's done", act(Focus.complete)));
    }
    if (i.kind !== 'break') actions.append(button('toast-btn', 'Show task', () => { openDay(i.date); Todos.reveal(i.taskId); }));
    t.append(head, make('div', 'toast-body', i.text), actions);

    if (i.kind === 'end') { // not finished: more time, or leave it
      const more = make('div', 'toast-actions');
      for (const m of Focus.EXTRA_MINUTES) {
        more.append(button('toast-btn', m === 60 ? '1 hour' : `${m} min`, act((task) => Focus.moreTime(task, m)), `Check in again in ${m} minutes`));
      }
      const stop = make('div', 'toast-actions');
      stop.append(button('toast-btn', 'Stop asking', act(Focus.stopAsking), 'No more questions about this one. It stays on your list.'));
      t.append(make('div', 'toast-label', 'Not yet? Check in again in:'), more, stop);
    }
    return t;
  }

  function reminderToast(all) {
    const single = all.length === 1 ? all[0] : null;

    const t = make('div', 'toast');
    t.setAttribute('role', 'alert');
    const top = all.reduce((best, i) => Math.max(best, Store.IMPORTANCE.indexOf(i.importance)), 0);
    t.style.setProperty('--toast-color', DayTheme.level(Store.IMPORTANCE[top]).color);

    const head = make('div', 'toast-head');
    head.append(
      make('span', 'icon icon-bell'),
      make('span', 'toast-title', single ? single.title : line(all.length)),
      button('toast-close', '×', () => resolve(all.map((i) => i.taskId)), single ? 'Dismiss' : 'Dismiss all'),
    );
    t.append(head);

    const actions = make('div', 'toast-actions');
    if (single) {
      t.append(make('div', 'toast-body', bodyOf(single)));
      actions.append(button('toast-btn', 'Open day', () => openItem(single)));
    } else {
      const list = make('ul', 'toast-list');
      for (const i of all.slice(0, MAX_ROWS)) {
        const row = make('li', 'toast-row');
        row.style.setProperty('--toast-color', DayTheme.level(i.importance).color);
        const open = button('toast-open', null, () => openItem(i), `Open the day of "${i.title}"`);
        open.append(make('span', 'toast-name', i.title), make('span', 'toast-when', i.when));
        row.append(open);
        const task = Store.task(i.taskId);
        if (task && Focus.canComplete(task)) row.append(button('toast-done', '✓', () => Store.updateTask(i.taskId, { done: true }), `Mark "${i.title}" as done`));
        list.append(row);
      }
      t.append(list);
      if (all.length > MAX_ROWS) t.append(make('div', 'toast-body', `and ${all.length - MAX_ROWS} more`));
    }
    actions.append(button('toast-btn', single ? 'Snooze 10 min' : 'Snooze all 10 min', () => snooze(all)));
    if (!single) actions.append(button('toast-btn', 'Dismiss all', () => resolve(all.map((i) => i.taskId))));
    t.append(actions);
    return t;
  }

  function openDay(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    document.getElementById('show-day').click();
    DayView.setFocus(new Date(y, m - 1, d));
  }

  // The Windows notification was clicked: show the to-do. For focus mode that
  // is all it does; starting takes a deliberate click on "In Progress", so a
  // reflex click can't silence it.
  function openedFromWindows({ date: iso, taskId, kind }) {
    openDay(iso);
    if (taskId) Todos.reveal(taskId);
    if (kind === 'break') resolve([taskId]);
    if (kind) return; // the others stay until they're answered
    if (waiting.length === 1 && !waiting[0].kind && waiting[0].date === iso) resolve([waiting[0].taskId]);
  }

  // Finished or deleted to-dos no longer need attention.
  function init() {
    Store.onChange(() => {
      const gone = waiting.filter((i) => { const t = Store.task(i.taskId); return !t || t.done || (i.kind && !Focus.stillApplies(i, t)); });
      if (gone.length) resolve(gone.map((i) => i.taskId));
    });
  }

  return { init, add, openDay, openedFromWindows, GROUP_LINES, get waiting() { return waiting; } };
})();
