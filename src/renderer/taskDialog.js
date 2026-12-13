// Create / edit task window.
//   TaskDialog.open()                      - new task (date = the day in focus)
//   TaskDialog.open({ date, sectionId })   - new task with presets
//   TaskDialog.open({ draft, onSaved })    - new task filled in with { text, notes, importance, time,
//                                            duration, subtasks }; onSaved runs once it's created
//   TaskDialog.open({ taskId })            - edit an existing task (also moves it to another day)

const TaskDialog = (() => {
  const $ = (id) => document.getElementById(id);
  const modal = $('task-dialog');
  const form = $('task-form');
  const title = $('task-dialog-title');
  const sectionsBox = $('task-sections');
  const textInput = $('task-text');
  const notesInput = $('task-notes');
  const quickBox = $('task-quick');
  const dateInput = $('task-date');
  const pickBtn = $('task-pick');
  const summary = $('task-date-summary');
  const picker = $('task-picker');
  const importanceBox = $('task-importance');
  const errorBox = $('task-error');
  const deleteBtn = $('task-delete');
  const anotherWrap = $('task-another-wrap');
  const anotherBox = $('task-another');
  const flash = $('task-flash');
  const submitBtn = $('task-submit');
  const timeInput = $('task-time');
  const timeClear = $('task-time-clear');
  const durBox = $('task-durations');
  const durHours = $('task-dur-hours');
  const durMinutes = $('task-dur-minutes');
  const durClear = $('task-dur-clear');
  const durHint = $('task-dur-hint');
  const subsBox = $('task-subtasks');
  const focusBox = $('task-focus');
  const focusHint = $('task-focus-hint');
  const repeatSelect = $('task-repeat');
  const repeatCustom = $('task-repeat-custom');
  const repeatInterval = $('task-repeat-interval');
  const repeatUnit = $('task-repeat-unit');
  const repeatWeekdays = $('task-repeat-weekdays');
  const repeatMonthly = $('task-repeat-monthly');
  const repeatMonthBy = $('task-repeat-monthby');
  const repeatNth = $('task-repeat-nth');
  const repeatEndRow = $('task-repeat-end');
  const endType = $('task-end-type');
  const endUntil = $('task-end-until');
  const endCount = $('task-end-count');
  const endCountLabel = $('task-end-count-label');
  const repeatSummary = $('task-repeat-summary');
  const remBox = $('task-reminders');
  const remAmount = $('task-rem-amount');
  const remUnit = $('task-rem-unit');
  const remChips = $('task-rem-chips');
  const remHint = $('task-rem-hint');
  const scopeBox = $('task-scope');

  const QUICK_DAYS = [0, 1, 3, 5, 7];
  const fireFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const timeOnly = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const longFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const shortWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

  // Form state
  let editingId = null;
  let sectionId = null;
  let importance = 'none';
  let date = Dates.startOfDay(new Date());
  let pickerMonth = Dates.firstOfMonth(date);
  let flashTimer = null;
  let editing = null;          // snapshot of the task being edited (occurrences include seriesId)
  let repeatPreset = 'none';   // id from Recurrence.presets()
  let customRule = null;       // { freq, interval, weekdays, nth } for "Custom..."
  let reminders = new Set();   // minutes before
  let subs = [];               // sub-tasks: [{ id?, text, done }]
  let scope = 'one';           // editing a repeating to-do: 'one' | 'all'
  let repeatTouched = false;   // the user changed Repeat by hand in this form
  let autoYearly = false;      // Repeat was switched to yearly because of the section
  let savedHook = null;        // told once when the new task is created (see open({ onSaved }))
  let fromEvent = null;        // the Google event being turned into a to-do (see Store.adoptEvent)

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const isOpen = () => !modal.classList.contains('hidden');

  // ---- Pills (section + importance) ----

  function pill(label, color, selected, onPick) {
    const b = make('button', `pill${selected ? ' selected' : ''}`);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(selected));
    b.style.setProperty('--pill-color', color);
    b.append(make('span', 'pill-dot'), make('span', null, label));
    b.addEventListener('click', onPick);
    return b;
  }

  function renderSections() {
    const secs = Store.sections();
    if (!secs.some((s) => s.id === sectionId)) sectionId = secs[0] && secs[0].id;
    sectionsBox.replaceChildren(...secs.map((s) =>
      pill(s.name, Store.sectionColor(s), s.id === sectionId, () => pickSection(s))));
    const add = make('button', 'pill add', '+ New category');
    add.type = 'button';
    add.addEventListener('click', () => toggleNewSection(true));
    sectionsBox.append(add);
  }

  // ---- New section ----

  const newSection = $('task-new-section');
  const newSectionName = $('task-new-section-name');
  const newSectionSwatch = $('task-new-section-color');
  const AUTO_COLOR = 'hsl(170 65% 72%)';
  let newSectionColor = null; // null = automatic

  function setNewSectionColor(c) {
    newSectionColor = c;
    newSectionSwatch.style.setProperty('--sec-color', c || AUTO_COLOR);
    newSectionSwatch.classList.toggle('is-auto', !c);
    newSectionSwatch.title = c ? 'Colour for the new category' : 'Colour for the new category (automatic green–blue)';
  }
  const newSectionOpen = () => !newSection.classList.contains('hidden');
  function toggleNewSection(show) {
    ColorPicker.close();
    TimePicker.close(false);
    newSection.classList.toggle('hidden', !show);
    newSectionName.value = '';
    setNewSectionColor(null);
    if (show) newSectionName.focus();
  }
  // Adds it and selects it; an existing name just gets selected.
  function addNewSection() {
    const name = newSectionName.value.trim();
    if (!name) { newSectionName.focus(); return; }
    const same = Store.sections().find((s) => s.name.toLowerCase() === name.toLowerCase());
    const s = same || Store.addSection(name, newSectionColor);
    toggleNewSection(false);
    if (s) pickSection(s);
  }

  // Anniversaries and birthdays come round every year, so picking such a section
  // on a new task switches Repeat to yearly (unless Repeat was set by hand).
  const YEARLY_SECTION = /anniversar|birthday/i;
  function pickSection(s) {
    sectionId = s.id;
    if (!editing && !repeatTouched) {
      if (YEARLY_SECTION.test(s.name) && repeatPreset === 'none') { repeatPreset = 'yearly'; autoYearly = true; }
      else if (!YEARLY_SECTION.test(s.name) && autoYearly) { repeatPreset = 'none'; autoYearly = false; }
      renderRepeat();
      renderReminders();
    }
    renderSections();
  }

  function renderImportance() {
    importanceBox.replaceChildren(...DayTheme.levels.map((l) =>
      pill(l.label, l.color, l.id === importance, () => { importance = l.id; renderImportance(); })));
  }

  // ---- Date ----

  function setDate(d) {
    date = Dates.startOfDay(d);
    dateInput.value = Dates.iso(date);
    renderQuick();
    renderSummary();
    renderDuration();
    renderRepeat();
    renderReminders();
    if (!picker.classList.contains('hidden')) renderPicker();
  }

  // ---- Duration ----

  // Total minutes in the boxes (0 = not set), or null if they hold something unusable.
  function currentDuration() {
    if (durHours.validity.badInput || durMinutes.validity.badInput) return null;
    const total = Number(durHours.value || 0) * 60 + Number(durMinutes.value || 0);
    if (Number(durHours.value) < 0 || Number(durMinutes.value) < 0) return null;
    return total === 0 ? 0 : Durations.clean(total) || null;
  }

  function setDuration(minutes) {
    durHours.value = minutes >= 60 ? Math.floor(minutes / 60) : '';
    durMinutes.value = minutes % 60 || '';
    renderDuration();
  }

  function renderDuration() {
    const total = currentDuration();
    durBox.replaceChildren(...Durations.PRESETS.map((m) => {
      const b = make('button', `quick${m === total ? ' selected' : ''}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(m === total));
      b.append(make('span', 'quick-main', Durations.label(m)));
      b.addEventListener('click', () => setDuration(m === total ? 0 : m)); // click again to clear
      return b;
    }));
    durClear.classList.toggle('hidden', total === 0);
    renderFocus();

    if (total && timeInput.value) {
      const start = Reminders.dueAt(Dates.iso(date), timeInput.value);
      const end = new Date(start.getTime() + total * 60000);
      durHint.textContent = `${timeOnly.format(start)} to ${Dates.sameDay(start, end) ? timeOnly.format(end) : fireFmt.format(end)}`;
    } else {
      durHint.textContent = '';
    }
  }

  // ---- Sub-tasks ----

  function renderSubs(focusIndex = -1) {
    subsBox.replaceChildren(...subs.map((s, i) => {
      const row = make('div', 'sub-edit');
      const input = make('input', `text-input${s.done ? ' done' : ''}`);
      input.value = s.text;
      input.maxLength = 200;
      input.placeholder = 'Sub-task';
      input.setAttribute('aria-label', `Sub-task ${i + 1}`);
      input.addEventListener('input', () => { s.text = input.value; });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
        e.preventDefault(); // not "save the task"
        if (input.value.trim()) addSub(i + 1);
      });
      const del = make('button', 'icon-btn', '×');
      del.type = 'button';
      del.title = 'Remove this sub-task';
      del.addEventListener('click', () => { subs.splice(i, 1); renderSubs(); });
      row.append(input, del);
      return row;
    }));
    if (focusIndex >= 0) subsBox.children[focusIndex].querySelector('input').focus();
  }
  function addSub(at = subs.length) { subs.splice(at, 0, { text: '', done: false }); renderSubs(at); }

  // ---- Focus mode ----

  const focusReady = () => !!(timeInput.value && currentDuration());
  function renderFocus() {
    focusHint.textContent = focusBox.checked && !focusReady() ? 'Needs a time and a duration, so it knows when to check in.' : '';
  }

  // ---- Repeat ----

  const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const repeatLocked = () => !!(editing && editing.recurring && scope === 'one');

  function currentRule() {
    if (repeatPreset === 'none') return null;
    if (repeatPreset !== 'custom') return Recurrence.presets(date).find((p) => p.id === repeatPreset).rule;
    const rule = { freq: repeatUnit.value, interval: Math.min(99, Math.max(1, parseInt(repeatInterval.value, 10) || 1)) };
    const days = (customRule && customRule.weekdays && customRule.weekdays.length) ? customRule.weekdays : [date.getDay()];
    if (rule.freq === 'weekly') rule.weekdays = days;
    if (rule.freq === 'monthly' && customRule && customRule.nth && customRule.nth.length) { rule.nth = customRule.nth; rule.weekdays = days; }
    return rule;
  }

  function currentEnd() {
    if (endType.value === 'until') return { type: 'until', until: endUntil.value };
    if (endType.value === 'count') return { type: 'count', count: Math.min(999, Math.max(1, parseInt(endCount.value, 10) || 1)) };
    return { type: 'never' };
  }

  function renderRepeat() {
    const presets = Recurrence.presets(date);
    repeatSelect.replaceChildren(...presets.map((p) => {
      const o = make('option', null, p.label);
      o.value = p.id;
      return o;
    }));
    repeatSelect.value = repeatPreset;

    const custom = repeatPreset === 'custom';
    repeatCustom.classList.toggle('hidden', !custom);
    if (custom) {
      if (!customRule) customRule = { freq: 'weekly', interval: 1, weekdays: [date.getDay()] };
      repeatUnit.value = customRule.freq;
      repeatInterval.value = customRule.interval;
      const monthly = customRule.freq === 'monthly';
      const byWeekday = monthly && !!(customRule.nth && customRule.nth.length);
      repeatMonthly.classList.toggle('hidden', !monthly);
      repeatMonthBy.options[0].textContent = `day ${date.getDate()}`;
      repeatMonthBy.value = byWeekday ? 'weekday' : 'day';
      repeatNth.classList.toggle('hidden', !byWeekday);
      if (byWeekday) {
        repeatNth.replaceChildren(...Recurrence.NTH.map((k) => {
          const on = customRule.nth.includes(k);
          const b = make('button', `weekday nth${on ? ' selected' : ''}`, k === -1 ? 'Last' : Recurrence.nthWord(k));
          b.type = 'button';
          b.title = k === -1 ? 'The last one in the month' : `The ${Recurrence.nthWord(k)} one in the month`;
          b.setAttribute('aria-pressed', String(on));
          b.addEventListener('click', () => {
            const set = new Set(customRule.nth);
            if (set.has(k) && set.size > 1) set.delete(k); else set.add(k);
            customRule.nth = Recurrence.NTH.filter((n) => set.has(n));
            renderRepeat();
          });
          return b;
        }));
      }
      repeatWeekdays.classList.toggle('hidden', customRule.freq !== 'weekly' && !byWeekday);
      const chosen = customRule.weekdays && customRule.weekdays.length ? customRule.weekdays : [date.getDay()];
      repeatWeekdays.replaceChildren(...WEEKDAY_LETTERS.map((letter, w) => {
        const b = make('button', `weekday${chosen.includes(w) ? ' selected' : ''}`, letter);
        b.type = 'button';
        b.title = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(Dates.addDays(date, w - date.getDay()));
        b.setAttribute('aria-pressed', String(chosen.includes(w)));
        b.addEventListener('click', () => {
          const set = new Set(chosen);
          if (set.has(w) && set.size > 1) set.delete(w); else set.add(w);
          customRule.weekdays = [...set].sort();
          renderRepeat();
        });
        return b;
      }));
    }

    const repeating = repeatPreset !== 'none';
    repeatEndRow.classList.toggle('hidden', !repeating);
    endUntil.classList.toggle('hidden', endType.value !== 'until');
    endCount.classList.toggle('hidden', endType.value !== 'count');
    endCountLabel.classList.toggle('hidden', endType.value !== 'count');
    if (endType.value === 'until' && !endUntil.value) endUntil.value = Dates.iso(Dates.addDays(date, 30));

    const locked = repeatLocked();
    for (const el of [repeatSelect, repeatInterval, repeatUnit, repeatMonthBy, endType, endUntil, endCount]) el.disabled = locked;
    for (const b of [...repeatWeekdays.querySelectorAll('button'), ...repeatNth.querySelectorAll('button')]) b.disabled = locked;

    repeatSummary.textContent = locked
      ? 'Repeat settings can only be changed for all occurrences.'
      : repeating ? `${Recurrence.describe(currentRule(), currentEnd(), Dates.iso(date))}, starting ${longFmt.format(date)}` : '';
  }

  // Update just the summary line (while typing in a number box, so it keeps focus).
  function renderRepeatSummaryOnly() {
    if (repeatPreset === 'none' || repeatLocked()) return;
    repeatSummary.textContent = `${Recurrence.describe(currentRule(), currentEnd(), Dates.iso(date))}, starting ${longFmt.format(date)}`;
  }

  // ---- Reminders ----

  function renderReminders() {
    const optionMinutes = Reminders.OPTIONS.map((o) => o.minutes);
    remBox.replaceChildren(...Reminders.OPTIONS.map((o) => {
      const on = reminders.has(o.minutes);
      const b = make('button', `quick reminder${on ? ' selected' : ''}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      b.append(make('span', 'quick-main', o.label), make('span', 'quick-sub', o.minutes ? 'before' : 'of task'));
      b.addEventListener('click', () => { if (on) reminders.delete(o.minutes); else reminders.add(o.minutes); renderReminders(); });
      return b;
    }));

    remChips.replaceChildren(...[...reminders].filter((m) => !optionMinutes.includes(m)).sort((a, b) => a - b).map((m) => {
      const chip = make('span', 'chip', Reminders.label(m));
      const x = make('button', 'chip-x', '×');
      x.type = 'button';
      x.title = 'Remove this reminder';
      x.addEventListener('click', () => { reminders.delete(m); renderReminders(); });
      chip.append(x);
      return chip;
    }));

    // Show exactly when each reminder will go off (for the chosen date).
    const iso = Dates.iso(date);
    const base = timeInput.value
      ? `Counting back from ${timeOnly.format(Reminders.dueAt(iso, timeInput.value))}.`
      : `No time set, so reminders count back from ${timeOnly.format(Reminders.dueAt(iso, ''))} on the day.`;
    if (!reminders.size) { remHint.textContent = base; return; }
    const now = Date.now();
    const times = [...reminders].sort((a, b) => b - a).map((m) => {
      const at = Reminders.dueAt(iso, timeInput.value).getTime() - m * 60000;
      return `${fireFmt.format(at)}${at < now ? ' (already passed)' : ''}`;
    });
    remHint.textContent = `${base} You'll be reminded: ${times.join('; ')}${repeatPreset !== 'none' ? ', and the same way for each repeat' : ''}.`;
  }

  function addCustomReminder() {
    const amount = parseInt(remAmount.value, 10);
    const unit = Reminders.UNITS.find((u) => u.id === remUnit.value);
    if (!amount || amount < 1 || !unit) { showError('Enter how long before the task the reminder should go off.'); return; }
    const minutes = amount * unit.minutes;
    if (minutes > 365 * 1440) { showError('Reminders can be at most a year before the task.'); return; }
    reminders.add(minutes);
    errorBox.classList.add('hidden');
    renderReminders();
  }

  function renderQuick() {
    const today = Dates.startOfDay(new Date());
    quickBox.replaceChildren(...QUICK_DAYS.map((n) => {
      const d = Dates.addDays(today, n);
      const b = make('button', `quick${Dates.sameDay(d, date) ? ' selected' : ''}`);
      b.type = 'button';
      b.append(make('span', 'quick-main', n === 0 ? 'Today' : `+${n} day${n === 1 ? '' : 's'}`), make('span', 'quick-sub', shortWeekday.format(d)));
      b.title = longFmt.format(d);
      b.addEventListener('click', () => setDate(d));
      return b;
    }));
  }

  // "Friday, December 11, 2026 · Tomorrow · Christmas Day · 2 to-dos already"
  function renderSummary() {
    const today = Dates.startOfDay(new Date());
    const bits = [longFmt.format(date), Dates.relativeLabel(date, today)];
    for (const h of Holidays.forDate(date)) bits.push(Holidays.label(h));
    const existing = Store.tasksFor(Dates.iso(date)).filter((t) => t.id !== editingId);
    if (existing.length) bits.push(`${existing.length} to-do${existing.length === 1 ? '' : 's'} already`);
    const events = GCal.eventsFor(date).length;
    if (events) bits.push(`${events} calendar event${events === 1 ? '' : 's'}`);
    summary.textContent = bits.join(' · ');
    summary.classList.toggle('past', date < today);
  }

  // ---- Pop-out month calendar ----

  function togglePicker(show = picker.classList.contains('hidden')) {
    picker.classList.toggle('hidden', !show);
    pickBtn.setAttribute('aria-expanded', String(show));
    pickBtn.textContent = show ? 'Hide calendar' : 'Pick on calendar';
    if (show) { pickerMonth = Dates.firstOfMonth(date); renderPicker(); positionPicker(); }
  }

  // Float the calendar next to its button, kept inside the window.
  function positionPicker() {
    if (picker.classList.contains('hidden')) return;
    const btn = pickBtn.getBoundingClientRect();
    const box = picker.getBoundingClientRect();
    const margin = 8;
    let left = btn.right + margin;                         // prefer: to the right of the button
    let top = btn.top - 40;
    if (left + box.width > window.innerWidth - margin) {   // no room: below the button instead
      left = Math.min(btn.left, window.innerWidth - box.width - margin);
      top = btn.bottom + margin;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - box.height - margin));
    picker.style.left = `${Math.max(margin, left)}px`;
    picker.style.top = `${top}px`;
  }

  function renderPicker() {
    const today = Dates.startOfDay(new Date());
    picker.replaceChildren();

    const nav = make('div', 'mini-nav');
    const prev = make('button', 'nav-btn', '‹');
    prev.type = 'button';
    prev.title = 'Previous month';
    prev.addEventListener('click', () => { pickerMonth = new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() - 1, 1); renderPicker(); });
    const next = make('button', 'nav-btn', '›');
    next.type = 'button';
    next.title = 'Next month';
    next.addEventListener('click', () => { pickerMonth = new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() + 1, 1); renderPicker(); });
    nav.append(prev, make('span', 'mini-month', monthFmt.format(pickerMonth)), next);
    picker.append(nav);

    const grid = make('div', 'mini-grid');
    for (const w of ['S', 'M', 'T', 'W', 'T', 'F', 'S']) grid.append(make('span', 'mini-wd', w));
    const start = Dates.addDays(pickerMonth, -pickerMonth.getDay());
    for (let i = 0; i < 42; i++) {
      const d = Dates.addDays(start, i);
      const b = make('button', 'mini-day', String(d.getDate()));
      b.type = 'button';
      if (d.getMonth() !== pickerMonth.getMonth()) b.classList.add('other');
      if (Dates.sameDay(d, today)) b.classList.add('today');
      if (Dates.sameDay(d, date)) b.classList.add('selected');
      if (d < today) b.classList.add('past');
      const holidays = Holidays.forDate(d);
      if (holidays.some((h) => h.type === 'federal')) b.classList.add('holiday');
      const tasks = Store.tasksFor(Dates.iso(d)).filter((t) => !t.done);
      if (tasks.length) {
        b.classList.add('has-tasks');
        b.style.setProperty('--dot', DayTheme.resolve(d));
      }
      b.title = [longFmt.format(d), ...holidays.map(Holidays.label), tasks.length ? `${tasks.length} open to-do${tasks.length === 1 ? '' : 's'}` : ''].filter(Boolean).join('\n');
      b.addEventListener('click', () => { setDate(d); togglePicker(false); });
      grid.append(b);
    }
    picker.append(grid);
  }

  // ---- Open / close ----

  function open({ taskId = null, date: presetDate = null, sectionId: presetSection = null, event = null, draft = null, onSaved = null } = {}) {
    const t = taskId ? Store.task(taskId) : null;
    const from = t || draft; // what to fill the form with
    savedHook = t ? null : onSaved;
    editingId = t ? t.id : null;
    editing = t ? { ...t } : null;
    fromEvent = !t && event ? event : null;
    const series = t && t.recurring ? Store.series(t.seriesId) : null;

    title.textContent = fromEvent ? 'Edit Google event as a to-do'
      : t ? (t.recurring ? 'Edit repeating task' : 'Edit task') : 'Create task';
    submitBtn.textContent = fromEvent ? 'Save as to-do' : t ? 'Save changes' : 'Create task';
    deleteBtn.classList.toggle('hidden', !t);
    anotherWrap.classList.toggle('hidden', !!t || !!fromEvent);
    renderOrigin(t);
    errorBox.classList.add('hidden');
    flash.textContent = '';

    textInput.value = from ? from.text : fromEvent ? fromEvent.title : '';
    notesInput.value = from ? from.notes : fromEvent ? eventNotes(fromEvent) : '';
    importance = from ? from.importance : 'none';
    sectionId = t ? t.sectionId : (presetSection || sectionId);
    const d = t ? new Date(`${t.date}T00:00:00`)
      : fromEvent ? Dates.startOfDay(fromEvent.startTime)
      : (presetDate || DayView.getFocus());

    timeInput.value = from ? from.time : fromEvent && !fromEvent.allDay ? eventTime(fromEvent) : '';
    timeClear.classList.toggle('hidden', !timeInput.value);
    setDuration(from ? from.duration : fromEvent ? fromEvent.duration : 0);
    subs = from ? from.subtasks.map((s) => ({ ...s })) : [];
    renderSubs();
    focusBox.checked = !!(t && t.focus);
    renderFocus();
    reminders = new Set(t ? t.reminders : []);
    scope = 'one';
    repeatTouched = false;
    autoYearly = false;
    for (const r of scopeBox.querySelectorAll('input')) r.checked = r.value === 'one';
    scopeBox.classList.toggle('hidden', !series);
    if (series) $('task-scope-date').textContent = longFmt.format(d);

    customRule = series ? { ...series.rule } : null;
    repeatPreset = series ? Recurrence.presetFor(series.rule, d) : 'none';
    const end = series ? series.end : { type: 'never' };
    endType.value = end.type;
    endUntil.value = end.type === 'until' ? end.until : '';
    endCount.value = end.type === 'count' ? end.count : 10;

    toggleNewSection(false);
    renderSections();
    renderImportance();
    setDate(d);
    togglePicker(false);

    modal.classList.remove('hidden');
    requestAnimationFrame(() => textInput.focus());
  }

  function close() {
    ColorPicker.close();
    TimePicker.close(false);
    modal.classList.add('hidden');
    togglePicker(false);
    editingId = null;
    editing = null;
    fromEvent = null;
  }

  // ---- Google events -> to-dos ----

  const originBox = $('task-origin');
  const pad = (n) => String(n).padStart(2, '0');
  const eventTime = (ev) => `${pad(ev.startTime.getHours())}:${pad(ev.startTime.getMinutes())}`;

  // Google descriptions can contain simple HTML; keep the text, location on top.
  function eventNotes(ev) {
    const text = (ev.description || '')
      .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, '\n\n').trim();
    return [ev.location ? `Where: ${ev.location}` : '', text].filter(Boolean).join('\n\n');
  }

  function renderOrigin(t) {
    let msg = '';
    if (fromEvent) {
      msg = `From your Google calendar "${fromEvent.calendarName || 'Google'}". Saving makes it a to-do you can edit freely. `
        + 'The original stays unchanged in Google Calendar (the app can\u2019t edit your Google events) and is hidden here so it doesn\u2019t show twice. '
        + 'Deleting the to-do brings it back.';
      if (fromEvent.seriesId) msg += ' It repeats in Google: set Repeat below to repeat it here too (that hides all its Google repeats).';
    } else if (t && t.origin) {
      msg = 'Made from a Google Calendar event. The original is hidden here and isn\u2019t sent back to Google; deleting this to-do shows it again.';
    }
    originBox.textContent = msg;
    originBox.classList.toggle('hidden', !msg);
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }

  function submit() {
    const text = textInput.value.trim();
    if (!text) { showError('Give the task a name.'); textInput.focus(); return; }
    if (newSectionOpen() && newSectionName.value.trim()) addNewSection(); // typed but not added yet
    if (!sectionId) { showError('Choose a category.'); return; }
    if (Number.isNaN(date.getTime())) { showError('Choose a valid date.'); return; }
    const duration = currentDuration();
    if (duration === null) { showError('Enter a duration in whole minutes, up to 7 days, or clear it.'); durHours.focus(); return; }
    if (focusBox.checked && !focusReady()) {
      showError('Focus mode needs a time and a duration. Set both, or untick Focus mode.');
      (timeInput.value ? durHours : timeInput).focus();
      return;
    }
    errorBox.classList.add('hidden');

    const iso = Dates.iso(date);
    const fields = { text, notes: notesInput.value, importance, sectionId, time: timeInput.value, duration, reminders: [...reminders], subtasks: subs, focus: focusBox.checked };
    const rule = repeatLocked() ? null : currentRule();
    const end = currentEnd();
    if (rule && end.type === 'until' && (!end.until || end.until < iso)) {
      showError('The repeat end date must be on or after the start date.');
      return;
    }

    if (editing && editing.recurring) {
      const occId = editing.id;
      if (scope === 'one') {
        const sameSlot = iso === editing.date && sectionId === editing.sectionId && fields.time === editing.time
          && JSON.stringify([...reminders].sort((a, b) => a - b)) === JSON.stringify(editing.reminders);
        if (sameSlot) Store.updateTask(occId, { text, notes: fields.notes, importance, duration, subtasks: subs, focus: fields.focus });
        else Store.detachOccurrence(occId, { ...fields, date: iso }); // becomes its own to-do
      } else if (!rule) {
        if (!window.confirm(`Stop repeating "${text}"? A single to-do stays on ${longFmt.format(date)} and the other occurrences are removed.`)) return;
        Store.replaceSeriesWithTask(editing.seriesId, iso, fields);
      } else {
        // Moving this occurrence moves the whole series by the same number of days.
        const s = Store.series(editing.seriesId);
        const shift = Dates.diffDays(Recurrence.parse(editing.date), date);
        Store.updateSeries(editing.seriesId, { ...fields, rule, end, start: Dates.iso(Dates.addDays(Recurrence.parse(s.start), shift)) });
      }
      close();
    } else if (editingId) {
      if (rule) Store.replaceTaskWithSeries(editingId, { ...fields, start: iso, rule, end });
      else Store.updateTask(editingId, { ...fields, date: iso });
      close();
    } else if (fromEvent) {
      Store.adoptEvent(fromEvent, iso, fields, rule ? { start: iso, rule, end } : null);
      close();
    } else {
      if (rule) Store.addSeries({ ...fields, start: iso, rule, end });
      else Store.addTask(iso, sectionId, text, fields);
      if (savedHook) savedHook();
      savedHook = null;
      if (anotherBox.checked) {
        // Keep section, date and importance; clear the text for the next one.
        textInput.value = '';
        notesInput.value = '';
        subs = [];
        renderSubs();
        renderSummary();
        flash.textContent = `Added "${text.length > 30 ? `${text.slice(0, 30)}…` : text}"`;
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => { flash.textContent = ''; }, 2500);
        textInput.focus();
        return;
      }
      close();
    }
    // Show the day the task landed on.
    DayView.setFocus(date);
  }

  function init() {
    $('open-create-task').addEventListener('click', () => open());
    $('task-close').addEventListener('click', close);
    $('task-cancel').addEventListener('click', close);
    modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });

    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!picker.classList.contains('hidden')) togglePicker(false);
        else if (newSectionOpen()) toggleNewSection(false);
        else close();
      }
    });

    dateInput.addEventListener('change', () => {
      if (dateInput.value) setDate(new Date(`${dateInput.value}T00:00:00`));
    });
    pickBtn.addEventListener('click', () => togglePicker());
    window.addEventListener('resize', positionPicker);
    form.addEventListener('scroll', positionPicker);
    // Clicking elsewhere in the form closes the pop-out calendar.
    form.addEventListener('mousedown', (e) => {
      if (!picker.classList.contains('hidden') && !picker.contains(e.target) && e.target !== pickBtn) togglePicker(false);
    });
    textInput.addEventListener('input', () => errorBox.classList.add('hidden'));

    deleteBtn.addEventListener('click', () => {
      const t = editingId && Store.task(editingId);
      if (!t) return;
      if (t.recurring && scope === 'all') {
        if (window.confirm(`Delete "${t.text}" and all of its occurrences?`)) { Store.deleteSeries(t.seriesId); close(); }
      } else if (window.confirm(t.recurring ? `Delete only the ${longFmt.format(Recurrence.parse(t.date))} occurrence of "${t.text}"?` : `Delete "${t.text}"?`)) {
        Store.deleteTask(t.id);
        close();
      }
    });

    // Time: typed, or picked on the clock that opens beside the box
    TimePicker.attach(timeInput);
    timeInput.addEventListener('input', () => { timeClear.classList.toggle('hidden', !timeInput.value); renderDuration(); renderReminders(); });
    timeClear.addEventListener('click', () => { timeInput.value = ''; timeClear.classList.add('hidden'); renderDuration(); renderReminders(); });

    newSectionSwatch.addEventListener('click', () => ColorPicker.open(newSectionSwatch, {
      current: newSectionColor, autoColor: AUTO_COLOR, onPick: setNewSectionColor,
    }));
    newSectionName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); addNewSection(); }
    });
    $('task-new-section-add').addEventListener('click', addNewSection);
    $('task-new-section-cancel').addEventListener('click', () => toggleNewSection(false));

    $('task-sub-add').addEventListener('click', () => addSub());
    focusBox.addEventListener('change', renderFocus);
    $('task-focus-tip').textContent = Focus.HELP;

    // Duration
    for (const el of [durHours, durMinutes]) {
      el.addEventListener('input', renderDuration);
      el.addEventListener('change', () => { const n = currentDuration(); if (n) setDuration(n); }); // 90 minutes -> 1 h 30
    }
    durClear.addEventListener('click', () => setDuration(0));

    // Repeat
    repeatSelect.addEventListener('change', () => {
      const before = currentRule();
      repeatPreset = repeatSelect.value;
      repeatTouched = true;
      autoYearly = false;
      // "Custom..." starts from the choice it replaces, e.g. "the 1st Sunday" -> add the 3rd.
      if (repeatPreset === 'custom' && !customRule) customRule = before ? { ...before } : { freq: 'weekly', interval: 1, weekdays: [date.getDay()] };
      renderRepeat();
      renderReminders();
    });
    repeatInterval.addEventListener('input', () => { customRule.interval = parseInt(repeatInterval.value, 10) || 1; renderRepeatSummaryOnly(); });
    repeatUnit.addEventListener('change', () => { customRule.freq = repeatUnit.value; renderRepeat(); });
    repeatMonthBy.addEventListener('change', () => {
      if (repeatMonthBy.value === 'weekday') {
        const k = Recurrence.nthOf(date)[0];
        customRule.nth = [k <= 4 ? k : -1];
        customRule.weekdays = [date.getDay()];
      } else {
        delete customRule.nth;
      }
      renderRepeat();
    });
    endType.addEventListener('change', renderRepeat);
    endUntil.addEventListener('change', renderRepeat);
    endCount.addEventListener('input', renderRepeatSummaryOnly);

    // Reminders
    remUnit.replaceChildren(...Reminders.UNITS.map((u) => { const o = make('option', null, u.label); o.value = u.id; return o; }));
    remUnit.value = 'days';
    $('task-rem-add').addEventListener('click', addCustomReminder);
    remAmount.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomReminder(); } });

    // Scope for repeating to-dos
    for (const r of scopeBox.querySelectorAll('input')) {
      r.addEventListener('change', () => { if (r.checked) { scope = r.value; renderRepeat(); } });
    }

    // Sections renamed/added while the form is open.
    Store.onChange(() => { if (isOpen()) { renderSections(); renderSummary(); } });

    // "N" opens the form from anywhere (when not typing).
    document.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) || isOpen() || document.querySelector('.modal:not(.hidden)')) return;
      e.preventDefault();
      open();
    });
  }

  return { init, open, close, isOpen };
})();
