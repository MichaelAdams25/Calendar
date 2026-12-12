// Background artwork behind the day cards.
//
// One image per day, taken from the "artwork" folder next to the app. Days go
// through every image (in a shuffled but fixed order) before any repeats, so
// neighbouring days look different and a given day always gets the same
// picture. Moving to another day crossfades to its picture with a slight
// drift in the direction you moved, in step with the cards. The art is
// greyed, dimmed and faded at the edges so the cards stay readable.

const Art = (() => {
  const layer = document.getElementById('art-layer');
  const slides = [...layer.querySelectorAll('.art-slide')];
  const api = window.calendarApi && window.calendarApi.art;

  let images = [];      // [{ name, url }]
  let folder = '';
  let order = [];       // shuffled indexes into images
  let front = 0;        // which slide is showing
  let currentUrl = null;
  let showToken = 0;
  const listeners = new Set();

  const EPOCH = Date.UTC(2000, 0, 1);
  const dayNumber = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 86400000);

  // Fixed shuffle seeded by the file names, so the order only changes when the folder changes.
  function buildOrder() {
    let seed = 0;
    for (const im of images) for (const ch of im.name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    order = images.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }

  function imageFor(date) {
    if (!images.length) return null;
    const n = images.length;
    const k = ((dayNumber(date) % n) + n) % n;
    return images[order[k]];
  }

  function applySettings() {
    const { enabled } = Store.settings().art;
    const opacity = Store.settings().art.opacity / 100;
    layer.classList.toggle('off', !enabled || !images.length);
    layer.style.setProperty('--art-opacity', opacity.toFixed(3));
    // The fainter the picture, the greyer; full colour at 100%.
    const gray = opacity <= 0.85 ? 0.9 - (opacity - 0.2) * (0.5 / 0.65) : 0.4 * (1 - opacity) / 0.15;
    layer.style.setProperty('--art-gray', Math.min(1, gray).toFixed(3));
  }

  // Crossfade to the picture for `date`; `step` (+/- days) sets the drift direction.
  function show(date, step = 0) {
    const im = imageFor(date);
    const url = im ? im.url : null;
    if (url === currentUrl) return;
    currentUrl = url;
    const token = ++showToken;
    const outgoing = slides[front];
    if (!url) { outgoing.classList.remove('active'); return; }

    const incoming = slides[1 - front];
    const reveal = () => {
      if (token !== showToken) return; // a newer change won
      incoming.classList.remove('active', 'from-left', 'from-right');
      incoming.style.backgroundImage = `url("${url}")`;
      if (step) incoming.classList.add(step > 0 ? 'from-right' : 'from-left');
      void incoming.offsetWidth; // start from the offset position
      incoming.classList.remove('from-left', 'from-right');
      incoming.classList.add('active');
      outgoing.classList.remove('active');
      if (step) outgoing.classList.add(step > 0 ? 'to-left' : 'to-right');
      setTimeout(() => outgoing.classList.remove('to-left', 'to-right'), 900);
      front = 1 - front;
    };
    // Load first so the fade never shows a half-drawn picture.
    const img = new Image();
    img.onload = reveal;
    img.onerror = () => { if (token === showToken) console.warn('Could not load artwork', im.name); };
    img.src = url;
  }

  function setImages(payload) {
    images = payload.images || [];
    folder = payload.folder || '';
    buildOrder();
    currentUrl = null;
    applySettings();
    show(DayView.getFocus());
    for (const fn of listeners) fn();
  }

  async function init() {
    Store.onSettingsChange(applySettings);
    DayView.onFocusChange((d, step) => show(d, step));
    if (!api) { applySettings(); return; }
    api.onChanged(setImages);
    try { setImages(await api.list()); } catch (err) { console.error('Artwork unavailable:', err); }
  }

  return {
    init,
    show,
    imageFor,
    onChange: (fn) => listeners.add(fn),
    get images() { return images; },
    get folder() { return folder; },
    openFolder: () => api && api.openFolder(),
    refresh: async () => { if (api) setImages(await api.list()); },
  };
})();

// Settings page "Background and Images": on/off, picture and card opacity, and the folder button.
const ArtSettings = (() => {
  const $ = (id) => document.getElementById(id);
  const PAGE = 'background';

  function render() {
    const s = Store.settings().art;
    $('art-enabled').checked = s.enabled;
    $('art-opacity').value = s.opacity;
    $('art-opacity').disabled = !s.enabled;
    $('art-opacity-value').textContent = `${s.opacity}%`;
    const cards = Store.settings().cards.opacity;
    $('card-opacity').value = cards;
    $('card-opacity-value').textContent = `${cards}%`;
    const n = Art.images.length;
    $('art-count').textContent = n
      ? `${n} picture${n === 1 ? '' : 's'} in the artwork folder. Each day gets one, and every picture is used before any repeats.`
      : 'The artwork folder is empty. Add some pictures to it and they appear here automatically.';
    $('art-folder').textContent = Art.folder;

    const strip = $('art-thumbs');
    strip.replaceChildren(...Art.images.map((im) => {
      const t = document.createElement('div');
      t.className = 'art-thumb';
      t.style.backgroundImage = `url("${im.url}")`;
      t.title = im.name;
      return t;
    }));
  }

  function init() {
    SettingsDialog.addPage({ id: PAGE, label: 'Background and Images', panel: $('settings-background'), onShow: render });
    $('art-enabled').addEventListener('change', (e) => { Store.updateArtSettings({ enabled: e.target.checked }); render(); });
    const slider = (id, save) => $(id).addEventListener('input', (e) => {
      const value = Number(e.target.value);
      save({ opacity: value });
      $(`${id}-value`).textContent = `${value}%`;
      SettingsDialog.peek(); // let the calendar show through while adjusting
    });
    slider('art-opacity', Store.updateArtSettings);
    slider('card-opacity', Store.updateCardSettings);
    $('art-open-folder').addEventListener('click', () => Art.openFolder());
    $('art-refresh').addEventListener('click', () => Art.refresh());
    Art.onChange(() => { if (SettingsDialog.isShowing(PAGE)) render(); });
  }

  return { init };
})();
