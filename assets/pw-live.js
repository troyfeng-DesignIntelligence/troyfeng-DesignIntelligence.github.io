(function () {
  var WHITE = [{w: 'SUNLIGHT', sea: false}, {w: 'SHUZHUANG', sea: true}, {w: 'PIANO', sea: true}, {w: 'ORGAN', sea: false},
    {w: 'TRINITY', sea: false}, {w: 'HAOYUE', sea: true}, {w: 'LONGTOU', sea: true}, {w: 'BAGUA', sea: false},
    {w: 'KOXINGA', sea: true}, {w: 'GANGZAI', sea: true}];
  var BLACK = [{w: 'SANFENG', sea: true}, {w: 'SUTANG', sea: true}, {w: 'MARK', sea: true}, {w: 'ZHAO', sea: true},
    {w: 'FISH', sea: true}, {w: 'BISHAN', sea: false}, {w: 'GULANG', sea: true}];
  var PENTA = ['C', 'D', 'E', 'G', 'A'];
  var STILL = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pentaNote(i) { return PENTA[i % 5] + (3 + Math.floor(i / 5)); }
  function Wall(root) {
    root.innerHTML = '<canvas class="pwl-stage"></canvas><div class="pwl-balls"></div><div class="pwl-labels"></div>' +
      '<div class="pwl-base"></div><div class="pwl-title">The Island Plays Itself</div><div class="pwl-readout">GULANGYU · TIDE —</div>' +
      '<div class="pwl-now">↓ LOUDEST NOW</div><div class="pwl-hint">CLICK FOR SOUND</div>';
    var cv = root.querySelector('.pwl-stage'), ctx = cv.getContext('2d');
    var ballsEl = root.querySelector('.pwl-balls'), labelsEl = root.querySelector('.pwl-labels');
    var baseEl = root.querySelector('.pwl-base'), readoutEl = root.querySelector('.pwl-readout');
    var nowEl = root.querySelector('.pwl-now'), hintEl = root.querySelector('.pwl-hint');
    var W = 0, H = 0, DPR = 1, keys = [], balls = [], ripples = [];
    var wordCanvas = null, recCanvas = null, recAlpha = 0;
    var raster = document.createElement('canvas'), rctx = raster.getContext('2d', { willReadFrequently: true });   // only ever read back
    var sp = 8, maxR = 3.5, keyTopY = 0, keybedY = 0;
    var t0 = performance.now(), lastSpawn = 0, lastRecSwap = 0;
    var tideNorm = .55, tideHeight = 3.2, recKey = -1, recSet = [], featureUntil = 0, arp = null;
    var running = false, visible = false, onRec = null, label = '';
    // ── sound: the sketch's Tone.js voice, on Web Audio ──
    var AC = null, bus = null, lastNoteAt = 0;
    function impulse(ac, seconds) {
      var n = Math.floor(ac.sampleRate * seconds), b = ac.createBuffer(2, n, ac.sampleRate);
      for (var c = 0; c < 2; c++) {
        var d = b.getChannelData(c);
        for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-6.9 * i / n);
      }
      return b;
    }
    function initAudio() {
      if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      AC = new C();
      bus = AC.createGain(); bus.gain.value = Math.pow(10, -11 / 20);
      var dry = AC.createGain(); dry.gain.value = .66;
      var wet = AC.createGain(); wet.gain.value = .34;
      var verb = AC.createConvolver(); verb.buffer = impulse(AC, 5.5);
      bus.connect(dry); dry.connect(AC.destination); bus.connect(verb); verb.connect(wet); wet.connect(AC.destination);
    }
    function freq(name) {
      var m = /^([A-G])(\d)$/.exec(name); if (!m) return 440;
      var semi = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11}[m[1]];
      return 440 * Math.pow(2, (12 * (+m[2] + 1) + semi - 69) / 12);
    }
    function note(name, vel) {
      if (!AC || AC.state !== 'running') return;
      var now = AC.currentTime; if (now - lastNoteAt < .09) return; lastNoteAt = now;
      var v = Math.max(.15, Math.min(.6, vel)), o = AC.createOscillator(), g = AC.createGain();
      o.type = 'triangle'; o.frequency.value = freq(name);
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(v, now + .006);
      g.gain.setTargetAtTime(v * .06, now + .006, .32 / 3);
      g.gain.setTargetAtTime(0, now + 1.4, 1.7 / 4);
      o.connect(g); g.connect(bus); o.start(now); o.stop(now + 1.4 + 1.8);
    }
    function layout() {
      W = root.clientWidth; H = root.clientHeight; DPR = Math.min(2, window.devicePixelRatio || 1);
      if (!W || !H) return;
      cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      sp = Math.max(6, Math.round(H * .0105)); maxR = sp * .5;
      keyTopY = Math.round(H * .34); keybedY = Math.round(H * .80);
      var KH = keybedY - keyTopY, nW = WHITE.length, blockW = W * .88, left = (W - blockW) / 2, slot = blockW / nW;
      labelsEl.innerHTML = ''; keys = [];
      for (var i = 0; i < nW; i++) {
        var cx = left + (i + .5) * slot, lbl = document.createElement('div');
        lbl.className = 'pwl-lbl'; lbl.style.left = cx + 'px';   // centred on its key, one line (piano.css)
        lbl.style.top = (keybedY + H * .03) + 'px'; labelsEl.appendChild(lbl);
        keys.push({sea: WHITE[i].sea, word: WHITE[i].w, cx: cx, bandHalf: slot * .4, topY: keyTopY, botY: keybedY,
          labelEl: lbl, seed: i * 1.3, energy: .4, energyT: .4, strike: 0});
      }
      var bi = 0;
      for (var j = 0; j < nW - 1; j++) {
        if (j % 7 === 2 || j % 7 === 6) continue;
        if (bi >= BLACK.length) break;
        var bx = left + (j + 1) * slot, bl = document.createElement('div');
        bl.className = 'pwl-lbl pwl-black'; bl.style.left = bx + 'px';
        bl.style.top = (keybedY + H * .062) + 'px'; labelsEl.appendChild(bl);
        keys.push({sea: BLACK[bi].sea, word: BLACK[bi].w, cx: bx, bandHalf: slot * .26, topY: keyTopY, botY: keyTopY + KH * .55,
          labelEl: bl, seed: 50 + bi * 1.7, energy: .35, energyT: .35, strike: 0});
        bi++;
      }
      keys.slice().sort(function (a, b) { return a.cx - b.cx; }).forEach(function (k, idx) { k.note = pentaNote(idx); });
      keys.forEach(function (k) { k.labelEl.innerHTML = k.word + '<span class="pwl-note"> ' + k.note.replace(/[0-9]/g, '') + '</span>'; });
      wordCanvas = makeDotCanvas('PIANO WHARF', Math.max(30, Math.round(H * .061)), '800', 4, 1.9);
      baseEl.style.top = keybedY + 'px';
      updateRecSet(); applyRec(); updateEnergyTargets();
      keys.forEach(function (k) { k.energy = k.energyT; });
    }
    function updateRecSet() {
      var wantSea = tideNorm > .5; recSet = [];
      for (var i = 0; i < keys.length; i++) if (keys[i].sea === wantSea) recSet.push(i);
      if (!recSet.length) recSet = keys.map(function (_, i) { return i; });
      if (recSet.indexOf(recKey) < 0) recKey = recSet[0];
    }
    function applyRec() {
      for (var i = 0; i < keys.length; i++) keys[i].labelEl.classList.toggle('pwl-rec', i === recKey);
      var k = keys[recKey]; if (!k) return;
      nowEl.style.left = k.cx + 'px'; nowEl.style.top = (keyTopY - 26) + 'px'; nowEl.style.opacity = '.42';
      var fs = Math.max(34, Math.min(72, W * .5 / Math.max(5, k.word.length) * 1.05));
      recCanvas = makeDotCanvas(k.word, fs, '800', 5, 2.4); recAlpha = 0;
      if (onRec) onRec(k.word + ' ' + k.note.replace(/[0-9]/g, ''));
    }
    function updateEnergyTargets() {
      var wantSea = tideNorm > .5;
      for (var i = 0; i < keys.length; i++) keys[i].energyT = .46 + (keys[i].sea === wantSea ? .26 : 0) + (i === recKey ? .4 : 0);
    }
    function swapRecommendation(now) {
      recKey = recSet[(recSet.indexOf(recKey) + 1) % recSet.length];
      applyRec(); updateEnergyTargets(); featureUntil = now + 5000; arp = {k: recKey, n: 5, i: 0, next: now + 200};
    }
    function spawnBall(now) {
      var ki;
      if (now < featureUntil && Math.random() < .55) ki = recKey;
      else if (Math.random() < .6 && recSet.length) ki = recSet[(Math.random() * recSet.length) | 0];
      else ki = (Math.random() * keys.length) | 0;
      var k = keys[ki], topY = H * (.17 + Math.random() * .06), dur = 900 + Math.random() * 420, d = Math.max(6, sp * 1.05);
      var el = document.createElement('div'); el.className = 'pwl-ball';
      el.style.width = d + 'px'; el.style.height = d + 'px'; el.style.left = (k.cx - d / 2) + 'px'; el.style.top = topY + 'px';
      ballsEl.appendChild(el);
      balls.push({el: el, startY: topY, endY: k.topY, t0: now, dur: dur, key: ki, landed: false, fade: 0});
    }
    function strike(ki, vel) {
      var k = keys[ki]; k.strike = Math.min(.85, k.strike + .5);
      ripples.push({x: k.cx, r: sp * 1.2, a: .42}); note(k.note, .3 + vel * .4);
    }
    function makeDotCanvas(text, fontPx, weight, dsp, dmaxR) {
      rctx.font = weight + ' ' + fontPx + 'px Arial, sans-serif';
      var tw = Math.ceil(rctx.measureText(text).width) + 6, th = Math.ceil(fontPx * 1.3) + 6;
      raster.width = tw; raster.height = th;
      rctx.font = weight + ' ' + fontPx + 'px Arial, sans-serif'; rctx.textBaseline = 'top'; rctx.fillStyle = '#000';
      rctx.clearRect(0, 0, tw, th); rctx.fillText(text, 3, 3);
      var d = rctx.getImageData(0, 0, tw, th).data, out = document.createElement('canvas');
      out.width = tw; out.height = th;
      var oc = out.getContext('2d'); oc.fillStyle = '#141418';
      for (var gy = 0; gy < th; gy += dsp) for (var gx = 0; gx < tw; gx += dsp) {
        var s = 0, n = 0;
        for (var yy = 0; yy < dsp; yy += 2) for (var xx = 0; xx < dsp; xx += 2) {
          var px = gx + xx, py = gy + yy; if (px >= tw || py >= th) continue; s += d[(py * tw + px) * 4 + 3]; n++;
        }
        var cov = n ? s / n / 255 : 0; if (cov < .18) continue;
        oc.globalAlpha = Math.min(1, .5 + .5 * cov); oc.beginPath(); oc.arc(gx, gy, dmaxR * Math.sqrt(cov), 0, 6.2832); oc.fill();
      }
      oc.globalAlpha = 1;
      return out;
    }
    function profile(v, t, seed) {
      var win = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, v))), .5);
      var a = .5 + .5 * Math.sin(v * 34 + t * 1.15 + seed), b = .5 + .5 * Math.sin(v * 13 - t * .85 + seed * 1.6);
      var c = .5 + .5 * Math.sin(v * 64 + t * 1.9 + seed * .7);
      return win * (a * .55 + b * .3 + c * .15);
    }
    function draw(now) {
      var t = STILL ? 0 : (now - t0) / 1000;
      if (!STILL) {
        var phase = ((now - t0) % 80000) / 80000, env = .5 - .5 * Math.cos(phase * Math.PI * 2);
        var spawnInterval = now < featureUntil ? 460 : 2500 - 1400 * env;
        if (now - lastRecSwap > 14000) { lastRecSwap = now; swapRecommendation(now); }
        if (arp && now >= arp.next && now < featureUntil && arp.i < arp.n) { strike(arp.k, .5); arp.i++; arp.next = now + 240; }
        if (now - lastSpawn > spawnInterval && balls.length < 7) { lastSpawn = now; spawnBall(now); }
      }
      for (var i = balls.length - 1; i >= 0; i--) {
        var b = balls[i];
        if (!b.landed) {
          var p = Math.min(1, (now - b.t0) / b.dur); b.el.style.top = (b.startY + (b.endY - b.startY) * p * p) + 'px';
          if (p >= 1) { b.landed = true; strike(b.key, Math.min(1, (1300 - b.dur) / 400 + .3)); }
        } else {
          b.fade += .1; b.el.style.opacity = Math.max(0, 1 - b.fade);
          if (b.fade >= 1) { b.el.remove(); balls.splice(i, 1); }
        }
      }
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#141418';
      for (var ki = 0; ki < keys.length; ki++) {
        var k = keys[ki];
        k.energy += (k.energyT - k.energy) * .04; k.strike *= .9;
        var e = Math.min(1.4, k.energy + k.strike), hwScale = Math.min(1.28, e), dotScale = .6 + .4 * Math.min(1, e), rBoost = 1 + k.strike * .55;
        var span = k.botY - k.topY;
        for (var y = k.topY + sp * .5; y <= k.botY; y += sp) {
          var hw = k.bandHalf * hwScale * profile((y - k.topY) / span, t, k.seed);
          if (hw < 2) continue;
          for (var x = k.cx - hw; x <= k.cx + hw; x += sp) {
            var dd = Math.abs(x - k.cx) / hw; if (dd > 1) continue;
            var r = maxR * Math.sqrt(1 - dd * dd) * dotScale * rBoost; if (r < .5) continue;
            ctx.globalAlpha = Math.min(1, .42 + .62 * (r / maxR)); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
      for (var ri = ripples.length - 1; ri >= 0; ri--) {
        var rp = ripples[ri]; rp.r += 2.4; rp.a *= .95;
        if (rp.a < .03) { ripples.splice(ri, 1); continue; }
        ctx.strokeStyle = 'rgba(20,20,24,' + rp.a.toFixed(3) + ')'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(rp.x, keybedY, rp.r, rp.r * .34, 0, 0, 6.2832); ctx.stroke();
      }
      if (wordCanvas) ctx.drawImage(wordCanvas, Math.round(W * .036), Math.round(H * .047));
      if (recCanvas) {
        recAlpha += (1 - recAlpha) * .05; ctx.globalAlpha = recAlpha;
        ctx.drawImage(recCanvas, (W - recCanvas.width) / 2, Math.round(H * .15)); ctx.globalAlpha = 1;
      }
    }
    function loop(now) { if (!running) return; draw(now); requestAnimationFrame(loop); }
    function play() { if (running || !visible) return; running = true; requestAnimationFrame(loop); }
    function pause() { running = false; }
    this.setTide = function (h, hour) {
      tideHeight = h; tideNorm = Math.max(0, Math.min(1, (h - .1) / (5.45 - .1)));
      label = hour == null ? '' : ' · ' + (hour < 10 ? '0' : '') + hour + ':00';
      readoutEl.textContent = 'GULANGYU · TIDE ' + h.toFixed(2) + ' m' + label;
      updateRecSet(); applyRec(); updateEnergyTargets();
      if (!running) draw(performance.now());
    };
    this.onRec = function (fn) { onRec = fn; };
    this.sound = function () { initAudio(); hintEl.classList.add('off'); };
    root.addEventListener('click', this.sound);
    window.addEventListener('resize', function () { layout(); if (!running) draw(performance.now()); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) play(); else pause(); }).observe(root);
    } else { visible = true; }
    layout(); draw(performance.now()); play();
  }
  function start() {
    var root = document.querySelector('[data-pw-live]'); if (!root) return;
    var tide = root.getAttribute('data-tide').split(',').map(Number);
    var wall = new Wall(root);
    var day = document.querySelector('[data-pw-day]'), head = day && day.querySelector('.pw-head');
    var readEl = document.querySelector('[data-pw-read]'), loudEl = document.querySelector('[data-pw-loudest]');
    var playBtn = document.querySelector('[data-pw-play]'), hourEl = document.querySelector('[data-pw-hour]');
    var hour = 0, timer = null, raf = 0;
    var chEls = day ? Array.prototype.slice.call(day.querySelectorAll('[data-ch]')) : [];
    var chHours = Array.from(new Set(chEls.map(function (el) { return +el.getAttribute('data-ch'); }))).sort(function (a, b) { return a - b; });
    var topPct = head ? parseFloat(head.getAttribute('data-top')) : 2.264;
    var botPct = head ? parseFloat(head.getAttribute('data-bot')) : 97.736;
    wall.onRec(function (s) { if (loudEl) loudEl.textContent = s; });
    function markChapter(h) {
      var active = chHours[0];
      for (var i = 0; i < chHours.length; i++) if (chHours[i] <= h) active = chHours[i];
      chEls.forEach(function (el) { el.classList.toggle('on', +el.getAttribute('data-ch') === active); });
    }
    function set(h, smoothP) {
      var changed = h !== hour || smoothP === undefined;
      hour = h;
      if (changed) {
        wall.setTide(tide[h], h);
        var txt = (h < 10 ? '0' : '') + h + ':00 · ' + tide[h].toFixed(2) + ' m';
        if (readEl) readEl.textContent = 'GULANGYU · TIDE ' + tide[h].toFixed(2) + ' M · ' + (h < 10 ? '0' : '') + h + ':00';
        if (hourEl) hourEl.textContent = txt;
        markChapter(h);
      }
      if (head) {
        if (smoothP !== undefined) head.style.top = (topPct + smoothP * (botPct - topPct)).toFixed(3) + '%';
        else head.style.top = head.getAttribute('data-y' + h);
      }
    }
    function syncScroll() {
      raf = 0;
      if (timer || !day) return;
      var rect = day.getBoundingClientRect();
      var topDoc = rect.top + window.scrollY;
      var startY = Math.max(0, topDoc - window.innerHeight * 0.25);
      var endY = Math.max(startY + 200, topDoc + rect.height - window.innerHeight * 0.55);
      var p = Math.max(0, Math.min(1, (window.scrollY - startY) / (endY - startY)));
      set(Math.round(p * 23), p);
    }
    function onScroll() {
      if (timer || raf) return;
      raf = requestAnimationFrame(syncScroll);
    }
    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
      if (playBtn) playBtn.classList.remove('on');
      if (day) day.classList.remove('pw-auto');
    }
    if (day && !STILL) {
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll, { passive: true });
    }
    if (playBtn) playBtn.addEventListener('click', function () {
      if (timer) { stop(); return; }
      wall.sound(); playBtn.classList.add('on');
      if (day) day.classList.add('pw-auto');
      set(0);
      timer = setInterval(function () { if (hour >= 23) { stop(); return; } set(hour + 1); }, 2500);
    });
    set(0);
    if (!STILL) syncScroll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}());
