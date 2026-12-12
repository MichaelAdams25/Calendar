// Plain banner: a solid colour or a gentle gradient behind the top bar
// (Settings > Background and Images > Top banner > Plain).
// Store.settings().banner.plain = { color: '#rrggbb' | null, color2, style, opacity }
//   color null  = the standard dark bar
//   color2 null = worked out: a darker shade of the first colour

const BannerColors = (() => {
  const STYLES = [
    { id: 'solid', label: 'Solid' },
    { id: 'across', label: 'Left to right' },
    { id: 'down', label: 'Top to bottom' },
    { id: 'diagonal', label: 'Diagonal' },
    { id: 'glow', label: 'Glow' },
  ];
  // One click sets colours and style.
  const READY_MADE = [
    { name: 'Standard', color: null, color2: null, style: 'solid' },
    { name: 'Midnight', color: '#1b2a4a', color2: '#4a3a78', style: 'across' },
    { name: 'Ocean', color: '#0f4c5c', color2: '#2a8fa3', style: 'across' },
    { name: 'Forest', color: '#1f4d3a', color2: '#4f8f68', style: 'across' },
    { name: 'Plum', color: '#3d2352', color2: '#8a56a6', style: 'diagonal' },
    { name: 'Sunset', color: '#6b3358', color2: '#d9794b', style: 'across' },
    { name: 'Ember', color: '#5a2323', color2: '#a84b2f', style: 'glow' },
    { name: 'Slate', color: '#39414f', color2: null, style: 'down' },
    { name: 'Sky', color: '#a9d2ee', color2: '#dcedf8', style: 'across' },
    { name: 'Sand', color: '#e0cfae', color2: '#f3e9d4', style: 'across' },
  ];
  const PRESETS = [
    ['#1b2a4a', 'Navy'], ['#24508c', 'Blue'], ['#0f4c5c', 'Deep teal'], ['#1f4d3a', 'Forest'],
    ['#4b5d23', 'Olive'], ['#6b4a1f', 'Brown'], ['#7a3b1f', 'Rust'], ['#6b1f2a', 'Wine'],
    ['#6b3358', 'Mulberry'], ['#3d2352', 'Plum'], ['#39414f', 'Slate'], ['#111318', 'Black'],
    ['#a9d2ee', 'Sky'], ['#b9dcc3', 'Mint'], ['#e0cfae', 'Sand'], ['#e7c2cf', 'Blush'],
  ];
  const PANEL = '#26282f'; // --panel, the standard bar

  const $ = (id) => document.getElementById(id);
  const header = document.querySelector('.clock-bar');
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, share) => `#${rgb(a).map((v, i) => Math.round(v * share + rgb(b)[i] * (1 - share)).toString(16).padStart(2, '0')).join('')}`;
  const luminance = (hex) => {
    const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const second = (p) => p.color2 || mix(p.color, '#000000', 0.62);
  // The two colours as shown, faded towards the standard bar by the opacity.
  const shown = (p) => [p.color, second(p)].map((c) => mix(c, PANEL, p.opacity / 100));

  function css(p) {
    if (!p.color) return '';
    const [a, b] = shown(p);
    switch (p.style) {
      case 'across': return `linear-gradient(90deg, ${a}, ${b})`;
      case 'down': return `linear-gradient(180deg, ${a}, ${b})`;
      case 'diagonal': return `linear-gradient(120deg, ${a}, ${b})`;
      case 'glow': return `radial-gradient(ellipse 75% 160% at 50% 0%, ${b}, ${a})`;
      default: return a;
    }
  }

  // Dark clock text on light colours. The clock is on the left, where the first colour is.
  const needsDarkText = (p) => !!p.color && luminance(shown(p)[0]) > 0.3;

  function apply() {
    const { mode, plain } = Store.settings().banner;
    const on = mode === 'off' && !!plain.color;
    header.style.background = on ? css(plain) : '';
    header.classList.toggle('has-color', on);
    header.classList.toggle('light-banner', on && needsDarkText(plain));
  }

  // ---- Settings ----

  function render() {
    const { mode, plain } = Store.settings().banner;
    $('banner-plain').classList.toggle('hidden', mode !== 'off');
    if (mode !== 'off') return;

    const same = (r) => r.color === plain.color && (!r.color || (r.color2 === plain.color2 && r.style === plain.style));
    $('banner-ready').replaceChildren(...READY_MADE.map((r) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `banner-choice${same(r) ? ' selected' : ''}`;
      b.setAttribute('aria-pressed', String(same(r)));
      const preview = document.createElement('span');
      preview.style.background = css({ ...r, opacity: 100 }) || PANEL;
      b.append(preview, r.name);
      b.addEventListener('click', () => save({ color: r.color, color2: r.color2, style: r.style }));
      return b;
    }));

    const swatch = (el, color, auto) => {
      el.style.setProperty('--sec-color', color);
      el.classList.toggle('is-auto', auto);
    };
    swatch($('banner-color'), plain.color || PANEL, !plain.color);
    swatch($('banner-color2'), plain.color ? second(plain) : PANEL, !plain.color2);
    $('banner-color2').disabled = !plain.color || plain.style === 'solid';
    const style = $('banner-style');
    style.value = plain.style;
    style.disabled = !plain.color;
  }

  function save(patch) { Store.updateBannerPlain(patch); render(); }

  function init() {
    $('banner-style').replaceChildren(...STYLES.map((s) => {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.label;
      return o;
    }));
    $('banner-style').addEventListener('change', (e) => save({ style: e.target.value }));
    $('banner-color').addEventListener('click', (e) => ColorPicker.open(e.currentTarget, {
      current: Store.settings().banner.plain.color, autoColor: PANEL, autoLabel: 'Standard dark bar', presets: PRESETS,
      onPick: (c) => save({ color: c }),
    }));
    $('banner-color2').addEventListener('click', (e) => {
      const { plain } = Store.settings().banner;
      ColorPicker.open(e.currentTarget, {
        current: plain.color2, autoColor: second({ ...plain, color2: null }), autoLabel: 'Automatic (a darker shade)', presets: PRESETS,
        onPick: (c) => save({ color2: c }),
      });
    });
    Store.onSettingsChange(apply);
    apply();
  }

  return { init, render, css, needsDarkText, STYLES, READY_MADE };
})();
