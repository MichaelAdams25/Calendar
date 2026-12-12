// App shell: live clock from the local PC clock, view switching, keyboard.

const clockEls = {
  time: document.getElementById('clock-time'),
  date: document.getElementById('clock-date'),
  zone: document.getElementById('clock-zone'),
};

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

// ---- Views ------------------------------------------------------------------

const views = {
  day: { section: document.getElementById('day-view'), button: document.getElementById('show-day') },
  month: { section: document.getElementById('month-view'), button: document.getElementById('show-month') },
  year: { section: document.getElementById('year-view'), button: document.getElementById('show-year') },
};
let currentView = 'day';

// `date` (optional): which day/month/year to show; defaults to the day in focus.
function showView(name, date = DayView.getFocus()) {
  currentView = name;
  for (const [key, v] of Object.entries(views)) {
    v.section.classList.toggle('hidden', key !== name);
    v.button.classList.toggle('active', key === name);
  }
  if (name === 'day') DayView.render({ animate: false });
  if (name === 'month') MonthView.showMonthOf(date);
  if (name === 'year') YearView.showYearOf(date);
}

views.day.button.addEventListener('click', () => showView('day'));
views.month.button.addEventListener('click', () => showView('month'));
views.year.button.addEventListener('click', () => showView('year'));

document.addEventListener('keydown', (e) => {
  if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
  if (SectionsDialog.isOpen() || GoogleDialog.isOpen() || TaskDialog.isOpen() || SettingsDialog.isOpen()) return;
  if (currentView === 'day') {
    if (e.key === 'ArrowLeft') DayView.step(-1);
    else if (e.key === 'ArrowRight') DayView.step(1);
    else if (e.key === 'Home' || e.key.toLowerCase() === 't') DayView.setFocus(new Date());
    else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.altKey && !e.metaKey) DayView.toggleExpanded();
  } else if (currentView === 'month') {
    if (e.key === 'ArrowLeft') MonthView.shift(-1);
    else if (e.key === 'ArrowRight') MonthView.shift(1);
  } else if (currentView === 'year') {
    if (e.key === 'ArrowLeft') YearView.shift(-1);
    else if (e.key === 'ArrowRight') YearView.shift(1);
    else if (e.key === 'Home' || e.key.toLowerCase() === 't') YearView.showYearOf(new Date());
  }
});

// ---- Clock ------------------------------------------------------------------

let lastTodayKey = Dates.key(new Date());

function updateClock() {
  const now = new Date();
  clockEls.time.textContent = timeFmt.format(now);
  clockEls.date.textContent = dateFmt.format(now);
  clockEls.zone.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Day rolled over (midnight, or PC woke up on a new day).
  const key = Dates.key(now);
  if (key !== lastTodayKey) {
    const wasOnToday = Dates.key(DayView.getFocus()) === lastTodayKey;
    lastTodayKey = key;
    if (wasOnToday) DayView.setFocus(now); // follow "today" forward
    else DayView.render();
    MonthView.render();
    if (currentView === 'year') YearView.render();
  }
}

// Tick on each second boundary so the clock never lags the PC clock.
let tickTimer = null;
function scheduleTick() {
  clearTimeout(tickTimer);
  updateClock();
  tickTimer = setTimeout(scheduleTick, 1000 - (Date.now() % 1000) + 5);
}

window.calendarApi?.onClockResync(scheduleTick);
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleTick(); });

// ---- Start --------------------------------------------------------------------

scheduleTick();

// Load saved sections, to-dos and synced Google events before drawing the views.
Promise.all([Store.load(), GCal.init()]).then(() => {
  DayView.init();
  MonthView.init({
    pickDay: (date) => { DayView.setFocus(date); showView('day'); },
  });
  YearView.init({
    pickDay: (date) => { DayView.setFocus(date); showView('day'); },
    pickMonth: (date) => showView('month', date),
  });
  SectionsDialog.init();
  GoogleDialog.init();
  TaskDialog.init();
  Reminders.init();
  Art.init();
  SettingsDialog.init();
  ArtSettings.init();
  OpacityBar.init();
  Todos.initSettings();
  TextSettings.init();
  GooglePush.init();

  // From the main process: a reminder notification was clicked, or "Create Task" in the tray menu.
  const api = window.calendarApi;
  if (api) {
    api.onReminderOpen(({ date }) => Toasts.openedFromWindows(date));
    api.onCreateTask(() => { if (!TaskDialog.isOpen()) TaskDialog.open(); });
  }
});
