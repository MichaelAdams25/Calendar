// "Google Calendar" window: set up, connect, sync and disconnect.

const GoogleDialog = (() => {
  const modal = document.getElementById('google-dialog');
  const body = document.getElementById('google-body');
  const headerBtn = document.getElementById('open-google');
  const api = GCal.api;
  const relFmt = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (text, onClick, cls = 'g-btn') => {
    const b = make('button', cls, text);
    b.addEventListener('click', onClick);
    return b;
  };

  function isOpen() { return !modal.classList.contains('hidden'); }
  function open() {
    modal.classList.remove('hidden');
    render();
    // Re-check with the main process (e.g. a client file added since startup).
    if (api) api.status().then((s) => { GCal.setStatus(s); }).catch(() => {});
  }
  function close() { modal.classList.add('hidden'); }

  function ago(ts) {
    const mins = Math.round((ts - Date.now()) / 60000);
    if (Math.abs(mins) < 60) return relFmt.format(mins, 'minute');
    const hours = Math.round(mins / 60);
    if (Math.abs(hours) < 48) return relFmt.format(hours, 'hour');
    return relFmt.format(Math.round(hours / 24), 'day');
  }

  // Header button shows connection state at a glance.
  function renderHeaderButton() {
    const s = GCal.status;
    headerBtn.classList.toggle('is-connected', !!s.connected && !s.error);
    headerBtn.classList.toggle('has-error', !!s.error && !!s.connected);
    headerBtn.title = s.connected ? `Google Calendar: ${s.account || 'connected'}` : 'Connect Google Calendar';
  }

  function step(num, title, done, content) {
    const box = make('div', `g-step${done ? ' done' : ''}`);
    const head = make('div', 'g-step-head');
    head.append(make('span', 'g-step-num', done ? '✓' : String(num)), make('span', 'g-step-title', title));
    box.append(head);
    if (content) box.append(content);
    return box;
  }

  function render() {
    renderHeaderButton();
    if (!isOpen()) return;
    const s = GCal.status;
    body.replaceChildren();

    if (!api) {
      body.append(make('p', 'g-text', 'Google Calendar is only available in the desktop app.'));
      return;
    }

    if (s.error) body.append(make('div', 'g-error', s.error));

    if (s.connected) {
      const info = make('div', 'g-connected');
      info.append(make('div', 'g-account', s.account ? `Connected as ${s.account}` : 'Connected'));
      const detail = s.syncing
        ? 'Syncing…'
        : s.lastSync
          ? `Last synced ${ago(s.lastSync)} · ${s.events} events from ${s.calendars} calendar${s.calendars === 1 ? '' : 's'}`
          : 'Not synced yet';
      info.append(make('div', 'g-text', detail));
      body.append(info);

      const cals = GCal.calendars || [];
      if (cals.length) {
        const list = make('ul', 'g-cal-list');
        for (const c of cals) {
          const li = make('li', 'g-cal');
          const dot = make('span', 'g-cal-dot');
          dot.style.background = c.color;
          li.append(dot, make('span', null, c.name));
          list.append(li);
        }
        body.append(list);
      }
      body.append(make('p', 'g-hint', 'Showing events from calendars ticked in Google Calendar, 30 days back to 6 months ahead. Syncs every 15 minutes.'));

      const actions = make('div', 'g-actions');
      const sync = button('Sync now', () => api.syncNow(), 'g-btn primary');
      sync.disabled = !!s.syncing;
      actions.append(sync, button('Disconnect', async () => {
        if (window.confirm('Disconnect Google Calendar? The app will forget your sign-in and remove the synced events from this PC. To-dos already sent to Google stay there.')) await api.disconnect();
      }));
      body.append(actions);
      body.append(renderPushSection(s));
      return;
    }

    body.append(make('p', 'g-text', 'Show your Google Calendar events on the day cards and month grid, and send your to-dos to a calendar of their own in Google. You sign in on Google’s own page in your browser; this app never sees your password, and it can only change the calendar it creates itself.'));

    // Step 1: OAuth client
    const s1 = make('div', 'g-step-body');
    if (s.configured && s.clientSource === 'bundled') {
      s1.append(make('p', 'g-text', 'Ready: this app already includes its Google connection.'), button('Use my own client file instead…', () => api.importClient(), 'g-btn small'));
    } else if (s.configured) {
      s1.append(make('p', 'g-text', 'Client file imported.'), button('Replace client file…', () => api.importClient(), 'g-btn small'));
    } else {
      const steps = make('ol', 'g-howto');
      [
        'Open Google Cloud Console and create a project (any name).',
        'Enable the "Google Calendar API" for it.',
        'Under Google Auth Platform, set up the consent screen: audience "External", and add your Google account as a test user.',
        'Under Clients, create a client of type "Desktop app" and download its JSON file.',
        'Import that file here.',
      ].forEach((t) => steps.append(make('li', null, t)));
      const row = make('div', 'g-actions');
      row.append(button('Open Google Cloud Console', () => api.openLink('console')), button('Import client file…', () => api.importClient(), 'g-btn primary'));
      s1.append(steps, row, make('p', 'g-hint', 'Full walkthrough: docs/google-setup.md in the project folder.'));
    }
    body.append(step(1, s.clientSource === 'bundled' ? 'Google connection' : 'Your Google Cloud client', s.configured, s1));

    // Step 2: sign in
    const s2 = make('div', 'g-step-body');
    if (s.loginPending) {
      s2.append(make('p', 'g-text', 'Finish signing in in your browser…'), button('Cancel', () => api.cancel(), 'g-btn small'));
    } else {
      const connect = button('Connect Google Calendar', () => api.connect(), 'g-btn primary');
      connect.disabled = !s.configured;
      s2.append(connect);
      if (!s.configured) s2.append(make('p', 'g-hint', 'Import the client file first.'));
    }
    body.append(step(2, 'Sign in with Google', false, s2));
  }

  // "Send to-dos to Google Calendar" box (shown when connected).
  function renderPushSection(s) {
    const box = make('div', 'g-step g-push');
    const head = make('div', 'g-step-head');
    head.append(make('span', 'g-step-title', 'Send to-dos to Google Calendar'));
    box.append(head);
    const inner = make('div', 'g-step-body');
    box.append(inner);

    if (!s.canWrite) {
      inner.append(
        make('p', 'g-text', 'To send your to-dos to Google, reconnect and allow the app to "make secondary Google calendars" (it can then only manage the calendar it creates, never your others).'),
        button('Reconnect to allow', () => api.connect(), 'g-btn primary'),
      );
      return box;
    }

    const p = GooglePush.status();
    const toggle = make('label', 'art-toggle');
    const cb = make('input');
    cb.type = 'checkbox';
    cb.checked = p.enabled;
    cb.addEventListener('change', () => Store.updateGooglePushSettings({ enabled: cb.checked }));
    toggle.append(cb, document.createTextNode(' Automatically send to-dos to a "To-dos (Calendar app)" calendar'));
    inner.append(toggle);

    if (p.enabled) {
      const bits = [];
      bits.push(`${p.sentCount} to-do${p.sentCount === 1 ? '' : 's'} in Google`);
      if (p.running) bits.push('sending…');
      else if (p.waiting) bits.push(`${p.waiting} change${p.waiting === 1 ? '' : 's'} waiting`);
      else bits.push('up to date');
      if (p.lastPush) bits.push(`last sent ${ago(p.lastPush)}`);
      inner.append(make('p', 'g-text', bits.join(' · ')));
      if (p.lastError) inner.append(make('div', 'g-error', p.lastError));
    }
    inner.append(make('p', 'g-hint', 'Only changes are sent: new, edited and deleted to-dos, a couple of seconds after you make them. Repeating to-dos become repeating events, importance sets the event colour, and reminders (up to 5, at most 4 weeks ahead) become Google reminders, so your phone alerts you too. Changes made in Google are not copied back.'));

    const row = make('div', 'g-actions');
    const now = button('Send now', () => GooglePush.pushNow(), 'g-btn small');
    now.disabled = !p.enabled || p.running;
    row.append(now);
    if (p.calendarId) {
      row.append(button('Remove to-dos calendar from Google', async () => {
        if (window.confirm('Delete the "To-dos (Calendar app)" calendar and everything in it from your Google account? Your to-dos in this app are not affected, and sending is switched off.')) await GooglePush.removeFromGoogle();
      }, 'g-btn small danger'));
    }
    inner.append(row);
    return box;
  }

  function init() {
    GooglePush.onChange(render);
    Store.onSettingsChange(() => { if (isOpen()) render(); });
    headerBtn.addEventListener('click', open);
    document.getElementById('google-close').addEventListener('click', close);
    modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
    GCal.onChange(render);
    setInterval(() => { if (isOpen()) render(); }, 30000); // keep "last synced" fresh
    render();
  }

  return { init, open, close, isOpen };
})();
