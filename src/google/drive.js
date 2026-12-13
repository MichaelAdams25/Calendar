// The shared copy for syncing the PC and phone: one file, "daystar-sync.json", in the
// app's own hidden folder in Google Drive (appDataFolder). Only this Google Cloud
// project's apps can see that folder; it isn't in the person's Drive file list.
//
//   pull()                     -> { file: string|null, version: string|null }
//   push({ file, expectVersion }) -> { ok: true, version } | { conflict: true }
//     Writes only if the shared copy is still the version that was pulled (otherwise
//     the other device synced in between: pull and merge again).
//   removeShared()             -> deletes the shared copy (the devices keep their own data)
//
// The merging itself happens in the page (src/renderer/syncMerge.js, deviceSync.js).

const { AuthError } = require('./auth');

const FILE_NAME = 'daystar-sync.json';

function createDrive({ auth, endpoints, fetchImpl = fetch }) {
  async function call(method, url, { body, headers } = {}) {
    const send = async (token) => fetchImpl(url, { method, headers: { Authorization: `Bearer ${token}`, ...(headers || {}) }, body });
    let res = await send(await auth.accessToken());
    if (res.status === 401) res = await send(await auth.accessToken({ forceRefresh: true }));
    return res;
  }

  async function failure(res, what) {
    const body = await res.json().catch(() => ({}));
    const reason = body.error && (body.error.message || body.error.status);
    if (res.status === 403 && /has not been used|is disabled/i.test(reason || '')) {
      return new Error('The Google Drive API is not enabled for your Google Cloud project. Enable it (APIs & Services > Library > Google Drive API), wait a minute, then sync again.');
    }
    if (res.status === 403 && /insufficient|scope/i.test(reason || '')) {
      return new Error('Syncing needs one more Google permission. Reconnect Google and allow the app to keep its own data in your Google Drive.');
    }
    return new Error(`${what} failed (${res.status}${reason ? `: ${reason}` : ''}).`);
  }

  async function find() {
    const url = new URL(`${endpoints.drive}/files`);
    url.search = new URLSearchParams({ spaces: 'appDataFolder', q: `name = '${FILE_NAME}' and trashed = false`, fields: 'files(id,version,modifiedTime)', pageSize: '10' }).toString();
    const res = await call('GET', url.toString());
    if (!res.ok) throw await failure(res, 'Looking for the shared copy');
    const files = (await res.json()).files || [];
    // Normally one; if two ever appear (two first syncs at once), use the newest.
    files.sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));
    return files[0] || null;
  }

  async function pull() {
    await auth.ready;
    if (!auth.isConnected()) throw new AuthError('Not connected to Google.');
    const f = await find();
    if (!f) return { file: null, version: null };
    const res = await call('GET', `${endpoints.drive}/files/${encodeURIComponent(f.id)}?alt=media`);
    if (!res.ok) throw await failure(res, 'Reading the shared copy');
    return { file: await res.text(), version: String(f.version) };
  }

  async function push({ file, expectVersion }) {
    await auth.ready;
    if (!auth.isConnected()) throw new AuthError('Not connected to Google.');
    if (typeof file !== 'string') throw new Error('Nothing to send.');
    const f = await find();
    if ((f ? String(f.version) : null) !== (expectVersion || null)) return { conflict: true };
    let res;
    if (!f) {
      const boundary = `daystar${Date.now().toString(36)}`;
      const meta = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' });
      const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${file}\r\n--${boundary}--`;
      res = await call('POST', `${endpoints.upload}/files?uploadType=multipart&fields=id,version`, { body, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` } });
    } else {
      res = await call('PATCH', `${endpoints.upload}/files/${encodeURIComponent(f.id)}?uploadType=media&fields=id,version`, { body: file, headers: { 'Content-Type': 'application/json' } });
    }
    if (!res.ok) throw await failure(res, 'Saving the shared copy');
    return { ok: true, version: String((await res.json()).version) };
  }

  async function removeShared() {
    await auth.ready;
    const f = await find();
    if (!f) return { ok: true };
    const res = await call('DELETE', `${endpoints.drive}/files/${encodeURIComponent(f.id)}`);
    if (res.ok || res.status === 404) return { ok: true };
    throw await failure(res, 'Deleting the shared copy');
  }

  return { pull, push, removeShared, FILE_NAME };
}

module.exports = { createDrive, FILE_NAME };
