// Google sign-in for a desktop app (OAuth 2.0 with PKCE and a loopback redirect).
//
// How it works:
//  1. The app opens Google's sign-in page in your normal web browser.
//  2. You sign in there and allow read-only calendar access. The app never
//     sees your password.
//  3. Google sends the browser back to a tiny one-time web server on
//     127.0.0.1 (this computer only), which hands the app a one-time code.
//  4. The app swaps that code for tokens and stores them encrypted with
//     Windows' own per-user encryption (Electron safeStorage / DPAPI).
//
// Needs your own OAuth client ("Desktop app") from Google Cloud: see
// docs/google-setup.md. Its JSON is imported into the user-data folder.

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
// Lets the app create its own calendar and manage events in it, and nothing else
// (it can't change your other calendars). Used to send to-dos to Google.
const WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
// The app's own hidden folder in Google Drive (not your Drive files), where the PC and
// phone keep their shared copy of the to-dos. Optional, like WRITE_SCOPE.
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

const DEFAULT_ENDPOINTS = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  api: 'https://www.googleapis.com/calendar/v3',
  drive: 'https://www.googleapis.com/drive/v3',
  upload: 'https://www.googleapis.com/upload/drive/v3',
};

class AuthError extends Error {} // the saved sign-in is gone or no longer valid

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function createAuth({ openExternal, endpoints = DEFAULT_ENDPOINTS, dataDir = () => app.getPath('userData'), fetchImpl = fetch, bundledClient = null }) {
  const clientFile = () => path.join(dataDir(), 'google-client.json');
  const tokenFile = () => path.join(dataDir(), 'google-token.bin');

  let tokens = null;
  let pendingLogin = null;
  let refreshing = null;

  // ---- OAuth client (from Google Cloud) ----

  function parseClient(raw) {
    const c = raw && (raw.installed || raw);
    if (!c || typeof c.client_id !== 'string' || !c.client_id.endsWith('.apps.googleusercontent.com')) return null;
    return { client_id: c.client_id, client_secret: typeof c.client_secret === 'string' ? c.client_secret : undefined };
  }

  // The client file the person imported wins; otherwise the one shipped with the app
  // (`bundledClient`: a function returning its path) so nobody has to set up Google Cloud.
  function readFrom(file) {
    try { return parseClient(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return null; }
  }
  const readOwnClient = () => readFrom(clientFile());
  const readBundledClient = () => { try { return bundledClient ? readFrom(bundledClient()) : null; } catch { return null; } };
  const readClient = () => readOwnClient() || readBundledClient();

  function importClient(filePath) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { throw new Error("That file couldn't be read as JSON."); }
    if (raw && raw.web) throw new Error('That is a "Web application" client. In Google Cloud, create a client of type "Desktop app" and download its JSON.');
    const client = parseClient(raw);
    if (!client) throw new Error("That doesn't look like a Google OAuth client file (it should contain a client_id ending in .apps.googleusercontent.com).");
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(clientFile(), JSON.stringify({ installed: client }, null, 2));
  }

  // ---- Encrypted token storage ----

  // Read the saved sign-in once at startup; `ready` resolves when done.
  const ready = (async () => {
    try {
      const { result } = await safeStorage.decryptStringAsync(await fs.promises.readFile(tokenFile()));
      tokens = JSON.parse(result);
    } catch {
      tokens = null; // none saved, or unreadable (e.g. copied from another Windows account)
    }
  })();

  async function saveTokens(t) {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error("Windows secure storage isn't available, so the sign-in can't be saved safely.");
    const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(t));
    await fs.promises.mkdir(dataDir(), { recursive: true });
    await fs.promises.writeFile(`${tokenFile()}.tmp`, encrypted);
    await fs.promises.rename(`${tokenFile()}.tmp`, tokenFile());
    tokens = t;
  }

  function clearTokens() {
    tokens = null;
    try { fs.unlinkSync(tokenFile()); } catch { /* already gone */ }
  }

  async function postForm(url, fields) {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) if (v != null) body.set(k, v);
    return fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  }

  // ---- Sign-in ----

  function listenLoopback() {
    return new Promise((resolve, reject) => {
      const server = http.createServer();
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
    });
  }

  function replyPage(res, ok, message) {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Daystar Calendar</title>
<style>body{font-family:"Segoe UI",system-ui,sans-serif;background:#1e1f24;color:#e8e9ed;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
div{background:#26282f;border:1px solid #3a3e49;border-radius:12px;padding:28px 36px;max-width:440px;text-align:center}
h1{font-size:20px;font-weight:500;color:${ok ? '#8de6a2' : '#ff8a8a'}}p{color:#a9b0bd}</style></head>
<body><div><h1>${ok ? 'Connected to Google Calendar' : 'Sign-in did not complete'}</h1><p>${escapeHtml(message)}</p></div></body></html>`;
    res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  }

  async function exchangeCode(code, client, verifier, redirectUri) {
    const res = await postForm(endpoints.token, {
      client_id: client.client_id,
      client_secret: client.client_secret,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Google refused the sign-in (${body.error_description || body.error || res.status}).`);
    if (!body.refresh_token) throw new Error("Google didn't return a lasting sign-in. Remove the app's access at myaccount.google.com/permissions and connect again.");
    const granted = String(body.scope || '').split(' ');
    if (!granted.includes(SCOPE)) throw new Error('Calendar access was not granted. Connect again and tick the box allowing the app to see your calendars.');
    await saveTokens({
      refresh_token: body.refresh_token,
      access_token: body.access_token,
      expires_at: Date.now() + Math.max(0, (body.expires_in || 3600) - 60) * 1000,
      scopes: granted, // remember what was allowed (write access is optional)
    });
  }

  async function login() {
    const client = readClient();
    if (!client) throw new Error('Import your Google client file first.');
    if (pendingLogin) pendingLogin.cancel();

    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const { server, port } = await listenLoopback();
    const redirectUri = `http://127.0.0.1:${port}`;

    const url = new URL(endpoints.auth);
    url.search = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: `${SCOPE} ${WRITE_SCOPE} ${DRIVE_SCOPE}`,
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'consent',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    }).toString();

    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        server.close();
        pendingLogin = null;
        if (err) reject(err); else resolve();
      };
      const timer = setTimeout(() => finish(new Error('Sign-in timed out. Try connecting again.')), LOGIN_TIMEOUT_MS);
      pendingLogin = { cancel: () => finish(new Error('Sign-in cancelled.')) };

      server.on('request', async (req, res) => {
        const u = new URL(req.url, redirectUri);
        if (u.pathname !== '/') { res.writeHead(404).end(); return; }
        if (u.searchParams.get('state') !== state) {
          replyPage(res, false, "This sign-in link doesn't belong to the current attempt. Start again from Daystar Calendar.");
          return; // ignore stray requests; keep waiting for the real one
        }
        const error = u.searchParams.get('error');
        if (error) {
          const msg = error === 'access_denied' ? 'Access was not granted.' : `Google returned an error: ${error}.`;
          replyPage(res, false, msg);
          finish(new Error(msg));
          return;
        }
        try {
          await exchangeCode(u.searchParams.get('code'), client, verifier, redirectUri);
          replyPage(res, true, 'You can close this tab and go back to Daystar Calendar.');
          finish();
        } catch (err) {
          replyPage(res, false, err.message);
          finish(err);
        }
      });

      Promise.resolve(openExternal(url.toString())).catch((err) => finish(err));
    });
  }

  function cancelLogin() { if (pendingLogin) pendingLogin.cancel(); }

  // ---- Access tokens for API calls ----

  async function accessToken({ forceRefresh = false } = {}) {
    await ready;
    const t = tokens;
    if (!t) throw new AuthError('Not connected to Google Calendar.');
    if (!forceRefresh && t.access_token && Date.now() < t.expires_at) return t.access_token;
    if (!refreshing) {
      refreshing = (async () => {
        const client = readClient();
        if (!client) throw new AuthError('The Google client file is missing. Import it again.');
        const res = await postForm(endpoints.token, {
          client_id: client.client_id,
          client_secret: client.client_secret,
          refresh_token: t.refresh_token,
          grant_type: 'refresh_token',
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (body.error === 'invalid_grant') {
            clearTokens();
            throw new AuthError('Your Google sign-in expired or was removed. Connect again.');
          }
          throw new Error(`Couldn't refresh the Google sign-in (${body.error || res.status}).`);
        }
        const next = { ...t, access_token: body.access_token, expires_at: Date.now() + Math.max(0, (body.expires_in || 3600) - 60) * 1000 };
        if (body.refresh_token) next.refresh_token = body.refresh_token;
        if (body.scope) next.scopes = String(body.scope).split(' ');
        await saveTokens(next);
        return next.access_token;
      })().finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  // Revoke at Google (best effort) and forget the tokens locally.
  async function logout() {
    await ready;
    const t = tokens;
    clearTokens();
    if (t && t.refresh_token) {
      try { await postForm(endpoints.revoke, { token: t.refresh_token }); } catch { /* offline: local sign-out still happens */ }
    }
  }

  return {
    ready,
    importClient,
    isConfigured: () => !!readClient(),
    // 'own' (imported by the person), 'bundled' (shipped with the app) or null.
    clientSource: () => (readOwnClient() ? 'own' : readBundledClient() ? 'bundled' : null),
    isConnected: () => !!tokens, // valid once `ready` has resolved
    // Allowed to send to-dos to Google? (Sign-ins from before this existed need to reconnect.)
    canWrite: () => !!(tokens && Array.isArray(tokens.scopes) && tokens.scopes.includes(WRITE_SCOPE)),
    // Allowed to keep the shared copy for syncing devices in the app's Drive folder?
    canSync: () => !!(tokens && Array.isArray(tokens.scopes) && tokens.scopes.includes(DRIVE_SCOPE)),
    login,
    cancelLogin,
    isLoginPending: () => !!pendingLogin,
    accessToken,
    logout,
  };
}

module.exports = { createAuth, AuthError, DEFAULT_ENDPOINTS, SCOPE, WRITE_SCOPE, DRIVE_SCOPE };
