// Pop-out colour chooser for sections.
//   ColorPicker.open(anchorEl, { current, autoColor, onPick(colorOrNull), onNextShade?, autoLabel?, presets? })
// current: '#rrggbb' or null (= automatic green-blue shade).

const ColorPicker = (() => {
  const PRESETS = [
    ['#f6b343', 'Gold'], ['#ff9f43', 'Orange'], ['#ff7a6b', 'Coral'], ['#ff5d5d', 'Red'],
    ['#ff7eb6', 'Pink'], ['#d78cff', 'Orchid'], ['#a98cff', 'Purple'], ['#8c9cff', 'Indigo'],
    ['#5b9dff', 'Blue'], ['#6cc9ff', 'Sky'], ['#4fd1c5', 'Teal'], ['#4cc38a', 'Green'],
    ['#a3d96a', 'Lime'], ['#e8e36a', 'Lemon'], ['#c8a27a', 'Sand'], ['#a9b4c9', 'Slate'],
  ];

  let pop = null;
  let cleanup = null;

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function close() {
    if (cleanup) cleanup();
    if (pop) pop.remove();
    pop = null;
    cleanup = null;
  }

  function open(anchor, { current = null, autoColor, onPick, onNextShade, autoLabel: autoText = 'Automatic (green–blue)', presets = PRESETS }) {
    close();
    pop = make('div', 'color-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Choose a colour');

    const pick = (c) => { onPick(c); close(); };

    // Automatic (green-blue)
    const autoRow = make('div', 'color-auto');
    const autoBtn = make('button', `color-swatch auto${current ? '' : ' selected'}`);
    autoBtn.type = 'button';
    autoBtn.style.setProperty('--sw', autoColor);
    autoBtn.title = autoText;
    autoBtn.addEventListener('click', () => pick(null));
    const autoLabel = make('span', 'color-auto-label', autoText);
    autoRow.append(autoBtn, autoLabel);
    if (onNextShade) {
      const next = make('button', 'g-btn small', 'Next shade');
      next.type = 'button';
      next.title = 'Use the next automatic shade';
      next.addEventListener('click', () => { onNextShade(); close(); });
      autoRow.append(next);
    }
    pop.append(autoRow);

    // Palette
    const grid = make('div', 'color-grid');
    for (const [hex, name] of presets) {
      const b = make('button', `color-swatch${current === hex ? ' selected' : ''}`);
      b.type = 'button';
      b.style.setProperty('--sw', hex);
      b.title = name;
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => pick(hex));
      grid.append(b);
    }
    pop.append(grid);

    // Any colour (Windows colour dialog)
    const customRow = make('label', 'color-custom');
    const input = make('input');
    input.type = 'color';
    input.value = current || '#f6b343';
    input.addEventListener('change', () => pick(input.value));
    customRow.append(input, make('span', null, 'Custom colour…'));
    pop.append(customRow);

    document.body.append(pop);
    position(anchor);

    // Close on outside click or Escape (before any window underneath sees the Escape).
    const onDown = (e) => { if (pop && !pop.contains(e.target) && e.target !== anchor) close(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } };
    setTimeout(() => document.addEventListener('mousedown', onDown, true), 0);
    window.addEventListener('keydown', onKey, true);
    cleanup = () => { document.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey, true); };
    requestAnimationFrame(() => autoBtn.focus());
  }

  function position(anchor) {
    const a = anchor.getBoundingClientRect();
    const box = pop.getBoundingClientRect();
    const m = 8;
    let left = a.left;
    let top = a.bottom + 6;
    if (top + box.height > window.innerHeight - m) top = a.top - box.height - 6;
    left = Math.max(m, Math.min(left, window.innerWidth - box.width - m));
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(m, top)}px`;
  }

  return { open, close, isOpen: () => !!pop, PRESETS };
})();
