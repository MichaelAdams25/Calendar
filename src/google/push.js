// Sends to-dos to Google Calendar (app -> Google, one way).
//
// The page works out *what* changed (see src/renderer/googlePush.js) and sends
// a short list of operations; this file performs them:
//   { op: 'upsert', key, eventId?, event }  -> update the event, or create it if missing
//   { op: 'delete', key, eventId }          -> delete the event (already gone is fine)
//
// Everything goes into one calendar the app creates in your Google account
// ("To-dos (Calendar app)"). With the calendar.app.created permission the app
// can only touch calendars it created, never your other calendars.
//
// Getting an access token is left to `auth.accessToken()`, so the sign-in
// method can be swapped (e.g. for Auth0) without changing this file.

const { AuthError } = require('./auth');

const CALENDAR_NAME = 'To-dos (Calendar app)';

class CalendarGone extends Error {}

function createPush({ auth, endpoints, fetchImpl = fetch }) {
  async function call(method, pathname, body) {
    const url = endpoints.api + pathname;
    const send = async (token) => fetchImpl(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let res = await send(await auth.accessToken());
    if (res.status === 401) res = await send(await auth.accessToken({ forceRefresh: true }));
    return res;
  }

  async function fail(res, what) {
    const body = await res.json().catch(() => ({}));
    const reason = body.error && (body.error.message || body.error.status);
    const err = new Error(`${what} failed (${res.status}${reason ? `: ${reason}` : ''}).`);
    err.status = res.status;
    // Rate limits and server trouble: stop this round and try again later.
    err.retryLater = res.status === 429 || res.status >= 500 || (res.status === 403 && /rate|quota/i.test(reason || ''));
    return err;
  }

  async function createCalendar(timeZone) {
    const res = await call('POST', '/calendars', { summary: CALENDAR_NAME, description: 'To-dos sent from the Calendar desktop app. Changes made here are not copied back.', timeZone });
    if (!res.ok) throw await fail(res, 'Creating the to-dos calendar');
    return (await res.json()).id;
  }

  const eventsPath = (cal) => `/calendars/${encodeURIComponent(cal)}/events`;

  async function insert(cal, event) {
    const res = await call('POST', eventsPath(cal), event);
    if (res.status === 404) throw new CalendarGone();
    if (!res.ok) throw await fail(res, `Adding "${event.summary}"`);
    return (await res.json()).id;
  }

  async function runOp(cal, op) {
    if (op.op === 'delete') {
      if (!op.eventId) return { key: op.key, ok: true };
      const res = await call('DELETE', `${eventsPath(cal)}/${encodeURIComponent(op.eventId)}`);
      if (res.ok || res.status === 404 || res.status === 410) return { key: op.key, ok: true };
      throw await fail(res, 'Removing an event');
    }
    if (op.eventId) {
      const res = await call('PUT', `${eventsPath(cal)}/${encodeURIComponent(op.eventId)}`, op.event);
      if (res.ok) return { key: op.key, ok: true, eventId: (await res.json()).id };
      if (res.status !== 404 && res.status !== 410) throw await fail(res, `Updating "${op.event.summary}"`);
      // The event was deleted in Google: add it again.
    }
    return { key: op.key, ok: true, eventId: await insert(cal, op.event) };
  }

  // Returns { calendarId, results: [{ key, ok, eventId?, error? }], calendarGone?, error?, retryLater? }
  async function push({ calendarId, ops, timeZone }) {
    await auth.ready;
    if (!auth.isConnected()) return { results: [], error: 'Not connected to Google Calendar.' };
    if (!auth.canWrite()) return { results: [], error: 'needs-permission' };
    const results = [];
    try {
      const cal = calendarId || await createCalendar(timeZone);
      for (const op of ops) {
        try {
          results.push(await runOp(cal, op));
        } catch (err) {
          if (err instanceof CalendarGone) return { calendarId: null, results, calendarGone: true };
          if (err instanceof AuthError) throw err;
          results.push({ key: op.key, ok: false, error: err.message });
          if (err.retryLater) return { calendarId: cal, results, error: err.message, retryLater: true };
        }
      }
      return { calendarId: cal, results };
    } catch (err) {
      return { calendarId, results, error: err.message, retryLater: !(err instanceof AuthError) };
    }
  }

  // Remove the app's calendar (and all its events) from Google.
  async function removeCalendar(calendarId) {
    await auth.ready;
    if (!calendarId || !auth.canWrite()) return { ok: true };
    const res = await call('DELETE', `/calendars/${encodeURIComponent(calendarId)}`);
    if (res.ok || res.status === 404 || res.status === 410) return { ok: true };
    return { ok: false, error: (await fail(res, 'Removing the to-dos calendar')).message };
  }

  return { push, removeCalendar, CALENDAR_NAME };
}

module.exports = { createPush, CALENDAR_NAME };
