(function () {
  function start() {
    var dlg = document.querySelector('[data-sd-player]');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    var v = dlg.querySelector('video'), want = null;
    function reach(t) {                     // the browser can go to t now (a server without ranges: once it has the file)
      for (var i = 0; i < v.seekable.length; i++) if (v.seekable.start(i) <= t && t <= v.seekable.end(i)) return true;
      return false;
    }
    function seek() {
      if (want === null || v.readyState < 1) return;
      if (Math.abs(v.currentTime - want) <= 0.2) { want = null; return; }
      if (reach(want)) { try { v.currentTime = want; want = null; } catch (e) {} }
    }
    ['loadedmetadata', 'progress', 'canplay', 'durationchange'].forEach(function (k) { v.addEventListener(k, seek); });
    function open(t) {
      if (v.dataset.poster) { v.poster = v.dataset.poster; delete v.dataset.poster; }
      if (!dlg.open) dlg.showModal();
      want = t;
      seek();
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }
    function close() { v.pause(); if (dlg.open) dlg.close(); }
    document.addEventListener('click', function (e) {
      var go = e.target.closest('[data-sd-t]');
      if (go) { e.preventDefault(); open(parseFloat(go.getAttribute('data-sd-t')) || 0); return; }
      if (e.target.closest('[data-sd-close]')) close();
    });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('close', function () { v.pause(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}());
