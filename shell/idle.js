/* Lucas 3D (app gộp), vỏ app: tự về màn hình đầu khi trong một phần không ai chạm suốt cfg.idleHomeSec giây.
   Mặc định TẮT (0). Đề xuất 180 s cho quầy. Lưu ý: phim tự chạy của từng phần cũng bị cắt khi về màn hình đầu.
   Chạm trong vỏ và trong trang của từng phần (cùng origin) đều tính là có người dùng. */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"];
  var CHECK_MS = 5000;

  function listen(target, fn) {
    EVENTS.forEach(function (name) { target.addEventListener(name, fn, { passive: true, capture: true }); });
  }

  function createIdle(opts) {
    var seconds = opts.seconds;
    var last = w.performance.now();

    function bump() { last = w.performance.now(); }
    function watch(frame) {
      if (!(seconds > 0)) return;
      try {
        listen(frame.contentWindow, bump);
      } catch (err) {
        /* a page of another origin: only touches in the shell count */
      }
    }
    if (seconds > 0) {
      listen(d, bump);
      setInterval(function () {
        if (!opts.active()) {
          bump();
          return;
        }
        if (w.performance.now() - last < seconds * 1000) return;
        bump();
        opts.onIdle();
      }, CHECK_MS);
    }
    return { bump: bump, watch: watch, seconds: seconds };
  }

  LS.createIdle = createIdle;
})(window, document);
