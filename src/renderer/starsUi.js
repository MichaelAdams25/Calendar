// Constellations as a backdrop: the sky at 9 PM on each day (stars.js), drawn
// faintly across the top of the day cards and, as a choice for the top banner,
// behind the clock ("Night sky" under Settings > Background and Images).
//
// Store.settings().stars = { cards: bool } (off at first); the banner uses
// Store.settings().banner.mode === 'stars'. The place from Settings > Sun and Moon
// is used when there is one, otherwise a mid-northern latitude and this PC's time
// zone, which is close enough to show the right constellations for the time of year.

const StarsUi = (() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);

  function where() {
    const p = Store.settings().sky.place;
    if (p) return { lat: p.lat, lon: p.lon };
    return { lat: 40, lon: -new Date().getTimezoneOffset() / 4 };
  }

  // "Winter" etc. for the date, from the last solstice/equinox before it.
  const NORTH = { march: 'Spring', june: 'Summer', september: 'Fall', december: 'Winter' };
  const SOUTH = { march: 'Fall', june: 'Winter', september: 'Spring', december: 'Summer' };
  function seasonOf(date) {
    const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const all = [...Sky.seasons(date.getFullYear() - 1), ...Sky.seasons(date.getFullYear())].filter((s) => s.at < end);
    const last = all[all.length - 1];
    return (where().lat < 0 ? SOUTH : NORTH)[last.id];
  }

  const el = (name, attrs = {}, text) => {
    const e = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  };

  // The sky as an SVG. `w`/`h`: drawing units (about the size it shows at), `labels`: names on or off.
  function drawing(date, { w, h, azSpan, altMin, altMax, labels = true, caption = true }) {
    const { lat, lon } = where();
    const sky = Stars.evening(date, lat, lon, { azSpan, altMin, altMax });
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'xMidYMid slice', class: 'star-chart', 'aria-hidden': 'true' });
    const lines = el('g', { class: 'star-lines' });
    for (const [x1, y1, x2, y2] of sky.lines) lines.append(el('line', { x1: (x1 * w).toFixed(1), y1: (y1 * h).toFixed(1), x2: (x2 * w).toFixed(1), y2: (y2 * h).toFixed(1) }));
    const dots = el('g', { class: 'star-dots' });
    for (const s of sky.stars) {
      const r = Math.max(0.7, 2.6 - 0.5 * s.mag);
      dots.append(el('circle', { cx: (s.x * w).toFixed(1), cy: (s.y * h).toFixed(1), r: r.toFixed(2), class: s.mag < 1 ? 'bright' : '' }));
    }
    svg.append(lines, dots);
    if (labels) {
      const names = el('g', { class: 'star-names' });
      for (const l of sky.labels) {
        const x = Math.min(w * 0.92, Math.max(w * 0.08, l.x * w));
        const y = Math.max(9, l.y * h - 6);
        names.append(el('text', { x: x.toFixed(1), y: y.toFixed(1), 'text-anchor': 'middle' }, l.name));
      }
      svg.append(names);
    }
    if (caption) {
      svg.append(el('text', { x: Math.round(w * 0.96), y: h - 7, 'text-anchor': 'end', class: 'star-caption' }, `${seasonOf(date)} sky, 9 PM, looking ${sky.facing}`));
    }
    return svg;
  }

  // ---- Day cards ----

  const cardsOn = () => Store.settings().stars.cards;

  // Fill a card's backdrop. Front card: with names; the others: stars only.
  function fillCard(box, date, focused) {
    const key = cardsOn() ? `${Dates.iso(date)}|${focused}|${JSON.stringify(where())}` : '';
    if (box._starsKey === key) return;
    box._starsKey = key;
    box.replaceChildren(...(key ? [drawing(date, { w: 320, h: 190, azSpan: 160, altMin: 8, altMax: 85, labels: focused, caption: false })] : []));
  }

  // "✦ Fall sky" for the front card's sun and moon line, naming what's up in the tooltip.
  function note(date) {
    if (!cardsOn()) return null;
    const { lat, lon } = where();
    const names = Stars.evening(date, lat, lon, { azSpan: 160, altMin: 8, altMax: 85 }).labels.map((l) => l.name);
    const span = document.createElement('span');
    span.className = 'sky-stars';
    span.textContent = `✦ ${seasonOf(date)} sky`;
    span.title = `Evening sky at 9 PM, looking ${lat < 0 ? 'north' : 'south'}${names.length ? `: ${names.join(', ')}` : ''}`;
    return span;
  }

  // ---- Banner ----

  const banner = $('banner-stars');
  function showBanner(date) {
    const on = Store.settings().banner.mode === 'stars';
    banner.classList.toggle('off', !on);
    banner.style.setProperty('--stars-opacity', (Moonlight.opacity('banner') / 100).toFixed(2)); // the moon's when it has taken over
    const key = on ? `${Dates.iso(date)}|${JSON.stringify(where())}` : '';
    if (banner._starsKey !== key) {
      banner._starsKey = key;
      banner.replaceChildren(...(on ? [drawing(date, { w: 1600, h: 170, azSpan: 320, altMin: 8, altMax: 70 })] : []));
    }
    return on;
  }

  // ---- Settings (on the Sun and Moon page) ----

  const listeners = new Set();
  function init() {
    $('stars-cards').addEventListener('change', (e) => Store.updateStarsSettings({ cards: e.target.checked }));
    $('stars-banner-link').addEventListener('click', () => SettingsDialog.open('background'));
    let stamp = '';
    const sync = () => {
      $('stars-cards').checked = cardsOn();
      const next = `${cardsOn()}|${JSON.stringify(where())}`;
      if (next !== stamp) { stamp = next; for (const fn of listeners) fn(); }
    };
    Store.onSettingsChange(sync);
    Moonlight.onOpacity(() => banner.style.setProperty('--stars-opacity', (Moonlight.opacity('banner') / 100).toFixed(2)));
    stamp = `${cardsOn()}|${JSON.stringify(where())}`;
    $('stars-cards').checked = cardsOn();
  }

  return { init, fillCard, showBanner, seasonOf, note, onChange: (fn) => listeners.add(fn) };
})();
