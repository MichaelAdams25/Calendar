// Reads events from Google Calendar (read-only) and keeps a local cache so the
// last synced events still show when offline or at startup.
//
// Synced: every calendar that is ticked/visible in your Google Calendar, from
// 30 days ago to 180 days ahead, with repeating events expanded.

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { AuthError } = require('./auth');
const { CALENDAR_NAME } = require('./push');

const DAYS_BACK = 30;
const DAYS_AHEAD = 180;

function createSync({ auth, endpoints, dataDir = () => app.getPath('userData'), fetchImpl = fetch, onUpdate = () => {} }) {
  const cacheFile = () => path.join(dataDir(), 'google-events.json');

  let cache = { account: null, calendars: [], events: [], lastSync: null };
  let error = null;
  let running = null;

  try { cache = { ...cache, ...JSON.parse(fs.readFileSync(cacheFile(), 'utf8')) }; } catch { /* no cache yet */ }

  function writeCache() {
    const file = cacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(cache));
    fs.renameSync(`${file}.tmp`, file);
  }

  async function api(pathname, params = {}) {
    const url = new URL(endpoints.api + pathname);
    for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
    let token = await auth.accessToken();
    let res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) { // access token rejected: refresh once and retry
      token = await auth.accessToken({ forceRefresh: true });
      res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const reason = body.error && (body.error.message || body.error.status);
      if (res.status === 403 && /has not been used|is disabled/i.test(reason || '')) {
        throw new Error('The Google Calendar API is not enabled for your Google Cloud project. Enable it, wait a minute, then sync again.');
      }
      throw new Error(`Google Calendar request failed (${res.status}${reason ? `: ${reason}` : ''}).`);
    }
    return res.json();
  }

  async function allPages(pathname, params) {
    const items = [];
    let pageToken;
    do {
      const page = await api(pathname, { ...params, pageToken });
      items.push(...(page.items || []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return items;
  }

  function normalizeEvent(e, cal) {
    if (e.status === 'cancelled' || !e.start || !e.end) return null;
    const me = (e.attendees || []).find((a) => a.self);
    if (me && me.responseStatus === 'declined') return null;
    const allDay = !!e.start.date;
    return {
      id: `${cal.id}|${e.id}`,
      calendarId: cal.id,
      title: e.summary || '(No title)',
      allDay,
      start: allDay ? e.start.date : e.start.dateTime, // all-day: YYYY-MM-DD; timed: ISO with offset
      end: allDay ? e.end.date : e.end.dateTime,       // all-day end date is exclusive
      location: e.location || '',
      description: typeof e.description === 'string' ? e.description.slice(0, 2000) : '',
      // Set for each instance of a repeating Google event (same for all of them).
      seriesId: e.recurringEventId ? `${cal.id}|${e.recurringEventId}` : null,
    };
  }

  async function doSync() {
    const now = new Date();
    const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS_BACK).toISOString();
    const timeMax = new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAYS_AHEAD).toISOString();

    const list = await allPages('/users/me/calendarList', { minAccessRole: 'reader', maxResults: 250 });
    // Skip the app's own to-dos calendar, or every to-do would show up twice.
    const shown = list.filter((c) => (c.selected || c.primary) && !c.deleted && !c.hidden && c.summary !== CALENDAR_NAME);
    const primary = list.find((c) => c.primary);

    const calendars = shown.map((c) => ({
      id: c.id,
      name: c.summaryOverride || c.summary || c.id,
      color: c.backgroundColor || '#7aa7ff',
      primary: !!c.primary,
    }));

    const events = [];
    for (const cal of calendars) {
      const items = await allPages(`/calendars/${encodeURIComponent(cal.id)}/events`, {
        timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: 2500, showDeleted: 'false',
      });
      for (const e of items) {
        const ev = normalizeEvent(e, cal);
        if (ev) events.push(ev);
      }
    }

    cache = { account: primary ? primary.id : null, calendars, events, lastSync: Date.now() };
    writeCache();
  }

  // Runs one sync at a time; callers during a sync share its result.
  function syncNow() {
    if (!auth.isConnected()) return Promise.resolve();
    if (!running) {
      onUpdate(false);
      running = doSync()
        .then(() => { error = null; })
        .catch((err) => {
          error = err.message;
          if (err instanceof AuthError) clearCache();
          console.error('[google] sync failed:', err.message);
        })
        .finally(() => { running = null; onUpdate(true); });
    }
    return running;
  }

  function clearCache() {
    cache = { account: null, calendars: [], events: [], lastSync: null };
    try { fs.unlinkSync(cacheFile()); } catch { /* none */ }
  }

  return {
    syncNow,
    clearCache,
    events: () => ({ calendars: cache.calendars, events: cache.events }),
    info: () => ({ account: cache.account, lastSync: cache.lastSync, calendars: cache.calendars.length, events: cache.events.length, error, syncing: !!running }),
    clearError: () => { error = null; },
  };
}

module.exports = { createSync };
