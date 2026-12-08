(() => {
  const figs = [...document.querySelectorAll('[data-print]')];
  if (!figs.length || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const inout = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const shown = (fig) => [...fig.querySelectorAll('img')].find((i) => i.getClientRects().length) || fig.querySelector('img');
  const restore = (fig) => {
    fig.querySelectorAll('canvas.pf').forEach((c) => c.remove());
    fig.querySelectorAll('img').forEach((i) => { i.style.visibility = ''; });
  };
  const run = (fig, img, data, srcs, words) => {
    const [x0, y0, x1] = data.band;
    const ks = srcs.map((im) => im.naturalWidth / (x1 - x0));       // each layer's px per page px
    const fb = fig.getBoundingClientRect(), ib = img.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(ib.width * dpr), H = Math.round(ib.height * dpr);
    const s = W / (x1 - x0);                                         // canvas px per page px
    const layer = () => {
      const c = document.createElement('canvas');
      c.className = 'pf';
      c.width = W; c.height = H;
      c.setAttribute('aria-hidden', 'true');
      Object.assign(c.style, { position: 'absolute', left: `${ib.left - fb.left}px`, top: `${ib.top - fb.top}px`,
        width: `${ib.width}px`, height: `${ib.height}px`, pointerEvents: 'none' });
      fig.appendChild(c);
      return c.getContext('2d');
    };
    const base = layer(), over = layer(), top = words ? layer() : null;
    img.style.visibility = 'hidden';
    // a cell, in page px from the band's corner; drawn from a layer at that layer's own scale
    const cell = (g, r, c) => {
      const [gx, gy] = data.grids[g];
      return [gx + c * data.cw - x0, gy + r * data.ch - y0, data.cw, data.ch];
    };
    const put = (ctx, im, kk, [px, py, pw, ph], [dx, dy], alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.drawImage(im, px * kk, py * kk, pw * kk, ph * kk, dx * s, dy * s, pw * s, ph * s);
    };
    const clear = (ctx, [x, y, w, h]) => ctx.clearRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(w * s) + 1, Math.ceil(h * s) + 1);
    const cells = data.cells.map(([g, r, c, t, l = 0], i) => ({ i, g, r, c, t, l, src: cell(g, r, c) }));
    const draw = (ctx, c, at_, alpha = 1) => put(ctx, srcs[c.l], ks[c.l], c.src, at_, alpha);
    // a character in its owner's colour: its own pixels, recoloured on the paper (the picture holds the colour it took)
    const swaps = new Map();
    if (data.swaps.length) {
      const P = hex(data.paper);
      const k = ks[0], im0 = srcs[0];
      const cols = 40, cw = Math.ceil(data.cw * k) + 2, ch = Math.ceil(data.ch * k) + 2;
      const sheet = document.createElement('canvas');
      sheet.width = cols * cw; sheet.height = Math.ceil(data.swaps.length / cols) * ch;
      const sx = sheet.getContext('2d', { willReadFrequently: true });
      data.swaps.forEach(([i, t, d, from, to], n) => {
        const c = cells[i], [ax, ay, aw, ah] = c.src.map((v) => v * k);
        const px = (n % cols) * cw, py = Math.floor(n / cols) * ch;
        sx.drawImage(im0, ax, ay, aw, ah, px, py, aw, ah);
        const im = sx.getImageData(px, py, Math.ceil(aw), Math.ceil(ah));
        const C = hex(to), O = hex(from), v = im.data;
        for (let p = 0; p < v.length; p += 4) {
          let a = 0, n2 = 0;
          for (let q = 0; q < 3; q += 1) if (Math.abs(P[q] - C[q]) > 12) { a += (P[q] - v[p + q]) / (P[q] - C[q]); n2 += 1; }
          a = n2 ? Math.max(0, Math.min(1, a / n2)) : 0;
          for (let q = 0; q < 3; q += 1) v[p + q] = Math.round(P[q] - a * (P[q] - O[q]));
        }
        sx.putImageData(im, px, py);
        swaps.set(i, { t, d, from: [px / k, py / k, aw / k, ah / k], done: false });   // in page px of the sheet, at k
      });
      swaps.sheet = sheet;
    }
    const moves = new Map(data.moves.map(([i, dr, dc, t, d]) => [i, { dr, dc, t, d, state: 0 }]));
    const queue = cells.slice().sort((a, b) => a.t - b.t);
    let next = 0;
    const at = (c, dr = 0, dc = 0) => {
      const [gx, gy] = data.grids[c.g];
      return [gx + (c.c + dc) * data.cw - x0, gy + (c.r + dr) * data.ch - y0];
    };
    const t0 = performance.now();
    const frame = (now) => {
      const t = now - t0;
      while (next < queue.length && queue[next].t <= t) {            // printed
        const c = queue[next];
        const m = moves.get(c.i), w = swaps.get(c.i);
        if (m) draw(base, c, at(c, m.dr, m.dc));
        else if (w) put(base, swaps.sheet, ks[0], w.from, at(c));
        else draw(base, c, at(c));
        next += 1;
      }
      for (const [i, w] of swaps) {                                  // changing family
        if (w.done || t < w.t || cells[i].t > t) continue;
        const c = cells[i], p = Math.min(1, (t - w.t) / w.d);
        clear(base, [...at(c), c.src[2], c.src[3]]);
        if (p < 1) put(base, swaps.sheet, ks[0], w.from, at(c), 1 - p);
        draw(base, c, at(c), p);
        base.globalAlpha = 1;
        if (p >= 1) w.done = true;
      }
      over.clearRect(0, 0, W, H);
      for (const [i, m] of moves) {                                  // coming loose
        const c = cells[i];
        if (m.state === 2 || t < m.t || c.t > t) continue;
        if (m.state === 0) { clear(base, [...at(c, m.dr, m.dc), c.src[2], c.src[3]]); m.state = 1; }
        const p = Math.min(1, (t - m.t) / m.d), e = inout(p);
        if (p >= 1) { draw(base, c, at(c)); m.state = 2; continue; }
        draw(over, c, at(c, m.dr * (1 - e), m.dc * (1 - e)));
      }
      over.globalAlpha = 1;
      if (top) {                                                     // typed, on their own layer
        top.clearRect(0, 0, W, H);
        for (const [x, y, w, h, wt, wd, sx, sy, sw, sh] of data.wipes) {
          if (t < wt) continue;
          const p = inout(Math.min(1, (t - wt) / wd));
          top.drawImage(words, sx, sy, sw * p, sh, (x - x0) * s, (y - y0) * s, w * p * s, h * s);
        }
      }
      base.globalAlpha = 1;
      if (t < data.end) requestAnimationFrame(frame);
      else restore(fig);
    };
    requestAnimationFrame(frame);
  };
  const load = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
  const prepareFig = (fig) => {
    if (fig.pfReady) return fig.pfReady;
    const img = shown(fig);
    if (!img) return Promise.reject();
    fig.pfReady = fetch(fig.dataset.print).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((data) => Promise.all([data, img.decode ? img.decode().then(() => img) : img,
        ...(data.src || []).map(load), data.words ? load(data.words) : null]))
      .then(([data, im, ...rest]) => {
        const words = data.words ? rest.pop() : null;
        return { img, data, srcs: rest.length ? rest : [im], words };
      });
    fig.pfReady.catch(() => restore(fig));
    return fig.pfReady;
  };
  const preIo = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      preIo.unobserve(e.target);
      prepareFig(e.target);
    }
  }, { rootMargin: '650px 0px' });
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const fig = e.target;
      const img = shown(fig);
      if (img) img.style.visibility = 'hidden';
      const guard = setTimeout(() => { if (!fig.querySelector('canvas.pf')) restore(fig); }, 2800);
      prepareFig(fig).then(({ img: im, data, srcs, words }) => { clearTimeout(guard); run(fig, im, data, srcs, words); })
        .catch(() => { clearTimeout(guard); restore(fig); });
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.2 });
  for (const fig of figs) {
    if (!shown(fig)) continue;
    preIo.observe(fig);
    io.observe(fig);
  }
  addEventListener('beforeprint', () => figs.forEach(restore));
})();
