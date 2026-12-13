// Weather forecast for the Days view, from Open-Meteo (https://open-meteo.com):
// free, no account or key. Only the coordinates (rounded to 2 decimals, about 1 km)
// and the unit are sent; nothing else about the user.
//
// IPC weather:get { lat, lon, unit: 'f'|'c' } ->
//   { days: { 'YYYY-MM-DD': { hi, lo, rain (0-100 or null), code (WMO weather code) } },
//     fetchedAt, error? }
// The answer is cached in weather.json in the data folder and reused for an hour,
// so the page can ask as often as it likes. If the service can't be reached, the
// last forecast is returned with `error`.

const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const FRESH_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 15000;

function registerWeather({ fetchImpl = fetch, endpoint = ENDPOINT } = {}) {
  const file = () => path.join(app.getPath('userData'), 'weather.json');
  let cache = null; // { key, fetchedAt, days }
  let pending = null;

  try { cache = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { cache = null; }

  const round = (n) => Math.round(Number(n) * 100) / 100;

  async function download(lat, lon, unit) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
      temperature_unit: unit === 'c' ? 'celsius' : 'fahrenheit',
      timezone: 'auto', // days are the place's own calendar days
      past_days: '1',
      forecast_days: '16',
    }).toString();
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`The weather service answered ${res.status}.`);
    const body = await res.json();
    const d = body && body.daily;
    if (!d || !Array.isArray(d.time)) throw new Error('The weather service sent something unexpected.');
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const days = {};
    d.time.forEach((iso, i) => {
      if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const hi = num(d.temperature_2m_max && d.temperature_2m_max[i]);
      const lo = num(d.temperature_2m_min && d.temperature_2m_min[i]);
      if (hi == null || lo == null) return;
      const rain = num(d.precipitation_probability_max && d.precipitation_probability_max[i]);
      const code = num(d.weather_code && d.weather_code[i]);
      days[iso] = { hi: Math.round(hi), lo: Math.round(lo), rain: rain == null ? null : Math.round(rain), code };
    });
    return days;
  }

  async function get(query) {
    const lat = round(query && query.lat), lon = round(query && query.lon);
    const unit = query && query.unit === 'c' ? 'c' : 'f';
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { days: {}, error: 'No place chosen.' };
    const key = `${lat}|${lon}|${unit}`;
    const force = !!(query && query.force);
    if (!force && cache && cache.key === key && Date.now() - cache.fetchedAt < FRESH_MS) return { days: cache.days, fetchedAt: cache.fetchedAt };
    if (pending && pending.key === key) return pending.promise;

    const promise = (async () => {
      try {
        const days = await download(lat, lon, unit);
        cache = { key, fetchedAt: Date.now(), days };
        fs.promises.writeFile(file(), JSON.stringify(cache)).catch((err) => console.error('[weather] could not save', err.message));
        return { days, fetchedAt: cache.fetchedAt };
      } catch (err) {
        const message = err && err.name === 'TimeoutError' ? 'The weather service didn\'t answer.' : (err && err.message) || 'No forecast right now.';
        console.error('[weather]', message);
        // Keep showing the last forecast for this place, if there is one.
        return cache && cache.key === key ? { days: cache.days, fetchedAt: cache.fetchedAt, error: message } : { days: {}, error: message };
      } finally {
        pending = null;
      }
    })();
    pending = { key, promise };
    return promise;
  }

  ipcMain.handle('weather:get', (_e, query) => get(query));
  return { get };
}

module.exports = { registerWeather };
