// Moonlight and glow (Settings > Sun and Moon), both off by default.
//
// Moonlight: the background picture, the top banner and the cards/panels follow the real
// moon. Near a full moon the picture is brighter and more visible with a soft white wash from
// the top and a faint white sheen on the cards; near a new moon it's dimmer. Optionally
// (timeOfDay) it only shows after dark: it fades in through dusk and out through dawn, using
// sunrise and sunset for the Sun and Moon place (or the time zone's longitude at 40° N).
//
// Glow: a stronger glow around the front day card, the One-Page panels and the Year months,
// stronger at a full moon and (with timeOfDay) at night. With `candle` its colour follows the
// sun: cool white in daylight, gold at dusk, soft candle orange after dark.
//
// Settings: Store.settings().moonlight = { enabled, strength, art, cards, banner, timeOfDay,
//   glow, glowStrength, candle }. Moonlight.compute() is plain maths (testable in Node);
// the page side sets CSS variables on <html> once a minute (see styles.css, "Moonlight"):
//   --moon-bright, --moon-gray, --moon-art, --moon-wash (picture), --moon-banner, --moon-sheen, --moon-stars (cards),
//   --moon-glow, --moon-glow-soft (box-shadows).
// Moonlight.preview({ lit, night }) shows a chosen moon/time until preview(null).

const Moonlight = (() => {
  const SkyLib = () => (typeof Sky !== 'undefined' ? Sky : require('./sky.js'));
  const HOUR = 3600000;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, t) => a + (b - a) * t;

  // How much of the moon is lit right now: Sky.moon gives each day at local noon, so blend
  // between neighbouring noons for a smooth change through the day.
  function litAt(now) {
    const noon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    const other = new Date(noon.getTime() + (now >= noon ? 24 : -24) * HOUR);
    const t = Math.abs(now - noon) / (24 * HOUR);
    return clamp01(lerp(SkyLib().moon(noon).lit, SkyLib().moon(other).lit, t));
  }

  // 0 in full daylight, 1 at night: fades in from 20 min before sunset to 50 min after,
  // and out from 50 min before sunrise to 20 min after.
  function nightAt(now, lat, lon) {
    const sun = SkyLib().sun(now, lat, lon);
    if (sun.always === 'up') return 0;
    if (sun.always === 'down') return 1;
    const t = now.getTime();
    const dawn = 1 - smooth((t - (sun.rise.getTime() - 50 * 60000)) / (70 * 60000));
    const dusk = smooth((t - (sun.set.getTime() - 20 * 60000)) / (70 * 60000));
    return t < sun.noon.getTime() ? dawn : dusk;
  }

  // Glow colour from daylight (0) to night (1): cool white -> gold -> candle orange.
  const COLOURS = [[0, [214, 228, 255]], [0.45, [255, 214, 158]], [1, [255, 164, 84]]];
  function glowColour(night) {
    for (let i = 1; i < COLOURS.length; i++) {
      const [x1, c1] = COLOURS[i], [x0, c0] = COLOURS[i - 1];
      if (night <= x1) { const t = (night - x0) / (x1 - x0); return c0.map((v, k) => Math.round(lerp(v, c1[k], t))); }
    }
    return COLOURS[COLOURS.length - 1][1];
  }

  // lit 0-1, night 0-1, s = the moonlight settings -> CSS variable values.
  function compute(lit, night, s) {
    const out = { '--moon-stars': '1', '--moon-gray': '1', '--moon-bright': '1', '--moon-art': '1', '--moon-wash': '0', '--moon-banner': '1', '--moon-sheen': '0', '--moon-glow': '0 0 0 transparent', '--moon-glow-soft': '0 0 0 transparent' };
    const shown = s.timeOfDay ? night : 1;       // how much the moon counts at this time of day
    if (s.enabled) {
      const k = (s.strength / 100) * shown;
      const swing = 2 * lit - 1;                 // -1 at a new moon ... +1 at a full moon
      // Visible at every phase: a full moon brightens a lot, a new moon leaves pictures paler
      // (greyer) but never darker than without moonlight.
      const bright = (1 + k * (0.08 + 0.32 * lit)).toFixed(3);
      if (s.art) {
        out['--moon-bright'] = bright;
        out['--moon-gray'] = (1 - k * (0.15 + 0.35 * lit)).toFixed(3); // less grey, keeping colour
        if (!s.overrideArt) out['--moon-art'] = (1 + k * 0.6 * lit).toFixed(3); // taken over: opacities() sets it
        out['--moon-wash'] = (0.24 * lit * k).toFixed(3);
      }
      // Constellations on the cards: a little clearer on dark, moonless nights, a little faded by a bright moon.
      if (s.cards) out['--moon-stars'] = (1 - 0.25 * swing * k).toFixed(3);
      if (s.banner) out['--moon-banner'] = bright;
      if (s.cards) out['--moon-sheen'] = (0.09 * lit * k).toFixed(3);
    }
    if (s.glow) {
      const g = (s.glowStrength / 100) * (0.3 + 0.7 * lit * shown);
      const [r, gr, b] = s.candle ? glowColour(night) : COLOURS[0][1];
      // Softer (wider, a little fainter at the edge) as it gets warmer.
      const size = (0.8 + 2.6 * g) * (s.candle ? 1 + 0.35 * night : 1);
      const spread = 0.1 + 0.45 * g;
      const alpha = 0.25 + 0.6 * g;
      out['--moon-glow'] = `0 0 ${size.toFixed(2)}em ${spread.toFixed(2)}em rgba(${r}, ${gr}, ${b}, ${alpha.toFixed(3)})`;
      out['--moon-glow-soft'] = `0 0 ${(size * 0.55).toFixed(2)}em ${(spread * 0.5).toFixed(2)}em rgba(${r}, ${gr}, ${b}, ${(alpha * 0.7).toFixed(3)})`;
    }
    return out;
  }

  // Opacities (percent) with "Take over from Background and Images": the moon's value runs
  // from the new-moon to the full-moon setting; following the time of day, the person's own
  // setting is used by day and the moon's after dark. base = { art, cards, banner }.
  function opacities(base, lit, night, s) {
    const shown = s.timeOfDay ? night : 1;
    const pick = (on, own, atNew, atFull) => (s.enabled && on ? Math.round(lerp(own, lerp(atNew, atFull, lit), shown)) : own);
    return {
      art: pick(s.overrideArt, base.art, s.artNew, s.artFull),
      cards: Math.max(10, pick(s.overrideCards, base.cards, s.cardsNew, s.cardsFull)),
      banner: pick(s.overrideBanner, base.banner, s.bannerNew, s.bannerFull),
    };
  }

  // ---- Page side ----
  let previewing = null; // { lit, night } while trying it out in Settings
  let current = null;    // the opacities in use: { art, cards, banner }
  const opacityListeners = new Set();
  let timer = null;
  const listeners = new Set();

  function place() {
    const p = Store.settings().sky.place;
    return p || { lat: 40, lon: -new Date().getTimezoneOffset() / 4 };
  }

  // What the effect is using right now: { lit, night, phase name, sun }.
  function now() {
    const d = new Date();
    const { lat, lon } = place();
    return { lit: litAt(d), night: nightAt(d, lat, lon), moon: SkyLib().moon(d), sun: SkyLib().sun(d, lat, lon), usingPlace: !!Store.settings().sky.place };
  }

  function apply() {
    const s = Store.settings().moonlight;
    const live = now();
    const lit = previewing ? previewing.lit : live.lit;
    const night = previewing ? previewing.night : live.night;
    const vars = compute(lit, night, s);
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
    document.documentElement.classList.toggle('moonlight-on', !!(s.enabled || s.glow));
    const st = Store.settings();
    const next = opacities({ art: st.art.opacity, cards: st.cards.opacity, banner: st.banner.opacity }, lit, night, s);
    const changed = !current || next.art !== current.art || next.cards !== current.cards || next.banner !== current.banner;
    current = next;
    if (changed) for (const fn of opacityListeners) fn();
    for (const fn of listeners) fn();
  }

  function preview(p) {
    previewing = p ? { lit: clamp01(p.lit), night: clamp01(p.night) } : null;
    apply();
  }

  function init() {
    apply();
    const watched = () => { const st = Store.settings(); return JSON.stringify([st.moonlight, st.sky.place, st.art.opacity, st.cards.opacity, st.banner.opacity]); };
    let stamp = watched();
    Store.onSettingsChange(() => {
      const next = watched();
      if (next !== stamp) { stamp = next; apply(); }
    });
    timer = setInterval(apply, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
    window.calendarApi?.onClockResync?.(apply);
  }

  // ---- Settings (on the Sun and Moon page) ----
  const $ = (id) => document.getElementById(id);
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const pct = (x) => `${Math.round(x * 100)}%`;
  const moonWords = (lit) => (lit < 0.03 ? 'New moon' : lit > 0.97 ? 'Full moon' : `${pct(lit)} lit`);
  const timeWords = (night) => (night < 0.05 ? 'Daylight' : night > 0.95 ? 'Night' : night < 0.5 ? 'Dusk / dawn (early)' : 'Dusk / dawn (late)');

  const OVERRIDES = [['art', 'overrideArt'], ['cards', 'overrideCards'], ['banner', 'overrideBanner']];

  function renderSettings() {
    if (!$('ml-enabled')) return;
    const s = Store.settings().moonlight;
    $('ml-enabled').checked = s.enabled;
    $('ml-strength').value = s.strength;
    $('ml-strength-value').textContent = `${s.strength}%`;
    $('ml-art').checked = s.art;
    $('ml-cards').checked = s.cards;
    $('ml-banner').checked = s.banner;
    $('ml-glow').checked = s.glow;
    $('ml-glow-strength').value = s.glowStrength;
    $('ml-glow-strength-value').textContent = `${s.glowStrength}%`;
    $('ml-candle').checked = s.candle;
    $('ml-time').checked = s.timeOfDay;
    for (const [key, flag] of OVERRIDES) {
      $(`ml-ov-${key}`).checked = s[flag];
      for (const end of ['New', 'Full']) {
        const v = s[`${key}${end}`];
        $(`ml-${key}-${end.toLowerCase()}`).value = v;
        $(`ml-${key}-${end.toLowerCase()}-value`).textContent = `${v}%`;
      }
    }
    for (const el of $('ml-options').querySelectorAll('input')) el.disabled = !s.enabled;
    for (const el of $('ml-glow-options').querySelectorAll('input')) el.disabled = !s.glow;
    for (const [key, flag] of OVERRIDES) {
      const range = $(`ml-ov-${key}-range`);
      range.classList.toggle('is-off', !s.enabled || !s[flag]);
      for (const el of range.querySelectorAll('input')) el.disabled = !s.enabled || !s[flag];
    }
    $('ml-options').classList.toggle('is-off', !s.enabled);
    $('ml-glow-options').classList.toggle('is-off', !s.glow);
    $('ml-time').disabled = !(s.enabled || s.glow);
    renderNow();
  }

  // " The moon is setting image opacity 34%, card opacity 60%." (only what it has taken over)
  function takeoverWords() {
    const names = { art: 'image', cards: 'card', banner: 'banner' };
    const bits = OVERRIDES.filter(([k]) => takenOver(k)).map(([k]) => `${names[k]} opacity ${opacity(k)}%`);
    return bits.length ? ` In use now: ${bits.join(', ')}.` : '';
  }

  function renderNow() {
    const el = $('ml-now');
    if (!el) return;
    if (previewing) {
      el.textContent = `Previewing: ${moonWords(previewing.lit).toLowerCase()}, ${timeWords(previewing.night).toLowerCase()}.${takeoverWords()}`;
      $('ml-prev-moon-value').textContent = moonWords(previewing.lit);
      $('ml-prev-time-value').textContent = timeWords(previewing.night);
      return;
    }
    const live = now();
    const sun = live.sun.always ? (live.sun.always === 'up' ? 'the sun is up all day' : 'the sun stays down today')
      : `sunrise ${timeFmt.format(live.sun.rise)}, sunset ${timeFmt.format(live.sun.set)}${live.usingPlace ? '' : ', guessed from your time zone'}`;
    el.textContent = `Now: ${live.moon.name.toLowerCase()}, ${pct(live.lit)} lit. ${timeWords(live.night)}: ${sun}.${takeoverWords()}`;
  }

  // The preview stops when its box closes or the Settings page is left.
  let watch = null;
  function startPreview() {
    const live = now();
    $('ml-prev-moon').value = Math.round(live.lit * 100);
    $('ml-prev-time').value = Math.round(live.night * 100);
    previewFromSliders();
    clearInterval(watch);
    watch = setInterval(() => { if (!SettingsDialog.isShowing('sky') || !$('ml-preview').open) stopPreview(); }, 500);
  }
  function stopPreview() {
    clearInterval(watch);
    watch = null;
    if ($('ml-preview').open) $('ml-preview').open = false;
    preview(null);
    renderNow();
  }
  function previewFromSliders() {
    preview({ lit: $('ml-prev-moon').value / 100, night: $('ml-prev-time').value / 100 });
    renderNow();
  }

  function initSettings() {
    if (!$('ml-enabled')) return;
    const set = (patch) => Store.updateMoonlightSettings(patch);
    $('ml-enabled').addEventListener('change', (e) => set({ enabled: e.target.checked }));
    $('ml-strength').addEventListener('input', (e) => set({ strength: Number(e.target.value) }));
    $('ml-art').addEventListener('change', (e) => set({ art: e.target.checked }));
    $('ml-cards').addEventListener('change', (e) => set({ cards: e.target.checked }));
    $('ml-banner').addEventListener('change', (e) => set({ banner: e.target.checked }));
    $('ml-glow').addEventListener('change', (e) => set({ glow: e.target.checked }));
    $('ml-glow-strength').addEventListener('input', (e) => set({ glowStrength: Number(e.target.value) }));
    $('ml-candle').addEventListener('change', (e) => set({ candle: e.target.checked }));
    $('ml-time').addEventListener('change', (e) => set({ timeOfDay: e.target.checked }));
    for (const [key, flag] of OVERRIDES) {
      $(`ml-ov-${key}`).addEventListener('change', (e) => set({ [flag]: e.target.checked }));
      for (const end of ['New', 'Full']) $(`ml-${key}-${end.toLowerCase()}`).addEventListener('input', (e) => set({ [`${key}${end}`]: Number(e.target.value) }));
    }
    $('ml-preview').addEventListener('toggle', () => { if ($('ml-preview').open) startPreview(); else if (previewing) stopPreview(); });
    $('ml-prev-moon').addEventListener('input', previewFromSliders);
    $('ml-prev-time').addEventListener('input', previewFromSliders);
    $('ml-prev-reset').addEventListener('click', stopPreview);
    Store.onSettingsChange(() => { if (SettingsDialog.isShowing('sky')) renderSettings(); });
    listeners.add(() => { if (SettingsDialog.isShowing('sky')) renderNow(); });
    // Drawn whenever the Sun and Moon page is shown (SkyUi owns the page).
    new MutationObserver(() => { if (SettingsDialog.isShowing('sky')) renderSettings(); })
      .observe($('settings-sky'), { attributes: true, attributeFilter: ['class'] });
    renderSettings();
  }

  // The opacity to use (percent), the moon's when it has taken over. Before init: the setting.
  function opacity(kind) {
    if (current) return current[kind];
    const st = Store.settings();
    return kind === 'art' ? st.art.opacity : kind === 'cards' ? st.cards.opacity : st.banner.opacity;
  }
  const takenOver = (kind) => { const s = Store.settings().moonlight; return s.enabled && s[{ art: 'overrideArt', cards: 'overrideCards', banner: 'overrideBanner' }[kind]]; };

  return { init, initSettings, apply, preview, now, compute, opacities, opacity, takenOver, onOpacity: (fn) => opacityListeners.add(fn), litAt, nightAt, glowColour, isPreviewing: () => !!previewing, onApply: (fn) => listeners.add(fn) };
})();

if (typeof module !== 'undefined') module.exports = Moonlight;
