// Keeping the PC and phone in step (Settings > Sync). Off until switched on.
//
// Both devices sync through one shared copy in the app's own hidden Google Drive
// folder (calendarApi.sync: pull / push, plus the last agreed copy, the "base").
// A sync: pull the shared copy, merge it with this device's to-dos against the base
// (syncMerge.js: one record and one detail at a time, newest wins only when both
// devices changed the same detail), take in the result, and push it back if it
// differs. If the other device pushed in between, start again.
//
// Shared: categories, to-dos, repeating to-dos, hidden Google events. Not shared:
// settings, reminder history, snoozes, Focus progress, Google sending records.
//
// When: at start, shortly after a change, when the app comes back, every 15 minutes,
// and with "Sync now". The page works the same on the phone, which supplies its own
// calendarApi.sync.

const DeviceSync = (() => {
  const api = window.calendarApi && window.calendarApi.sync;
  const FORMAT = 1;
  const AFTER_CHANGE_MS = 20 * 1000;
  const EVERY_MS = 15 * 60 * 1000;
  const MAX_TRIES = 3;
  const relFmt = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

  let status = null;   // from calendarApi.sync.status()
  let running = null;  // the sync in progress
  let again = false;   // something changed during it
  let applying = false; // taking in a merged copy (not a change of ours)
  let soon = null;
  let body = null;

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (text, onClick, cls = 'g-btn') => {
    const b = make('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };
  const errorText = (r) => (r && (r.error || r.message)) || 'Sync failed.';
  const otherDevice = () => (status && status.device === 'phone' ? 'PC' : 'phone');
  const ready = () => !!(api && status && status.enabled && status.connected && status.canSync);

  function readShared(text) {
    let doc;
    try { doc = JSON.parse(text); } catch { throw new Error('The shared copy in Google Drive is damaged, so nothing was changed. "Start over" below replaces it with this device\'s to-dos.'); }
    if (!doc || typeof doc !== 'object' || !doc.shared) throw new Error('The shared copy in Google Drive isn\'t one this app made, so nothing was changed.');
    if (Number(doc.format) > FORMAT) throw new Error('The shared copy was saved by a newer version of the app. Update this one first; nothing was changed.');
    return doc.shared;
  }

  async function once() {
    status = await api.status();
    if (!ready()) return;
    try {
      for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
        const startVersion = Store.version;
        const local = Store.sharedSnapshot();
        const pulled = await api.pull();
        if (pulled.error) throw pulled;
        const remote = pulled.file ? readShared(pulled.file) : null;
        const baseText = await api.loadBase();
        let base = null;
        try { base = baseText ? JSON.parse(baseText) : null; } catch { base = null; }
        const merged = SyncMerge.merge(base, local, remote);
        if (Store.version !== startVersion) continue; // changed while we were busy: start again

        if (!SyncMerge.equal(merged, local)) {
          applying = true;
          let ok;
          try { ok = Store.applySynced(merged); } finally { applying = false; }
          if (!ok) throw new Error('The merged to-dos didn\'t look right, so nothing was changed.');
        }
        const shared = Store.sharedSnapshot(); // as this device stores it
        if (!remote || !SyncMerge.equal(shared, remote)) {
          const file = JSON.stringify({ format: FORMAT, app: 'Daystar Calendar', by: status.deviceId, at: Date.now(), shared });
          const res = await api.push({ file, expectVersion: pulled.version });
          if (res.error) throw res;
          if (res.conflict) continue; // the other device synced meanwhile: merge with that
        }
        await api.saveBase(JSON.stringify(shared));
        status = await api.record({ lastSync: Date.now() });
        return;
      }
      throw new Error(`The ${otherDevice()} was changing things at the same time; it will try again shortly.`);
    } catch (err) {
      status = await api.record({ error: errorText(err) });
      if (err && err.signIn) status.signIn = true;
    }
  }

  function run() {
    if (!api) return Promise.resolve();
    clearTimeout(soon);
    if (running) { again = true; return running; }
    running = once()
      .catch((err) => console.error('[sync]', err))
      .finally(() => {
        running = null;
        render();
        if (again) { again = false; later(2000); }
      });
    render();
    return running;
  }
  function later(ms = AFTER_CHANGE_MS) {
    if (!ready()) return;
    clearTimeout(soon);
    soon = setTimeout(run, ms);
  }

  // ---- Settings > Sync ----

  function ago(ts) {
    const mins = Math.round((ts - Date.now()) / 60000);
    if (Math.abs(mins) < 60) return relFmt.format(mins, 'minute');
    const hours = Math.round(mins / 60);
    if (Math.abs(hours) < 48) return relFmt.format(hours, 'hour');
    return relFmt.format(Math.round(hours / 24), 'day');
  }

  async function setEnabled(on) {
    if (on && !window.confirm(`Start keeping this ${status.device === 'phone' ? 'phone' : 'PC'} and your ${otherDevice()} in step?\n\nThe first sync combines the to-dos of both devices (nothing is deleted). A copy of this device's to-dos as they are now is kept first.`)) { render(); return; }
    status = await api.setEnabled(on);
    render();
    if (on) run();
  }

  async function startOver() {
    if (!window.confirm(`Delete the shared copy in Google Drive and start again from this device's to-dos?\n\nNothing is deleted on this ${status.device === 'phone' ? 'phone' : 'PC'}. The ${otherDevice()} combines its to-dos with these at its next sync.`)) return;
    const res = await api.removeShared();
    if (res && res.error) { status = await api.record({ error: errorText(res) }); render(); return; }
    await api.saveBase(null);
    run();
  }

  function render() {
    if (!body) return;
    body.replaceChildren();
    if (!api) {
      body.append(make('p', 'g-text', 'Syncing isn\'t available here.'));
      return;
    }
    if (!status) { body.append(make('p', 'g-text', 'Checking…')); return; }
    const device = status.device === 'phone' ? 'phone' : 'PC';
    body.append(make('p', 'g-text', `Keep the to-dos on this ${device} and your ${otherDevice()} the same. They sync through a hidden folder in your Google Drive that only this app can see; it isn't in your Drive file list.`));

    if (!status.connected) {
      body.append(make('p', 'g-text', 'First connect Google Calendar with the Google button at the top; syncing uses the same sign-in.'));
      body.append(button('Open Google…', () => { SettingsDialog.close(); GoogleDialog.open(); }, 'g-btn primary'));
      return;
    }
    if (!status.canSync) {
      body.append(make('p', 'g-text', 'Syncing needs one more Google permission: to keep the app\'s own data in your Google Drive (only its hidden folder, never your files). Reconnect Google and tick that box.'));
      body.append(button('Reconnect Google', async () => {
        await window.calendarApi.google.connect();
        status = await api.status();
        render();
      }, 'g-btn primary'));
      body.append(make('p', 'g-hint', 'The Google Drive API must also be turned on in your Google Cloud project (docs/google-setup.md).'));
      return;
    }

    const toggle = make('label', 'art-toggle');
    const cb = make('input');
    cb.type = 'checkbox';
    cb.checked = !!status.enabled;
    cb.addEventListener('change', () => setEnabled(cb.checked));
    toggle.append(cb, document.createTextNode(` Keep this ${device} and my ${otherDevice()} in step`));
    body.append(toggle);
    if (!status.enabled) {
      body.append(make('p', 'g-hint', `Switch it on here and on the ${otherDevice()}.`));
      return;
    }

    if (status.error) body.append(make('div', 'g-error', status.error));
    const line = running ? 'Syncing…' : status.lastSync ? `Last synced ${ago(status.lastSync)}.` : 'Not synced yet.';
    body.append(make('p', 'g-text', line));
    const actions = make('div', 'g-actions');
    const now = button('Sync now', () => run(), 'g-btn primary');
    now.disabled = !!running;
    actions.append(now);
    body.append(actions);
    body.append(make('p', 'g-hint', 'Shared: categories, to-dos, repeating to-dos and Google events you turned into to-dos. Each device keeps its own settings, reminder history and Focus progress. If both devices changed the same detail of a to-do before syncing, the most recent change is kept.'));
    body.append(make('p', 'g-hint', 'Syncs when the app starts or comes back, shortly after a change, and every 15 minutes.'));
    const reset = make('div', 'g-actions');
    reset.append(button('Start over…', startOver, 'g-btn small'));
    body.append(reset);
  }

  async function init() {
    const panel = document.getElementById('settings-sync');
    body = document.getElementById('sync-body');
    if (panel) SettingsDialog.addPage({ id: 'sync', label: 'Sync', panel, onShow: async () => { if (api) status = await api.status(); render(); } });
    if (!api) { render(); return; }
    status = await api.status();
    render();

    Store.onChange(() => { if (!applying) later(); });
    setInterval(() => { if (ready()) run(); }, EVERY_MS);
    if (window.calendarApi.onClockResync) window.calendarApi.onClockResync(() => later(3000));
    // Leaving the app (or the phone locking) sends waiting changes right away.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && soon && ready()) run(); });
    if (ready()) later(5000);
  }

  return { init, run, get status() { return status; } };
})();
