// Month grid (secondary view). Clicking a day opens it in the day carousel.

const MonthView = (() => {
  const grid = document.getElementById('grid');
  const monthLabel = document.getElementById('month-label');
  const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

  let viewMonth = Dates.firstOfMonth(new Date());
  let onPickDay = () => {};

  // One day of a month grid (also used by the One-Page View).
  function dayCell(d, month, today, onPick) {
    const cell = document.createElement('div');
    cell.className = 'day';
    if (d.getMonth() !== month) cell.classList.add('other-month');
    if (Dates.sameDay(d, today)) cell.classList.add('today');
    if (d.getDay() === 0 || d.getDay() === 6) cell.classList.add('weekend');
    cell.style.setProperty('--card-accent', DayTheme.resolve(d));
    const top = Store.topImportance(Dates.iso(d));
    if (top !== 'none') {
      cell.classList.add('has-importance');
      cell.title = `Most important open to-do: ${DayTheme.level(top).label}`;
    }

    const num = document.createElement('span');
    num.className = 'day-num';
    num.textContent = d.getDate();
    cell.appendChild(num);
    const moon = SkyUi.cellMoon(d);
    if (moon) cell.appendChild(moon);

    const holidays = Holidays.forDate(d);
    if (holidays.some((h) => h.type === 'federal')) cell.classList.add('has-federal-holiday');
    for (const h of holidays) {
      const tag = document.createElement('div');
      tag.className = `cell-holiday holiday-${h.type}`;
      tag.textContent = Holidays.label(h);
      tag.title = `${Holidays.label(h)}\n${Holidays.describe(h)}`;
      cell.appendChild(tag);
    }
    const season = SkyUi.cellSeason(d);
    if (season) cell.appendChild(season);

    // Google Calendar events: first two, then a count.
    const events = GCal.eventsFor(d);
    for (const ev of events.slice(0, 2)) {
      const line = document.createElement('div');
      line.className = 'cell-event';
      line.style.setProperty('--ev-color', ev.color);
      line.textContent = ev.allDay ? ev.title : `${GCal.timeLabel(ev, d)} ${ev.title}`;
      line.title = `${GCal.timeLabel(ev, d)}: ${ev.title}${ev.calendarName ? ` (${ev.calendarName})` : ''}`;
      cell.appendChild(line);
    }
    if (events.length > 2) {
      const more = document.createElement('div');
      more.className = 'cell-more';
      more.textContent = `+${events.length - 2} more`;
      cell.appendChild(more);
    }

    // Along the bottom: one dot per section that has to-dos that day (faded once
    // they're all done), and sunrise/sunset when that's switched on.
    const foot = document.createElement('div');
    foot.className = 'cell-foot';
    const tasks = Store.tasksFor(Dates.iso(d));
    if (tasks.length) {
      const dots = document.createElement('div');
      dots.className = 'cell-dots';
      for (const sec of Store.sections()) {
        const secTasks = tasks.filter((t) => t.sectionId === sec.id);
        if (!secTasks.length) continue;
        const open = secTasks.filter((t) => !t.done).length;
        const dot = document.createElement('span');
        dot.className = `cell-dot${open ? '' : ' all-done'}`;
        dot.style.setProperty('--sec-color', Store.sectionColor(sec));
        dot.title = `${sec.name}: ${open} open, ${secTasks.length - open} done`;
        dots.appendChild(dot);
      }
      foot.appendChild(dots);
    }
    const sun = SkyUi.cellSun(d);
    if (sun) foot.appendChild(sun);
    if (foot.childElementCount) cell.appendChild(foot);
    cell.addEventListener('click', () => onPick(d));
    return cell;
  }

  function render() {
    const today = new Date();
    const month = viewMonth.getMonth();
    monthLabel.textContent = monthFmt.format(viewMonth);

    const gridStart = Dates.addDays(viewMonth, -viewMonth.getDay()); // back to Sunday
    grid.replaceChildren();
    for (let i = 0; i < 42; i++) { // always 6 weeks so the layout stays steady
      grid.appendChild(dayCell(Dates.addDays(gridStart, i), month, today, (d) => onPickDay(d)));
    }
  }

  function shift(delta) {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + delta, 1);
    render();
  }

  // Card opacity (Settings, opacity bar) applies to the cells here too, like the day cards.
  function applyOpacity() {
    const section = document.getElementById('month-view');
    const opacity = Moonlight.opacity('cards'); // the setting, or the moon's (moonlight.js)
    section.style.setProperty('--card-opacity', (opacity / 100).toFixed(2));
    section.classList.toggle('see-through-panels', opacity < 100);
  }

  function init({ pickDay }) {
    onPickDay = pickDay;
    document.getElementById('prev-month').addEventListener('click', () => shift(-1));
    document.getElementById('next-month').addEventListener('click', () => shift(1));
    document.getElementById('today-btn').addEventListener('click', () => showMonthOf(new Date()));
    Store.onChange(render);
    GCal.onChange(render);
    SkyUi.onChange(render);
    Holidays.onChange(render);
    Store.onSettingsChange(applyOpacity);
    Moonlight.onOpacity(applyOpacity);
    applyOpacity();
    render();
  }

  function showMonthOf(date) {
    viewMonth = Dates.firstOfMonth(date);
    render();
  }

  return { init, render, shift, showMonthOf, dayCell };
})();
