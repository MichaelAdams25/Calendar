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
  one: { section: document.getElementById('onepage-view'), button: document.getElementById('show-one') },
  month: { section: document.getElementById('month-view'), button: document.getElementById('show-month') },
  year: { section: document.getElementById('year-view'), button: document.getElementById('show-year') },
};
let currentView = 'day';

// `date` (optional): which day/month/year to show; defaults to the day in focus.
function showView(name, date = DayView.getFocus()) {
  if (name !== currentView) Todos.closeBoxes();
  currentView = name;
  for (const [key, v] of Object.entries(views)) {
    v.section.classList.toggle('hidden', key !== name);
    v.button.classList.toggle('active', key === name);
  }
  if (name === 'day') DayView.render({ animate: false });
  if (name === 'one') OnePage.show();
  if (name === 'month') MonthView.showMonthOf(date);
  if (name === 'year') YearView.showYearOf(date);
}

views.day.button.addEventListener('click', () => showView('day'));
views.one.button.addEventListener('click', () => showView('one'));
views.month.button.addEventListener('click', () => showView('month'));
views.year.button.addEventListener('click', () => showView('year'));

// Full screen (F11 is handled by the main process): Esc leaves it when nothing else is open.
let fullScreen = false;
window.calendarApi?.window?.isFullScreen().then((on) => { fullScreen = on; });
window.calendarApi?.window?.onFullScreen((on) => { fullScreen = on; });

document.addEventListener('keydown', (e) => {
  if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
  if (document.querySelector('.modal:not(.hidden)')) return;
  if (e.key === 'Escape' && fullScreen && !document.querySelector('#opacity-bar:not(.hidden)')) {
    window.calendarApi.window.setFullScreen(false);
    return;
  }
  if (currentView === 'day') {
    if (e.key === 'ArrowLeft') DayView.step(-1);
    else if (e.key === 'ArrowRight') DayView.step(1);
    else if (e.key === 'Home' || e.key.toLowerCase() === 't') DayView.setFocus(new Date());
    else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.altKey && !e.metaKey) DayView.toggleExpanded();
  } else if (currentView === 'one') {
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (days) { e.preventDefault(); OnePage.step(days); }
    else if (e.key === 'Home' || e.key.toLowerCase() === 't') OnePage.choose(new Date());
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
    OnePage.render();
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

// "app v0.2.0" after the time zone. Where calendarApi.appVersion is missing (the phone), nothing shows.
(async () => {
  const el = document.getElementById('app-version');
  if (!el || !window.calendarApi?.appVersion) return;
  try {
    const v = await window.calendarApi.appVersion();
    if (v) { el.textContent = `app v${v}`; el.hidden = false; }
  } catch (err) { console.error('[version]', err); }
})();
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleTick(); });

// ---- Start --------------------------------------------------------------------

scheduleTick();

// Load saved sections, to-dos and synced Google events before drawing the views.
Promise.all([Store.load(), GCal.init()]).then(() => {
  SkyUi.init(); // before the views, which listen to it
  HolidaySettings.init(); // sets up Holidays from the settings before the views draw
  Moonlight.init();
  Weather.init();
  StarsUi.init();
  DayView.init();
  MonthView.init({
    pickDay: (date) => { DayView.setFocus(date); showView('day'); },
  });
  YearView.init({
    pickDay: (date) => { DayView.setFocus(date); showView('day'); },
    pickMonth: (date) => showView('month', date),
  });
  SectionsSettings.init();
  OnePage.init();
  GoogleDialog.init();
  TaskDialog.init();
  SuggestDialog.init();
  Reminders.init();
  Art.init();
  SettingsDialog.init();
  ArtSettings.init();
  BannerColors.init();
  OpacityBar.init();
  Todos.initSettings();
  TextSettings.init();
  SkyUi.initSettings();
  HolidaySettings.initSettings();
  Moonlight.initSettings();
  EmailHelper.init();
  DeviceSync.init();
  GooglePush.init();
  Updates.init();
  if (Store.settings().layout.start !== 'day') showView(Store.settings().layout.start);

  // From the main process: a reminder notification was clicked, or "Create Task" in the tray menu.
  const api = window.calendarApi;
  if (api) {
    api.onReminderOpen((payload) => Toasts.openedFromWindows(payload));
    api.onCreateTask(() => { SuggestDialog.close(); if (!TaskDialog.isOpen()) TaskDialog.open(); });
  }
});
