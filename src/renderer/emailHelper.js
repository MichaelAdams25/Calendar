// AI helpers on the page: which ones are on this PC, and the email helper: its settings, the "Check for plans" button in
// Suggested Tasks, and the weekday-morning timer. The work, and the rules that
// keep it read-only, are in src/emailHelper.js.

const EmailHelper = (() => {
  const $ = (id) => document.getElementById(id);
  const api = window.calendarApi && window.calendarApi.emailHelper;
  const programs = window.calendarApi && window.calendarApi.helpers;
  const PAGE = 'email';
  const TICK_MS = 60 * 1000;

  let status = null;
  const listeners = new Set();
  const whenFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  const sections = () => Store.sections().map((s) => s.name);

  function take(next) {
    if (!next) return;
    status = next;
    render();
    for (const fn of listeners) fn();
  }

  // "Last checked today at 8:02 AM: 2 new"
  function summary() {
    if (!status) return '';
    if (status.running) return 'Looking for plans in your email…';
    if (!status.enabled) return 'Email suggestions are off.';
    if (status.lastError) return status.lastError;
    if (!status.lastRun) return 'Not checked yet.';
    const when = Dates.sameDay(new Date(status.lastRun), new Date()) ? `today at ${timeFmt.format(status.lastRun)}` : whenFmt.format(status.lastRun);
    return `Last checked ${when}: ${status.lastFound ? `${status.lastFound} new` : 'nothing new'}`;
  }

  // ---- Helpers on this PC ----

  let helpers = null;

  function helperState(h) {
    if (!h.found) return `${h.program} wasn't found.`;
    const where = { chosen: 'the file you chose', installed: 'installed separately', desktop: `part of the ${h.label} desktop app` }[h.source];
    const sign = { true: 'signed in', false: 'not signed in for use outside its own app', null: 'sign-in unknown' }[h.signedIn];
    return `Found ${h.program}${h.version ? ` ${h.version}` : ''} (${where}), ${sign}.`;
  }

  function renderHelpers() {
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const button = (text, onClick) => { const b = el('button', 'g-btn small', text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
    const row = (name, lines, buttons, on) => {
      const r = el('div', `helper-row${on ? ' found' : ''}`);
      const main = el('div', 'helper-main');
      main.append(el('b', null, name), ...lines.map((t) => el('span', null, t)));
      const side = el('div', 'helper-buttons');
      side.append(...buttons);
      r.append(main, side);
      return r;
    };
    const rows = (helpers || []).map((h) => row(h.label, [
      helperState(h),
      h.missing ? 'The file you chose is no longer there.' : '',
      h.emailReady ? 'Can look for plans in your email, read-only.'
        : 'Not used for email yet: Daystar Calendar can\'t limit it to only reading Gmail the way it can with Claude.',
    ].filter(Boolean), [
      button(h.found ? 'Choose another…' : 'Find it myself…', () => change(programs.locate(h.id))),
      ...(h.source === 'chosen' || h.missing ? [button('Find automatically', () => change(programs.automatic(h.id)))] : []),
    ], h.found));
    if (!helpers) rows.push(el('p', 'g-hint', 'Looking for helpers…'));
    rows.push(row('Another helper', ['Any assistant or script that can write a file can suggest tasks, through the suggestions folder. The README there explains how.'],
      [button('Open folder', () => window.calendarApi.suggestions.openFolder())], true));
    $('helper-list').replaceChildren(...rows);
  }

  async function change(request) {
    const { problem, helpers: next } = await request;
    helpers = next;
    $('helper-problem').textContent = problem || '';
    $('helper-problem').classList.toggle('hidden', !problem);
    renderHelpers();
    take(await api.look());
  }

  async function refreshHelpers() {
    $('helper-problem').classList.add('hidden');
    renderHelpers();
    helpers = await programs.list();
    renderHelpers();
  }

  // What was found on this PC.
  function claudeText() {
    if (!status.installed) return 'Claude Code wasn\'t found on this PC. It\'s needed before this can be switched on.';
    const name = `Found Claude Code${status.version ? ` ${status.version}` : ''}${status.source === 'desktop' ? ' (part of the Claude desktop app)' : ''}`;
    if (status.signedIn === false) return `${name}. It isn't signed in for use outside the Claude app yet, so checks won't work until you sign in.`;
    if (status.signedIn) return `${name}, signed in. The first check shows whether Gmail is connected to your Claude account.`;
    return `${name}. Looking up whether it's signed in…`;
  }

  async function check() {
    if (!api || !status || status.running) return;
    take({ ...status, running: true });
    take(await api.check(sections()));
  }

  async function update(patch) { take(await api.update(patch)); }

  // The strip at the top of "From your helper".
  function bar() {
    const box = document.createElement('div');
    box.className = 'helper-bar';
    if (!status) return box;
    const text = document.createElement('span');
    text.textContent = summary();
    text.classList.toggle('problem', !!(status.enabled && status.lastError && !status.running));
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'g-btn small primary';
    main.textContent = status.enabled ? 'Check for plans' : 'Set up email suggestions';
    main.disabled = status.running;
    main.addEventListener('click', () => { if (status.enabled) check(); else openSettings(); });
    box.append(main, text);
    if (status.enabled) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'g-btn small';
      more.textContent = 'Email settings';
      more.addEventListener('click', openSettings);
      box.append(more);
    }
    return box;
  }

  function openSettings() { SuggestDialog.close(); SettingsDialog.open(PAGE); }

  function render() {
    if (!status || !SettingsDialog.isShowing(PAGE)) return;
    $('email-installed').textContent = claudeText();
    $('email-installed').classList.toggle('past', !status.installed || status.signedIn === false);
    const on = $('email-enabled');
    on.checked = status.enabled;
    on.disabled = !status.installed && !status.enabled;
    for (const r of document.querySelectorAll('input[name="email-scope"]')) r.checked = r.value === status.scope;
    if (document.activeElement !== $('email-label')) $('email-label').value = status.label;
    $('email-read').checked = status.includeRead;
    $('email-schedule').checked = status.schedule;
    if (document.activeElement !== $('email-time')) $('email-time').value = status.time;
    $('email-check').disabled = !status.enabled || status.running;
    $('email-status').textContent = summary();
  }

  async function init() {
    SettingsDialog.addPage({ id: PAGE, label: 'AI helpers', panel: $('settings-email'), onShow: async () => {
      if (!api) return;
      take(await api.status());
      await Promise.all([api.look().then(take), refreshHelpers()]);
    } });
    if (!api) return;
    $('email-enabled').addEventListener('change', (e) => update({ enabled: e.target.checked }));
    for (const r of document.querySelectorAll('input[name="email-scope"]')) {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        // Reading everything is a bigger step than one label: ask.
        if (r.value === 'inbox' && !window.confirm('Let Claude search your whole inbox instead of one label?\n\nIt can still only search and read, and you still approve every suggestion.')) { render(); return; }
        update({ scope: r.value });
      });
    }
    $('email-label').addEventListener('change', (e) => update({ label: e.target.value }));
    $('email-read').addEventListener('change', (e) => update({ includeRead: e.target.checked }));
    $('email-schedule').addEventListener('change', (e) => update({ schedule: e.target.checked }));
    TimePicker.attach($('email-time'));
    $('email-time').addEventListener('change', (e) => { if (e.target.value) update({ time: e.target.value }); });
    $('email-check').addEventListener('click', check);

    api.onUpdate(take);
    take(await api.status());
    const tick = async () => take(await api.tick(sections()));
    setInterval(tick, TICK_MS);
    tick();
  }

  return { init, check, bar, summary, onChange: (fn) => listeners.add(fn), get status() { return status; } };
})();
