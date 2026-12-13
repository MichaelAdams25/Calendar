// Sun and Moon on the page: what each view shows (the maths is in sky.js),
// the moon icons, and the Settings page "Sun and Moon".
//
// Store.settings().sky = { moon, seasons, sun, place: { label, lat, lon } | null }, all off at first.
//   moon:    phase icon and name on day cards, month cells and the One-Page View;
//            the Year view only marks the four main phases
//   seasons: solstices and equinoxes, with their time, in every view
//   sun:     sunrise and sunset for `place` (typed in Settings; nothing leaves the PC)
// Views ask SkyUi for pieces and redraw on SkyUi.onChange.

const SkyUi = (() => {
  const $ = (id) => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayTimeFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  const settings = () => Store.settings().sky;
  const south = () => { const p = settings().place; return !!(p && p.lat < 0); };

  // Rounded to the nearest minute, like published sunrise tables.
  const roundMin = (d) => new Date(Math.round(d.getTime() / 60000) * 60000);
  const time = (d) => timeFmt.format(roundMin(d));
  const dayTime = (d) => dayTimeFmt.format(roundMin(d));
  const hoursMinutes = (min) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;

  // ---- What a day has ----

  const SEASON_NORTH = { march: 'Spring Equinox', june: 'Summer Solstice', september: 'Fall Equinox', december: 'Winter Solstice' };
  const SEASON_SOUTH = { march: 'Fall Equinox', june: 'Winter Solstice', september: 'Spring Equinox', december: 'Summer Solstice' };
  const seasonName = (s) => (south() ? SEASON_SOUTH : SEASON_NORTH)[s.id];
  const seasonText = (s) => `${seasonName(s)} ${time(s.at)}`;

  function season(date) { return settings().seasons ? Sky.forDay(date).season : null; }
  function moon(date) { return settings().moon ? Sky.moon(date) : null; }
  function sun(date) {
    const { sun: on, place } = settings();
    return on && place ? Sky.sun(date, place.lat, place.lon) : null;
  }
  // The four main phases only (Year view).
  function majorPhase(date) { return settings().moon ? Sky.forDay(date).majorPhase : null; }

  const moonTitle = (m) => {
    const exact = m.major ? ` at ${time(m.major.at)}` : '';
    return `${m.name}${exact}, ${Math.round(m.lit * 100)}% lit`;
  };
  const sunText = (s) => (s.always === 'up' ? 'Sun up all day' : s.always === 'down' ? 'Sun below the horizon all day' : `${time(s.rise)} – ${time(s.set)}`);
  const sunTitle = (s) => (s.always ? sunText(s) : `Sunrise ${time(s.rise)}, sunset ${time(s.set)} (${hoursMinutes(s.length)} of daylight)`);

  // ---- Drawing ----

  // Moon disc with the lit part drawn from how far through its cycle it is.
  // Waxing is lit on the right as seen from the northern hemisphere (mirrored in the south).
  function moonIcon(m, cls = '') {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('class', `moon-icon ${cls}`.trim());
    svg.setAttribute('aria-hidden', 'true');
    const disc = document.createElementNS(SVG, 'circle');
    disc.setAttribute('cx', 10); disc.setAttribute('cy', 10); disc.setAttribute('r', 8.6);
    disc.setAttribute('class', 'moon-dark');
    svg.append(disc);
    const r = 8.6, k = m.lit;
    if (k > 0.985) {
      const lit = document.createElementNS(SVG, 'circle');
      lit.setAttribute('cx', 10); lit.setAttribute('cy', 10); lit.setAttribute('r', r);
      lit.setAttribute('class', 'moon-lit');
      svg.append(lit);
    } else if (k > 0.015) {
      const rx = (r * Math.abs(1 - 2 * k)).toFixed(2);
      const right = m.waxing !== south(); // which side is lit
      const outer = right ? 1 : 0;        // semicircle top -> bottom through the lit side
      const inner = (k < 0.5) === right ? 0 : 1; // terminator bottom -> top
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', `M10 ${10 - r} A${r} ${r} 0 0 ${outer} 10 ${10 + r} A${rx} ${r} 0 0 ${inner} 10 ${10 - r}Z`);
      path.setAttribute('class', 'moon-lit');
      svg.append(path);
    }
    return svg;
  }

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // Chip for the holiday list on day cards and the One-Page View.
  function seasonChip(date, tag = 'li') {
    const s = season(date);
    if (!s) return null;
    const chip = make(tag, 'holiday holiday-season', seasonText(s));
    chip.title = `${seasonName(s)}: ${dayTime(s.at)}`;
    return chip;
  }

  // "◐ Waxing Gibbous  ☀ 6:55 AM – 4:48 PM" line, or null when nothing is on.
  function line(date, { short = false } = {}) {
    const m = moon(date), s = sun(date);
    if (!m && !s) return null;
    const box = make('div', 'sky-line');
    if (m) {
      const part = make('span', 'sky-moon');
      part.append(moonIcon(m), make('span', 'sky-text', short ? null : m.name));
      part.title = moonTitle(m);
      box.append(part);
    }
    if (s) {
      const part = make('span', 'sky-sun', sunText(s));
      part.prepend(sunIcon());
      part.title = sunTitle(s);
      box.append(part);
    }
    return box;
  }

  function sunIcon() {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('class', 'sun-icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<path d="M2 14h16" /><path d="M5.5 14a4.5 4.5 0 0 1 9 0" /><path d="M10 4.5v2M4.2 7.4l1.4 1.4M15.8 7.4l-1.4 1.4" />';
    return svg;
  }

  // Month cell pieces: an icon by the day number, and a small sunrise/sunset line.
  function cellMoon(date) {
    const m = moon(date);
    if (!m) return null;
    const icon = moonIcon(m, m.major ? 'major' : '');
    const wrap = make('span', 'cell-moon');
    wrap.append(icon);
    wrap.title = moonTitle(m);
    return wrap;
  }
  function cellSun(date) {
    const s = sun(date);
    if (!s) return null;
    const el = make('span', 'cell-sun', s.always ? (s.always === 'up' ? 'Sun all day' : 'No sunrise') : `${time(s.rise)}–${time(s.set)}`);
    el.title = sunTitle(s);
    return el;
  }
  function cellSeason(date) {
    const s = season(date);
    if (!s) return null;
    const el = make('div', 'cell-holiday holiday-season', seasonText(s));
    el.title = `${seasonName(s)}: ${dayTime(s.at)}`;
    return el;
  }

  // Year view: only the four main phases and the seasons. Returns { marks: [svg], tips: [text] }.
  function yearMarks(date) {
    const marks = [], tips = [];
    const s = season(date);
    if (s) {
      const mark = make('span', 'yd-season');
      marks.push(mark);
      tips.push(`${seasonName(s)} ${time(s.at)}`);
    }
    const p = majorPhase(date);
    if (p) {
      const lit = { new: 0, first: 0.5, full: 1, last: 0.5 }[p.id];
      marks.push(moonIcon({ lit, waxing: p.id === 'first' }, `yd-moon phase-${p.id}`));
      tips.push(`${p.name} ${time(p.at)}`);
    }
    return { marks, tips };
  }

  // For "At a glance": today's sky and what's next.
  function glance(now) {
    const out = { moon: moon(now), sun: sun(now), nextPhase: null, nextSeason: null };
    const later = new Date(now.getTime() + 40 * 86400000);
    if (settings().moon) out.nextPhase = Sky.majorPhases(now, later)[0] || null;
    if (settings().seasons) {
      out.nextSeason = [...Sky.seasons(now.getFullYear()), ...Sky.seasons(now.getFullYear() + 1)].find((s) => s.at > now) || null;
    }
    return out;
  }

  const anyOn = () => { const s = settings(); return s.moon || s.seasons || (s.sun && !!s.place); };

  // ---- Change notices (only when Sun and Moon settings change) ----

  const listeners = new Set();
  let stamp = '';
  function checkChange() {
    const next = JSON.stringify(settings());
    if (next === stamp) return;
    stamp = next;
    for (const fn of listeners) fn();
  }

  // ---- Settings page ----

  const PAGE = 'sky';

  function renderSettings() {
    const s = settings();
    $('sky-moon').checked = s.moon;
    $('sky-seasons').checked = s.seasons;
    $('sky-sun').checked = s.sun;
    $('sky-place-box').classList.toggle('dim', !s.sun);
    if (document.activeElement !== $('sky-place')) $('sky-place').value = s.place && Places.find(s.place.label) ? s.place.label : '';
    if (document.activeElement !== $('sky-lat')) $('sky-lat').value = s.place ? s.place.lat : '';
    if (document.activeElement !== $('sky-lon')) $('sky-lon').value = s.place ? s.place.lon : '';
    const now = $('sky-place-now');
    if (!s.place) {
      now.textContent = 'No place chosen yet. Pick a city to see sunrise and sunset.';
      now.classList.add('past');
    } else {
      const today = Sky.sun(new Date(), s.place.lat, s.place.lon);
      now.textContent = `${s.place.label}: today ${today.always ? sunText(today).toLowerCase() : `sunrise ${time(today.rise)}, sunset ${time(today.set)} (${hoursMinutes(today.length)} of daylight)`}.`;
      now.classList.remove('past');
    }
    $('sky-coords-error').classList.add('hidden');
  }

  function choosePlace() {
    const p = Places.find($('sky-place').value.trim());
    if (!p) return;
    Store.updateSkySettings({ place: { label: p.label, lat: p.lat, lon: p.lon }, sun: true });
  }

  function useCoords() {
    const lat = Number($('sky-lat').value), lon = Number($('sky-lon').value);
    const bad = $('sky-coords-error');
    if ($('sky-lat').value === '' || $('sky-lon').value === '' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      bad.textContent = 'Latitude goes from -90 to 90 and longitude from -180 to 180 (west and south are negative).';
      bad.classList.remove('hidden');
      return;
    }
    const name = $('sky-place-name').value.trim();
    Store.updateSkySettings({ place: { label: name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon }, sun: true });
  }

  function init() {
    Store.onSettingsChange(() => { if (SettingsDialog.isShowing(PAGE)) renderSettings(); checkChange(); });
    stamp = JSON.stringify(settings());
  }

  // The Settings page (added after the others, so it comes later in the list).
  function initSettings() {
    const list = $('sky-places');
    list.replaceChildren(...Places.all.map((p) => { const o = document.createElement('option'); o.value = p.label; return o; }));
    $('sky-moon').addEventListener('change', (e) => Store.updateSkySettings({ moon: e.target.checked }));
    $('sky-seasons').addEventListener('change', (e) => Store.updateSkySettings({ seasons: e.target.checked }));
    $('sky-sun').addEventListener('change', (e) => Store.updateSkySettings({ sun: e.target.checked }));
    $('sky-place').addEventListener('change', choosePlace);
    $('sky-place').addEventListener('input', () => { if (Places.find($('sky-place').value.trim())) choosePlace(); });
    $('sky-use-coords').addEventListener('click', useCoords);
    SettingsDialog.addPage({ id: PAGE, label: 'Sun and Moon', panel: $('settings-sky'), onShow: renderSettings });
  }

  return {
    init, initSettings, onChange: (fn) => listeners.add(fn), anyOn,
    moon, sun, season, majorPhase, seasonName, seasonText, time, dayTime, hoursMinutes, moonTitle, sunTitle, sunText,
    moonIcon, sunIcon, seasonChip, line, cellMoon, cellSun, cellSeason, yearMarks, glance,
  };
})();
