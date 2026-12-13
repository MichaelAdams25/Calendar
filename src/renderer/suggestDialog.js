// "Suggested Tasks" window: ready-made to-dos (taskTemplates.js) and
// suggestions from a helper such as an AI assistant (src/suggestions.js).
//
// Every suggestion, whatever it came from, has the same shape:
//   { key, text, notes, duration, importance, time, date, subtasks: [text],
//     sectionId, source?, reason? }
// so another source only has to produce these. Nothing is added to the
// to-do list without the user clicking "Add" (or saving it in the task window).

const SuggestDialog = (() => {
  const $ = (id) => document.getElementById(id);
  const modal = $('suggest-dialog');
  const list = $('suggest-list');
  const search = $('suggest-search');
  const dateInput = $('suggest-date');
  const badge = $('suggest-badge');
  const api = window.calendarApi && window.calendarApi.suggestions;

  const HELPER = 'helper';
  const MAX_HELPER = 200;
  const longFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  let category = TaskTemplates[0].id;
  let day = Dates.startOfDay(new Date());
  let helper = { folder: '', items: [], problems: [] };
  let added = new Map(); // suggestion key -> { taskId, iso } while the window is open

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (cls, text, onClick, title) => {
    const b = make('button', cls, text);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    return b;
  };

  const isOpen = () => !modal.classList.contains('hidden');

  // ---- Where suggestions come from ----

  // The user's section that fits best: the first of `words` found in a section name.
  function sectionFor(words) {
    const sections = Store.sections();
    for (const w of words) {
      const hit = sections.find((s) => s.name.toLowerCase().includes(w.toLowerCase()));
      if (hit) return hit.id;
    }
    return (sections.find((s) => /other|general|misc/i.test(s.name)) || sections[0]).id;
  }

  const templates = () => TaskTemplates.flatMap((c) => c.tasks.map(([text, duration = 0, importance = 'none', subtasks = [], notes = '']) => ({
    key: `template|${c.id}|${text}`, category: c.id, text, duration, importance, subtasks, notes, time: '', date: null, sectionId: sectionFor(c.sections),
  })));

  // Keep only known fields, as plain text of a sensible length.
  function cleanHelper({ files = [], folder = '', problems = [] }) {
    const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const seen = new Set();
    const items = [];
    for (const { name, data } of files) {
      const raw = Array.isArray(data) ? data : data && Array.isArray(data.suggestions) ? data.suggestions : [];
      const source = str(data && data.source, 60) || name.replace(/\.json$/i, '');
      for (const s of raw) {
        const text = str(s && s.text, 300);
        if (!text || items.length >= MAX_HELPER) continue;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(s.date) && Dates.iso(Recurrence.parse(s.date)) === s.date ? s.date : null;
        const key = `helper|${name}|${str(String(s.id ?? ''), 200) || `${text}|${date || ''}`}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          key, category: HELPER, source, text, date,
          reason: str(s.reason, 300),
          notes: str(s.notes, 2000),
          duration: Durations.clean(s.duration),
          importance: Store.IMPORTANCE.includes(s.importance) ? s.importance : 'none',
          time: /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time) ? s.time : '',
          subtasks: (Array.isArray(s.subtasks) ? s.subtasks : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 20),
          sectionName: str(s.section, 40) || str(s.category, 40),
        });
      }
    }
    return { folder, problems, items };
  }
  // The user can hide the "From your helper" tab (and its badge); Settings > AI helpers brings it back.
  // While a helper has permission to work (the email helper is switched on, or a check is running) the tab
  // always shows, so there's never any doubt that it's active.
  const helperActive = () => { const st = EmailHelper.status; return !!(st && (st.enabled || st.running)); };
  const helperOn = () => Store.settings().suggestions.helperTab || helperActive();
  function hideHelper() {
    if (helperActive()) return;
    category = TaskTemplates[0].id;
    Store.updateSuggestionSettings({ helperTab: false }); // re-renders through onSettingsChange
  }

  // Still to be decided on (or just added, so it can be undone).
  const pending = () => (helperOn() ? helper.items.filter((s) => !Store.suggestionHandled(s.key)) : []);
  const helperShown = () => (helperOn() ? helper.items : [])
    .filter((s) => added.has(s.key) || !Store.suggestionHandled(s.key))
    .map((s) => ({ ...s, sectionId: sectionFor([s.sectionName].filter(Boolean)) }));

  // ---- Adding ----

  // A helper's own date counts, unless it has passed.
  const dateFor = (s) => (s.date && s.date >= Dates.iso(new Date()) ? s.date : Dates.iso(day));

  const fieldsOf = (s) => ({
    notes: s.notes, duration: s.duration, importance: s.importance, time: s.time, subtasks: s.subtasks.map((text) => ({ text })),
  });

  function add(s) {
    const iso = dateFor(s);
    const t = Store.addTask(iso, s.sectionId, s.text, fieldsOf(s));
    if (!t) return;
    added.set(s.key, { taskId: t.id, iso });
    if (s.category === HELPER) Store.setSuggestionHandled(s.key, true);
    render();
  }
  function undo(s) {
    Store.deleteTask(added.get(s.key).taskId);
    added.delete(s.key);
    if (s.category === HELPER) Store.setSuggestionHandled(s.key, false);
    render();
  }
  function edit(s) {
    close();
    TaskDialog.open({
      date: Recurrence.parse(dateFor(s)),
      sectionId: s.sectionId,
      draft: { text: s.text, ...fieldsOf(s) },
      onSaved: () => { if (s.category === HELPER) { Store.setSuggestionHandled(s.key, true); renderBadge(); } },
    });
  }
  function dismiss(s) {
    Store.setSuggestionHandled(s.key, true);
    render();
  }

  // ---- Window ----

  function card(s) {
    const sec = Store.section(s.sectionId);
    const el = make('article', 'suggest-card');
    el.style.setProperty('--sec-color', Store.sectionColor(sec));
    const main = make('div', 'suggest-main');
    main.append(make('div', 'suggest-text', s.text));

    const meta = make('div', 'suggest-meta');
    meta.append(make('span', 'suggest-sec', sec.name));
    if (s.category === HELPER && s.date) meta.append(make('span', null, longFmt.format(Recurrence.parse(dateFor(s)))));
    if (s.time) meta.append(make('span', null, timeFmt.format(Reminders.dueAt(Dates.iso(day), s.time))));
    if (s.duration) meta.append(make('span', null, Durations.label(s.duration)));
    if (s.importance !== 'none') {
      const imp = make('span', 'suggest-imp', DayTheme.level(s.importance).label);
      imp.style.setProperty('--imp-color', DayTheme.level(s.importance).color);
      meta.append(imp);
    }
    if (s.subtasks.length) {
      const n = make('span', null, `${s.subtasks.length} sub-task${s.subtasks.length === 1 ? '' : 's'}`);
      n.title = s.subtasks.map((x) => `• ${x}`).join('\n');
      meta.append(n);
    }
    main.append(meta);
    if (s.reason || s.source) main.append(make('div', 'suggest-reason', [s.source, s.reason].filter(Boolean).join(': ')));
    else if (s.notes) main.append(make('div', 'suggest-reason', s.notes));

    const actions = make('div', 'suggest-actions');
    const done = added.get(s.key);
    if (done && Store.task(done.taskId)) {
      el.classList.add('added');
      actions.append(make('span', 'suggest-added', `Added to ${longFmt.format(Recurrence.parse(done.iso))}`), button('g-btn small', 'Undo', () => undo(s)));
    } else {
      actions.append(button('g-btn small primary', 'Add', () => add(s), `Add to ${longFmt.format(Recurrence.parse(dateFor(s)))}`));
      actions.append(button('g-btn small', 'Edit first', () => edit(s), 'Open it in the task window before adding'));
      if (s.category === HELPER) actions.append(button('g-btn small', 'Dismiss', () => dismiss(s), 'Remove it and don\'t suggest it again'));
    }
    el.append(main, actions);
    return el;
  }

  function renderCategories() {
    const n = pending().length;
    const tabs = [...(helperOn() ? [{ id: HELPER, label: n ? `From your helper (${n})` : 'From your helper' }] : []), ...TaskTemplates];
    $('suggest-categories').replaceChildren(...tabs.map((c) => {
      const on = !search.value.trim() && c.id === category;
      const b = button(`pill${on ? ' selected' : ''}`, c.label, () => { category = c.id; search.value = ''; list.scrollTop = 0; render(); });
      b.setAttribute('aria-pressed', String(on));
      return b;
    }));
  }

  function helperIntro() {
    const box = make('div', 'suggest-intro');
    box.append(make('p', 'g-text', helper.items.length
      ? 'You\'ve been through all of your helper\'s suggestions.'
      : 'No suggestions yet. Claude can look for plans in your email, or another assistant or script can leave suggestions in the suggestions folder. You decide which ones to add.'));
    if (api) box.append(button('g-btn', 'Open suggestions folder', () => api.openFolder()));
    return box;
  }

  function render() {
    renderBadge();
    if (!isOpen()) return;
    if (category === HELPER && !helperOn()) category = TaskTemplates[0].id;
    renderCategories();
    const today = new Date();
    $('suggest-today').classList.toggle('selected', Dates.sameDay(day, today));
    $('suggest-tomorrow').classList.toggle('selected', Dates.sameDay(day, Dates.addDays(today, 1)));
    dateInput.value = Dates.iso(day);

    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = [...helperShown(), ...templates()];
    const shown = words.length
      ? all.filter((s) => { const hay = [s.text, s.notes, s.reason, ...s.subtasks].join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); })
      : all.filter((s) => s.category === category);
    const rows = shown.map(card);
    if (!words.length && category === HELPER) {
      if (api) rows.unshift(EmailHelper.bar());
      if (!shown.length) rows.push(helperIntro());
      if (helper.problems.length) rows.push(make('p', 'g-error', `Couldn't read: ${helper.problems.join(', ')}. See the README in the suggestions folder for the format.`));
    } else if (!rows.length) {
      rows.push(make('p', 'g-text', 'Nothing found. Try another word, or use Create Task.'));
    }
    list.replaceChildren(...rows);
    $('suggest-hide-helper').classList.toggle('hidden', words.length > 0 || category !== HELPER || helperActive());
  }

  function renderBadge() {
    const n = pending().length;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('hidden', !n);
    $('open-suggest').title = n ? `Suggested Tasks: ${n} new from your helper` : 'Ideas for tasks to add';
  }

  function open() {
    const today = Dates.startOfDay(new Date());
    day = DayView.getFocus() < today ? today : DayView.getFocus(); // not into the past
    added = new Map();
    search.value = '';
    if (pending().length) category = HELPER;
    else if (category === HELPER) category = TaskTemplates[0].id;
    modal.classList.remove('hidden');
    render();
    list.scrollTop = 0;
    requestAnimationFrame(() => search.focus());
  }
  function close() { modal.classList.add('hidden'); }

  async function init() {
    $('open-suggest').addEventListener('click', open);
    $('suggest-close').addEventListener('click', close);
    $('suggest-done').addEventListener('click', close);
    $('suggest-hide-helper').addEventListener('click', hideHelper);
    const showToggle = $('suggest-helper-tab');
    const syncToggle = () => {
      const active = helperActive();
      showToggle.checked = helperOn();
      showToggle.disabled = active;
      $('suggest-helper-locked').classList.toggle('hidden', !active);
    };
    showToggle.addEventListener('change', () => Store.updateSuggestionSettings({ helperTab: showToggle.checked }));
    Store.onSettingsChange(() => { syncToggle(); render(); });
    syncToggle();
    modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
    search.addEventListener('input', () => { list.scrollTop = 0; render(); });
    $('suggest-today').addEventListener('click', () => { day = Dates.startOfDay(new Date()); render(); });
    $('suggest-tomorrow').addEventListener('click', () => { day = Dates.addDays(Dates.startOfDay(new Date()), 1); render(); });
    dateInput.addEventListener('change', () => { if (dateInput.value) day = Recurrence.parse(dateInput.value); render(); });

    // Status comes every minute: redraw only the helper tab, or everything when the helper turns on or off.
    let wasActive = helperActive();
    EmailHelper.onChange(() => {
      const active = helperActive();
      syncToggle();
      if (active !== wasActive || (isOpen() && category === HELPER)) render(); else renderBadge();
      wasActive = active;
    });

    if (!api) return;
    const take = (payload) => { helper = cleanHelper(payload || {}); render(); };
    api.onChanged(take);
    try { take(await api.list()); } catch (err) { console.error('Suggestions unavailable:', err); }
  }

  return { init, open, close, isOpen, sectionFor, cleanHelper };
})();
