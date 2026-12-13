// Clock pop-out for <input type="time">. The box can still be typed in; clicking
// it also opens a clock face beside it: click (or drag to) the hour, then the
// minutes, and the time is filled in. Follows the PC's 12/24-hour setting.
//
// TimePicker.attach(input) - the input keeps its own events; the clock sets its
// value and fires 'input' and 'change' like typing would.

const TimePicker = (() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const C = 120;          // centre of the 240 x 240 face
  const OUTER = 92;       // ring of hours 1-12 / minutes
  const INNER = 60;       // 24-hour clocks: ring of 00 and 13-23
  const KNOB = 17;
  const opts = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions();
  const twelveHour = opts.hourCycle ? (opts.hourCycle === 'h11' || opts.hourCycle === 'h12') : !!opts.hour12;
  const pad = (n) => String(n).padStart(2, '0');

  let pop = null;
  let face, hourBtn, minBtn, amBtn, pmBtn;
  let input = null;       // the box the clock is open for
  let mode = 'hour';      // 'hour' | 'minute'
  let h = 9;
  let m = 0;
  let unset = true;       // the box is empty and nothing has been clicked yet
  let dragging = false;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const svg = (tag, attrs) => {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const isOpen = () => !!pop && !pop.classList.contains('hidden');
  // Where a ring position (0 = top, 12 steps round) sits on the face.
  const at = (idx, r) => {
    const a = (idx / 12) * 2 * Math.PI;
    return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
  };

  function build() {
    pop = el('div', 'clock-pop hidden');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Choose a time');

    const head = el('div', 'clock-head');
    hourBtn = el('button', 'clock-seg');
    minBtn = el('button', 'clock-seg');
    for (const b of [hourBtn, minBtn]) b.type = 'button';
    hourBtn.title = 'Choose the hour';
    minBtn.title = 'Choose the minutes';
    hourBtn.addEventListener('click', () => { mode = 'hour'; render(); });
    minBtn.addEventListener('click', () => { mode = 'minute'; render(); });
    head.append(hourBtn, el('span', 'clock-colon', ':'), minBtn);
    if (twelveHour) {
      const ampm = el('div', 'clock-ampm');
      amBtn = el('button', null, 'AM');
      pmBtn = el('button', null, 'PM');
      for (const [b, pm] of [[amBtn, false], [pmBtn, true]]) {
        b.type = 'button';
        b.addEventListener('click', () => {
          h = (h % 12) + (pm ? 12 : 0);
          if (!unset) write();
          render();
        });
      }
      ampm.append(amBtn, pmBtn);
      head.append(ampm);
    }

    face = svg('svg', { viewBox: '0 0 240 240', class: 'clock-face', role: 'presentation' });
    face.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      face.setPointerCapture(e.pointerId);
      pick(e);
    });
    face.addEventListener('pointermove', (e) => { if (dragging) pick(e); });
    face.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      pick(e);
      choose();
    });
    face.addEventListener('pointercancel', () => { dragging = false; });

    const foot = el('div', 'clock-foot');
    const hint = el('span', 'clock-hint');
    const done = el('button', 'g-btn small', 'Done');
    done.type = 'button';
    done.addEventListener('click', () => close(true));
    foot.append(hint, done);

    pop.append(head, face, foot);
    pop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    });

    // Clicking or tabbing anywhere else closes it.
    document.addEventListener('pointerdown', (e) => {
      if (isOpen() && !pop.contains(e.target) && e.target !== input) close(false);
    }, true);
    document.addEventListener('focusin', (e) => {
      if (isOpen() && !pop.contains(e.target) && e.target !== input) close(false);
    });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
  }

  // Pointer position -> hour or minute.
  function pick(e) {
    const box = face.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 240 - C;
    const y = ((e.clientY - box.top) / box.height) * 240 - C;
    let angle = Math.atan2(x, -y);
    if (angle < 0) angle += 2 * Math.PI;
    if (mode === 'hour') {
      const idx = Math.round(angle / (Math.PI / 6)) % 12;
      if (twelveHour) h = (idx === 0 ? 0 : idx) + (h >= 12 ? 12 : 0);
      else if (Math.hypot(x, y) < (OUTER + INNER) / 2) h = idx === 0 ? 0 : idx + 12;
      else h = idx === 0 ? 12 : idx;
    } else {
      m = (Math.round(angle / (Math.PI / 30) / 5) * 5) % 60; // to the nearest 5 minutes
    }
    unset = false;
    render();
  }

  // A click on the face finished: hour -> on to minutes; minutes -> done.
  function choose() {
    write();
    if (mode === 'hour') { mode = 'minute'; render(); } else close(true);
  }

  function write() {
    input.value = `${pad(h)}:${pad(m)}`;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function readInput() {
    const match = /^(\d{2}):(\d{2})/.exec(input.value || '');
    if (match) {
      h = Number(match[1]);
      m = Number(match[2]);
      unset = false;
    } else {
      h = (new Date().getHours() + 1) % 24; // an empty box suggests the next hour
      m = 0;
      unset = true;
    }
  }

  function render() {
    if (!pop) return;
    pop.classList.toggle('unset', unset);
    hourBtn.textContent = twelveHour ? String(h % 12 || 12) : pad(h);
    minBtn.textContent = pad(m);
    hourBtn.classList.toggle('active', mode === 'hour');
    minBtn.classList.toggle('active', mode === 'minute');
    if (amBtn) {
      amBtn.classList.toggle('on', h < 12);
      pmBtn.classList.toggle('on', h >= 12);
    }
    pop.querySelector('.clock-hint').textContent = mode === 'hour' ? 'Click the hour' : 'Now the minutes';

    // Hand
    let idx;
    let r = OUTER;
    if (mode === 'hour') {
      idx = h % 12;
      if (!twelveHour && (h === 0 || h > 12)) r = INNER;
    } else {
      idx = m / 5;
    }
    const tip = at(idx, r);
    const parts = [
      svg('circle', { cx: C, cy: C, r: 114, class: 'dial' }),
      svg('line', { x1: C, y1: C, x2: tip.x, y2: tip.y, class: 'hand' }),
      svg('circle', { cx: C, cy: C, r: 3.5, class: 'center' }),
      svg('circle', { cx: tip.x, cy: tip.y, r: KNOB, class: 'knob' }),
    ];

    // Numbers
    const label = (i, radius, text, chosen, inner) => {
      const p = at(i, radius);
      const t = svg('text', { x: p.x, y: p.y, class: `${inner ? 'inner' : ''}${chosen ? ' on' : ''}` });
      t.textContent = text;
      parts.push(t);
    };
    for (let i = 0; i < 12; i++) {
      if (mode === 'minute') {
        label(i, OUTER, pad(i * 5), m === i * 5, false);
      } else if (twelveHour) {
        label(i, OUTER, String(i || 12), h % 12 === i, false);
      } else {
        label(i, OUTER, String(i || 12), h === (i || 12), false);
        label(i, INNER, i ? String(i + 12) : '00', h === (i ? i + 12 : 0), true);
      }
    }
    face.replaceChildren(...parts);
  }

  // To the right of the box, or below it when there's no room; kept on screen.
  function position() {
    if (!isOpen()) return;
    const box = input.getBoundingClientRect();
    const size = pop.getBoundingClientRect();
    const margin = 8;
    let left = box.right + margin;
    let top = box.top - 70;
    if (left + size.width > window.innerWidth - margin) {
      left = Math.min(box.left, window.innerWidth - size.width - margin);
      top = box.bottom + margin;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - size.height - margin));
    pop.style.left = `${Math.max(margin, left)}px`;
    pop.style.top = `${top}px`;
  }

  function open(target) {
    if (target.disabled || target.readOnly) return;
    if (!pop) build();
    if (isOpen() && input === target && pop.getClientRects().length) return; // (a closed window hides it too)
    input = target;
    readInput();
    mode = 'hour';
    // Inside the window it belongs to, so its keys and clicks stay there.
    (target.closest('.modal-card') || document.body).append(pop);
    pop.classList.remove('hidden');
    render();
    position();
  }

  function close(refocus) {
    if (!isOpen()) return;
    pop.classList.add('hidden');
    dragging = false;
    if (refocus && input) input.focus();
  }

  function attach(target) {
    target.classList.add('clock-time');
    target.addEventListener('click', () => open(target));
    target.addEventListener('input', () => {
      if (isOpen() && input === target && !dragging) { readInput(); render(); }
    });
    target.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen() && input === target) { e.preventDefault(); e.stopPropagation(); close(false); }
    });
  }

  return { attach, close, isOpen };
})();
