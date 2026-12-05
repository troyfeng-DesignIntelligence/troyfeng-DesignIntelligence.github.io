(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const targets = [...document.querySelectorAll('[data-mv="seq"] > *, [data-mv]:not([data-mv="seq"])')];
  if (!targets.length) return;
  document.documentElement.classList.add('m-on');
  targets.forEach((t) => t.classList.add('m-wait'));
  // a drawing is revealed only once it is there to reveal (a wipe or a scan would otherwise draw the grey of an image
  // still loading); never more than 2.5 s
  const ready = (el) => {
    const imgs = [...el.querySelectorAll('img')].filter((i) => getComputedStyle(i).display !== 'none');
    if (!imgs.length) return Promise.resolve();
    imgs.forEach((i) => { i.loading = 'eager'; });
    const decoded = Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve())));
    return Promise.race([decoded, new Promise((r) => { setTimeout(r, 2500); })]);
  };
  const io = new IntersectionObserver((entries) => {
    const now = entries.filter((e) => e.isIntersecting)
      .sort((a, b) => (a.boundingClientRect.top - b.boundingClientRect.top) || (a.boundingClientRect.left - b.boundingClientRect.left));
    now.forEach((e, k) => {
      const el = e.target;
      io.unobserve(el);
      el.style.setProperty('--d', `${Math.min(k, 8) * 90}ms`);   // those that arrive together, one after another
      ready(el).then(() => el.classList.add('m-in'));
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
  targets.forEach((t) => io.observe(t));
  // a print: nothing stays hidden
  addEventListener('beforeprint', () => targets.forEach((t) => t.classList.add('m-in')));
})();
