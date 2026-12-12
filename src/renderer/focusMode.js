// Focus mode: extra help with starting and finishing a to-do.
//
// A focus to-do has a time and a duration (its work time).
//  - From its start, it asks for attention every few minutes until the user
//    clicks "In Progress". Then it stays quiet. (Clicking the Windows
//    notification only opens the to-do.)
//  - It can be ticked off once it is in progress.
//  - Two hours or longer: one reminder to take breaks, at the halfway mark.
//  - At its expected end it checks in: done, more time (and it checks in again
//    after that), or stop asking?
//
// The wording is meant to be friendly, never scolding. Reminders.check() asks
// `due()` for what to announce, so everything shares one notice. What has
// happened so far is kept in Store.focusState(task).

const Focus = (() => {
  const NUDGE_MS = 5 * 60 * 1000;      // how often it asks until "In Progress"
  const EXTRA_MINUTES = [5, 15, 30, 60]; // choices for more time
  const BREAK_FROM_MINUTES = 120;      // to-dos at least this long get a break reminder
  const BREAK_LATE_MS = 30 * 60 * 1000; // ... unless the halfway mark passed longer ago than this
  const CATCH_UP_MS = 24 * 3600 * 1000; // an end missed for longer than this isn't asked about
  const DAYS_BACK = 8;                 // the longest duration is 7 days

  const HELP = "This task will send a notification and pop up during its set work times until the user clicks an 'In Progress' button on the task itself, which allows for the task to be completed. It will check in again at the expected closing time of the task to verify that the user completed it.";

  // Add or change lines freely.
  const NUDGE_LINES = [
    'Ready when you are. Just the first small step counts.',
    'A gentle tap on the shoulder: this one is waiting for you.',
    'Still here, still cheering for you. Shall we begin?',
    'Two minutes is a fine start. Give it a go?',
    'Your task saved you a seat.',
  ];
  // About the person, not the work.
  const BREAK_LINES = [
    'Stretch, get some water, look out of a window. You have earned it.',
    'How are your shoulders? Give them a roll and grab a drink.',
    'A few minutes away from the screen will do you good.',
    'Snack? Water? A little walk? Pick one.',
  ];
  let nudgeCount = 0;
  let breakCount = 0;

  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  const isOn = (t) => !!(t && t.focus && t.time && t.duration);
  const inProgress = (t) => !!Store.focusState(t).started;
  const canComplete = (t) => !isOn(t) || inProgress(t) || !!Store.focusState(t).stopped;

  function workTime(t) {
    const start = Reminders.dueAt(t.date, t.time).getTime();
    return { start, end: Math.max(start + t.duration * 60000, Store.focusState(t).until || 0) };
  }

  // Halfway through the planned time, or null if it's too short for a break reminder.
  const halfway = (t) => (t.duration >= BREAK_FROM_MINUTES ? Reminders.dueAt(t.date, t.time).getTime() + t.duration * 30000 : null);

  const setInProgress = (t, on) => Store.setFocusState(t, { started: on ? Date.now() : null, stopped: null });
  const moreTime = (t, minutes, now = Date.now()) =>
    Store.setFocusState(t, { started: Store.focusState(t).started || now, until: now + minutes * 60000, stopped: null });
  // No more questions about this one (on this day). It stays open and can still be ticked off.
  const stopAsking = (t) => Store.setFocusState(t, { stopped: Date.now() });
  // Answering "it's done" at a check-in counts, even if "In Progress" was never clicked.
  function complete(t) {
    if (!inProgress(t)) Store.setFocusState(t, { started: Date.now() });
    Store.updateTask(t.id, { done: true });
  }

  // What needs announcing now: [{ task, kind: 'start' | 'break' | 'end', start, end, text }]
  function due(now) {
    const out = [];
    const today = Dates.startOfDay(new Date(now));
    for (let back = DAYS_BACK; back >= 0; back--) {
      for (const t of Store.tasksFor(Dates.iso(Dates.addDays(today, -back)))) {
        if (t.done || !isOn(t)) continue;
        const { start, end } = workTime(t);
        const state = Store.focusState(t);
        const half = halfway(t);
        if (state.stopped) continue;
        if (now >= start && now < end && !state.started) {
          if (now - (state.nudged || 0) < NUDGE_MS) continue;
          const text = state.nudged
            ? NUDGE_LINES[nudgeCount++ % NUDGE_LINES.length]
            : `It's time to begin. Click "In Progress" when you start.`;
          Store.setFocusState(t, { nudged: now }, { quiet: true });
          out.push({ task: t, kind: 'start', start, end, text });
        } else if (half && now >= half && now < end && now - half < BREAK_LATE_MS && state.started && state.started < half && !state.rested) {
          Store.setFocusState(t, { rested: now }, { quiet: true });
          out.push({ task: t, kind: 'break', start, end, text: BREAK_LINES[breakCount++ % BREAK_LINES.length] });
        } else if (now >= end && now - end < CATCH_UP_MS && state.checked !== end && t.updated <= end) {
          Store.setFocusState(t, { checked: end }, { quiet: true });
          out.push({ task: t, kind: 'end', start, end, text: `It was planned until ${timeFmt.format(end)}. Did you finish it?` });
        }
      }
    }
    return out;
  }

  // Is an announcement still relevant? (It isn't once started, extended, moved, ...)
  function stillApplies(item, t) {
    if (!isOn(t) || t.done || Store.focusState(t).stopped) return false;
    const { start, end } = workTime(t);
    return start === item.start && end === item.end
      && !(item.kind === 'start' && inProgress(t)) && !(item.kind === 'break' && !inProgress(t));
  }

  return { HELP, isOn, inProgress, canComplete, workTime, setInProgress, moreTime, stopAsking, complete, due, stillApplies, NUDGE_MS, EXTRA_MINUTES };
})();
