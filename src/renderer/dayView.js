// Day carousel: the focused day in front, the previous day faded behind it,
// and the next five days fanned out ahead like playing cards, foggier the
// further away they are.

const DayView = (() => {
  const PREV_VISIBLE = 1;   // days shown before the focused day
  const NEXT_VISIBLE = 5;   // days shown after the focused day
  // One extra hidden card on each side so cards slide in and out smoothly.
  const MIN_OFFSET = -PREV_VISIBLE - 1;
  const MAX_OFFSET = NEXT_VISIBLE + 1;
  const EXPANDED_MARGIN = 12; // px above and below an expanded card

  const view = document.getElementById('day-view');
  const carousel = document.getElementById('carousel');
  const label = document.getElementById('day-label');
  const labelFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
  const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

  let focus = Dates.startOfDay(new Date());
  let expanded = false; // the focused card fills the height of the view
  const cards = new Map(); // date key -> element

  // ---- Geometry -----------------------------------------------------------

  function measure() {
    const W = carousel.clientWidth;
    const H = carousel.clientHeight;
    const cardH = Math.max(160, Math.min(H * 0.96, 530));
    const cardW = cardH * 0.68;
    const cx0 = Math.max(W * 0.28, cardW * 1.05);              // focused card centre (room for yesterday)
    const firstX = cx0 + cardW * 0.62;                          // first future card
    const lastScale = scaleFor(NEXT_VISIBLE);
    const lastX = Math.max(firstX + 40, W - 24 - (cardW * lastScale) / 2);
    // Expanded: from the top of the view (over the date heading) to its bottom.
    const tallH = Math.max(cardH, view.clientHeight - 2 * EXPANDED_MARGIN);
    const tallCy = view.clientHeight / 2 - carousel.offsetTop;
    const g = { W, H, cardW, cardH, cy: H / 2, cx0, firstX, lastX, tallH, tallCy };
    // ...and over the cards on its left and right.
    const prev = slotFor(-1, g);
    const next = slotFor(1, g);
    g.wideLeft = Math.max(0, prev.x - (cardW * prev.scale) / 2);
    g.wideRight = Math.min(W, next.x + (cardW * next.scale) / 2 + 6);
    return g;
  }

  // The other cards are a step smaller, so the focused one stands out.
  function scaleFor(i) { return i ? 0.95 - 0.095 * i : 1; }

  // Where a card sits for a given offset from the focused day.
  // fog: 0 = full colour, 1 = fully greyed out.
  function slotFor(offset, g) {
    if (offset === 0) return { x: g.cx0, scale: 1, fog: 0, opacity: 1, z: 50, blur: 0 };
    if (offset === -1) return { x: g.cx0 - g.cardW * 0.55, scale: 0.86, fog: 0.6, opacity: 0.45, z: 40, blur: 1.5 };
    if (offset < -1) return { x: g.cx0 - g.cardW * 1.1, scale: 0.75, fog: 0.8, opacity: 0, z: 30, blur: 3 };
    if (offset > NEXT_VISIBLE) {
      return { x: g.lastX + g.cardW * 0.3, scale: scaleFor(NEXT_VISIBLE + 1), fog: 1, opacity: 0, z: 10, blur: 2 };
    }
    // Future cards: gaps get tighter the further out they are.
    const t = NEXT_VISIBLE > 1 ? (offset - 1) / (NEXT_VISIBLE - 1) : 0;
    const eased = 1 - Math.pow(1 - t, 1.3);
    return {
      x: g.firstX + (g.lastX - g.firstX) * eased,
      scale: scaleFor(offset),
      fog: (offset / NEXT_VISIBLE) * 0.85,
      opacity: 1, // solid, so cards behind never show through; fog does the dulling
      z: 50 - offset,
      blur: offset >= NEXT_VISIBLE - 1 ? (offset - (NEXT_VISIBLE - 2)) * 0.4 : 0,
    };
  }

  // ---- Cards --------------------------------------------------------------

  function createCard(date) {
    const el = document.createElement('article');
    el.className = 'day-card';
    el.innerHTML = `
      <div class="card-band"></div>
      <div class="card-stars" aria-hidden="true"></div>
      <button type="button" class="card-tab"><span class="card-tab-arrow"></span><span class="card-tab-label"></span></button>
      <div class="card-inner">
        <div class="card-head">
          <span class="card-weekday"></span>
          <span class="card-rel"></span>
        </div>
        <div class="card-day"></div>
        <div class="card-month"></div>
        <div class="card-sort" role="group" aria-label="Sort to-dos by">
          <span>Sort by</span>
          <button type="button" data-sort="section">Category</button>
          <button type="button" data-sort="time">Time</button>
        </div>
        <ul class="card-holidays"></ul>
        <div class="card-sky"></div>
        <div class="card-weather"></div>
        <div class="card-body"></div>
      </div>`;
    el.addEventListener('click', () => setFocus(el._date));
    el.querySelector('.card-tab').addEventListener('click', (e) => { e.stopPropagation(); toggleExpanded(); });
    for (const b of el.querySelectorAll('.card-sort button')) {
      b.addEventListener('click', () => Store.updateCardSettings({ sort: b.dataset.sort }));
    }
    el._date = date;
    return el;
  }

  // Redraw a card's to-do list only when something it shows has changed.
  function fillBody(el, date, offset) {
    const mode = offset === 0 ? 'full' : 'compact';
    const { hideEmpty } = Store.settings().cards;
    const stamp = `${mode}|${Store.version}|${Todos.uiVersion}|${GCal.version}|${hideEmpty}`;
    if (el._bodyStamp === stamp) return;
    el._bodyStamp = stamp;
    Todos.renderBody(el.querySelector('.card-body'), date, mode, { hideEmpty }); // Day view only
  }

  function fillCard(el, date, today) {
    el.querySelector('.card-weekday').textContent = weekdayFmt.format(date);
    el.querySelector('.card-rel').textContent = Dates.relativeLabel(date, today);
    el.querySelector('.card-day').textContent = date.getDate();
    el.querySelector('.card-month').textContent = monthFmt.format(date);
    el.classList.toggle('is-today', Dates.sameDay(date, today));

    const holidays = Holidays.forDate(date);
    const list = el.querySelector('.card-holidays');
    list.replaceChildren(...holidays.map((h) => {
      const li = document.createElement('li');
      li.className = `holiday holiday-${h.type}`;
      li.textContent = Holidays.label(h);
      li.title = Holidays.describe(h);
      return li;
    }));
    const seasonChip = SkyUi.seasonChip(date);
    if (seasonChip) list.append(seasonChip);
    let sky = SkyUi.line(date);
    const starsNote = StarsUi.note(date);
    if (starsNote) {
      if (!sky) { sky = document.createElement('div'); sky.className = 'sky-line'; }
      sky.append(starsNote);
    }
    el.querySelector('.card-sky').replaceChildren(...(sky ? [sky] : []));
    const weather = Weather.line(date); // Days view only
    el.querySelector('.card-weather').replaceChildren(...(weather ? [weather] : []));
    el.classList.toggle('has-federal-holiday', holidays.some((h) => h.type === 'federal'));
    el.style.setProperty('--card-accent', DayTheme.resolve(date));
  }

  // See-through cards would show the cards behind them, so each card is cut off
  // where the next one nearer the focus begins. (Only used below 100% opacity.)
  function clipFor(offset, s, g) {
    const room = -80; // px outside the card, for its shadow
    let left = room;
    let right = room;
    if (offset !== 0) {
      const near = slotFor(offset - Math.sign(offset), g);
      const half = g.cardW / 2;
      const edge = expanded && offset === 2 ? g.wideRight : near.x + Math.sign(offset) * half * near.scale;
      const overlap = half * s.scale - Math.sign(offset) * (s.x - edge);
      const cut = Math.max(room, overlap / s.scale);
      if (offset > 0) left = cut; else right = cut;
    }
    return `inset(${room}px ${right.toFixed(1)}px ${room}px ${left.toFixed(1)}px)`;
  }

  function applyCardOpacity() {
    const opacity = Moonlight.opacity('cards'); // the setting, or the moon's (moonlight.js)
    carousel.style.setProperty('--card-opacity', (opacity / 100).toFixed(2));
    carousel.classList.toggle('see-through', opacity < 100);
  }

  function placeCard(el, offset, g) {
    const s = slotFor(offset, g);
    el.style.setProperty('--clip', clipFor(offset, s, g));
    const tall = expanded && offset === 0;
    const height = tall ? g.tallH : g.cardH;
    const cy = tall ? g.tallCy : g.cy;
    const width = tall ? g.wideRight - g.wideLeft : g.cardW;
    const cx = tall ? (g.wideLeft + g.wideRight) / 2 : s.x;
    const covered = expanded && Math.abs(offset) === 1; // behind the expanded card
    el.style.width = `${width}px`;
    el.style.height = `${height}px`;
    el.classList.toggle('is-expanded', tall);
    const tab = el.querySelector('.card-tab');
    tab.tabIndex = offset === 0 ? 0 : -1;
    for (const b of el.querySelectorAll('.card-sort button')) {
      b.setAttribute('aria-pressed', String(b.dataset.sort === Store.settings().cards.sort));
    }
    tab.title = tall ? 'Back to normal size (E)' : 'Make this card bigger (E)';
    tab.setAttribute('aria-expanded', String(tall));
    tab.querySelector('.card-tab-label').textContent = tall ? 'Shrink' : 'Expand';
    el.style.fontSize = `${g.cardW / 15}px`;
    el.style.transform = `translate(${cx - width / 2}px, ${cy - height / 2}px) scale(${s.scale})`;
    el.style.opacity = covered ? 0 : s.opacity;
    el.style.zIndex = s.z;
    el.style.setProperty('--fog', s.fog.toFixed(3));
    el.style.setProperty('--blur', `${s.blur}px`);
    el.classList.toggle('is-focus', offset === 0);
    el.classList.toggle('is-past', offset < 0);
    el.classList.toggle('is-future', offset > 0);
    el.tabIndex = offset === 0 ? 0 : -1;
    el.setAttribute('aria-hidden', covered || offset < -PREV_VISIBLE || offset > NEXT_VISIBLE ? 'true' : 'false');
  }

  function render({ animate = true } = {}) {
    if (carousel.clientWidth === 0) return; // view hidden; re-render when shown
    if (!animate) carousel.classList.add('no-anim');

    const g = measure();
    const today = Dates.startOfDay(new Date());
    const wanted = new Set();

    for (let offset = MIN_OFFSET; offset <= MAX_OFFSET; offset++) {
      const date = Dates.addDays(focus, offset);
      const key = Dates.key(date);
      wanted.add(key);
      let el = cards.get(key);
      if (!el) {
        el = createCard(date);
        cards.set(key, el);
        // New cards appear at their slot without animating in from nowhere.
        el.classList.add('no-anim');
        placeCard(el, offset, g);
        carousel.appendChild(el);
        el.getBoundingClientRect(); // apply start position before re-enabling transitions
        el.classList.remove('no-anim');
      }
      fillCard(el, date, today);
      StarsUi.fillCard(el.querySelector('.card-stars'), date, offset === 0);
      fillBody(el, date, offset);
      placeCard(el, offset, g);
    }

    for (const [key, el] of cards) {
      if (!wanted.has(key)) { el.remove(); cards.delete(key); }
    }

    label.textContent = labelFmt.format(focus);

    if (!animate) {
      carousel.getBoundingClientRect();
      carousel.classList.remove('no-anim');
    }
  }

  // ---- Navigation ---------------------------------------------------------

  function setFocus(date) {
    const next = Dates.startOfDay(date);
    if (Dates.sameDay(next, focus)) return; // e.g. clicks inside the focused card
    const step = Dates.diffDays(focus, next);
    focus = next;
    render({ animate: Math.abs(step) <= NEXT_VISIBLE });
    for (const fn of focusListeners) fn(focus, step);
  }

  // Told (newFocus, daysMoved) whenever the focused day changes.
  const focusListeners = new Set();

  // Stays on while moving between days, until it's switched off.
  function toggleExpanded() {
    expanded = !expanded;
    view.classList.toggle('card-expanded', expanded);
    render();
  }

  const step = (n) => setFocus(Dates.addDays(focus, n));

  function init() {
    document.getElementById('day-prev').addEventListener('click', () => step(-1));
    document.getElementById('day-next').addEventListener('click', () => step(1));
    document.getElementById('day-today').addEventListener('click', () => setFocus(new Date()));

    // Mouse wheel steps one day at a time.
    let wheelLock = 0;
    carousel.addEventListener('wheel', (e) => {
      // Let a long to-do list on the focused card scroll instead of changing day.
      const list = e.target.closest('.day-card.is-focus .card-body');
      if (list && list.scrollHeight > list.clientHeight) return;
      e.preventDefault();
      const now = Date.now();
      if (now < wheelLock || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 4) return;
      wheelLock = now + 220;
      step((e.deltaY || e.deltaX) > 0 ? 1 : -1);
    }, { passive: false });

    let resizeTimer;
    window.addEventListener('resize', () => {
      render({ animate: false });
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => render({ animate: false }), 100);
    });

    Store.onChange(() => render());
    GCal.onChange(() => render());
    SkyUi.onChange(() => render({ animate: false }));
    Holidays.onChange(() => render({ animate: false }));
    Weather.onChange(() => render({ animate: false }));
    StarsUi.onChange(() => render({ animate: false }));
    Store.onSettingsChange(applyCardOpacity);
    Moonlight.onOpacity(applyCardOpacity);
    applyCardOpacity();
    render({ animate: false });
  }

  return {
    init,
    render,
    step,
    setFocus,
    toggleExpanded,
    getFocus: () => focus,
    onFocusChange: (fn) => focusListeners.add(fn),
  };
})();
