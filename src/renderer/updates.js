// "A new version is available": Settings > Updates, and a pop-up in the bottom-left
// corner when GitHub has a newer Daystar Calendar than this copy.
//
// The main process (src/updates.js, src/updateCheck.js) does the asking, at most once a
// day, and makes no request at all while "Prevent the app from updating or looking for
// updates." is on. In an installed copy, "Update now" downloads the release and installs it
// into the app's own folder, then the app closes and reopens (src/updateInstall.js); otherwise
// "Download" opens the release page. Where calendarApi.updates is missing (the phone), nothing shows.

const Updates = (() => {
  const api = window.calendarApi && window.calendarApi.updates;
  const START_DELAY_MS = 15 * 1000;
  const RECHECK_MS = 6 * 60 * 60 * 1000; // the main process still asks GitHub once a day at most

  let status = null;
  let checking = false;
  let laterFor = ''; // "Later" hides the pop-up for that version until the next start
  let progress = null; // { phase, pct } while "Update now" runs
  let installError = '';
  const panel = document.getElementById('settings-updates');
  const body = document.getElementById('updates-body');
  const notice = document.getElementById('update-notice');

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (cls, text, onClick) => {
    const b = make('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };

  function ago(ms) {
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d === 1 ? '' : 's'} ago`;
  }

  const available = () => !!(status && status.newer && status.latest);

  async function update(promise) {
    try { status = await promise; } catch (err) { console.error('[updates]', err); }
    render();
  }

  async function check(force) {
    if (!api || checking || (status && status.disabled)) return;
    checking = true;
    render();
    try { status = await api.check({ force }); } catch (err) { console.error('[updates]', err); }
    checking = false;
    render();
  }

  function render() {
    renderNotice();
    if (SettingsDialog.isShowing('updates')) renderPage();
  }

  const PHASES = { download: 'Downloading', check: 'Checking the download', install: 'Installing: Daystar Calendar will close and reopen in a moment' };
  const progressText = () => (progress ? `${PHASES[progress.phase] || 'Working'}${progress.phase === 'download' ? ` ${progress.pct || 0}%` : ''}…` : '');
  const permissionNote = () => (status && status.needsPermission ? ' Windows will ask for permission, because the app is in a protected folder.' : '');

  async function updateNow() {
    installError = '';
    progress = { phase: 'download', pct: 0 };
    render();
    let r = null;
    try { r = await api.install(); } catch (err) { r = { ok: false, error: String(err && err.message || err) }; }
    if (!r || !r.ok) {
      progress = null;
      installError = (r && r.error) || 'The update didn\'t work.';
      render();
    }
    // On success the app closes by itself and reopens on the new version.
  }

  function toastShell(title, onClose) {
    const toast = make('div', 'toast update-toast');
    const head = make('div', 'toast-head');
    head.append(make('div', 'toast-title', title));
    if (onClose) {
      const close = button('toast-close', '×', onClose);
      close.title = 'Close';
      close.setAttribute('aria-label', 'Close');
      head.append(close);
    }
    toast.append(head);
    return toast;
  }

  // Shows `toast` in the corner. It slides in only when the corner was empty: replacing a box
  // that's already showing must not replay the slide-in (that looked like flickering).
  function present(toast, key) {
    if (!notice.classList.contains('hidden') && notice.firstChild) toast.classList.add('no-anim');
    toast.dataset.key = key;
    notice.replaceChildren(toast);
    notice.classList.remove('hidden');
  }

  // While downloading, only the words and the bar change: update them in place.
  function updateProgressInPlace() {
    const toast = notice.firstChild;
    if (!toast || toast.dataset.key !== `progress|${progress.phase}`) return false;
    const body = toast.querySelector('.toast-body');
    if (body) body.textContent = progressText();
    const fill = toast.querySelector('.update-progress-fill');
    if (fill) fill.style.width = `${progress.pct || 0}%`;
    return true;
  }

  function renderNotice() {
    if (!notice) return;
    // Right after an update: say how it went, once.
    if (status && status.justUpdated) {
      const j = status.justUpdated;
      const toast = toastShell(j.ok ? `Updated to Daystar Calendar ${j.version}` : 'The update didn\'t finish', () => update(api.seen()));
      toast.append(make('div', 'toast-body', j.ok ? 'Everything is in place, and your to-dos are as they were.' : `You still have version ${status.current}. You can try again, or get version ${j.version} from the release page.`));
      if (!j.ok) {
        const actions = make('div', 'toast-actions');
        actions.append(button('toast-btn primary', 'Release page', () => api.open()));
        toast.append(actions);
      }
      present(toast, `updated|${j.version}`);
      return;
    }
    const v = available() ? status.latest.version : '';
    if (!v || ((v === status.skipped || v === laterFor) && !progress)) { notice.replaceChildren(); notice.classList.add('hidden'); return; }
    const toast = toastShell(`Daystar Calendar ${v} is available`, progress ? null : () => { laterFor = v; renderNotice(); });
    if (progress && updateProgressInPlace()) return;
    if (progress) {
      toast.append(make('div', 'toast-body', progressText()));
      if (progress.phase === 'download') {
        const bar = make('div', 'update-progress');
        const fill = make('div', 'update-progress-fill');
        fill.style.width = `${progress.pct || 0}%`;
        bar.append(fill);
        toast.append(bar);
      }
      if (progress.phase === 'install' && status.needsPermission) toast.append(make('div', 'toast-label', 'Windows will ask for permission to change the app\'s folder. Choose Yes to finish.'));
      present(toast, `progress|${progress.phase}`);
      return;
    }
    toast.append(make('div', 'toast-body', status.canInstall
      ? `You have version ${status.current}. Update now downloads the new version from GitHub and installs it where Daystar Calendar is now; it closes and reopens. Your to-dos stay as they are.${permissionNote()}`
      : `You have version ${status.current}. Download the new one from GitHub and replace your Daystar Calendar folder with it. Your to-dos stay as they are.`));
    if (installError) toast.append(make('div', 'toast-error', installError));
    const actions = make('div', 'toast-actions');
    if (status.canInstall) actions.append(button('toast-btn primary', 'Update now', updateNow), button('toast-btn', 'Release page', () => api.open()));
    else actions.append(button('toast-btn primary', 'Download', () => api.open()));
    actions.append(
      button('toast-btn', 'Later', () => { laterFor = v; renderNotice(); }),
      button('toast-btn', 'Skip this version', () => update(api.skip(v))),
    );
    toast.append(actions, make('div', 'toast-label', 'You can turn update checks off in Settings > Updates.'));
    present(toast, `available|${v}`);
  }

  function renderPage() {
    if (!body) return;
    body.replaceChildren();
    if (!status) { body.append(make('p', 'g-text', 'Checking…')); return; }
    body.append(make('p', 'g-text', `This is Daystar Calendar ${status.current}.`));

    const label = make('label', 'art-toggle');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'updates-disabled';
    cb.checked = !!status.disabled;
    cb.addEventListener('change', () => update(api.setDisabled(cb.checked)));
    label.append(cb, document.createTextNode(' Prevent the app from updating or looking for updates.'));
    body.append(label);

    if (status.disabled) {
      body.append(make('p', 'g-hint', 'The app won\'t contact GitHub or tell you about new versions. To update by hand, download a newer version from the release page.'));
      body.append(button('g-btn small', 'Open the release page', () => api.open()));
      return;
    }
    body.append(make('p', 'g-hint', 'Once a day the app asks GitHub for the number of the newest version and tells you when there is one. It never downloads or installs anything by itself, and nothing about you or your to-dos is sent.'));

    if (status.error) body.append(make('div', 'g-error', `${status.error} The app will try again later.`));
    let line;
    if (checking) line = 'Checking for updates…';
    else if (progress) line = progressText();
    else if (available()) line = `Version ${status.latest.version} is available${status.skipped === status.latest.version ? ' (you chose to skip it)' : ''}.`;
    else if (!status.lastChecked) line = 'Not checked yet.';
    else if (!status.latest) line = `No versions are published yet. Checked ${ago(status.lastChecked)}.`;
    else line = `You have the newest version. Checked ${ago(status.lastChecked)}.`;
    body.append(make('p', 'g-text', line));

    if (installError) body.append(make('div', 'g-error', installError));
    const actions = make('div', 'g-actions');
    const now = button('g-btn small', 'Check now', () => check(true));
    now.disabled = checking || !!progress;
    actions.append(now);
    if (available() && status.canInstall) {
      const go = button('g-btn small primary', `Update to ${status.latest.version} now`, updateNow);
      go.disabled = !!progress;
      actions.append(go, button('g-btn small', 'Release page', () => api.open()));
    } else if (available()) actions.append(button('g-btn small primary', `Download ${status.latest.version}`, () => api.open()));
    body.append(actions);
    if (available() && status.canInstall) body.append(make('p', 'g-hint', `Installs into the folder Daystar Calendar runs from, then closes and reopens it. Your own pictures and suggestions there are kept.${permissionNote()}`));
  }

  async function init() {
    if (!api || !panel) { if (panel) panel.remove(); return; }
    SettingsDialog.addPage({ id: 'updates', label: 'Updates', panel, onShow: () => renderPage() });
    if (api.onProgress) api.onProgress((p) => { progress = p; render(); });
    await update(api.status());
    setTimeout(() => check(false), START_DELAY_MS);
    setInterval(() => check(false), RECHECK_MS);
  }

  return { init, check };
})();
