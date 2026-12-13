// Settings page "Categories" (called sections in the code and data): rename, add, reorder, recolour and delete them.

const SectionsSettings = (() => {
  const PAGE = 'sections';
  const list = document.getElementById('sections-list');
  const form = document.getElementById('section-add-form');
  const addInput = document.getElementById('section-add-input');
  let skipRedraw = false; // a rename already shows in its own box; don't rebuild under the cursor
  let newColor = null;    // colour chosen for the next new section

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function render() {
    const secs = Store.sections();
    list.replaceChildren();

    secs.forEach((sec, i) => {
      const row = make('li', 'section-row');
      row.style.setProperty('--sec-color', Store.sectionColor(sec));

      const swatch = make('button', `section-swatch${sec.color ? '' : ' is-auto'}`);
      swatch.title = sec.color ? 'Change colour' : 'Change colour (now: automatic green–blue)';
      swatch.setAttribute('aria-label', `Change ${sec.name} colour`);
      swatch.addEventListener('click', () => ColorPicker.open(swatch, {
        current: sec.color,
        autoColor: Store.autoColor(sec),
        onPick: (c) => Store.setSectionColor(sec.id, c),
        onNextShade: () => Store.cycleSectionShade(sec.id),
      }));

      const name = make('input', 'section-name');
      name.value = sec.name;
      name.maxLength = 40;
      name.setAttribute('aria-label', 'Category name');
      const commit = () => {
        const v = name.value.trim();
        if (!v) { name.value = sec.name; return; }
        skipRedraw = true;
        Store.renameSection(sec.id, v);
        skipRedraw = false;
      };
      name.addEventListener('change', commit);
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });

      const n = Store.taskCountInSection(sec.id);
      const count = make('span', 'section-count', n === 1 ? '1 to-do' : `${n} to-dos`);

      const up = make('button', 'section-btn', '↑');
      up.title = 'Move up';
      up.disabled = i === 0;
      up.addEventListener('click', () => Store.moveSection(sec.id, -1));

      const down = make('button', 'section-btn', '↓');
      down.title = 'Move down';
      down.disabled = i === secs.length - 1;
      down.addEventListener('click', () => Store.moveSection(sec.id, 1));

      const del = make('button', 'section-btn section-del', 'Delete');
      del.disabled = secs.length <= 1;
      del.title = secs.length <= 1 ? 'You need at least one category' : 'Delete category';
      del.addEventListener('click', () => {
        const msg = n
          ? `Delete the "${sec.name}" category and its ${n === 1 ? 'to-do' : `${n} to-dos`}? This can't be undone.`
          : `Delete the "${sec.name}" category?`;
        if (window.confirm(msg)) Store.deleteSection(sec.id);
      });

      row.append(swatch, name, count, up, down, del);
      list.append(row);
    });
  }

  function init() {
    SettingsDialog.addPage({ id: PAGE, label: 'Categories', panel: document.getElementById('settings-sections'), onShow: render });

    // Colour for the next new section (null = automatic green-blue shade).
    const newSwatch = document.getElementById('section-add-color');
    const showNewColor = () => {
      newSwatch.style.setProperty('--sec-color', newColor || 'hsl(170 65% 72%)');
      newSwatch.classList.toggle('is-auto', !newColor);
      newSwatch.title = newColor ? 'Colour for the new category' : 'Colour for the new category (automatic green–blue)';
    };
    newSwatch.addEventListener('click', () => ColorPicker.open(newSwatch, {
      current: newColor,
      autoColor: 'hsl(170 65% 72%)',
      onPick: (c) => { newColor = c; showNewColor(); },
    }));
    showNewColor();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (Store.addSection(addInput.value, newColor)) { addInput.value = ''; newColor = null; showNewColor(); }
      addInput.focus();
    });

    Store.onChange(() => { if (SettingsDialog.isShowing(PAGE) && !skipRedraw) render(); });
  }

  return { init };
})();
