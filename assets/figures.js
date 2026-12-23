(() => {
  const root = document.documentElement;
  const NS = 'http://www.w3.org/2000/svg';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = t => t * t * (3 - 2 * t);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeIn = t => t * t;
  const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const backOut = t => 1 + 2.3 * Math.pow(t - 1, 3) + 1.3 * Math.pow(t - 1, 2);   // settles after a small overshoot
  const linear = t => t;
  const EASE = { in: easeIn, out: easeOut, inout: easeInOut };
  const f1 = n => n.toFixed(1);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const make = (name, cls) => {
    const n = document.createElementNS(NS, name);
    if (cls) n.setAttribute('class', cls);
    return n;
  };
  
  function prepare(group, [px, py]) {
    const points = [], lines = [], strokes = [];
    for (const node of [...group.children]) {
      const m = node.dataset.m || '';
      const at = node.dataset.at ? node.dataset.at.trim().split(/\s+/).map(Number) : null;
      if (m === 'fill') {                                // arrives as an outline, fills in later
        node.setAttribute('stroke', 'currentColor');
        node.setAttribute('stroke-width', '1');
      }
      if (node.getAttribute('stroke')) strokes.push({ node, sw: parseFloat(node.getAttribute('stroke-width') || 1) });
      if (node.tagName === 'circle') {
        const x = +node.getAttribute('cx'), y = +node.getAttribute('cy'), r = +node.getAttribute('r');
        if (Math.hypot(x - px, y - py) < 1 && node.getAttribute('fill') !== 'none') { node.remove(); continue; }
        if (m === 'grow') { lines.push({ node, kind: m, at, r }); continue; }
        if (m === 'orbit') {
          const [cx, cy, rx, ry, rot, sweep] = node.dataset.orbit.trim().split(/\s+/).map(Number);
          const a = rot * Math.PI / 180, dx = x - cx, dy = y - cy;
          const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
          lines.push({ node, kind: m, at, cx, cy, rx, ry, rot: a, sweep: sweep * Math.PI / 180, th: Math.atan2(ly / ry, lx / rx) });
          continue;
        }
        if (m === 'slide') { lines.push({ node, kind: m, at, dx: px - x, dy: py - y }); continue; }
        if (m === 'pop') { lines.push({ node, kind: m, at }); continue; }
        points.push({ node, d: Math.hypot(x - px, y - py) });
        if (m === 'fill') lines.push({ node, kind: m, at, r });
      } else if (m === 'drop' || m === 'pop' || m === 'open') {
        lines.push({ node, kind: m, at });
      } else {
        const dashed = node.hasAttribute('stroke-dasharray');   // dotted lines fade in instead of drawing
        if (!dashed) {                                          // (pathLength would stretch their own dashes into one)
          node.setAttribute('pathLength', '1');
          node.style.strokeDasharray = '1 1';
        }
        lines.push({ node, kind: 'line', dashed, at, ease: EASE[node.dataset.ease] || linear });
      }
    }
    const free = lines.filter(l => !l.at), M = free.length, w = Math.min(1, 2.2 / Math.max(1, M));
    free.forEach((l, j) => { l.at = [M > 1 ? (1 - w) * j / (M - 1) : 0, w]; });
    const far = Math.max(1, ...points.map(p => p.d));
    points.forEach(p => { p.d /= far; });
    return { points, lines, strokes, px, py, e: 0, d: 0, on: 0, over: false, lastE: -1, lastD: -1 };
  }
  
  function setStrokeScale(fig, scale, weight = 1) {
    for (const s of fig.strokes) s.node.setAttribute('stroke-width', (s.sw * weight / scale).toFixed(3));
  }
  
  function setBurst(fig, e, over) {
    const key = e + (over ? 2 : 0);
    if (key === fig.lastE || (Math.abs(key - fig.lastE) < 1e-3 && e > 0 && e < 1)) return;
    fig.lastE = key;
    for (const p of fig.points) {
      const u = clamp((e - 0.55 * p.d) / 0.45);
      const s = over ? backOut(u) : smooth(u);
      p.node.style.opacity = String(Math.min(1, u * 1.5));
      p.node.setAttribute('transform', `translate(${fig.px} ${fig.py}) scale(${s.toFixed(3)}) translate(${-fig.px} ${-fig.py})`);
    }
  }
  
  function setDraw(fig, d) {
    // small steps are skipped, but never the ends: a fold that stops a hair above 0 left a line's round cap as a dot
    if (d === fig.lastD || (Math.abs(d - fig.lastD) < 1e-3 && d > 0 && d < 1)) return;
    fig.lastD = d;
    for (const l of fig.lines) {
      const t = clamp((d - l.at[0]) / l.at[1]), n = l.node;
      switch (l.kind) {
        case 'grow':
          n.setAttribute('r', (l.r * easeOut(t)).toFixed(2));
          n.style.opacity = t > 0 ? '1' : '0';
          break;
        case 'fill':
          n.setAttribute('r', (l.r - 0.5 + 0.5 * t).toFixed(2));
          n.style.fillOpacity = String(easeOut(t));
          break;
        case 'orbit': {
          const th = l.th - l.sweep * (1 - easeOut(t));
          const lx = l.rx * Math.cos(th), ly = l.ry * Math.sin(th);
          n.setAttribute('cx', f1(l.cx + lx * Math.cos(l.rot) - ly * Math.sin(l.rot)));
          n.setAttribute('cy', f1(l.cy + lx * Math.sin(l.rot) + ly * Math.cos(l.rot)));
          n.style.opacity = String(clamp(t * 5));
          break;
        }
        case 'slide': {
          const u = 1 - easeInOut(t);
          n.setAttribute('transform', `translate(${f1(l.dx * u)} ${f1(l.dy * u)})`);
          n.style.opacity = t > 0 ? '1' : '0';
          break;
        }
        case 'drop': case 'pop': case 'open': {
          if (!l.c) {                                       // a hidden figure has no box yet (Firefox throws): try again later
            let b = null;
            try { b = n.getBBox(); } catch (_) {  }
            if (!b || !b.width) break;
            l.c = [b.x + b.width / 2, b.y + b.height / 2];
          }
          const s = (t > 0 ? (l.kind === 'open' ? easeOut(t) : backOut(t)) : 0).toFixed(3);
          n.setAttribute('transform', l.kind === 'drop' ? `translate(0 ${l.c[1]}) scale(1 ${s}) translate(0 ${-l.c[1]})`
            : l.kind === 'open' ? `translate(${l.c[0]} 0) scale(${s} 1) translate(${-l.c[0]} 0)`
            : `translate(${l.c[0]} ${l.c[1]}) scale(${s}) translate(${-l.c[0]} ${-l.c[1]})`);
          n.style.opacity = l.kind === 'open' ? String(clamp(t * 2)) : t > 0 ? '1' : '0';
          break;
        }
        default:
          if (l.dashed) n.style.opacity = String(t);
          else {
            n.style.strokeDashoffset = String(1 - l.ease(t));
            n.style.opacity = t > 0 ? '1' : '0';           // a zero-length dash with round caps would show as a dot
          }
      }
    }
  }
  
  function stages() {
    const hero = document.querySelector('.hero-line');
    const section = document.querySelector('.stages');
    const stage = section && section.querySelector('.stage');
    if (!hero || !stage || !window.SVGPathElement) return false;
    const items = [...section.querySelectorAll('.index .list li')];
    const caps = [...stage.querySelectorAll('.cap')];
    const marks = [...stage.querySelectorAll('.marks button')];
    const capsBox = stage.querySelector('.caps'), marksBox = stage.querySelector('.marks');
    const N = items.length;
    if (!N || caps.length !== N) return false;
    const SEG = 1.0;                                   // viewports of scroll for each project
    const SETTLE = 80;                                 // ms the scroll must rest on a project before it plays
    const T = { fold: 260, travel: 420, burst: 540, draw: 1400, cap: 300 };
    const LEAVE = 0.12;                                // how far past the last project (in screens) the figure folds
    const TAIL = 0.35;                                 // how long the stage stays after the last project before the page moves on
    const CARRY = (d, h) => Math.round(clamp(620 + d / h * 260, 820, 1250));   // ms to carry the page d px (h: the screen)
    const field = make('svg', 'field');
    field.setAttribute('aria-hidden', 'true');
    field.setAttribute('focusable', 'false');
    const layer = make('g');
    const person = make('circle', 'person');
    const tag = make('text', 'tag field-tag');
    tag.textContent = (document.querySelector('.hero .tag') || {}).textContent || 'a person';   
    field.append(layer, person, tag);
    document.body.append(field);
    const figs = items.map(li => {
      const g = make('g', 'fig');
      for (const c of [...li.querySelector('.fig').children]) g.append(c.cloneNode(true));
      layer.append(g);
      const fig = prepare(g, JSON.parse(li.dataset.person));
      fig.g = g;
      fig.box = JSON.parse(li.dataset.box);
      fig.drawMs = Math.round((+li.querySelector('.fig').dataset.draw || T.draw) * 0.72);
      setBurst(fig, 0, false);
      setDraw(fig, 0);
      return fig;
    });
    const snaps = items.map(() => {                   // where the page comes to rest: one point per project
      const s = document.createElement('div');
      s.className = 'snap';
      section.append(s);
      return s;
    });
    let W, H, top, segPx, k, homes, heroEnd, raf = 0, shown = false, timer = 0;
    let P = [0, 0], R = 6.5, cur = -1, pendingI = -1, pendingAt = 0;
    let lastY = 0, leaveY = 0, unpinY = 0, dockY = 0, gutterX = 32, bandPx = 250, waitR = 6.5;   // the end: see LEAVE and TAIL
    let glide = 1, glideFrom = null, glideRFrom = 6.5, rAnim = 6.5, wasCoda = false;
    let othersY = 0, carry = null, holdUntil = 0;           // the stop at Other works; the page carrying itself; the rest of a gesture held
    const codaBlock = document.querySelector('.others-coda');
    const codaDot = codaBlock && codaBlock.querySelector('.coda-dot');
    const otherRows = [...document.querySelectorAll('.others a.row')];
    const others = document.querySelector('.others');
    let hoveredRow = null, roamBlend = 0, docRoamY = 0;
    const tweens = new Map();
    const tween = (key, from, to, t0, dur, ease, apply) => { tweens.set(key, { from, to, t0, dur, ease, apply }); wake(); };
    
    function coverEnd() {
      const r = hero.getBoundingClientRect();
      const land = r.width >= r.height;
      const pts = JSON.parse(hero.dataset[land ? 'land' : 'port']);
      const [vw, vh] = hero.dataset[land ? 'landBox' : 'portBox'].split(' ').map(Number);
      const s = Math.min(r.width / vw, r.height / vh);
      const [x, y] = pts[pts.length - 1];
      return [(r.width - vw * s) / 2 + x * s, (r.height - vh * s) / 2 + y * s];
    }
    
    const screenH = () => stage.offsetHeight || innerHeight;
    function layout() {
      W = root.clientWidth;
      H = screenH();
      field.setAttribute('width', W);
      field.setAttribute('height', H);
      field.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const margin = parseFloat(getComputedStyle(root).getPropertyValue('--margin')) || 64;
      const inset = Math.max(margin, (W - 1440) / 2 + margin);
      const narrow = W < 900;
      // the room the figures get: left of the caption on wide screens; on narrow ones, between the header and the tallest
      // caption, and there each figure stands on the room's floor so it reads with its caption rather than floating above it
      const capTop = narrow ? H - 84 - Math.max(...caps.map(c => c.offsetHeight)) - 32 : 0;
      const box = narrow ? [margin, 88, W - margin, Math.max(H * 0.5, capTop)] : [inset, 104, inset + (W - 2 * inset) * 0.58, H - 112];
      const bw = box[2] - box[0], bh = box[3] - box[1];
      k = Math.min(2.3, ...figs.map(f => Math.min(bw / (f.box[2] - f.box[0]), bh / (f.box[3] - f.box[1]))));
      const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
      homes = figs.map(f => [cx - ((f.box[0] + f.box[2]) / 2 - f.px) * k,
                             narrow ? box[3] - (f.box[3] - f.py) * k : cy - ((f.box[1] + f.box[3]) / 2 - f.py) * k]);
      figs.forEach((f, i) => {
        f.g.setAttribute('transform', `translate(${f1(homes[i][0])} ${f1(homes[i][1])}) scale(${k.toFixed(3)}) translate(${-f.px} ${-f.py})`);
        setStrokeScale(f, k, 1.1);
      });
      top = section.offsetTop;
      segPx = SEG * H;
      // after the last project the stage stays only a moment (TAIL): long enough for the figure to fold, short enough that
      // the page moves on at once (a whole pinned screen there read as a dead stretch); with no coda, as before
      section.style.height = `${Math.round(codaDot ? (N - 1) * segPx + H + TAIL * H : N * segPx + H)}px`;
      snaps.forEach((s, i) => { s.style.top = `${Math.round(i * segPx)}px`; });
      lastY = top + (N - 1) * segPx;
      leaveY = lastY + LEAVE * H;
      unpinY = codaDot ? lastY + TAIL * H : top + N * segPx;
      gutterX = Math.max(8, margin * 0.5);              // the page's left margin, clear of every line of text
      // the last stretch, where the point slides across into the coda's column: on a wide screen it never meets a line of
      // text there (the names start further in); on a narrow one the names start at the margin, so the slide is kept to the
      // blank between the last row and the coda, and the point waits a size smaller in the narrow margin
      bandPx = W < 900 ? 64 : 0.28 * H;
      waitR = W < 900 ? 4.5 : 6.5;
      if (codaDot && others) {
        // the stop: Other works' heading just under the header (its own scroll-margin-top, as a link to #other-works has it)
        const or = others.getBoundingClientRect();
        othersY = Math.round(scrollY + or.top - (parseFloat(getComputedStyle(others).scrollMarginTop) || 0));
        // where the point waits: about as high as it already stands, and low enough that the end of the page still brings
        // the coda's place up to it (so it always settles, a little before the page ends); and if the coda is already in
        // sight at the stop, low enough that it settles on the way there
        const cr = codaDot.getBoundingClientRect();
        const slotDocY = scrollY + cr.top + cr.height / 2;
        const atEnd = slotDocY - Math.max(0, root.scrollHeight - root.clientHeight);
        const atStop = slotDocY - othersY;
        const want = Math.max(atEnd + 24, homes[N - 1][1], atStop <= H - 56 ? atStop + 8 : 0);
        dockY = Math.max(atEnd + 1, clamp(want, H * 0.3, H - 48));
      }
      heroEnd = coverEnd();
      if (cur >= 0) { tweens.delete('person'); P = homes[cur]; }
    }
    
    function show(i, now) {
      const prev = cur;
      cur = pendingI = i;
      if (prev >= 0) {
        const f = figs[prev];
        f.over = false;
        tween(`e${prev}`, f.e, 0, now, T.fold, easeIn, v => { f.e = v; });
        tween(`d${prev}`, f.d, 0, now, T.fold * 0.8, easeIn, v => { f.d = v; });
        tween(`c${prev}`, f.on, 0, now, 250, linear, v => { f.on = v; });
      }
      if (i < 0) return;
      const f = figs[i];
      f.over = true;
      const from = P.slice(), to = homes[i];
      const travel = Math.hypot(to[0] - from[0], to[1] - from[1]) > 1 ? T.travel : 0;
      if (travel) tween('person', 0, 1, now + 60, T.travel, easeInOut, t => { P = lerp(from, to, t); });
      const t1 = now + (travel ? 60 + travel * 0.65 : 40);
      tween(`e${i}`, f.e, 1, t1, T.burst, linear, v => { f.e = v; });          // the stagger lives in setBurst
      tween(`d${i}`, f.d, 1, t1 + 240, f.drawMs, linear, v => { f.d = v; });
      tween(`c${i}`, f.on, 1, t1 + 60, T.cap, easeOut, v => { f.on = v; });
      if (still) {
        tweens.clear();
        P = to.slice();
        f.e = f.d = f.on = 1;
        if (prev >= 0) figs[prev].e = figs[prev].d = figs[prev].on = 0;
      }
    }
    function runTweens(now) {
      let live = false;
      for (const [key, tw] of tweens) {
        const t = clamp((now - tw.t0) / tw.dur);
        tw.apply(tw.from + (tw.to - tw.from) * tw.ease(t));
        if (now - tw.t0 < tw.dur) live = true; else tweens.delete(key);
      }
      return live;
    }
    function frame(now) {
      raf = 0;
      // 0. The page carrying itself between the last project and Other works (see carryTo): a step of the page's own clock.
      if (carry) {
        const t = clamp((now - carry.t0) / carry.dur);
        scrollTo({ top: carry.from + (carry.to - carry.from) * easeInOut(t), behavior: 'instant' });
        if (t >= 1) {
          if (carry.to === lastY) ready = true;
          carry = null;
          root.style.scrollSnapType = '';
          holdUntil = now + 200;                            // the rest of the gesture that started it (a trackpad's glide) is let go
        }
      }
      const y = scrollY;
      const p = (y - top) / segPx;
      // on the way to Other works the ending starts at once, before the page moves (see carryTo)
      const inCoda = Boolean(codaDot && (y > leaveY || (carry && carry.to === othersY)));
      // 1. On the cover the point is tied to the scroll: it drifts from the line's end to its first place.
      if (y < top) {
        tweens.delete('person');
        const t = still ? 1 : easeOut(clamp(y / top));
        P = y <= 0 ? heroEnd.slice() : lerp(heroEnd, homes[0], t);
        R = 6.5 + (8 * k - 6.5) * t;
      } else if (!inCoda) {
        if (wasCoda && !still) tween('r', R, 8 * k, now, T.travel, easeInOut, v => { rAnim = v; });   // back from the end: it grows again
        R = tweens.has('r') ? rAnim : 8 * k;
      }
      // 2. Which project the scroll rests on. Leaving the last one, the figure folds back into the point and the point
      //    sets off for the margin.
      const want = (y < top || inCoda) ? -1 : clamp(Math.floor(p + 1e-6), 0, N - 1);
      if (want !== cur) {
        if (inCoda) {
          if (cur >= 0 && !still) {
            glideFrom = P.slice();
            glideRFrom = R;
            glide = 0;
            tween('glide', 0, 1, now + 60, T.travel + 120, linear, v => { glide = v; });
          }
          show(-1, now);
        }
        else if (want !== pendingI) { pendingI = want; pendingAt = now; }
        else if (still || now - pendingAt >= SETTLE) show(want, now);
      }
      // 3. The clocks, then the drawing. At the end: the point waits in the margin while the page passes, slides across as
      //    the coda's place comes up, settles into it and from then on rides the page; the coda's line draws out of it.
      const live = runTweens(now);
      if (inCoda) {
        tweens.delete('person');
        tweens.delete('r');
        const cr = codaDot.getBoundingClientRect();
        const slot = [cr.left + cr.width / 2, cr.top + cr.height / 2];
        // on the way back the point leaves the coda for the margin and waits there while Other works passes; once the stage
        // is back it goes to the figure's place (step 1) and the figure plays around it
        const back = Boolean(carry && carry.to === lastY);
        const docked = !back && slot[1] <= dockY;
        let target, rTarget = 6.5;
        if (back) { target = [gutterX, dockY]; rTarget = waitR; }
        else if (docked) target = slot;
        else {
          const a = smooth(clamp(1 - (slot[1] - dockY) / bandPx));
          target = [gutterX + (slot[0] - gutterX) * a, dockY];
          rTarget = waitR + (6.5 - waitR) * a;
        }
        if (roamBlend > 1e-3 && W >= 900 && !carry) target = lerp(target, [slot[0], docRoamY - y], roamBlend);
        const g = still || !glideFrom ? 1 : easeInOut(glide);
        P = g < 1 ? lerp(glideFrom, target, g) : target;
        R = g < 1 ? glideRFrom + (rTarget - glideRFrom) * g : rTarget;
        codaBlock.classList.toggle('on', docked);
        codaBlock.classList.toggle('roam', roamBlend > 0.25 && W >= 900);
      } else if (codaBlock) {
        codaBlock.classList.remove('on', 'roam');
      }
      wasCoda = inCoda;
      person.setAttribute('cx', f1(P[0]));
      person.setAttribute('cy', f1(P[1]));
      person.setAttribute('r', R.toFixed(2));
      tag.setAttribute('x', f1(P[0] + 16));
      tag.setAttribute('y', f1(P[1] + 5));
      tag.classList.toggle('on', shown && y < H * 0.06);
      figs.forEach((fig, j) => {
        setBurst(fig, fig.e, fig.over);
        setDraw(fig, fig.d);
        const cap = caps[j];
        cap.style.opacity = String(fig.on);
        cap.style.setProperty('--dy', `${f1((1 - fig.on) * 14)}px`);
        cap.classList.toggle('on', fig.on > 0.5);
        cap.tabIndex = fig.on > 0.5 ? 0 : -1;
      });
      marks.forEach((m, j) => m.classList.toggle('on', j === cur));
      const past = y - unpinY;                            // as the stage leaves, the captions and marks fade out
      const fade = past > 0 ? 1 - clamp(past / (0.4 * H)) : 1;
      if (!codaDot) {
        field.style.opacity = String(fade);
        field.style.transform = past > 0 ? `translateY(${f1(-past)}px)` : '';
      } else {
        field.style.opacity = '1';
        field.style.transform = '';
      }
      capsBox.style.opacity = marksBox.style.opacity = String(fade);
      capsBox.style.visibility = marksBox.style.visibility = fade > 0 ? '' : 'hidden';
      if (live || want !== cur || carry) raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    
    function carryTo(to, now) {
      const from = scrollY;
      if (Math.abs(to - from) < 2) return;
      if (still) { scrollTo({ top: to, behavior: 'instant' }); return; }
      root.style.scrollSnapType = 'none';
      // going down, the figure folds and the point steps aside first, and the page follows a moment later, so the point is
      // in the margin before any line of Other works passes it (as a project's change plays fold, then travel, then burst);
      // going back, the point steps out of the coda into the margin at once, and the figure plays around it at the stop
      carry = { from, to, t0: now + (to === othersY ? 220 : 0), dur: CARRY(Math.abs(to - from), H) };
      if (to === lastY) {
        glideFrom = P.slice();
        glideRFrom = R;
        glide = 0;
        tween('glide', 0, 1, now, T.travel + 260, linear, v => { glide = v; });
      }
      wake();
    }
    const between = y => Boolean(codaDot) && y > lastY + 6 && y < othersY - 6;
    // "ready": the page has come to rest on the last project, so it has been seen; only then does going down go on
    let ready = false, prevY = scrollY, dir = 0, restTimer = 0, touching = false;
    // "stroke": a wheel, a finger or a paging key set the page going, so it is read step by step and the page may take over
    // on the way. Anything else is a jump and passes the ending by: the menu's Work, Home and End, the scrollbar, a word the
    // browser finds, a tap on a phone's status bar. (Until 2026-12-23 these too were caught on the way up from Other works,
    // so the menu and the Home key ended on the last project.) A jump that ends in between goes to the nearer stop.
    let stroke = false;
    const heading = d => (d > 0 && ready && cur === N - 1 ? othersY : lastY);
    const nearer = y => (y - lastY > othersY - y ? othersY : lastY);
    const atRest = () => {                              // the scroll has stopped: on the last project, or in between
      if (carry || touching) return;
      const y = scrollY;
      if (between(y)) carryTo(stroke ? heading(dir) : nearer(y), performance.now());
      else if (Math.abs(y - lastY) < 6) ready = true;
      stroke = false;
    };
    const jump = () => {
      stroke = false;
      if (carry) { carry = null; root.style.scrollSnapType = ''; }
      clearTimeout(restTimer);
      restTimer = setTimeout(atRest, 400);              // in case the jump goes nowhere: otherwise each scroll sets it again
    };
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (a && a.hash && a.href.split('#')[0] === location.href.split('#')[0]) jump();
    });
    addEventListener('keydown', e => {
      if (e.key === 'Home' || e.key === 'End' || (e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))) jump();
      else if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) stroke = true;
    });
    addEventListener('touchstart', () => { touching = stroke = true; }, { passive: true });
    const untouch = () => { touching = false; clearTimeout(restTimer); restTimer = setTimeout(atRest, 140); };
    addEventListener('touchend', untouch, { passive: true });
    addEventListener('touchcancel', untouch, { passive: true });
    addEventListener('wheel', e => {
      if (!codaDot || !e.deltaY) return;
      stroke = true;
      const now = performance.now();
      if (carry || now < holdUntil) {                   // on the way, and the rest of the same gesture: the wheel waits
        e.preventDefault();
        holdUntil = Math.max(holdUntil, now + 160);
        return;
      }
      const y = scrollY;
      if (e.deltaY > 0 && Math.abs(y - lastY) < 6 && ready && cur === N - 1) { e.preventDefault(); carryTo(othersY, now); }
      else if (e.deltaY < 0 && y > lastY + 6 && y <= othersY + 6) { e.preventDefault(); carryTo(lastY, now); }
    }, { passive: false });
    function reveal() {                                   // the point appears where the cover line ends
      if (shown) return;
      shown = true;
      person.classList.add('on');
      wake();
    }
    layout();
    P = heroEnd.slice();
    wake();
    const line = hero.querySelector('.land .ink-line, .port .ink-line');
    if (still || scrollY > 0 || !line) reveal();
    else {
      hero.addEventListener('animationend', reveal, { once: true });
      setTimeout(reveal, 3400);                           // in case the animation never reports back
    }
    addEventListener('scroll', () => {
      const y = scrollY;
      if (y > 0) reveal();
      if (!carry) {
        if (Math.abs(y - prevY) > 0.5) dir = Math.sign(y - prevY);
        if (between(y) && stroke && !touching && (dir < 0 || (ready && cur === N - 1))) carryTo(heading(dir), performance.now());
        if (Math.abs(y - lastY) >= 6) ready = false;
        clearTimeout(restTimer);
        restTimer = setTimeout(atRest, 140);            // at rest in between: on to the stop it was heading for
      }
      prevY = y;
      wake();
    }, { passive: true });
    addEventListener('resize', () => {                  // a phone's sliding toolbar resizes the window too: that changes nothing here
      clearTimeout(timer);
      timer = setTimeout(() => { if (root.clientWidth !== W || screenH() !== H) { layout(); wake(); } }, 120);
    });
    marks.forEach((m, j) => m.addEventListener('click', () =>
      scrollTo({ top: top + j * segPx, behavior: still ? 'instant' : 'smooth' })));
    let movedAt = 0, mx = -1, my = -1;
    addEventListener('pointermove', e => {
      if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 1) movedAt = performance.now();
      mx = e.clientX;
      my = e.clientY;
    }, { passive: true });
    otherRows.forEach(row => {
      const enter = (e) => {
        if (still || W < 900) return;
        if (e && e.type === 'mouseenter' && performance.now() - movedAt > 250) return;
        const nm = row.querySelector('.nm') || row;
        const nr = nm.getBoundingClientRect();
        const ty = scrollY + nr.top + nr.height * 0.54;
        const now = performance.now();
        if (!hoveredRow && roamBlend < 0.05) docRoamY = ty;
        else tween('roamY', docRoamY, ty, now, 220, easeOut, v => { docRoamY = v; });
        hoveredRow = row;
        tween('roam', roamBlend, 1, now, 260, easeOut, v => { roamBlend = v; });
      };
      const leave = () => {
        if (hoveredRow !== row) return;
        hoveredRow = null;
        tween('roam', roamBlend, 0, performance.now(), 300, easeInOut, v => { roamBlend = v; });
      };
      row.addEventListener('mouseenter', enter);
      row.addEventListener('focus', enter);
      row.addEventListener('mouseleave', leave);
      row.addEventListener('blur', leave);
    });
    return true;
  }
  
  function progress() {
    const src = document.querySelector('.page-project .p-fig');
    if (!src || !window.SVGPathElement) return false;
    const svg = make('svg', 'progress-fig');
    svg.setAttribute('viewBox', '0 0 412 300');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const g = make('g');
    for (const c of [...src.querySelector('.fig').children]) g.append(c.cloneNode(true));
    svg.append(g);
    document.body.append(svg);
    const [px, py] = JSON.parse(src.dataset.person);
    const fig = prepare(g, [px, py]);
    const person = make('circle', 'person');
    person.setAttribute('cx', px);
    person.setAttribute('cy', py);
    person.setAttribute('r', '8');
    svg.append(person);
    setBurst(fig, 1, false);
    let raf = 0;
    const fit = () => setStrokeScale(fig, Math.max(0.05, svg.getBoundingClientRect().width / 412));
    const frame = () => {
      raf = 0;
      setDraw(fig, still ? 1 : clamp(scrollY / Math.max(1, root.scrollHeight - innerHeight)));
      svg.classList.toggle('on', src.getBoundingClientRect().bottom < 0);      // once the large one has left the screen
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    fit();
    frame();
    addEventListener('scroll', wake, { passive: true });
    addEventListener('resize', () => { fit(); wake(); });
    return true;
  }
  if (!stages()) root.classList.remove('js-stages');
  progress();
})();
