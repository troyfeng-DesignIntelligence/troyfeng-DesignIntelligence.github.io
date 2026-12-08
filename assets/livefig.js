(() => {
  const figs = [...document.querySelectorAll('svg[data-lf]')];
  if (!figs.length || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const NS = 'http://www.w3.org/2000/svg';
  const E = {
    lin: (t) => t,
    in: (t) => t * t,
    out: (t) => 1 - (1 - t) ** 3,
    inout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
    back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
    soft: (t) => 1 - (1 - t) ** 2,
  };
  let uid = 0;
  const KEEP = ['opacity', 'transform', 'strokeDasharray', 'strokeDashoffset', 'fill', 'fillOpacity', 'transformBox', 'transformOrigin'];
  const rgb = (c) => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c.trim());
    return m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : [16, 19, 20];
  };
  const lengthOf = (el) => {
    try { if (el.getTotalLength) return el.getTotalLength(); } catch (e) {  }
    if (el.tagName === 'line') {
      const n = (a) => parseFloat(el.getAttribute(a)) || 0;
      return Math.hypot(n('x2') - n('x1'), n('y2') - n('y1'));
    }
    return 0;
  };
  // the moment a line being drawn first reaches x (a share of its drawing time, its easing undone)
  const reach = (path, x) => {
    const L = path.L;
    if (!L || !path.el.getPointAtLength) return 0;
    const steps = 120;
    let v = L;
    const p0 = path.el.getPointAtLength(0).x, p1 = path.el.getPointAtLength(L).x;
    const dir = p1 >= p0 ? 1 : -1;
    for (let i = 0; i <= steps; i += 1) {
      const pt = path.el.getPointAtLength((L * i) / steps);
      if ((pt.x - x) * dir >= 0) { v = (L * i) / steps; break; }
    }
    const frac = v / L;
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i += 1) { const mid = (lo + hi) / 2; if (path.e(mid) < frac) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  const wrap = (svg, el, box) => {
    // a clip that can be opened from the left: on a wrapper, so the piece keeps any clip of its own
    const g = document.createElementNS(NS, 'g');
    el.parentNode.insertBefore(g, el);
    g.appendChild(el);
    let defs = svg.querySelector(':scope > defs');
    if (!defs) { defs = document.createElementNS(NS, 'defs'); svg.prepend(defs); }
    const cp = document.createElementNS(NS, 'clipPath');
    cp.id = `lfc${uid += 1}`;
    cp.setAttribute('clipPathUnits', 'userSpaceOnUse');
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', box.x - 4); r.setAttribute('y', box.y - 4);
    r.setAttribute('height', box.height + 8); r.setAttribute('width', 0);
    cp.appendChild(r);
    defs.appendChild(cp);
    g.setAttribute('clip-path', `url(#${cp.id})`);
    return { g, r, cp };
  };
  const setup = (svg) => {
    const items = [...svg.querySelectorAll('[data-k]')].map((el0) => {
      const d = el0.dataset;
      let el = el0;
      // a piece placed by its own transform (a pictogram): moved, scaled or slid by a wrapper, so its own place is kept
      if (el0.getAttribute('transform') && ['pop', 'grow', 'rise', 'slide', 'drift'].includes(d.k)) {
        el = document.createElementNS(NS, 'g');
        el0.parentNode.insertBefore(el, el0);
        el.appendChild(el0);
      }
      // what the piece already wears (its own inline style, as the book's code wrote it): kept, and given back at the end
      const cs = getComputedStyle(el);
      const it = { el, k: d.k, t: +d.t || 0, d: Math.max(1, +d.d || 600), e: E[d.e] || E.out, at: d.at ? d.at.split(/\s+/) : null,
                   ax: d.ax !== undefined ? +d.ax : null, orig: Object.fromEntries(KEEP.map((k) => [k, el.style[k]])),
                   op: Number.isFinite(parseFloat(cs.opacity)) ? parseFloat(cs.opacity) : 1 };
      if (it.k === 'draw') {
        it.L = lengthOf(el);
        const da = (el.getAttribute('stroke-dasharray') || (cs.strokeDasharray !== 'none' ? cs.strokeDasharray : '')).trim();
        it.pat = da && da !== 'none' ? da.split(/[\s,]+/).map(parseFloat).filter((n) => n >= 0) : null;
        if (it.pat && it.pat.length % 2) it.pat = it.pat.concat(it.pat);
        if (it.pat && !it.pat.some((n) => n > 0)) it.pat = null;
      }
      if (['pop', 'grow', 'rise', 'slide', 'drift'].includes(it.k)) {
        el.style.transformBox = 'fill-box';
        const o = d.o || 'center';
        el.style.transformOrigin = { left: '0% 50%', right: '100% 50%', top: '50% 0%', bottom: '50% 100%', center: '50% 50%' }[o] || o;
        it.o = o;
        it.dy = +(d.y || 8);
        it.dx = +(d.x || -40);
        if (it.k === 'drift') {
          it.dy = +(d.y || 0);
          it.c0 = rgb(d.c || '#101314');
          it.c1 = rgb(el.getAttribute('fill') || '#101314');
          it.o1 = parseFloat(el.getAttribute('fill-opacity') || '1');
        }
      }
      if (it.k === 'wipe' || it.k === 'follow') {
        let box;
        try { box = el.getBBox(); } catch (e) { box = { x: 0, y: 0, width: 0, height: 0 }; }
        it.box = box;
        it.clip = wrap(svg, el, box);
      }
      return it;
    });
    const byId = new Map(items.filter((i) => i.k === 'draw').map((i) => [i.el.id, i]));
    for (const it of items) {
      if (!it.at) continue;
      it.paths = it.at.map((id) => byId.get(id)).filter(Boolean);
      if (!it.paths.length) { it.at = null; continue; }
      if (it.k !== 'follow') {
        const path = it.paths[0];
        let cx = it.ax;
        if (cx === null) {
          try { const b = it.el.getBBox(); cx = b.x + b.width / 2; } catch (e) { cx = 0; }
          if (it.el.tagName === 'circle') cx = parseFloat(it.el.getAttribute('cx'));
        }
        it.t = path.t + reach(path, cx) * path.d + it.t;
      }
    }
    return items;
  };
  const show = (it, p) => {
    const el = it.el;
    const back = (...ks) => ks.forEach((k) => { el.style[k] = it.orig[k]; });
    switch (it.k) {
      case 'draw': {
        if (p <= 0) { el.style.opacity = '0'; return; }
        back('opacity');
        if (p >= 1) { back('strokeDasharray', 'strokeDashoffset'); return; }
        const L = it.L, v = p * L;
        if (!it.pat) {
          el.style.strokeDasharray = `${v} ${L + 1}`;
        } else {
          const segs = [];
          let acc = 0, i = 0;
          while (acc < v && segs.length < 4000) {
            const s = it.pat[i % it.pat.length], take = Math.min(s, v - acc);
            segs.push(take); acc += take; i += 1;
          }
          if (segs.length % 2) segs.push(L + 1); else segs[segs.length - 1] += L + 1;
          el.style.strokeDasharray = segs.join(' ');
        }
        el.style.strokeDashoffset = '0';
        return;
      }
      case 'pop':
        if (p >= 1) back('transform'); else el.style.transform = `scale(${Math.max(0, p)})`;
        if (p <= 0) el.style.opacity = '0'; else back('opacity');
        return;
      case 'grow': {
        const s = Math.max(0, p);
        if (p >= 1) back('transform'); else el.style.transform = it.o === 'top' || it.o === 'bottom' ? `scaleY(${s})` : `scaleX(${s})`;
        if (p <= 0) el.style.opacity = '0'; else back('opacity');
        return;
      }
      case 'fade':
        if (p >= 1) back('opacity'); else el.style.opacity = String(Math.max(0, p) * it.op);
        return;
      case 'rise':
        if (p >= 1) { back('opacity', 'transform'); return; }
        el.style.opacity = String(Math.max(0, Math.min(1, p * 1.4)) * it.op);
        el.style.transform = `translateY(${(1 - p) * it.dy}px)`;
        return;
      case 'slide':
        if (p >= 1) { back('opacity', 'transform'); return; }
        el.style.opacity = String(Math.max(0, Math.min(1, p * 2)) * it.op);
        el.style.transform = `translateX(${(1 - p) * it.dx}px)`;
        return;
      case 'drift': {
        // a character come loose: from its own cell (dx, dy back), in the colour it had there, to where it drifted
        if (p >= 1) { back('transform', 'fill', 'fillOpacity'); return; }
        el.style.transform = `translate(${(1 - p) * it.dx}px, ${(1 - p) * it.dy}px)`;
        const c = it.c0.map((v, i) => Math.round(v + (it.c1[i] - v) * p));
        el.style.fill = `rgb(${c.join(',')})`;
        el.style.fillOpacity = String(1 + (it.o1 - 1) * p);
        return;
      }
      case 'wipe':
        if (p >= 1) { it.clip.g.removeAttribute('clip-path'); return; }
        if (!it.clip.g.hasAttribute('clip-path')) it.clip.g.setAttribute('clip-path', `url(#${it.clip.cp.id})`);
        it.clip.r.setAttribute('width', Math.max(0, p * (it.box.width + 8)));
        return;
      default:
    }
  };
  // follow: as far as its lines have got, in x (the furthest of them)
  const keepPace = (it) => {
    if (!it.paths) return;
    let x = it.maxX === undefined ? -Infinity : it.maxX;
    for (const path of it.paths) {
      const raw = path.raw === undefined ? 0 : path.raw;
      if (raw <= 0) continue;
      x = Math.max(x, path.el.getPointAtLength((raw >= 1 ? 1 : path.e(raw)) * path.L).x);
    }
    if (it.paths.every((p) => p.raw >= 1)) { it.clip.r.setAttribute('width', it.box.width + 8); return; }
    it.maxX = x;                                          // a line that loops back (the third act's rewinds) never takes it back
    it.clip.r.setAttribute('width', x === -Infinity ? 0 : Math.max(0, x - (it.box.x - 4)));
  };
  const finish = (items) => {
    for (const it of items) {
      const el = it.el;
      for (const k of KEEP) el.style[k] = it.orig[k];        // every piece as the book drew it
      if (it.clip) { it.clip.g.removeAttribute('clip-path'); it.clip.cp.remove(); it.clip = null; }
    }
  };
  const play = (svg) => {
    for (const im of svg.querySelectorAll('image[data-svg-href]')) {
      im.setAttribute('href', im.dataset.svgHref);
      delete im.dataset.svgHref;
    }
    const items = svg.lfItems;
    for (const it of items) {
      if (it.clip) {
        try {
          const b = it.el.getBBox();
          it.box = b;
          it.clip.r.setAttribute('x', b.x - 4);
          it.clip.r.setAttribute('y', b.y - 4);
          it.clip.r.setAttribute('height', b.height + 8);
        } catch (e) {  }
      }
    }
    const end = Math.max(0, ...items.filter((i) => i.k !== 'follow').map((i) => i.t + i.d));
    const t0 = performance.now();
    const frame = (now) => {
      const dt = now - t0;
      for (const it of items) {
        if (it.k === 'follow') continue;
        const raw = Math.min(1, Math.max(0, (dt - it.t) / it.d));
        if (raw === it.raw) continue;
        it.raw = raw;
        show(it, raw <= 0 ? 0 : raw >= 1 ? 1 : it.e(raw));
      }
      for (const it of items) if (it.k === 'follow') keepPace(it);
      if (dt < end + 20) requestAnimationFrame(frame); else finish(items);
    };
    requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      play(e.target);
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.18 });
  for (const svg of figs) {
    if (!svg.getClientRects().length) continue;          // not shown in this edition
    svg.lfItems = setup(svg);
    for (const it of svg.lfItems) { if (it.k === 'follow') it.clip.r.setAttribute('width', 0); else show(it, 0); }
    io.observe(svg);
  }
  addEventListener('beforeprint', () => figs.forEach((svg) => svg.lfItems && finish(svg.lfItems)));
})();
