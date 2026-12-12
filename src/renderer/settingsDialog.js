// "Settings" window: a list of pages on the left, the chosen page on the right.
//
// To add a page: put a <section class="settings-page hidden"> inside
// #settings-pages in index.html, then call
//   SettingsDialog.addPage({ id, label, panel, onShow })
// from the feature's own init(). onShow runs each time the page is displayed.

const SettingsDialog = (() => {
  const modal = document.getElementById('settings-dialog');
  const nav = document.getElementById('settings-nav');
  const pages = [];
  let current = null;
  let peekTimer = null;

  const isOpen = () => !modal.classList.contains('hidden');
  const isShowing = (id) => isOpen() && current === id;

  function show(id) {
    const page = pages.find((p) => p.id === id) || pages[0];
    if (!page) return;
    current = page.id;
    for (const p of pages) {
      const on = p === page;
      p.panel.classList.toggle('hidden', !on);
      p.button.classList.toggle('active', on);
      if (on) p.button.setAttribute('aria-current', 'page');
      else p.button.removeAttribute('aria-current');
    }
    if (page.onShow) page.onShow();
  }

  // Opens on the given page, or the one shown last.
  function open(id = current) {
    modal.classList.remove('hidden');
    show(id);
    nav.querySelector('.active')?.focus();
  }
  function close() {
    clearTimeout(peekTimer);
    modal.classList.remove('peek');
    modal.classList.add('hidden');
  }

  // Fade the window for a moment so a change to the calendar behind it can be seen.
  function peek() {
    modal.classList.add('peek');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => modal.classList.remove('peek'), 1200);
  }

  function addPage({ id, label, panel, onShow }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-nav-btn';
    button.textContent = label;
    button.addEventListener('click', () => show(id));
    nav.append(button);
    pages.push({ id, panel, onShow, button });
  }

  function init() {
    document.getElementById('open-settings').addEventListener('click', () => open());
    document.getElementById('settings-close').addEventListener('click', close);
    modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
  }

  return { init, addPage, open, close, peek, isOpen, isShowing };
})();
