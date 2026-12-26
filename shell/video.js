/* Lucas 3D (app gộp), vỏ app: nút "Video" mở các phim TVC toàn màn hình, phát nối nhau và lặp mãi, để treo iPad ở quầy
   như một màn hình quảng cáo (Admin 24/12/2026).
   - Phim khai báo ở video/phim.json (build_app.py ghi vào config.js). Máy để ngang chạy bản 16:9, để dọc chạy bản 9:16;
     xoay máy giữa chừng thì đổi bản và chạy tiếp đúng giây đang xem (hai bản cùng độ dài, cùng nhạc).
   - Mở từ phần nào thì bắt đầu bằng phim của phần đó, rồi chạy hết các phim.
   - Chỉ dùng MỘT thẻ <video> cho mọi phim: iOS cho phép có tiếng theo từng thẻ, từ cú chạm đầu tiên.
   - Trong lúc chiếu, phần 3D bên dưới được dừng (opts.onOpen / opts.onClose).
   - ?tvc=1: mở app là phát luôn; khách đóng phim rồi bỏ đi thì phim tự chạy lại (main.js, cfg.kioskBackSec). */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var MUTE_KEY = "lucas-video-muted";
  var INTRO_MS = 5200;
  var HIDE_MS = 4200;
  var CUT_MS = 200;
  var ROTATE_MS = 160;
  var CHECK_MS = 4000;
  var STUCK_CHECKS = 3;
  var SKIP_MS = 1200;
  var RETRY_MS = 8000;
  var WARM_AFTER_S = 4;
  var RATIO = { wide: 16 / 9, tall: 9 / 16 };

  function readMuted() {
    try { return w.localStorage.getItem(MUTE_KEY) === "1"; } catch (err) { return false; }
  }

  function saveMuted(on) {
    try { w.localStorage.setItem(MUTE_KEY, on ? "1" : "0"); } catch (err) { /* private mode: only for this visit */ }
  }

  /* Keeps the screen lit where the browser can (HTTPS only); otherwise the iPad's Auto-Lock setting decides. */
  function createWake() {
    var lock = null;
    function on() {
      if (!w.navigator.wakeLock) return;
      w.navigator.wakeLock.request("screen").then(function (held) { lock = held; }).catch(function () { lock = null; });
    }
    function off() {
      if (lock) lock.release().catch(function () { return null; });
      lock = null;
    }
    return { on: on, off: off };
  }

  function createVideo(opts) {
    var films = opts.films;
    var box = opts.box;
    var files = films.reduce(function (all, f) { return all.concat([f.wide, f.tall]); }, []);
    var cache = LS.createVideoCache(files);
    var wake = createWake();
    var ui = LS.createVideoUI(box, films, { pick: pick, sound: toggleSound, close: close, tap: tap, move: nudge });
    var el = ui.video;
    var open = false;
    var at = 0;
    var shape = "wide";
    var muted = readMuted();
    var blocked = false;      /* the browser refused sound without a touch: silent until the next touch */
    var asking = false;       /* even silent playing was refused: "Chạm để phát" */
    var resume = 0;           /* second to go on from once the new file is known (the screen was turned) */
    var warmed = "";
    var failed = 0;
    var last = { time: -1, still: 0 };
    var timers = { hide: 0, cut: 0, turn: 0, skip: 0, check: 0 };

    function file(i) { return films[i][shape]; }
    function clear(name) {
      clearTimeout(timers[name]);
      timers = Object.assign({}, timers, { [name]: 0 });
    }
    function later(name, fn, ms) {
      clearTimeout(timers[name]);
      timers = Object.assign({}, timers, { [name]: setTimeout(fn, ms) });
    }

    function controls(up, ms) {
      ui.controls(up);
      if (up) later("hide", function () { if (!asking) ui.controls(false); }, ms || HIDE_MS);
      else clear("hide");
    }
    function shown() { return box.classList.contains("is-ui"); }
    function nudge() { if (open) controls(true); }

    function ask(on) {
      asking = on;
      ui.askTap(on);
      if (on) controls(true);
    }

    /* Must run inside the touch that opened the screen: no promise or timer before el.play(). */
    function play() {
      el.muted = muted || blocked;
      ui.setSound(el.muted, blocked);
      var started = el.play();
      if (started && started.catch) started.catch(refused);
    }

    function refused(err) {
      if (!open || !err || err.name !== "NotAllowedError") return;
      if (!el.muted) {
        blocked = true;
        play();
        return;
      }
      ask(true);
    }

    function load(i, from) {
      at = i;
      last = { time: -1, still: 0 };
      clear("skip");
      ui.select(i);
      resume = from;
      el.src = cache.src(file(i));
      play();
    }

    function onMeta() {
      if (resume > 0.3 && el.duration > resume) el.currentTime = resume;
      resume = 0;
    }

    function next() { load((at + 1) % films.length, 0); }

    /* A film chosen by hand: a short dip to black hides the change of picture. */
    function pick(i) {
      if (!open) return;
      unblock();
      controls(true);
      ui.dim(true);
      later("cut", function () { load(i, 0); }, CUT_MS);
    }

    /* The first touch after a silent automatic start brings the sound back. */
    function unblock() {
      if (!blocked && !asking) return false;
      blocked = false;
      ask(false);
      play();
      return true;
    }

    function tap() {
      if (!open) return;
      if (unblock()) { controls(true); return; }
      controls(!shown());
    }

    function toggleSound() {
      var off = !(muted || blocked);
      muted = off;
      blocked = false;
      saveMuted(off);
      controls(true);
      el.muted = off;
      ui.setSound(off, false);
      if (el.paused) play();
    }

    function stopWarm() {
      warmed = "";
      cache.stop();
    }

    function bufferedAhead() {
      for (var i = 0; i < el.buffered.length; i++) {
        if (el.buffered.start(i) <= el.currentTime && el.buffered.end(i) > el.currentTime)
          return el.buffered.end(i) - el.currentTime;
      }
      return 0;
    }

    function warm() {
      if (!open || d.hidden || el.paused || el.seeking || warmed === shape) return;
      if (!cache.has(file(at)) && bufferedAhead() + 0.1 < Math.min(6, el.duration - el.currentTime)) return;
      warmed = shape;
      var order = films.map(function (f, k) { return file((at + 1 + k) % films.length); });
      cache.warm(order);
    }

    function onTime() {
      if (!open || !el.duration) return;
      ui.progress(at, Math.min(1, el.currentTime / el.duration));
      if (warmed && !el.seeking && el.duration - el.currentTime > 3 && bufferedAhead() < 1.5) stopWarm();
      if (el.currentTime > WARM_AFTER_S) warm();
    }

    function onPlaying() {
      failed = 0;
      ui.dim(false);
      ui.note("");
      if (asking) ask(false);
    }

    /* One film that does not load must not stop the screen: the saved copy, then the network, then the next film. */
    function onError() {
      if (!open || !el.getAttribute("src")) return;
      stopWarm();
      if (el.getAttribute("src").indexOf("blob:") === 0 && cache.forget(file(at))) {
        load(at, last.time);
        return;
      }
      failed += 1;
      ui.dim(true);
      if (failed < films.length) { later("skip", next, SKIP_MS); return; }
      ui.note("Chưa tải được phim, đang thử lại. Kiểm tra Wi-Fi giúp nhé.");
      later("skip", next, RETRY_MS);
    }

    function check() {
      if (!open || asking || d.hidden || timers.skip) return;
      var still = el.currentTime === last.time ? last.still + 1 : 0;
      last = { time: el.currentTime, still: still };
      if (!still) return;
      if (el.paused && !el.ended) { play(); return; }
      if (still >= STUCK_CHECKS) onError();
    }

    function layout() { ui.layout(RATIO[shape]); }
    function shapeNow() { return box.clientHeight > box.clientWidth ? "tall" : "wide"; }

    function turned() {
      if (!open) return;
      var now = shapeNow();
      if (now !== shape) {
        stopWarm();
        shape = now;
        var from = el.currentTime || resume;
        ui.dim(true);
        load(at, from);
      }
      layout();
    }

    function firstFor(section) {
      var i = films.findIndex(function (f) { return !!section && f.section === section; });
      return i < 0 ? 0 : i;
    }

    function start(section) {
      if (open) return false;
      open = true;
      failed = 0;
      box.hidden = false;
      shape = shapeNow();
      load(firstFor(section), 0);
      layout();
      controls(true, INTRO_MS);
      w.requestAnimationFrame(function () { if (open) ui.show(true); });
      timers = Object.assign({}, timers, { check: setInterval(check, CHECK_MS) });
      wake.on();
      if (opts.onOpen) opts.onOpen();
      return true;
    }

    function close() {
      if (!open) return false;
      open = false;
      stopWarm();
      wake.off();
      clearInterval(timers.check);
      Object.keys(timers).forEach(clear);
      ui.show(false);
      ui.askTap(false);
      asking = false;
      el.pause();
      el.removeAttribute("src");
      el.load();
      setTimeout(function () { if (!open) box.hidden = true; }, 420);
      if (opts.onClose) opts.onClose();
      return true;
    }

    var KEYS = {
      Escape: close,
      ArrowRight: function () { pick((at + 1) % films.length); },
      ArrowLeft: function () { pick((at + films.length - 1) % films.length); },
      m: toggleSound
    };

    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("ended", next);
    el.addEventListener("error", onError);
    el.addEventListener("playing", onPlaying);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("waiting", function () { if (!el.seeking) stopWarm(); });
    w.addEventListener("resize", function () { if (open) later("turn", turned, ROTATE_MS); });
    w.addEventListener("keydown", function (e) {
      if (!open || !KEYS[e.key]) return;
      e.preventDefault();
      KEYS[e.key]();
    });
    d.addEventListener("visibilitychange", function () {
      if (!open) return;
      if (d.hidden) {
        stopWarm();
        wake.off();
        el.pause();
        return;
      }
      wake.on();
      if (el.paused && !asking) play();
    });
    ui.setSound(muted, false);

    return {
      open: start,
      close: close,
      isOpen: function () { return open; },
      state: function () {
        return {
          open: open, at: at, key: films[at].key, shape: shape, time: el.currentTime, paused: el.paused, muted: el.muted,
          blocked: blocked, asking: asking, ui: shown(), saved: files.filter(cache.has).length,
          src: el.getAttribute("src") || ""
        };
      }
    };
  }

  /* The "Video" button inside a section page (same origin): shown and wired by the shell, so that play() runs inside the
     touch itself. The page only offers the place (.ldm-video-btn). */
  function attachVideoButton(frame, onTap) {
    var doc = null;
    try { doc = frame.contentDocument; } catch (err) { return false; }
    var button = doc ? doc.querySelector(".ldm-video-btn") : null;
    var root = button ? button.closest(".ldm") : null;
    if (!root) return false;
    root.classList.add("has-video");
    button.addEventListener("click", onTap);
    return true;
  }

  LS.createVideo = createVideo;
  LS.attachVideoButton = attachVideoButton;
})(window, document);
