(() => {
  const ledger = document.querySelector('.ix-ledger');
  if (!ledger) return;
  const items = [...ledger.querySelectorAll('.ix-item')];
  const panes = new Map([...document.querySelectorAll('.ix-pane')].map(p => [p.dataset.pane, p]));
  const ids = [...panes.keys()].filter(k => k !== '0');
  const state = new Map();
  let active = '0';
  let bgQueue = ids.slice();
  let bgInFlight = 0;
  let hiInFlight = 0;
  let hoverTimer = 0;
  function markReady(im) {
    im.classList.add('ready');
    const wrap = im.closest('.ix-thumb-wrap');
    if (wrap && wrap.style.backgroundImage) {
      setTimeout(() => { wrap.style.backgroundImage = ''; }, 220);
    }
  }
  function loadId(id, high) {
    const pane = panes.get(id);
    if (!pane) return Promise.resolve();
    const im = pane.querySelector('img');
    if (!im) return Promise.resolve();
    const cur = state.get(id);
    if (cur) {
      if (high && im.fetchPriority !== 'high') im.fetchPriority = 'high';
      return cur;
    }
    if (!im.dataset.src) {
      markReady(im);
      const done = Promise.resolve();
      state.set(id, done);
      return done;
    }
    const src = im.dataset.src;
    delete im.dataset.src;
    const srcset = im.dataset.srcset;
    if (srcset) delete im.dataset.srcset;
    if (high) hiInFlight += 1;
    else bgInFlight += 1;
    im.fetchPriority = high ? 'high' : 'low';
    const p = new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (high) hiInFlight = Math.max(0, hiInFlight - 1);
        else bgInFlight = Math.max(0, bgInFlight - 1);
        const dec = im.decode ? im.decode().catch(() => {}) : Promise.resolve();
        dec.then(() => { markReady(im); resolve(); pump(); });
      };
      im.addEventListener('load', finish, { once: true });
      im.addEventListener('error', finish, { once: true });
      if (srcset) im.srcset = srcset;
      im.src = src;
      if (im.complete && im.naturalWidth > 0 && !im.currentSrc.startsWith('data:')) finish();
    });
    state.set(id, p);
    return p;
  }
  function prioritizeNeighbors(id) {
    const n = Number(id);
    if (!Number.isFinite(n)) return;
    const near = [String(n + 1), String(n - 1), String(n + 2)].filter(k => panes.has(k) && !state.has(k));
    if (!near.length) return;
    bgQueue = [...near, ...bgQueue.filter(k => !near.includes(k))];
  }
  function pump() {
    if (!matchMedia('(min-width: 1001px)').matches) return;
    if (navigator.connection && navigator.connection.saveData) return;
    while (hiInFlight === 0 && bgInFlight < 2 && bgQueue.length) {
      const nextId = bgQueue.shift();
      if (state.has(nextId)) continue;
      loadId(nextId, false);
    }
  }
  function hydrateActive(id) {
    bgQueue = bgQueue.filter(k => k !== id);
    loadId(id, true);
    prioritizeNeighbors(id);
  }
  function show(id, immediate) {
    if (!matchMedia('(min-width: 1001px)').matches) return;
    if (id === active || !panes.has(id)) return;
    clearTimeout(hoverTimer);
    const prev = panes.get(active);
    if (prev) prev.classList.remove('on');
    const next = panes.get(id);
    if (id !== '0') {
      if (immediate || state.has(id)) {
        hydrateActive(id);
      } else {
        hoverTimer = setTimeout(() => hydrateActive(id), 45);
      }
    }
    next.classList.add('on');
    active = id;
  }
  for (const item of items) {
    const row = item.querySelector('.ix-row');
    const id = item.dataset.idx;
    if (!row || !id) continue;
    row.addEventListener('mouseenter', () => show(id, false));
    row.addEventListener('focus', () => show(id, true));
  }
  ledger.addEventListener('mouseleave', () => show('0', true));
  const btns = [...document.querySelectorAll('.ix-filters button')];
  for (const btn of btns) {
    btn.addEventListener('click', () => {
      const f = btn.dataset.filter;
      for (const b of btns) {
        const on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
      for (const it of items) it.classList.toggle('dim', f !== 'all' && it.dataset.cat !== f);
    });
  }
  // Start sequential 2-slot background warming immediately after fonts are ready (capped at 120ms)
  if (matchMedia('(min-width: 1001px)').matches && !(navigator.connection && navigator.connection.saveData)) {
    const ready = document.fonts && document.fonts.ready
      ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 120))])
      : Promise.resolve();
    ready.then(pump);
  }
})();
