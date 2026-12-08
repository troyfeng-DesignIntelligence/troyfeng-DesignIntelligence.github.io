(() => {
  const ledger = document.querySelector('.ix-ledger');
  if (!ledger) return;
  const items = [...ledger.querySelectorAll('.ix-item')];
  const panes = new Map([...document.querySelectorAll('.ix-pane')].map(p => [p.dataset.pane, p]));
  let active = '0';
  function hydrate(pane) {
    if (!pane) return;
    const im = pane.querySelector('img[data-src]');
    if (!im) return;
    if (im.dataset.srcset) { im.srcset = im.dataset.srcset; delete im.dataset.srcset; }
    if (im.dataset.src) { im.src = im.dataset.src; delete im.dataset.src; }
  }
  function show(id) {
    if (id === active || !panes.has(id)) return;
    const prev = panes.get(active);
    if (prev) prev.classList.remove('on');
    const next = panes.get(id);
    hydrate(next);
    next.classList.add('on');
    active = id;
  }
  for (const item of items) {
    const row = item.querySelector('.ix-row');
    const id = item.dataset.idx;
    if (!row || !id) continue;
    row.addEventListener('mouseenter', () => show(id));
    row.addEventListener('focus', () => show(id));
  }
  ledger.addEventListener('mouseleave', () => show('0'));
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
  // Quietly warm-cache preview thumbnails after initial load on wide screens so hovers feel instantaneous
  if (matchMedia('(min-width: 1001px)').matches && !(navigator.connection && navigator.connection.saveData)) {
    const warm = () => {
      const queue = [...panes.values()].filter(p => p.querySelector('img[data-src]'));
      const idle = window.requestIdleCallback || (fn => setTimeout(fn, 120));
      const step = () => {
        hydrate(queue.shift());
        hydrate(queue.shift());
        if (queue.length) idle(step);
      };
      setTimeout(() => idle(step), 350);
    };
    if (document.readyState === 'complete') warm();
    else addEventListener('load', warm, { once: true });
  }
})();
