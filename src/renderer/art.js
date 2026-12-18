// Background artwork behind the day cards, and the banner behind the top bar.
//
// One image per day, taken from the "artwork" folder next to the app. Days go
// through every image (in a shuffled but fixed order) before any repeats, so
// neighbouring days look different and a given day always gets the same
// picture. Moving to another day crossfades to its picture with a slight
// drift in the direction you moved, in step with the cards. The art is
// greyed, dimmed and faded at the edges so the cards stay readable.
//
// The banner shows the day's picture too, or one fixed picture of its own
// (Store.settings().banner). Pictures whose file name starts with "banner" are
// only offered for the banner, never shown behind the cards.
//
// Store.settings().art.source picks the pictures: the artwork folder, the Windows desktop
// background (src/windowsBackground.js), or both. art.cycle (minutes, 0 = once a day) moves
// on to the next picture every so often, crossfading; the same moment always gets the same
// picture, in every view.

const Art = (() => {
  const layer = document.getElementById('art-layer');
  const banner = document.getElementById('banner-layer');
  const onePageLayer = document.getElementById('op-art-layer'); // faint, behind the One-Page View
  // Faint behind the Month and Year views too, so every view follows Image opacity.
  const gridLayers = [...document.querySelectorAll('#month-view > .art-layer, #year-view > .art-layer')];
  const onePagePicture = document.getElementById('op-art');     // in full, in its own panel
  const header = document.querySelector('.clock-bar');
  const api = window.calendarApi && window.calendarApi.art;

  let all = [];         // every picture to offer (folder + Windows): [{ name, url, source }]
  let images = [];      // the ones for behind the cards
  let folder = '';
  let folderImages = [], windowsImages = [], windowsInfo = { type: 'none', label: '' };
  let usingFallback = false; // Windows chosen but it has no pictures: the folder's are used
  let order = [];       // shuffled indexes into images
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

  // With art.cycle, which step of the day it is now (0 when the picture changes once a day).
  function slot(now = new Date()) {
    const every = Store.settings().art.cycle;
    return every ? Math.floor((now.getHours() * 60 + now.getMinutes()) / every) : 0;
  }

  function imageFor(date) {
    if (!images.length) return null;
    const n = images.length;
    const k = (((dayNumber(date) * 97 + slot()) % n) + n) % n; // 97: neighbouring days stay apart when cycling
    return images[order[k]];
  }

  // Picks the pictures for the chosen source.
  function choose() {
    const source = Store.settings().art.source;
    const own = folderImages.filter((im) => !/^banner/i.test(im.name));
    usingFallback = source === 'windows' && !windowsImages.length;
    images = source === 'windows' && windowsImages.length ? windowsImages : source === 'both' ? [...own, ...windowsImages] : own;
    all = [...folderImages, ...windowsImages];
    buildOrder();
  }

  // Next change of picture when cycling.
  let cycleTimer = null;
  function scheduleCycle() {
    clearTimeout(cycleTimer);
    const every = Store.settings().art.cycle;
    if (!every) return;
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, (Math.floor(mins / every) + 1) * every, 0, 50);
    cycleTimer = setTimeout(() => { show(DayView.getFocus()); scheduleCycle(); }, Math.max(1000, next - now));
  }

  function bannerImage(date) {
    const { mode, image } = Store.settings().banner;
    if (mode === 'off' || mode === 'stars') return null; // stars: drawn by StarsUi
    if (mode === 'same') return imageFor(date);
    return all.find((im) => im.name === image) || all[0] || null; // chosen one deleted: the first
  }

  function setLook(el, percent) {
    const opacity = percent / 100;
    el.style.setProperty('--art-opacity', opacity.toFixed(3));
    // The fainter the picture, the greyer; full colour at 100%.
    const gray = opacity <= 0.85 ? 0.9 - (opacity - 0.2) * (0.5 / 0.65) : 0.4 * (1 - opacity) / 0.15;
    el.style.setProperty('--art-gray', Math.min(1, gray).toFixed(3));
  }

  // Image and banner opacity: the settings, or the moon's when it has taken over (moonlight.js).
  function applyLooks() {
    for (const l of [layer, onePageLayer, ...gridLayers]) setLook(l, Moonlight.opacity('art'));
    setLook(banner, Moonlight.opacity('banner'));
  }

  function applySettings() {
    const s = Store.settings();
    for (const l of [layer, onePageLayer, ...gridLayers]) l.classList.toggle('off', !s.art.enabled || !images.length);
    applyLooks();
    onePagePicture.classList.toggle('empty', !images.length);
    showBanner(DayView.getFocus());
  }

  // Crossfades between pictures inside `el` (two .art-slide elements).
  // fade(image or null, step): `step` (+/- days) sets the drift direction.
  function makeFader(el) {
    const slides = [...el.querySelectorAll('.art-slide')];
    let front = 0;        // which slide is showing
    let currentUrl = null;
    let showToken = 0;
    return (im, step = 0) => {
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
    };
  }
  const dayFaders = [layer, onePageLayer, onePagePicture, ...gridLayers].map(makeFader);
  const fadeBanner = makeFader(banner);

  function showBanner(date, step = 0) {
    const im = bannerImage(date);
    fadeBanner(im, step);
    banner.classList.toggle('off', !im);
    const stars = StarsUi.showBanner(date);
    header.classList.toggle('has-banner', !!im || stars);
  }
  function show(date, step = 0) {
    for (const fade of dayFaders) fade(imageFor(date), step);
    showBanner(date, step);
  }

  function setImages(payload) {
    folderImages = payload.images || [];
    windowsImages = payload.windows || [];
    windowsInfo = payload.windowsInfo || { type: 'none', label: '' };
    folder = payload.folder || '';
    choose();
    applySettings();
    show(DayView.getFocus());
    for (const fn of listeners) fn();
  }

  async function init() {
    Store.onSettingsChange(applySettings);
    // A different source or cycle: pick again and show the picture for now.
    let stamp = '';
    const pickStamp = () => { const a = Store.settings().art; return `${a.source}|${a.cycle}`; };
    stamp = pickStamp();
    Store.onSettingsChange(() => {
      const next = pickStamp();
      if (next === stamp) return;
      stamp = next;
      choose();
      show(DayView.getFocus());
      scheduleCycle();
      for (const fn of listeners) fn();
    });
    scheduleCycle();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { show(DayView.getFocus()); scheduleCycle(); } });
    Moonlight.onOpacity(applyLooks);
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
    bannerImage,
    get images() { return images; },
    get all() { return all; },
    get folder() { return folder; },
    openFolder: () => api && api.openFolder(),
    refresh: async () => { if (api) setImages(await (api.rescan ? api.rescan() : api.list())); },
    get windowsInfo() { return windowsInfo; },
    get windowsCount() { return windowsImages.length; },
    get folderCount() { return folderImages.filter((im) => !/^banner/i.test(im.name)).length; },
    get usingFallback() { return usingFallback; },
    hasWindows: () => !!(api && api.rescan),
  };
})();

// Settings page "Background and Images": pictures behind the cards, the banner,
// the folder button, and a button that opens the opacity bar.
const ArtSettings = (() => {
  const $ = (id) => document.getElementById(id);
  const PAGE = 'background';
  let customMode = false; // "Every … minutes" chosen: keep showing the minutes box

  function render() {
    const s = Store.settings().art;
    $('art-enabled').checked = s.enabled;
    const { cards, banner } = Store.settings();
    const moon = ['art', 'cards', 'banner'].filter((k) => Moonlight.takenOver(k)).map((k) => ({ art: 'images', cards: 'cards', banner: 'banner' })[k]);
    $('opacity-summary').textContent = `Images ${s.opacity}%, cards ${cards.opacity}%, banner ${banner.mode === 'off' ? banner.plain.opacity : banner.opacity}%`
      + (moon.length ? `. The moon sets ${moon.join(', ')} (Sun and Moon settings).` : '');
    BannerColors.render();
    for (const r of document.querySelectorAll('input[name="banner-mode"]')) r.checked = r.value === banner.mode;
    renderBannerPictures();
    // Where the pictures come from, and how often they change.
    const { source, cycle } = s;
    for (const r of document.querySelectorAll('input[name="art-source"]')) r.checked = r.value === source;
    const win = Art.windowsInfo;
    const wn = Art.windowsCount;
    $('art-windows-info').textContent = !Art.hasWindows() ? ''
      : win.type === 'solid' ? 'Windows is set to a plain colour, so it has no pictures to share.'
      : wn ? `From Windows: ${wn} picture${wn === 1 ? '' : 's'} from ${win.label}. Change your Windows background and this follows within a couple of minutes (or click Refresh).`
      : 'No Windows background pictures were found.';
    $('art-source-box').hidden = !Art.hasWindows();
    const preset = [...$('art-cycle').options].some((o) => o.value === String(cycle));
    $('art-cycle').value = customMode || !preset ? 'custom' : String(cycle);
    const custom = $('art-cycle').value === 'custom';
    $('art-cycle-custom').hidden = !custom;
    $('art-cycle-unit').hidden = !custom;
    if (custom && document.activeElement !== $('art-cycle-custom')) $('art-cycle-custom').value = cycle || 45;
    const n = Art.images.length;
    const fromWhere = source === 'windows' && !Art.usingFallback ? 'from your Windows background' : source === 'both' ? 'from the artwork folder and Windows' : 'in the artwork folder';
    const every = cycle === 1 ? 'minute' : cycle % 60 === 0 ? (cycle === 60 ? 'hour' : `${cycle / 60} hours`) : `${cycle} minutes`;
    const rhythm = cycle ? `The picture changes every ${every}` : 'Each day gets one';
    $('art-count').textContent = n
      ? `${n} picture${n === 1 ? '' : 's'} ${fromWhere}. ${rhythm}, and every picture is used before any repeats.${Art.usingFallback ? ' (Windows has no pictures to share right now, so the artwork folder is used.)' : ''}`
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

  // Pictures to choose from when the banner has its own.
  function renderBannerPictures() {
    const box = $('banner-thumbs');
    const own = Store.settings().banner.mode === 'own';
    box.classList.toggle('hidden', !own);
    $('banner-hint').classList.toggle('hidden', !own);
    if (!own) return;
    const current = Art.bannerImage(DayView.getFocus());
    box.replaceChildren(...Art.all.map((im) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `art-thumb choice${im === current ? ' selected' : ''}`;
      b.style.backgroundImage = `url("${im.url}")`;
      b.title = im.name;
      b.setAttribute('aria-label', `Use ${im.name} for the banner`);
      b.setAttribute('aria-pressed', String(im === current));
      b.addEventListener('click', () => { Store.updateBannerSettings({ image: im.name }); renderBannerPictures(); });
      return b;
    }));
  }

  function init() {
    for (const r of document.querySelectorAll('input[name="banner-mode"]')) {
      r.addEventListener('change', () => { if (r.checked) { Store.updateBannerSettings({ mode: r.value }); render(); } });
    }
    SettingsDialog.addPage({ id: PAGE, label: 'Background and Images', panel: $('settings-background'), onShow: render });
    $('art-enabled').addEventListener('change', (e) => { Store.updateArtSettings({ enabled: e.target.checked }); render(); });
    $('open-opacity').addEventListener('click', () => { SettingsDialog.close(); OpacityBar.open(); });
    $('art-open-folder').addEventListener('click', () => Art.openFolder());
    $('art-refresh').addEventListener('click', () => Art.refresh());
    for (const r of document.querySelectorAll('input[name="art-source"]')) {
      r.addEventListener('change', () => { if (r.checked) Store.updateArtSettings({ source: r.value }); });
    }
    $('art-cycle').addEventListener('change', (e) => {
      customMode = e.target.value === 'custom';
      if (customMode) { render(); $('art-cycle-custom').focus(); return; }
      Store.updateArtSettings({ cycle: Number(e.target.value) });
    });
    $('art-cycle-custom').addEventListener('change', (e) => {
      const m = Math.round(Number(e.target.value));
      if (Number.isFinite(m) && m >= 1 && m <= 1440) Store.updateArtSettings({ cycle: m });
      else render();
    });
    Art.onChange(() => { if (SettingsDialog.isShowing(PAGE)) render(); });
  }

  return { init };
})();
