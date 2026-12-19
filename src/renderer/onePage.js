// One-Page View: everything on one screen.
//
//   At a glance | To-dos of the chosen day | Month
//               |                          | Picture
//   Week (seven days side by side)
//
// The chosen day is DayView's focused day, so it carries over between views.
// The to-do list is the same one as on the front day card (Todos), with all
// its functions. The day's picture is shown in full in its own panel and
// faintly behind everything (see art.js).

const OnePage = (() => {
  const $ = (id) => document.getElementById(id);
  const view = $('onepage-view');
  const tasksBody = $('op-tasks');

  const longFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
  const shortFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  const COMING_DAYS = 30; // how far "Coming up" looks ahead
  const COMING_MAX = 12;
  const NEXT_MAX = 3;

  let viewMonth = Dates.firstOfMonth(new Date()); // can differ from the chosen day's month
  let tasksStamp = '';

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const isVisible = () => !view.classList.contains('hidden');
  const weekStart = (d) => Dates.addDays(d, -d.getDay());

  // ---- To-dos of the chosen day ----

  function renderTasks(date) {
    const today = new Date();
    $('op-day').textContent = longFmt.format(date);
    $('op-rel').textContent = Dates.relativeLabel(date, today);
    $('op-rel').classList.toggle('is-today', Dates.sameDay(date, today));
    $('op-holidays').replaceChildren(...Holidays.forDate(date).map((h) => { const li = make('li', `holiday holiday-${h.type}`, Holidays.label(h)); li.title = Holidays.describe(h); return li; }));
    const seasonChip = SkyUi.seasonChip(date);
    if (seasonChip) $('op-holidays').append(seasonChip);
    const sky = SkyUi.line(date);
    $('op-sky').replaceChildren(...(sky ? [sky] : []));
    for (const b of view.querySelectorAll('.card-sort button')) {
      b.setAttribute('aria-pressed', String(b.dataset.sort === Store.settings().cards.sort));
    }
    $('op-tasks-panel').style.setProperty('--op-accent', DayTheme.resolve(date));

    // Redraw the list only when something in it changed, so typing isn't interrupted.
    const iso = Dates.iso(date);
    const stamp = `${iso}|${Store.version}|${Todos.uiVersion}|${GCal.version}`;
    if (stamp === tasksStamp) return;
    const newDay = !tasksStamp.startsWith(`${iso}|`);
    tasksStamp = stamp;
    Todos.renderBody(tasksBody, date, 'full');
    if (newDay) tasksBody.scrollTop = 0;
  }

  // ---- Month ----

  function renderMonth(date) {
    const today = new Date();
    $('op-month-label').textContent = monthFmt.format(viewMonth);
    const start = weekStart(viewMonth);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = Dates.addDays(start, i);
      const cell = MonthView.dayCell(d, viewMonth.getMonth(), today, choose);
      cell.classList.toggle('chosen', Dates.sameDay(d, date));
      cells.push(cell);
    }
    $('op-month').replaceChildren(...cells);
  }

  function shiftMonth(n) {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + n, 1);
    renderMonth(DayView.getFocus());
  }

  // ---- Week ----

  function weekTile(d, chosen, today) {
    const tile = make('article', 'week-tile');
    tile.style.setProperty('--card-accent', DayTheme.resolve(d));
    tile.classList.toggle('chosen', Dates.sameDay(d, chosen));
    tile.classList.toggle('is-today', Dates.sameDay(d, today));

    const head = make('header', 'week-head');
    const add = make('button', 'week-add', '+');
    add.type = 'button';
    add.title = `New task on ${longFmt.format(d)}`;
    add.setAttribute('aria-label', add.title);
    add.addEventListener('click', (e) => { e.stopPropagation(); TaskDialog.open({ date: d }); });
    head.append(make('span', 'week-num', d.getDate()), make('span', 'week-day', weekdayFmt.format(d)));
    const moon = SkyUi.cellMoon(d);
    if (moon) head.append(moon);
    head.append(add);

    const body = make('div', 'week-body');
    for (const h of Holidays.forDate(d)) { const tag = make('div', `cell-holiday holiday-${h.type}`, Holidays.label(h)); tag.title = Holidays.describe(h); body.append(tag); }
    const season = SkyUi.cellSeason(d);
    if (season) body.append(season);
    const list = make('div', 'week-list');
    Todos.renderBody(list, d, 'compact');
    body.append(list);

    tile.append(head, body);
    tile.addEventListener('click', () => choose(d));
    return tile;
  }

  function renderWeek(date) {
    const today = new Date();
    const start = weekStart(date);
    $('op-week-label').textContent = `${shortFmt.format(start)} – ${shortFmt.format(Dates.addDays(start, 6))}`;
    $('op-week').replaceChildren(...Array.from({ length: 7 }, (_, i) => weekTile(Dates.addDays(start, i), date, today)));
  }

  // ---- At a glance (always about now, whatever day is chosen) ----

  // Timed to-dos and events still to come or going on: [{ title, start, end, color, date, taskId }]
  function upNext(now) {
    const out = [];
    for (let i = 0; i < 7 && out.length < NEXT_MAX; i++) {
      const d = Dates.addDays(new Date(now), i);
      const iso = Dates.iso(d);
      const day = [];
      for (const t of Store.tasksFor(iso)) {
        if (t.done || !t.time) continue;
        const start = Reminders.dueAt(iso, t.time).getTime();
        day.push({ title: t.text, start, end: start + t.duration * 60000, color: Store.sectionColor(Store.section(t.sectionId)), date: d, taskId: t.id });
      }
      for (const ev of GCal.eventsFor(d)) {
        if (ev.allDay || !Dates.sameDay(ev.startTime, d)) continue;
        day.push({ title: ev.title, start: ev.startTime.getTime(), end: ev.endTime.getTime(), color: ev.color, date: d });
      }
      out.push(...day.filter((x) => Math.max(x.end, x.start) > now).sort((a, b) => a.start - b.start));
    }
    return out.slice(0, NEXT_MAX);
  }

  function untilText(item, now) {
    if (item.start <= now) return `Now, until ${timeFmt.format(item.end)}`;
    const mins = Math.ceil((item.start - now) / 60000);
    const days = Dates.diffDays(new Date(now), item.date);
    if (days === 0) return `${timeFmt.format(item.start)} · in ${Durations.label(mins)}`;
    return `${days === 1 ? 'Tomorrow' : weekdayFmt.format(item.date)}, ${timeFmt.format(item.start)}`;
  }

  // Days worth knowing about: anniversaries and birthdays, high and critical to-dos.
  // `skip`: ids of to-dos already listed under "Up next".
  function comingUp(now, skip = new Set()) {
    const out = [];
    const high = Store.IMPORTANCE.indexOf('high');
    for (let i = 1; i <= COMING_DAYS && out.length < COMING_MAX; i++) {
      const date = Dates.addDays(now, i);
      for (const t of Store.tasksFor(Dates.iso(date))) {
        const sec = Store.section(t.sectionId);
        if (t.done || skip.has(t.id) || !(/anniversar|birthday/i.test(sec.name) || Store.IMPORTANCE.indexOf(t.importance) >= high)) continue;
        out.push({ title: t.text, date, color: Store.IMPORTANCE.indexOf(t.importance) >= high ? DayTheme.level(t.importance).color : Store.sectionColor(sec), taskId: t.id });
      }
    }
    return out.slice(0, COMING_MAX);
  }

  // Every holiday switched on in Settings > Holidays (public holidays and observances alike) from today on.
  function upcomingHolidays(now) {
    const out = [];
    for (let i = 0; i <= COMING_DAYS && out.length < COMING_MAX; i++) {
      const date = Dates.addDays(now, i);
      for (const h of Holidays.forDate(date)) {
        out.push({ title: Holidays.label(h), date, color: h.type === 'federal' ? 'var(--holiday-federal)' : 'var(--holiday-observance)' });
      }
    }
    return out.slice(0, COMING_MAX);
  }

  function glanceRow({ title, color, date, taskId }, when) {
    const b = make('button', 'glance-row');
    b.type = 'button';
    b.style.setProperty('--row-color', color);
    b.append(make('span', 'glance-title', title), make('span', 'glance-when', when));
    b.title = `${title}\n${longFmt.format(date)}`;
    b.addEventListener('click', () => { choose(date); if (taskId) Todos.reveal(taskId); });
    return b;
  }

  function renderGlance() {
    const now = Date.now();
    const today = Dates.startOfDay(new Date(now));
    const tasks = Store.tasksFor(Dates.iso(today));
    const open = tasks.filter((t) => !t.done);
    const done = tasks.length - open.length;
    const left = open.reduce((sum, t) => sum + t.duration, 0);

    const progress = make('section', 'glance-block');
    progress.append(make('h3', null, 'Today'));
    const summary = !tasks.length ? 'Nothing on your list today'
      : !open.length ? `All ${tasks.length} done. Nicely done!`
      : `${done} of ${tasks.length} done`;
    progress.append(make('div', 'glance-big', summary));
    if (tasks.length) {
      const bar = make('div', 'glance-bar');
      const fill = make('span');
      fill.style.width = `${(done / tasks.length) * 100}%`;
      bar.append(fill);
      progress.append(bar);
    }
    if (left) progress.append(make('div', 'glance-note', `${Durations.label(left)} of planned work left`));

    const sky = skyBlock(new Date(now));

    const next = make('section', 'glance-block');
    next.append(make('h3', null, 'Up next'));
    const items = upNext(now);
    if (items.length) next.append(...items.map((i) => { const r = glanceRow(i, untilText(i, now)); r.classList.toggle('now', i.start <= now); return r; }));
    else next.append(make('div', 'glance-note', 'Nothing with a time in the next 7 days'));

    const coming = make('section', 'glance-block');
    coming.append(make('h3', null, 'Coming up'));
    const later = comingUp(today, new Set(items.map((i) => i.taskId)));
    if (later.length) coming.append(...later.map((i) => glanceRow(i, `${shortFmt.format(i.date)} · ${Dates.relativeLabel(i.date, today).toLowerCase()}`)));
    else coming.append(make('div', 'glance-note', `No anniversaries or important to-dos in the next ${COMING_DAYS} days`));

    const holidays = make('section', 'glance-block');
    holidays.append(make('h3', null, 'Upcoming holidays'));
    const hols = upcomingHolidays(today);
    if (hols.length) holidays.append(...hols.map((i) => glanceRow(i, `${shortFmt.format(i.date)} · ${Dates.relativeLabel(i.date, today).toLowerCase()}`)));
    else holidays.append(make('div', 'glance-note', `No holidays in the next ${COMING_DAYS} days. Choose which ones to show in Settings > Holidays.`));

    const box = $('op-glance');
    const scroll = box.scrollTop;
    box.replaceChildren(...[progress, sky, next, coming, holidays].filter(Boolean));
    box.scrollTop = scroll;
  }

  // Today's moon and sun, and the next main moon phase and solstice/equinox (Settings > Sun and Moon).
  function skyBlock(now) {
    if (!SkyUi.anyOn()) return null;
    const g = SkyUi.glance(now);
    const block = make('section', 'glance-block glance-sky');
    block.append(make('h3', null, 'Sun and Moon'));
    if (g.moon) {
      const row = make('div', 'glance-sky-row');
      row.append(SkyUi.moonIcon(g.moon), make('span', null, `${g.moon.name} · ${Math.round(g.moon.lit * 100)}% lit`));
      row.title = SkyUi.moonTitle(g.moon);
      block.append(row);
    }
    if (g.sun) {
      const row = make('div', 'glance-sky-row');
      row.append(SkyUi.sunIcon(), make('span', null, g.sun.always ? SkyUi.sunText(g.sun)
        : `Sunrise ${SkyUi.time(g.sun.rise)} · sunset ${SkyUi.time(g.sun.set)}`));
      block.append(row);
      if (!g.sun.always) block.append(make('div', 'glance-note', `${SkyUi.hoursMinutes(g.sun.length)} of daylight${now > g.sun.set ? '' : now < g.sun.rise ? '' : `, ${SkyUi.hoursMinutes(Math.max(0, Math.round((g.sun.set - now) / 60000)))} left`}`));
    }
    const today = Dates.startOfDay(now);
    const soon = (at) => `${shortFmt.format(at)}, ${SkyUi.time(at)} · ${Dates.relativeLabel(Dates.startOfDay(at), today).toLowerCase()}`;
    if (g.nextPhase) block.append(make('div', 'glance-note', `${g.nextPhase.name}: ${soon(g.nextPhase.at)}`));
    if (g.nextSeason) block.append(make('div', 'glance-note', `${SkyUi.seasonName(g.nextSeason)}: ${soon(g.nextSeason.at)}`));
    return block;
  }

  // ---- Everything ----

  function choose(date) {
    viewMonth = Dates.firstOfMonth(date);
    if (Dates.sameDay(date, DayView.getFocus())) render();
    else DayView.setFocus(date); // comes back through onFocusChange
  }
  const step = (n) => choose(Dates.addDays(DayView.getFocus(), n));

  function render() {
    if (!isVisible()) return;
    const date = DayView.getFocus();
    renderTasks(date);
    renderMonth(date);
    renderWeek(date);
    renderGlance();
  }

  function show() {
    viewMonth = Dates.firstOfMonth(DayView.getFocus());
    tasksStamp = '';
    render();
  }

  function applyOpacity() {
    const opacity = Moonlight.opacity('cards'); // the setting, or the moon's (moonlight.js)
    view.style.setProperty('--card-opacity', (opacity / 100).toFixed(2));
    view.classList.toggle('see-through-panels', opacity < 100);
  }
  function applySettings() {
    applyOpacity();
    render();
  }

  // ---- Settings page "Layout and Startup" ----

  function initSettings() {
    const radios = [...document.querySelectorAll('input[name="start-view"]')];
    const showChoice = () => { for (const r of radios) r.checked = r.value === Store.settings().layout.start; };
    for (const r of radios) r.addEventListener('change', () => { if (r.checked) Store.updateLayoutSettings({ start: r.value }); });

    // How the window opens: kept by the main process (window.json), so it applies before the page loads.
    const win = window.calendarApi && window.calendarApi.window;
    const winRadios = [...document.querySelectorAll('input[name="window-start"]')];
    const nowBtn = $('window-fullscreen-now');
    const showWindowChoice = async () => {
      if (!win) return;
      const start = await win.getStart();
      for (const r of winRadios) r.checked = r.value === start;
      const full = await win.isFullScreen();
      nowBtn.textContent = full ? 'Leave full screen' : 'Go full screen now';
      nowBtn.dataset.full = full ? '1' : '';
    };
    if (!win) $('window-start-box').remove(); // the phone has no window to size
    else {
      for (const r of winRadios) r.addEventListener('change', () => { if (r.checked) win.setStart(r.value); });
      nowBtn.addEventListener('click', () => win.setFullScreen(!nowBtn.dataset.full));
      win.onFullScreen(() => { if (SettingsDialog.isShowing('layout')) showWindowChoice(); });
    }
    SettingsDialog.addPage({ id: 'layout', label: 'Layout and Startup', panel: $('settings-layout'), onShow: () => { showChoice(); showWindowChoice(); } });
  }

  function init() {
    $('op-prev').addEventListener('click', () => step(-1));
    $('op-next').addEventListener('click', () => step(1));
    $('op-today').addEventListener('click', () => choose(new Date()));
    $('op-month-prev').addEventListener('click', () => shiftMonth(-1));
    $('op-month-next').addEventListener('click', () => shiftMonth(1));
    $('op-week-prev').addEventListener('click', () => step(-7));
    $('op-week-next').addEventListener('click', () => step(7));
    $('op-art-settings').addEventListener('click', () => SettingsDialog.open('background'));
    for (const b of view.querySelectorAll('.card-sort button')) {
      b.addEventListener('click', () => Store.updateCardSettings({ sort: b.dataset.sort }));
    }
    DayView.onFocusChange((d) => { viewMonth = Dates.firstOfMonth(d); render(); });
    Store.onChange(render);
    GCal.onChange(render);
    SkyUi.onChange(render);
    Holidays.onChange(render);
    Store.onSettingsChange(applySettings);
    Moonlight.onOpacity(applyOpacity);
    setInterval(() => { if (isVisible()) renderGlance(); }, 30000); // "in 25m"
    applySettings();
    initSettings();
  }

  return { init, render, show, step, choose, shiftMonth, isVisible, upNext, comingUp, upcomingHolidays };
})();
