// "A new version is available": asks GitHub for the newest published release of
// Daystar Calendar and compares it with this copy's version. It never downloads or
// installs anything; the page only offers a link to the release page.
//
// Privacy: one request a day (or when the user clicks Check now) to GitHub's public
// API for the latest release. Nothing about the user or their to-dos is sent.
// With "Prevent the app from updating or looking for updates." on (`disabled`),
// no request is made at all, whatever the page asks.
//
// No Electron here, so it can be tested in Node (tools/test-updates.js);
// src/updates.js wires it to IPC.

const fs = require('fs');

const REPO = 'MichaelAdams25/Calendar';
const ENDPOINT = `https://api.github.com/repos/${REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${REPO}/releases`;
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 15000;

// "v1.2.3", "1.2", "1.2.3-beta" -> [1, 2, 3] (pre-release labels are ignored), or null.
function parseVersion(text) {
  const m = /^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)] : null;
}

// 1 if a is newer, -1 if older, 0 if the same (or either can't be read).
function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

// Only links to this app's own release pages are ever opened.
const safeLink = (url) => typeof url === 'string' && url.startsWith(`${RELEASES_PAGE}/`) && !/[\s"'<>]/.test(url);

// GitHub's release JSON -> { version, name, url, publishedAt } with plain, checked values, or null.
function fromRelease(json) {
  if (!json || typeof json !== 'object' || json.draft || json.prerelease) return null;
  const v = parseVersion(json.tag_name);
  if (!v) return null;
  return {
    version: v.join('.'),
    name: typeof json.name === 'string' ? json.name.slice(0, 120) : '',
    url: safeLink(json.html_url) ? json.html_url : RELEASES_PAGE,
    publishedAt: typeof json.published_at === 'string' ? json.published_at.slice(0, 40) : '',
  };
}

function createUpdates({ current, file, fetchImpl = fetch, endpoint = ENDPOINT, now = () => Date.now() }) {
  let config = { disabled: false, lastChecked: 0, latest: null, skipped: '', error: '' };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    config = {
      disabled: saved.disabled === true,
      lastChecked: Number(saved.lastChecked) || 0,
      latest: saved.latest && parseVersion(saved.latest.version) ? { ...saved.latest, url: safeLink(saved.latest.url) ? saved.latest.url : RELEASES_PAGE } : null,
      skipped: typeof saved.skipped === 'string' ? saved.skipped : '',
      error: '',
    };
  } catch { /* first run */ }

  const save = () => {
    const { error, ...keep } = config;
    try { fs.writeFileSync(file, JSON.stringify(keep, null, 2)); } catch (err) { console.error('[updates] could not save', err.message); }
  };

  function status() {
    const newer = !config.disabled && !!config.latest && compareVersions(config.latest.version, current) > 0;
    return {
      current,
      disabled: config.disabled,
      lastChecked: config.lastChecked || null,
      latest: config.disabled ? null : config.latest,
      newer,
      skipped: config.skipped,
      error: config.disabled ? '' : config.error,
    };
  }

  let pending = null;
  async function check({ force = false } = {}) {
    if (config.disabled) return status(); // no network contact at all
    if (!force && config.lastChecked && now() - config.lastChecked < CHECK_EVERY_MS) return status();
    if (pending) return pending;
    pending = (async () => {
      try {
        const res = await fetchImpl(endpoint, {
          headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Daystar-Calendar-update-check' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.status === 404) config.latest = null; // nothing published yet
        else if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
        else {
          const latest = fromRelease(await res.json());
          if (!latest) throw new Error('GitHub sent something unexpected.');
          config.latest = latest;
        }
        config.lastChecked = now();
        config.error = '';
        save();
      } catch (err) {
        config.error = err && err.name === 'TimeoutError' ? 'GitHub didn\'t answer.' : (err && err.message) || 'Couldn\'t check for updates.';
        console.error('[updates]', config.error);
      } finally {
        pending = null;
      }
      return status();
    })();
    return pending;
  }

  function setDisabled(on) {
    config.disabled = !!on;
    config.error = '';
    if (config.disabled) config.latest = null; // forget what was found
    save();
    return status();
  }

  function skip(version) {
    config.skipped = parseVersion(version) ? String(version) : '';
    save();
    return status();
  }

  // The page to open for the newest version (always one of this app's release pages).
  const link = () => (config.latest && safeLink(config.latest.url) ? config.latest.url : RELEASES_PAGE);

  return { status, check, setDisabled, skip, link };
}

module.exports = { createUpdates, compareVersions, parseVersion, fromRelease, safeLink, ENDPOINT, RELEASES_PAGE, CHECK_EVERY_MS };
