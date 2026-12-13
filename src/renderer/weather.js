// Weather on the day cards (Days view only): high and low temperature and the
// chance of rain, for the place chosen in Settings > Sun and Moon.
//
// Store.settings().weather = { enabled (off at first), unit: 'f' (default) | 'c' }.
// The forecast comes from the main process (src/weather.js, Open-Meteo), which
// covers yesterday to about 15 days ahead and caches it for an hour; days
// outside that show nothing. Refreshed every hour, on resume and when back online.

const Weather = (() => {
  const api = window.calendarApi && window.calendarApi.weather;
  const SVG = 'http://www.w3.org/2000/svg';
  const REFRESH_MS = 60 * 60 * 1000;

  let days = {};
  let error = null;
  let fetchedAt = null;
  let version = 0;
  const listeners = new Set();

  const settings = () => Store.settings().weather;
  const place = () => Store.settings().sky.place;
  const on = () => !!(api && settings().enabled && place());

  // WMO weather codes, in plain words.
  const CODES = [
    [[0], 'Clear', 'sun'], [[1], 'Mostly clear', 'sun'], [[2], 'Partly cloudy', 'part'], [[3], 'Cloudy', 'cloud'],
    [[45, 48], 'Fog', 'cloud'], [[51, 53, 55, 56, 57], 'Drizzle', 'rain'], [[61, 63, 65, 66, 67], 'Rain', 'rain'],
    [[71, 73, 75, 77], 'Snow', 'snow'], [[80, 81, 82], 'Showers', 'rain'], [[85, 86], 'Snow showers', 'snow'],
    [[95, 96, 99], 'Thunderstorms', 'storm'],
  ];
  const describe = (code) => { const hit = CODES.find(([list]) => list.includes(code)); return hit ? { text: hit[1], icon: hit[2] } : { text: '', icon: 'part' }; };

  async function refresh(force = false) {
    if (!on()) return;
    const p = place();
    const answer = await api.get({ lat: p.lat, lon: p.lon, unit: settings().unit, force });
    days = (answer && answer.days) || {};
    error = (answer && answer.error) || null;
    fetchedAt = (answer && answer.fetchedAt) || null;
    version++;
    for (const fn of listeners) fn();
  }

  function forDay(date) {
    if (!on()) return null;
    return days[Dates.iso(date)] || null;
  }

  // Small drawn icons, so they match the rest of the app (no emoji).
  const ICONS = {
    sun: '<circle cx="10" cy="10" r="3.6" class="w-sun" /><path class="w-ray" d="M10 2.2v2.2M10 15.6v2.2M2.2 10h2.2M15.6 10h2.2M4.5 4.5l1.6 1.6M13.9 13.9l1.6 1.6M4.5 15.5l1.6-1.6M13.9 6.1l1.6-1.6" />',
    part: '<circle cx="7.5" cy="7.5" r="3.2" class="w-sun" /><path class="w-cloud" d="M6.5 16h8a3 3 0 0 0 0-6 4.2 4.2 0 0 0-8 1.2 2.4 2.4 0 0 0 0 4.8z" />',
    cloud: '<path class="w-cloud" d="M5.5 15.5h9a3.3 3.3 0 0 0 0-6.6 4.6 4.6 0 0 0-8.9 1.3 2.7 2.7 0 0 0-.1 5.3z" />',
    rain: '<path class="w-cloud" d="M5.5 12.5h9a3.1 3.1 0 0 0 0-6.2 4.4 4.4 0 0 0-8.5 1.2 2.5 2.5 0 0 0-.5 5z" /><path class="w-drop" d="M7 14.5l-1 2.5M10.5 14.5l-1 2.5M14 14.5l-1 2.5" />',
    snow: '<path class="w-cloud" d="M5.5 12.5h9a3.1 3.1 0 0 0 0-6.2 4.4 4.4 0 0 0-8.5 1.2 2.5 2.5 0 0 0-.5 5z" /><path class="w-flake" d="M7 15.5h.01M10.5 16.5h.01M14 15.5h.01" />',
    storm: '<path class="w-cloud" d="M5.5 12.5h9a3.1 3.1 0 0 0 0-6.2 4.4 4.4 0 0 0-8.5 1.2 2.5 2.5 0 0 0-.5 5z" /><path class="w-bolt" d="M10.5 12.5l-2 3h3l-2 3" />',
    drop: '<path class="w-drop-fill" d="M10 3.5c2.5 3.4 4.2 5.9 4.2 8.1a4.2 4.2 0 0 1-8.4 0c0-2.2 1.7-4.7 4.2-8.1z" />',
  };
  function icon(name, cls = '') {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('class', `weather-icon ${cls}`.trim());
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = ICONS[name];
    return svg;
  }

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // "☁ 58° / 44°  💧 20%" for a day card, or null.
  function line(date) {
    const w = forDay(date);
    if (!w) return null;
    const unit = settings().unit === 'c' ? 'C' : 'F';
    const { text, icon: iconName } = describe(w.code);
    const box = make('div', 'weather-line');
    const temps = make('span', 'weather-temps');
    temps.append(icon(iconName), make('span', 'weather-hi', `${w.hi}°`), make('span', 'weather-sep', '/'), make('span', 'weather-lo', `${w.lo}°`));
    box.append(temps);
    if (w.rain != null) {
      const rain = make('span', `weather-rain${w.rain >= 50 ? ' likely' : ''}`);
      rain.append(icon('drop', 'drop'), make('span', 'weather-rain-text', `${w.rain}%`), make('span', 'weather-word', ' rain'));
      box.append(rain);
    }
    box.title = `${text ? `${text}. ` : ''}High ${w.hi}°${unit}, low ${w.lo}°${unit}${w.rain != null ? `, ${w.rain}% chance of rain` : ''}.\nForecast from Open-Meteo for ${place().label}.`;
    return box;
  }

  // ---- Settings (on the Sun and Moon page, which has the place) ----

  const $ = (id) => document.getElementById(id);
  function renderSettings() {
    $('weather-enabled').checked = settings().enabled;
    for (const r of document.querySelectorAll('input[name="weather-unit"]')) r.checked = r.value === settings().unit;
    const note = $('weather-status');
    if (!settings().enabled) note.textContent = '';
    else if (!place()) note.textContent = 'Choose your location above to see the forecast.';
    else if (error) note.textContent = `${error}${fetchedAt ? ' Showing the last forecast.' : ''}`;
    else if (fetchedAt) note.textContent = `Forecast updated ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(fetchedAt)}.`;
    else note.textContent = 'Getting the forecast…';
    note.classList.toggle('past', !!(settings().enabled && (!place() || error)));
  }

  function init() {
    if (!api) { $('weather-box').classList.add('hidden'); return; }
    $('weather-enabled').addEventListener('change', (e) => Store.updateWeatherSettings({ enabled: e.target.checked }));
    for (const r of document.querySelectorAll('input[name="weather-unit"]')) {
      r.addEventListener('change', () => { if (r.checked) Store.updateWeatherSettings({ unit: r.value }); });
    }
    let stamp = '';
    Store.onSettingsChange(() => {
      const p = place();
      const next = `${settings().enabled}|${settings().unit}|${p ? `${p.lat},${p.lon}` : ''}`;
      if (next !== stamp) {
        stamp = next;
        if (on()) refresh(); else { days = {}; version++; for (const fn of listeners) fn(); }
      }
      renderSettings();
    });
    listeners.add(renderSettings);
    const p = place();
    stamp = `${settings().enabled}|${settings().unit}|${p ? `${p.lat},${p.lon}` : ''}`;
    setInterval(() => refresh(), REFRESH_MS);
    window.addEventListener('online', () => refresh());
    if (window.calendarApi && window.calendarApi.onClockResync) window.calendarApi.onClockResync(() => refresh());
    refresh();
    renderSettings();
  }

  return { init, forDay, line, refresh, onChange: (fn) => listeners.add(fn), get version() { return version; } };
})();
