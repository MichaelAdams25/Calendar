// Email helper on the page: the Settings page, the "Check for plans" button in
// Suggested Tasks, and the weekday-morning timer. The work, and the rules that
// keep it read-only, are in src/emailHelper.js.

const EmailHelper = (() => {
  const $ = (id) => document.getElementById(id);
  const api = window.calendarApi && window.calendarApi.emailHelper;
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
    SettingsDialog.addPage({ id: PAGE, label: 'Email helper', panel: $('settings-email'), onShow: async () => {
      if (!api) return;
      take(await api.status());
      take(await api.look());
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
