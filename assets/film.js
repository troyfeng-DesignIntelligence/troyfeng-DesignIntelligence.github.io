(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const img of document.querySelectorAll('img[data-dots]')) {
    const n = +img.dataset.dots, tall = img.getAttribute('height') / img.getAttribute('width'), box = img.parentElement;
    const fit = () => {
      const d = devicePixelRatio || 1, w = Math.ceil(box.clientWidth * d / n - 0.01) * n / d;
      const at = v => `${Math.round(v / 2 * d) / d}px`;                    
      Object.assign(img.style, { width: `${w}px`, left: at(box.clientWidth - w), top: at(box.clientHeight - w * tall) });
    };
    fit();
    addEventListener('resize', fit);
  }
  for (const box of document.querySelectorAll('[data-film]')) {
    const video = box.querySelector('video');
    if (!video) continue;
    if (video.autoplay && matchMedia('(prefers-reduced-motion: reduce)').matches) { video.autoplay = false; video.removeAttribute('autoplay'); video.pause(); }
    if (video.hasAttribute('data-autoplay') && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches
        && !(navigator.connection && navigator.connection.saveData)) {
      let want = false, theirs = false;
      video.addEventListener('pause', () => { if (want && !video.ended) theirs = true; });
      video.addEventListener('volumechange', () => { if (!video.muted) theirs = true; });
      new IntersectionObserver(([e]) => {
        if (theirs) return;
        want = e.isIntersecting;
        if (want) video.play().catch(() => {}); else video.pause();
      }, { threshold: 0.4 }).observe(video);
    }
    const view = box.querySelector('.pf-view'), play = view && view.querySelector('a[data-play]');
    if (play) {
      const start = () => {
        view.scrollIntoView({ block: 'center', behavior: calm ? 'instant' : 'smooth' });
        video.play().catch(() => {});
      };
      play.addEventListener('click', e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;      
        e.preventDefault();
        start();
      });
      view.querySelector('.pf-still').addEventListener('click', start);
      const show = () => {
        if (view.classList.contains('on')) return;
        const had = document.activeElement === play;
        view.classList.add('on');
        video.controls = true;
        if (had) video.focus({ preventScroll: true });
      };
      video.addEventListener('play', () => play.classList.add('wait'));
      video.addEventListener('playing', show);
      video.addEventListener('error', show);                               
      video.querySelector('source').addEventListener('error', show);
    }
    const langs = [...box.querySelectorAll('button[data-src]')];
    for (const b of langs) {
      b.addEventListener('click', () => {
        if (b.classList.contains('on')) return;
        const at = video.currentTime, playing = !video.paused && !video.ended;
        video.src = b.dataset.src;
        video.addEventListener('loadedmetadata', () => { video.currentTime = at; }, { once: true });
        video.load();
        if (playing) video.play();                 
        for (const x of langs) x.classList.toggle('on', x === b);
      });
    }
    const chapters = [...box.querySelectorAll('button[data-t]')];
    for (const b of chapters) {
      b.addEventListener('click', () => {
        video.currentTime = +b.dataset.t;
        video.play();
        video.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }
    const mark = () => {
      let on = null;
      for (const b of chapters) if (video.currentTime >= +b.dataset.t - 0.05) on = b;
      for (const b of chapters) b.parentElement.classList.toggle('on', b === on && !video.paused);
    };
    video.addEventListener('timeupdate', mark);
    video.addEventListener('seeking', mark);   
    video.addEventListener('pause', mark);
    video.addEventListener('play', mark);
  }
})();
