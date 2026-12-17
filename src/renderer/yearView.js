// Year view: all twelve months at a glance.
//   - today is circled, federal holidays are gold
//   - days with unfinished to-dos are tinted with their most important one's colour
//   - a dot under the number marks to-dos (faded when all done); a line marks Google events
//   - click a day to open it in the day cards, click a month name to open that month

const YearView = (() => {
  const grid = document.getElementById('year-grid');
  const label = document.getElementById('year-label');
  const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
  const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  let year = new Date().getFullYear();
  let pickDay = () => {};
  let pickMonth = () => {};

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function dayCell(d, today) {
    const iso = Dates.iso(d);
    const tasks = Store.tasksFor(iso);
    const open = tasks.filter((t) => !t.done);
    const holidays = Holidays.forDate(d);
    const events = GCal.eventsFor(d);
    const top = Store.topImportance(iso);

    const b = make('button', 'yd', String(d.getDate()));
    b.type = 'button';
    if (Dates.sameDay(d, today)) b.classList.add('today');
    if (d < today) b.classList.add('past');
    if (d.getDay() === 0 || d.getDay() === 6) b.classList.add('weekend');
    if (holidays.some((h) => h.type === 'federal')) b.classList.add('holiday');
    if (top !== 'none') {
      b.classList.add('important');
      b.style.setProperty('--imp', DayTheme.level(top).color);
    }
    if (tasks.length) {
      b.classList.add(open.length ? 'has-tasks' : 'tasks-done');
      b.style.setProperty('--dot', open.length ? DayTheme.resolve(d) : '#8a8f9c');
    }
    if (events.length) b.classList.add('has-events');
    const sky = SkyUi.yearMarks(d);
    if (sky.marks.length) {
      const marks = make('span', 'yd-marks');
      marks.append(...sky.marks);
      b.append(marks);
    }

    const tip = [longDate.format(d)];
    for (const h of holidays) tip.push(Holidays.label(h));
    tip.push(...sky.tips);
    if (tasks.length) tip.push(`${open.length} open to-do${open.length === 1 ? '' : 's'}${tasks.length > open.length ? `, ${tasks.length - open.length} done` : ''}`);
    if (top !== 'none') tip.push(`Most important: ${DayTheme.level(top).label}`);
    if (events.length) tip.push(`${events.length} calendar event${events.length === 1 ? '' : 's'}`);
    b.title = tip.join('\n');
    b.setAttribute('aria-label', tip.join(', '));
    b.addEventListener('click', () => pickDay(d));
    return b;
  }

  function monthBlock(m, today) {
    const first = new Date(year, m, 1);
    const box = make('section', 'ym');
    if (year === today.getFullYear() && m === today.getMonth()) box.classList.add('current');

    // Header: month name (opens month view) + count of open to-dos.
    const head = make('div', 'ym-head');
    const name = make('button', 'ym-name', monthName.format(first));
    name.type = 'button';
    name.title = `Open ${monthName.format(first)} ${year}`;
    name.addEventListener('click', () => pickMonth(first));
    head.append(name);
    let openCount = 0;
    const days = new Date(year, m + 1, 0).getDate();
    for (let i = 1; i <= days; i++) openCount += Store.tasksFor(Dates.iso(new Date(year, m, i))).filter((t) => !t.done).length;
    if (openCount) head.append(make('span', 'ym-count', `${openCount} to-do${openCount === 1 ? '' : 's'}`));
    box.append(head);

    const g = make('div', 'ym-grid');
    for (const w of WEEKDAYS) g.append(make('span', 'ym-wd', w));
    for (let i = 0; i < first.getDay(); i++) g.append(make('span', 'yd-blank'));
    for (let i = 1; i <= days; i++) g.append(dayCell(new Date(year, m, i), today));
    box.append(g);
    return box;
  }

  function render() {
    const today = Dates.startOfDay(new Date());
    label.textContent = String(year);
    const s = Store.settings().sky;
    document.getElementById('lg-moon').classList.toggle('hidden', !s.moon);
    document.getElementById('lg-season').classList.toggle('hidden', !s.seasons);
    const blocks = [];
    for (let m = 0; m < 12; m++) blocks.push(monthBlock(m, today));
    grid.replaceChildren(...blocks);
  }

  // If the year doesn't fit (small window), bring the current month into view.
  function revealCurrentMonth() {
    const current = grid.querySelector('.ym.current');
    if (current && grid.scrollHeight > grid.clientHeight) current.scrollIntoView({ block: 'nearest' });
    else grid.scrollTop = 0;
  }

  const isVisible = () => !document.getElementById('year-view').classList.contains('hidden');

  function shift(delta) { year += delta; render(); }
  function showYearOf(date) { year = date.getFullYear(); render(); requestAnimationFrame(revealCurrentMonth); }

  // Card opacity (Settings, opacity bar) applies to the cells here too, like the day cards.
  function applyOpacity() {
    const section = document.getElementById('year-view');
    const opacity = Moonlight.opacity('cards'); // the setting, or the moon's (moonlight.js)
    section.style.setProperty('--card-opacity', (opacity / 100).toFixed(2));
    section.classList.toggle('see-through-panels', opacity < 100);
  }

  function init(handlers) {
    pickDay = handlers.pickDay;
    pickMonth = handlers.pickMonth;
    document.getElementById('prev-year').addEventListener('click', () => shift(-1));
    document.getElementById('next-year').addEventListener('click', () => shift(1));
    document.getElementById('this-year').addEventListener('click', () => showYearOf(new Date()));
    // Keep it current while it's on screen.
    Store.onChange(() => { if (isVisible()) render(); });
    GCal.onChange(() => { if (isVisible()) render(); });
    SkyUi.onChange(() => { if (isVisible()) render(); });
    Holidays.onChange(() => { if (isVisible()) render(); });
    Store.onSettingsChange(applyOpacity);
    Moonlight.onOpacity(applyOpacity);
    applyOpacity();
  }

  return { init, render, shift, showYearOf, get year() { return year; } };
})();
