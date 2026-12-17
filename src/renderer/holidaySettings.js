// Settings > Holidays: which holidays show, by group (National, Religious & cultural,
// Fun & unofficial), by category (United States, Jewish, Food days, ...) or one by one,
// plus people's own categories with their own holidays.
//
// Store.settings().holidays = { enabled, chosen: { id: bool } (changes from the defaults only),
// custom: [{ id, group, name, holidays: [{ id, name, rule }] }] }. The dates come from
// holidays.js; this file keeps Holidays configured (which redraws the views through
// Holidays.onChange) and draws the settings page.

const HolidaySettings = (() => {
  const $ = (id) => document.getElementById(id);
  const PAGE = 'holidays';
  const settings = () => Store.settings().holidays;
  const isSouth = () => { const p = Store.settings().sky.place; return !!(p && p.lat < 0); };

  const MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(2026, i, 1)));
  const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(new Date(2026, 1, i + 1))); // Feb 1 2026 is a Sunday
  const NTH = [[1, 'first'], [2, 'second'], [3, 'third'], [4, 'fourth'], [-1, 'last']];
  const whenFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const whenYearFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

  // ---- Keeping Holidays in step with the settings ----
  let stamp = '';
  function apply(force) {
    const next = JSON.stringify([settings(), isSouth()]);
    if (!force && next === stamp) return false;
    stamp = next;
    Holidays.configure({ ...settings(), south: isSouth() });
    return true;
  }

  // ---- Changing settings ----
  const newId = () => `c.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const save = (patch) => Store.updateHolidaySettings(patch);

  // Switch many holidays at once; only differences from the defaults are kept.
  function setMany(ids, on) {
    const chosen = { ...settings().chosen };
    for (const id of ids) {
      if (on === Holidays.defaultOn(id)) delete chosen[id];
      else chosen[id] = on;
    }
    save({ chosen });
  }

  function changeCustom(fn) {
    const custom = JSON.parse(JSON.stringify(settings().custom));
    fn(custom);
    save({ custom });
  }
  function dropChosen(ids) {
    const chosen = { ...settings().chosen };
    for (const id of ids) delete chosen[id];
    return chosen;
  }

  // ---- Drawing ----
  const open = new Set(['national']); // groups and categories shown open
  let query = '';
  let editing = null; // id of an own category being renamed
  let adding = null;  // group id with the "add a category" box open
  let creating = false; // the "Create Holiday" form is open

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (cls, text, title, onClick) => {
    const b = make('button', cls, text);
    b.type = 'button';
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(e); });
    return b;
  };
  const select = (cls, options, value, label) => {
    const s = make('select', `text-input select-input ${cls}`);
    s.setAttribute('aria-label', label);
    for (const [v, text] of options) { const o = make('option', '', text); o.value = String(v); s.append(o); }
    s.value = String(value);
    return s;
  };

  function when(id) {
    const d = Holidays.nextDate(id);
    if (!d) return '';
    return (d.getFullYear() === new Date().getFullYear() ? whenFmt : whenYearFmt).format(d);
  }

  // A checkbox for a group or category: ticked when all are on, a dash when some are.
  function groupBox(ids, label) {
    const on = ids.filter(Holidays.isOn).length;
    const cb = make('input');
    cb.type = 'checkbox';
    cb.checked = ids.length > 0 && on === ids.length;
    cb.indeterminate = on > 0 && on < ids.length;
    cb.disabled = !ids.length;
    cb.setAttribute('aria-label', label);
    cb.addEventListener('click', (e) => e.stopPropagation());
    cb.addEventListener('change', () => setMany(ids, on < ids.length));
    return { cb, count: make('span', 'hol-count', `${on} of ${ids.length} on`) };
  }

  const matches = (h, c) => !query || h.name.toLowerCase().includes(query) || c.name.toLowerCase().includes(query);

  function holidayItem(h, c) {
    const li = make('li', 'hol-item');
    const label = make('label', 'hol-check');
    const cb = make('input');
    cb.type = 'checkbox';
    cb.checked = Holidays.isOn(h.id);
    cb.dataset.fkey = `h:${h.id}`;
    cb.addEventListener('change', () => setMany([h.id], cb.checked));
    label.append(cb, make('span', 'hol-name', h.name));
    li.append(label);
    const bits = [when(h.id), h.approx ? 'approximate' : '', h.note && !c.note ? h.note : ''].filter(Boolean).join(' · ');
    if (bits) li.append(make('span', 'hol-when', bits));
    if (c.loose) {
      li.append(button('hol-icon', '×', `Remove ${h.name}`, () => save({ loose: settings().loose.filter((x) => x.id !== h.id), chosen: dropChosen([h.id]) })));
    } else if (c.custom) {
      li.append(button('hol-icon', '×', `Remove ${h.name}`, () => changeCustom((all) => {
        const cat = all.find((x) => x.id === c.id);
        if (cat) cat.holidays = cat.holidays.filter((x) => x.id !== h.id);
        save({ chosen: dropChosen([h.id]) });
      })));
    }
    return li;
  }

  // The form for a new own holiday. key: where it goes (a category id, or 'mine');
  // onAdd({ id, name, rule }) saves it; onCancel (optional) adds a Cancel button.
  function addHolidayForm(key, onAdd, onCancel) {
    const form = make('form', 'hol-add');
    const name = make('input', 'text-input hol-add-name');
    name.placeholder = 'Holiday name';
    name.maxLength = 80;
    name.setAttribute('aria-label', 'Holiday name');
    const now = new Date();
    const type = select('hol-add-type', [['yearly', 'Every year on'], ['nth', 'Every year on the'], ['once', 'Only on']], 'yearly', 'How often');
    const month = select('', MONTHS.map((m, i) => [i + 1, m]), now.getMonth() + 1, 'Month');
    const day = make('input', 'text-input num-input hol-add-day');
    Object.assign(day, { type: 'number', min: 1, max: 31, value: now.getDate() });
    day.setAttribute('aria-label', 'Day of the month');
    const nth = select('', NTH, 1, 'Which week');
    const weekday = select('', WEEKDAYS.map((w, i) => [i, w]), 1, 'Weekday');
    const of = make('span', 'hol-of', 'of');
    const month2 = select('', MONTHS.map((m, i) => [i + 1, m]), now.getMonth() + 1, 'Month');
    const date = make('input', 'text-input');
    date.type = 'date';
    date.value = Dates.iso(now);
    date.setAttribute('aria-label', 'Date');
    const add = make('button', 'g-btn small', 'Add');
    add.type = 'submit';
    const error = make('p', 'g-error hidden');
    error.setAttribute('role', 'alert');

    const show = () => {
      const t = type.value;
      for (const el of [month, day]) el.hidden = t !== 'yearly';
      for (const el of [nth, weekday, of, month2]) el.hidden = t !== 'nth';
      date.hidden = t !== 'once';
    };
    type.addEventListener('change', show);
    show();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = name.value.replace(/\s+/g, ' ').trim();
      let rule = null;
      if (type.value === 'yearly') {
        const m = Number(month.value), d = Number(day.value);
        const days = m === 2 ? 29 : new Date(2026, m, 0).getDate();
        if (Number.isInteger(d) && d >= 1 && d <= days) rule = { type: 'yearly', month: m, day: d };
      } else if (type.value === 'nth') {
        rule = { type: 'nth', month: Number(month2.value), weekday: Number(weekday.value), n: Number(nth.value) };
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(date.value)) {
        rule = { type: 'once', date: date.value };
      }
      if (!n || !rule) {
        error.textContent = !n ? 'Give the holiday a name.' : 'That date doesn\'t exist. Check the month and day.';
        error.classList.remove('hidden');
        return;
      }
      onAdd({ id: newId(), name: n, rule });
      requestAnimationFrame(() => $('settings-holidays').querySelector(`[data-add-for="${key}"] .hol-add-name`)?.focus());
    });

    form.dataset.addFor = key;
    form.addEventListener('keydown', (e) => { if (e.key === 'Escape' && onCancel) { e.preventDefault(); e.stopPropagation(); onCancel(); } });
    const row = make('div', 'inline-row');
    row.append(type, month, day, nth, weekday, of, month2, date, add);
    if (onCancel) row.append(button('g-btn small', 'Cancel', '', onCancel));
    form.append(name, row, error);
    return form;
  }

  function categoryHead(c, g) {
    const ids = c.holidays.map((h) => h.id);
    const summary = make('summary', 'hol-row');
    const { cb, count } = groupBox(ids, `All of ${c.name}`);
    cb.dataset.fkey = `c:${c.id}`;
    summary.append(cb);
    if (c.custom && editing === c.id) {
      const input = make('input', 'text-input hol-rename');
      input.value = c.name;
      input.maxLength = 60;
      input.setAttribute('aria-label', 'Category name');
      const done = (keep) => {
        editing = null;
        const name = input.value.replace(/\s+/g, ' ').trim();
        if (keep && name && name !== c.name) changeCustom((all) => { const cat = all.find((x) => x.id === c.id); if (cat) cat.name = name; });
        else render();
      };
      input.addEventListener('click', (e) => e.preventDefault());
      input.addEventListener('keydown', (e) => {
        if (e.key === ' ') e.stopPropagation(); // typing a space must not fold the category
        if (e.key === 'Enter') { e.preventDefault(); done(true); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      });
      input.addEventListener('blur', () => { if (editing === c.id) done(true); });
      summary.append(input);
      requestAnimationFrame(() => { input.focus(); input.select(); });
    } else {
      summary.append(make('span', 'hol-name', c.name));
    }
    summary.append(count);
    if (c.custom && editing !== c.id) {
      summary.append(
        button('hol-icon', '✎', `Rename ${c.name}`, () => { editing = c.id; render(); }),
        button('hol-icon', '×', `Delete ${c.name}`, () => {
          if (!confirm(`Delete the category "${c.name}" and its ${c.holidays.length} holiday${c.holidays.length === 1 ? '' : 's'}?`)) return;
          changeCustom((all) => { const i = all.findIndex((x) => x.id === c.id); if (i >= 0) all.splice(i, 1); });
          save({ chosen: dropChosen(ids) });
        }),
      );
    }
    return summary;
  }

  function category(c, g) {
    const shown = c.holidays.filter((h) => matches(h, c));
    if (query && !shown.length) return null;
    const det = make('details', 'hol-cat');
    det.open = !!query || open.has(c.id);
    det.addEventListener('toggle', () => { if (!query) { if (det.open) open.add(c.id); else open.delete(c.id); } });
    det.append(categoryHead(c, g));
    const body = make('div', 'hol-cat-body');
    if (c.note) body.append(make('p', 'g-hint', c.note));
    const pub = shown.filter((h) => h.type === 'federal');
    const rest = shown.filter((h) => h.type !== 'federal');
    const list = (items, heading) => {
      if (!items.length) return;
      if (heading) body.append(make('p', 'hol-sub', heading));
      const ul = make('ul', 'hol-list');
      ul.append(...items.map((h) => holidayItem(h, c)));
      body.append(ul);
    };
    if (pub.length && rest.length) {
      list(pub, c.publicLabel ? `${c.publicLabel}s` : 'Public holidays');
      list(rest, 'Other days');
    } else list(shown);
    if (c.custom) {
      if (!c.holidays.length) body.append(make('p', 'g-hint', 'No holidays here yet. Add one below.'));
      body.append(addHolidayForm(c.id, (h) => changeCustom((all) => { const cat = all.find((x) => x.id === c.id); if (cat) cat.holidays.push(h); })));
    }
    det.append(body);
    return det;
  }

  function addCategoryBox(g) {
    if (adding !== g.id) {
      return button('inline-link hol-add-cat', `+ Add a category to ${g.name}`, '', () => { adding = g.id; render(); });
    }
    const form = make('form', 'inline-row hol-add-cat-form');
    const input = make('input', 'text-input');
    input.placeholder = g.id === 'national' ? 'For example: Australia, or My state' : g.id === 'religious' ? 'For example: Buddhist, or My church' : 'For example: Family days';
    input.maxLength = 60;
    input.setAttribute('aria-label', `New category in ${g.name}`);
    const add = make('button', 'g-btn small primary', 'Add');
    add.type = 'submit';
    const cancel = button('g-btn small', 'Cancel', '', () => { adding = null; render(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); adding = null; render(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = input.value.replace(/\s+/g, ' ').trim();
      if (!name) { input.focus(); return; }
      const id = newId();
      adding = null;
      open.add(g.id);
      open.add(id);
      changeCustom((all) => all.push({ id, group: g.id, name, holidays: [] }));
      requestAnimationFrame(() => $('holidays-tree').querySelector(`[data-add-for="${id}"] .hol-add-name`)?.focus());
    });
    form.append(input, add, cancel);
    requestAnimationFrame(() => input.focus());
    return form;
  }

  // "+ Create Holiday": own holidays that aren't in any category, listed under "My holidays".
  function mineSection() {
    const mine = Holidays.groups().find((g) => g.id === 'mine').categories[0];
    const box = make('div', 'hol-mine');
    if (creating) {
      box.append(addHolidayForm('mine', (h) => { creating = false; save({ loose: [...settings().loose, h] }); }, () => { creating = false; render(); }));
      requestAnimationFrame(() => box.querySelector('.hol-add-name')?.focus());
    } else {
      box.append(button('g-btn small hol-create', '+ Create Holiday', '', () => { creating = true; render(); }));
    }
    const shown = mine.holidays.filter((h) => matches(h, mine));
    if (shown.length) {
      box.append(make('p', 'hol-sub', 'My holidays'));
      const ul = make('ul', 'hol-list');
      ul.append(...shown.map((h) => holidayItem(h, mine)));
      box.append(ul);
    }
    return box;
  }

  function render() {
    const tree = $('holidays-tree');
    if (!tree) return;
    const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fkey : null;
    const on = settings().enabled;
    $('holidays-enabled').checked = on;
    $('holidays-body').classList.toggle('is-off', !on);

    const parts = [];
    for (const g of Holidays.groups()) {
      if (g.id === 'mine') continue;
      const ids = g.categories.flatMap((c) => c.holidays.map((h) => h.id));
      const cats = g.categories.map((c) => category(c, g)).filter(Boolean);
      if (query && !cats.length) continue;
      const det = make('details', 'hol-group');
      det.open = !!query || open.has(g.id);
      det.addEventListener('toggle', () => { if (!query) { if (det.open) open.add(g.id); else open.delete(g.id); } });
      const summary = make('summary', 'hol-row hol-group-row');
      const { cb, count } = groupBox(ids, `All of ${g.name}`);
      cb.dataset.fkey = `g:${g.id}`;
      summary.append(cb, make('span', 'hol-name', g.name), count);
      det.append(summary);
      const body = make('div', 'hol-group-body');
      body.append(...cats);
      if (!query) body.append(addCategoryBox(g));
      det.append(body);
      parts.push(det);
    }
    const mine = mineSection();
    if (!parts.length && !mine.querySelector('.hol-item')) parts.push(make('p', 'g-hint', `No holidays match "${query}".`));
    parts.unshift(mine); // above the groups, so it's in view when the page opens
    tree.replaceChildren(...parts);
    for (const el of tree.querySelectorAll('input, select, button')) if (!on) el.disabled = true;
    if (focused) tree.querySelector(`[data-fkey="${CSS.escape(focused)}"]`)?.focus();
  }

  function init() {
    apply(true);
    Store.onSettingsChange(() => { const changed = apply(false); if (changed && SettingsDialog.isShowing(PAGE)) render(); });
  }

  // The Settings page (added after Sun and Moon).
  function initSettings() {
    $('holidays-enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
    $('holidays-search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); render(); });
    SettingsDialog.addPage({ id: PAGE, label: 'Holidays', panel: $('settings-holidays'), onShow: render });
  }

  return { init, initSettings };
})();
