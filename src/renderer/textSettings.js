// Settings page "Text": the font and the overall text size.
//
// Sizes in styles.css are multiplied by --text-scale, so new text should use
// font-size: calc(<size> * var(--text-scale)), unless it is sized in em inside
// something that is already scaled.

const TextSettings = (() => {
  // All of these come with Windows.
  const FONTS = [
    { id: 'segoe', label: 'Segoe UI', note: 'Standard', css: '"Segoe UI", system-ui, sans-serif' },
    { id: 'verdana', label: 'Verdana', note: 'Wide and clear', css: 'Verdana, sans-serif' },
    { id: 'tahoma', label: 'Tahoma', note: 'Clear, more compact', css: 'Tahoma, sans-serif' },
    { id: 'arial', label: 'Arial', note: 'Plain', css: 'Arial, sans-serif' },
    { id: 'trebuchet', label: 'Trebuchet MS', note: 'Rounded', css: '"Trebuchet MS", sans-serif' },
    { id: 'comic', label: 'Comic Sans MS', note: 'Distinct letter shapes', css: '"Comic Sans MS", sans-serif' },
    { id: 'georgia', label: 'Georgia', note: 'Book style', css: 'Georgia, serif' },
    { id: 'consolas', label: 'Consolas', note: 'Evenly spaced', css: 'Consolas, monospace' },
  ];
  const SIZES = [
    { size: 90, label: 'Small' },
    { size: 100, label: 'Normal' },
    { size: 115, label: 'Large' },
    { size: 130, label: 'Larger' },
    { size: 150, label: 'Largest' },
  ];

  const fontBox = document.getElementById('font-choices');
  const sizeBox = document.getElementById('text-sizes');
  let applied = '';

  function apply() {
    const { font, size } = Store.settings().text;
    const stamp = `${font}|${size}`;
    if (stamp === applied) return;
    applied = stamp;
    const root = document.documentElement.style;
    root.setProperty('--font', (FONTS.find((f) => f.id === font) || FONTS[0]).css);
    root.setProperty('--text-scale', String(size / 100));
    DayView.render({ animate: false }); // the header may have changed height
  }

  function choice(main, note, selected, onPick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `text-choice${selected ? ' selected' : ''}`;
    b.setAttribute('aria-pressed', String(selected));
    const m = document.createElement('span');
    m.textContent = main;
    const n = document.createElement('small');
    n.textContent = note;
    b.append(m, n);
    b.addEventListener('click', onPick);
    return b;
  }

  function render() {
    const { font, size } = Store.settings().text;
    fontBox.replaceChildren(...FONTS.map((f) => {
      const b = choice(f.label, f.note, f.id === font, () => { Store.updateTextSettings({ font: f.id }); render(); });
      b.style.fontFamily = f.css;
      return b;
    }));
    sizeBox.replaceChildren(...SIZES.map((s) =>
      choice(s.label, `${s.size}%`, s.size === size, () => { Store.updateTextSettings({ size: s.size }); render(); })));
  }

  function init() {
    SettingsDialog.addPage({ id: 'text', label: 'Text', panel: document.getElementById('settings-text'), onShow: render });
    Store.onSettingsChange(apply);
    apply();
  }

  return { init, FONTS, SIZES };
})();
