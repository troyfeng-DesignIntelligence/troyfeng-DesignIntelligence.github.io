(function () {
  function start() {
    var dlg = document.querySelector('[data-dm-player]');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    var video = dlg.querySelector('video');
    if (!video) return;
    function open() {
      if (video.dataset.poster) { video.poster = video.dataset.poster; delete video.dataset.poster; }
      if (!dlg.open) dlg.showModal();
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }
    function close() {
      video.pause();
      if (dlg.open) dlg.close();
    }
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-dm-open]')) { e.preventDefault(); open(); return; }
      if (e.target.closest('[data-dm-close]')) close();
    });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('close', function () { video.pause(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}());
