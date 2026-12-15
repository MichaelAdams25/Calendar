// "A new version is available": Settings > Updates, and a pop-up in the bottom-left
// corner when GitHub has a newer Daystar Calendar than this copy.
//
// The main process (src/updates.js, src/updateCheck.js) does the asking, at most once a
// day, and makes no request at all while "Prevent the app from updating or looking for
// updates." is on. Nothing is downloaded or installed: "Download" opens the release
// page in the browser. Where calendarApi.updates is missing (the phone), nothing shows.

const Updates = (() => {
  const api = window.calendarApi && window.calendarApi.updates;
  const START_DELAY_MS = 15 * 1000;
  const RECHECK_MS = 6 * 60 * 60 * 1000; // the main process still asks GitHub once a day at most

  let status = null;
  let checking = false;
  let laterFor = ''; // "Later" hides the pop-up for that version until the next start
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

  function renderNotice() {
    if (!notice) return;
    const v = available() ? status.latest.version : '';
    if (!v || v === status.skipped || v === laterFor) { notice.replaceChildren(); notice.classList.add('hidden'); return; }
    const toast = make('div', 'toast update-toast');
    const head = make('div', 'toast-head');
    head.append(make('div', 'toast-title', `Daystar Calendar ${v} is available`));
    const close = button('toast-close', '×', () => { laterFor = v; renderNotice(); });
    close.title = 'Later';
    close.setAttribute('aria-label', 'Later');
    head.append(close);
    toast.append(head, make('div', 'toast-body', `You have version ${status.current}. Download the new one from GitHub and replace your Daystar Calendar folder with it. Your to-dos stay as they are.`));
    const actions = make('div', 'toast-actions');
    actions.append(
      button('toast-btn primary', 'Download', () => api.open()),
      button('toast-btn', 'Later', () => { laterFor = v; renderNotice(); }),
      button('toast-btn', 'Skip this version', () => update(api.skip(v))),
    );
    toast.append(actions, make('div', 'toast-label', 'You can turn update checks off in Settings > Updates.'));
    notice.replaceChildren(toast);
    notice.classList.remove('hidden');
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
    else if (available()) line = `Version ${status.latest.version} is available${status.skipped === status.latest.version ? ' (you chose to skip it)' : ''}.`;
    else if (!status.lastChecked) line = 'Not checked yet.';
    else if (!status.latest) line = `No versions are published yet. Checked ${ago(status.lastChecked)}.`;
    else line = `You have the newest version. Checked ${ago(status.lastChecked)}.`;
    body.append(make('p', 'g-text', line));

    const actions = make('div', 'g-actions');
    const now = button('g-btn small', 'Check now', () => check(true));
    now.disabled = checking;
    actions.append(now);
    if (available()) actions.append(button('g-btn small primary', `Download ${status.latest.version}`, () => api.open()));
    body.append(actions);
  }

  async function init() {
    if (!api || !panel) { if (panel) panel.remove(); return; }
    SettingsDialog.addPage({ id: 'updates', label: 'Updates', panel, onShow: () => renderPage() });
    await update(api.status());
    setTimeout(() => check(false), START_DELAY_MS);
    setInterval(() => check(false), RECHECK_MS);
  }

  return { init, check };
})();
