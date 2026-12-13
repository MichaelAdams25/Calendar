// To-do lists inside day cards.
//   full    - the focused card: every section, with add / tick / edit / delete.
//   compact - other cards: only sections that have to-dos, a short preview.

const Todos = (() => {
  let openAdd = null;   // { date: 'YYYY-MM-DD', sectionId } while an add box is open
  let uiVersion = 0;    // bumps when on-card UI state changes, so the card redraws
  let openSub = null;   // id of the to-do whose "new sub-task" box is open
  let subDraft = '';    // what is typed in it, kept when the card redraws
  let pendingAdd = null; // the open add box, so its text isn't lost when switching
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function durationMark(minutes, what) {
    const e = make('span', 'todo-dur', Durations.label(minutes));
    e.title = `${what}: ${Durations.label(minutes)}`;
    return e;
  }

  // Unfinished first, most important first, then oldest first.
  function sortTasks(list) {
    const rank = (t) => Store.IMPORTANCE.indexOf(t.importance);
    return list.slice().sort((a, b) => (a.done - b.done) || (rank(b) - rank(a)) || (a.created - b.created));
  }

  function redraw() { uiVersion++; DayView.render(); OnePage.render(); }

  function setOpenAdd(next) {
    flushPendingAdd();
    openAdd = next;
    redraw();
  }

  // Save whatever is typed in an open add box before it disappears.
  function flushPendingAdd() {
    if (!pendingAdd) return;
    const { input, iso, sectionId } = pendingAdd;
    pendingAdd = null;
    if (input.value.trim()) Store.addTask(iso, sectionId, input.value);
  }

  // options.hideEmpty: leave out categories with no to-dos that day (the Day view's
  // setting); they're offered as small "+ name" buttons instead, so adding stays one click.
  function renderBody(body, date, mode, options = {}) {
    body.replaceChildren();
    body.classList.toggle('is-full', mode === 'full');
    if (mode === 'full' && Store.settings().cards.sort === 'time') { renderByTime(body, date); return; }
    renderEvents(body, date, mode);
    if (mode === 'full') renderFull(body, date, options);
    else renderCompact(body, date);
  }

  // ---- Google Calendar events (read-only) ----

  const EVENT_PREVIEW = 3;

  function renderEvents(body, date, mode) {
    const events = GCal.eventsFor(date);
    if (!events.length) return;
    const wrap = make('div', `card-events ${mode}`);
    const shown = mode === 'full' ? events : events.slice(0, EVENT_PREVIEW);
    for (const ev of shown) wrap.append(eventRow(ev, date, mode));
    if (events.length > shown.length) wrap.append(make('div', 'mini-more', `+${events.length - shown.length} more events`));
    body.append(wrap);
  }

  function eventRow(ev, date, mode) {
    const row = make('div', 'card-event');
    row.style.setProperty('--ev-color', ev.color);
    row.title = [ev.title, ev.calendarName && `Calendar: ${ev.calendarName}`, ev.location && `Where: ${ev.location}`].filter(Boolean).join('\n');
    row.append(make('span', 'ev-time', GCal.timeLabel(ev, date)), make('span', 'ev-title', ev.title));
    if (mode === 'full' && ev.duration) row.append(durationMark(ev.duration, 'Length'));
    if (mode === 'full') {
      // Google events are read-only; editing turns one into a to-do you control.
      const edit = make('button', 'ev-edit', '✎');
      edit.title = 'Edit as a to-do (choose a category, importance, reminders…)';
      edit.setAttribute('aria-label', `Edit "${ev.title}" as a to-do`);
      edit.addEventListener('click', () => TaskDialog.open({ event: ev }));
      row.append(edit);
      row.addEventListener('dblclick', () => TaskDialog.open({ event: ev }));
    }
    return row;
  }

  // ---- Focused card ----

  function renderFull(body, date, { hideEmpty = false } = {}) {
    const iso = Dates.iso(date);
    const tasks = Store.tasksFor(iso);
    const columns = make('div', 'todo-columns'); // two columns when the card is wide enough
    const hidden = [];

    for (const sec of Store.sections()) {
      const secTasks = sortTasks(tasks.filter((t) => t.sectionId === sec.id));
      const adding = openAdd && openAdd.date === iso && openAdd.sectionId === sec.id;
      if (hideEmpty && !secTasks.length && !adding) { hidden.push(sec); continue; }
      const wrap = make('section', 'todo-section');
      wrap.style.setProperty('--sec-color', Store.sectionColor(sec));

      const head = make('header', 'todo-sec-head');
      const name = make('span', 'sec-name', sec.name);
      name.title = 'Double-click to rename';
      name.addEventListener('dblclick', () => inlineEdit(name, sec.name, (v) => Store.renameSection(sec.id, v)));

      const done = secTasks.filter((t) => t.done).length;
      const count = make('span', 'sec-count', secTasks.length ? `${done}/${secTasks.length}` : '');

      const add = make('button', 'sec-add', '+');
      add.title = `Add a to-do to ${sec.name}`;
      // mousedown (not click) so an open add box elsewhere keeps its focus until we've saved it.
      add.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const isOpen = openAdd && openAdd.date === iso && openAdd.sectionId === sec.id;
        setOpenAdd(isOpen ? null : { date: iso, sectionId: sec.id });
      });

      head.append(make('span', 'sec-dot'), name, count, add);
      wrap.append(head);

      if (secTasks.length) {
        const ul = make('ul', 'todo-list');
        for (const t of secTasks) ul.append(taskItem(t));
        wrap.append(ul);
      }
      if (adding) wrap.append(addBox(iso, sec));
      columns.append(wrap);
    }

    if (hidden.length) {
      const row = make('div', 'hidden-cats');
      if (!columns.childElementCount) row.append(make('span', 'card-empty', 'No to-dos'));
      row.append(make('span', 'hidden-cats-label', 'Add to'));
      for (const sec of hidden) {
        const b = make('button', 'hidden-cat', `+ ${sec.name}`);
        b.type = 'button';
        b.style.setProperty('--sec-color', Store.sectionColor(sec));
        b.title = `Add a to-do to ${sec.name}`;
        b.addEventListener('mousedown', (e) => { e.preventDefault(); setOpenAdd({ date: iso, sectionId: sec.id }); });
        row.append(b);
      }
      body.append(row);
    }
    body.append(columns);
  }

  // ---- Focused card, sorted by time ----

  // Order: all-day events, high and critical to-dos without a time, everything
  // with a time (events too) from early to late, the other to-dos without a
  // time, and finished ones last. Without a time, the most important come first.
  function groupsByTime(tasks, events, date) {
    const rank = (t) => Store.IMPORTANCE.indexOf(t.importance);
    const high = Store.IMPORTANCE.indexOf('high');
    const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const open = tasks.filter((t) => !t.done);
    const untimed = sortTasks(open.filter((t) => !t.time));
    const startsToday = (ev) => !ev.allDay && Dates.sameDay(ev.startTime, date);

    const timed = [
      ...events.filter(startsToday).map((event) => ({ event, at: clock(event.startTime), rank: 0 })),
      ...open.filter((t) => t.time).map((task) => ({ task, at: task.time, rank: rank(task) })),
    ].sort((a, b) => a.at.localeCompare(b.at) || b.rank - a.rank);

    return [
      { id: 'top', label: 'All day and top priority', items: [
        ...events.filter((ev) => !startsToday(ev)).map((event) => ({ event })),
        ...untimed.filter((t) => rank(t) >= high).map((task) => ({ task })),
      ] },
      { id: 'timed', label: 'By time', items: timed },
      { id: 'any', label: 'Any time', items: untimed.filter((t) => rank(t) < high).map((task) => ({ task })) },
      { id: 'done', label: 'Done', items: sortTasks(tasks.filter((t) => t.done)).map((task) => ({ task })) },
    ].filter((g) => g.items.length);
  }

  function renderByTime(body, date) {
    const groups = groupsByTime(Store.tasksFor(Dates.iso(date)), GCal.eventsFor(date), date);
    for (const g of groups) {
      const wrap = make('section', `todo-section time-group time-${g.id}`);
      const head = make('header', 'todo-sec-head');
      head.append(make('span', 'time-label', g.label), make('span', 'sec-count', String(g.items.length)));
      const ul = make('ul', 'todo-list');
      for (const item of g.items) {
        if (item.event) {
          const li = make('li', 'card-events full');
          li.append(eventRow(item.event, date, 'full'));
          ul.append(li);
        } else {
          ul.append(taskItem(item.task, { showSection: true }));
        }
      }
      wrap.append(head, ul);
      body.append(wrap);
    }
    if (!groups.length) body.append(make('div', 'card-empty', 'No to-dos'));
  }

  // Before the list moves to another view: keep what's typed in open boxes.
  function closeBoxes() {
    saveSub();
    if (openAdd) setOpenAdd(null);
  }

  // Bring a to-do on the focused card into view and highlight it for a moment.
  function reveal(taskId) {
    const row = [...document.querySelectorAll(OnePage.isVisible() ? '#op-tasks .todo' : '.day-card.is-focus .todo')].find((e) => e.dataset.taskId === taskId);
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    row.classList.remove('reveal');
    void row.offsetWidth; // restart the animation
    row.classList.add('reveal');
  }

  // ---- Settings page "Sorting" ----

  function initSettings() {
    const radios = [...document.querySelectorAll('input[name="card-sort"]')];
    const show = () => { for (const r of radios) r.checked = r.value === Store.settings().cards.sort; };
    for (const r of radios) r.addEventListener('change', () => { if (r.checked) Store.updateCardSettings({ sort: r.value }); });
    const hideEmpty = document.getElementById('hide-empty-cats');
    hideEmpty.addEventListener('change', () => Store.updateCardSettings({ hideEmpty: hideEmpty.checked }));
    SettingsDialog.addPage({ id: 'sorting', label: 'Sorting', panel: document.getElementById('settings-sorting'), onShow: () => { show(); hideEmpty.checked = Store.settings().cards.hideEmpty; } });

    let sort = `${Store.settings().cards.sort}|${Store.settings().cards.hideEmpty}`;
    Store.onSettingsChange((s) => {
      if (`${s.cards.sort}|${s.cards.hideEmpty}` === sort) return;
      sort = `${s.cards.sort}|${s.cards.hideEmpty}`;
      setOpenAdd(null); // keeps anything typed in an open add box, then redraws
    });
  }

  // Ticking is one click. Un-ticking asks first, so it can't happen by accident:
  // clicking a ticked box shows a small "Not done?" button for a few seconds.
  const CONFIRM_MS = 5000;
  const DOUBLE_CLICK_MS = 400;
  let lastTick = 0;

  function askUntick(cb, onYes) {
    for (const el of document.querySelectorAll('.todo-untick')) el.remove();
    const b = make('button', 'todo-untick', 'Not done?');
    b.title = 'Click to mark this as not done';
    b.addEventListener('click', onYes);
    cb.after(b);
    setTimeout(() => b.remove(), CONFIRM_MS);
  }

  function onTickClick(e, t, cb) {
    // A ticked to-do moves down, so the second click of a double-click would land on the next one.
    if (Date.now() - lastTick < DOUBLE_CLICK_MS) { e.preventDefault(); return; }
    if (t.done) { e.preventDefault(); askUntick(cb, () => Store.updateTask(t.id, { done: false })); return; }
    if (!Focus.canComplete(t)) { // focus mode: say it's started first
      e.preventDefault();
      const b = cb.closest('.todo').querySelector('.focus-btn');
      b.classList.remove('attention');
      void b.offsetWidth; // restart the animation
      b.classList.add('attention');
      return;
    }
    lastTick = Date.now();
    Store.updateTask(t.id, { done: true });
  }

  function taskItem(t, { showSection = false } = {}) {
    const li = make('li', `todo${t.done ? ' done' : ''}`);
    li.dataset.taskId = t.id;
    const sec = showSection && Store.section(t.sectionId);
    if (sec) li.style.setProperty('--sec-color', Store.sectionColor(sec));

    const cb = make('input');
    cb.type = 'checkbox';
    cb.checked = t.done;
    cb.title = t.done ? 'Done (click to change)' : 'Mark as done';
    cb.addEventListener('click', (e) => onTickClick(e, t, cb));

    const main = make('div', 'todo-main');
    const line = make('div', 'todo-line');
    if (t.time) line.append(make('span', 'todo-time', timeFmt.format(Reminders.dueAt(t.date, t.time))));
    const text = make('span', 'todo-text', t.text);
    text.title = t.recurring ? 'Double-click to rename this occurrence' : 'Double-click to rename';
    text.addEventListener('dblclick', () => inlineEdit(text, t.text, (v) => Store.updateTask(t.id, { text: v })));
    // Name and marks flow together, so the marks follow the last word.
    const name = make('div', 'todo-name');
    line.append(name);
    name.append(text);
    if (t.duration) name.append(durationMark(t.duration, 'Estimated time'));
    if (t.recurring) {
      const s = Store.series(t.seriesId);
      const icon = make('span', 'icon icon-repeat todo-mark');
      icon.title = s ? `Repeats: ${Recurrence.describe(s.rule, s.end, s.start)}` : 'Repeats';
      name.append(icon);
    }
    if (t.reminders.length) {
      const icon = make('span', 'icon icon-bell todo-mark');
      icon.title = `Reminders: ${t.reminders.map(Reminders.label).join(', ')}`;
      name.append(icon);
    }
    if (sec) name.append(make('span', 'todo-sec', sec.name));
    main.append(line);
    if (t.notes) {
      const notes = make('div', 'todo-notes', t.notes);
      notes.title = t.notes;
      main.append(notes);
    }
    if (Focus.isOn(t)) main.append(focusRow(t));
    if (t.subtasks.length || openSub === t.id) main.append(subtaskList(t));

    // Importance dot: click to step through None > Low > Medium > High > Critical.
    const level = DayTheme.level(t.importance);
    const imp = make('button', `todo-imp imp-${level.id}`);
    imp.style.setProperty('--imp-color', level.color);
    imp.title = `Importance: ${level.label} (click to change)`;
    imp.setAttribute('aria-label', imp.title);
    imp.addEventListener('click', () => {
      const ids = Store.IMPORTANCE;
      Store.updateTask(t.id, { importance: ids[(ids.indexOf(t.importance) + 1) % ids.length] });
    });

    const edit = make('button', 'todo-edit', '✎');
    edit.title = 'Edit details, date or importance';
    edit.addEventListener('click', () => { saveSub(); TaskDialog.open({ taskId: t.id }); });

    const del = make('button', 'todo-del', '×');
    del.title = t.recurring ? 'Delete this occurrence (use the pencil to delete them all)' : 'Delete to-do';
    del.addEventListener('click', () => Store.deleteTask(t.id));

    const sub = make('button', 'todo-addsub', '+');
    sub.title = t.recurring ? 'Add a sub-task to this day' : 'Add a sub-task';
    sub.setAttribute('aria-label', sub.title);
    sub.addEventListener('click', () => { saveSub(); openSub = t.id; redraw(); });

    // Shown over the end of the name on hover, so names can use the full width.
    const actions = make('div', 'todo-actions');
    actions.append(sub, edit, del);

    li.append(cb, main, actions, imp);
    return li;
  }

  // "In Progress" button of a focus to-do.
  function focusRow(t) {
    const row = make('div', 'focus-row');
    const mark = make('span', 'focus-mark', 'Focus');
    mark.title = Focus.HELP;
    row.append(mark);
    if (t.done) return row;
    const on = Focus.inProgress(t);
    const b = make('button', `focus-btn${on ? ' on' : ''}`, 'In Progress');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'You are working on this. Click again if you stopped.' : 'Click when you start. After that you can tick it off.';
    b.addEventListener('click', () => Focus.setInProgress(t, !on));
    row.append(b);
    return row;
  }

  function subtaskList(t) {
    const ul = make('ul', 'sub-list');
    for (const s of t.subtasks) {
      const li = make('li', `sub${s.done ? ' done' : ''}`);
      const cb = make('input');
      cb.type = 'checkbox';
      cb.checked = s.done;
      cb.setAttribute('aria-label', s.text);
      cb.addEventListener('click', (e) => {
        if (s.done) { e.preventDefault(); askUntick(cb, () => Store.updateSubtask(t.id, s.id, { done: false })); }
        else Store.updateSubtask(t.id, s.id, { done: true });
      });
      const text = make('span', 'sub-text', s.text);
      text.title = 'Double-click to rename';
      text.addEventListener('dblclick', () => inlineEdit(text, s.text, (v) => Store.updateSubtask(t.id, s.id, { text: v })));
      const del = make('button', 'sub-del', '×');
      del.title = 'Delete sub-task';
      del.addEventListener('click', () => Store.updateSubtask(t.id, s.id, null));
      li.append(cb, text, del);
      ul.append(li);
    }
    if (openSub === t.id) {
      const li = make('li', 'sub');
      li.append(subtaskBox(t));
      ul.append(li);
    }
    return ul;
  }

  // Close the "new sub-task" box and add what was typed.
  function saveSub() {
    const id = openSub;
    const text = subDraft.trim();
    openSub = null;
    subDraft = '';
    if (id && text) Store.addSubtask(id, text);
  }

  // Enter adds and stays open; Escape or an empty Enter closes; leaving it keeps what was typed.
  function subtaskBox(t) {
    const input = make('input', 'todo-add-input');
    input.placeholder = 'New sub-task, then Enter';
    input.maxLength = 200;
    input.value = subDraft;
    input.addEventListener('input', () => { subDraft = input.value; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const more = !!subDraft.trim();
        saveSub();
        if (more) openSub = t.id;
        redraw();
      } else if (e.key === 'Escape') {
        openSub = null;
        subDraft = '';
        redraw();
      }
    });
    // Wait for the click that caused it, or redrawing would swallow that click.
    // If the card was redrawn meanwhile, the new box has the draft.
    input.addEventListener('blur', () => setTimeout(() => {
      if (input.isConnected && document.activeElement !== input && openSub === t.id) { saveSub(); redraw(); }
    }, 200));
    requestAnimationFrame(() => input.focus());
    return input;
  }

  function addBox(iso, sec) {
    const input = make('input', 'todo-add-input');
    input.placeholder = `New ${sec.name} to-do, then Enter`;
    input.maxLength = 300;
    // Redrawn while typing? Keep the text.
    if (pendingAdd && pendingAdd.iso === iso && pendingAdd.sectionId === sec.id) input.value = pendingAdd.input.value;
    pendingAdd = { input, iso, sectionId: sec.id };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        // Add it and keep the box open for the next one.
        const text = input.value;
        pendingAdd = null;
        if (text.trim()) Store.addTask(iso, sec.id, text);
        else setOpenAdd(null);
      } else if (e.key === 'Escape') {
        pendingAdd = null;
        setOpenAdd(null);
      }
    });
    // Leaving an empty box closes it on the next redraw; typed text is kept until Enter/Escape.
    input.addEventListener('blur', () => {
      if (!input.value.trim() && pendingAdd && pendingAdd.input === input) { pendingAdd = null; openAdd = null; uiVersion++; }
    });

    requestAnimationFrame(() => input.focus());
    return input;
  }

  // Swap a text span for an input; Enter or clicking away saves, Escape cancels.
  function inlineEdit(span, value, onSave) {
    const input = make('input', 'inline-edit');
    input.value = value;
    input.maxLength = 300;
    span.replaceWith(input);
    input.focus();
    input.select();

    let finished = false;
    const finish = (save) => {
      if (finished) return;
      finished = true;
      const v = input.value.trim();
      if (save && v && v !== value) onSave(v); // redraws the card
      else input.replaceWith(span);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  // ---- Other cards ----

  const PREVIEW_LINES = 3;

  function renderCompact(body, date) {
    const tasks = Store.tasksFor(Dates.iso(date));
    if (!tasks.length) {
      if (!GCal.eventsFor(date).length) body.append(make('div', 'card-empty', 'No to-dos'));
      return;
    }

    for (const sec of Store.sections()) {
      const secTasks = sortTasks(tasks.filter((t) => t.sectionId === sec.id));
      if (!secTasks.length) continue;
      const wrap = make('div', 'mini-section');
      wrap.style.setProperty('--sec-color', Store.sectionColor(sec));

      const done = secTasks.filter((t) => t.done).length;
      const head = make('div', 'mini-head');
      head.append(make('span', 'sec-dot'), make('span', 'mini-name', sec.name), make('span', 'mini-count', `${done}/${secTasks.length}`));
      wrap.append(head);

      for (const t of secTasks.slice(0, PREVIEW_LINES)) {
        const line = make('div', `mini-task${t.done ? ' done' : ''}`);
        if (t.importance !== 'none' && !t.done) {
          const dot = make('span', 'mini-imp');
          dot.style.setProperty('--imp-color', DayTheme.level(t.importance).color);
          line.append(dot);
        }
        line.append(document.createTextNode(t.time ? `${timeFmt.format(Reminders.dueAt(t.date, t.time))} ${t.text}` : t.text));
        if (t.recurring) line.append(make('span', 'icon icon-repeat mini-mark'));
        if (t.duration) line.append(make('span', 'mini-dur', Durations.label(t.duration)));
        if (t.subtasks.length) {
          const n = make('span', 'mini-dur', `${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}`);
          n.title = 'Sub-tasks done';
          line.append(n);
        }
        wrap.append(line);
      }
      if (secTasks.length > PREVIEW_LINES) wrap.append(make('div', 'mini-more', `+${secTasks.length - PREVIEW_LINES} more`));
      body.append(wrap);
    }
  }

  return {
    renderBody,
    initSettings,
    reveal,
    closeBoxes,
    groupsByTime,
    get uiVersion() { return uiVersion; },
  };
})();
