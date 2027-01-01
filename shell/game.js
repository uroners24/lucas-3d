/* Lucas 3D (app gộp), vỏ app: trò chơi của chương trình đang chạy (khai báo DUY NHẤT ở
   trang-dan-macbook-3d/tro_choi.json, build_app.py đọc qua tools/game_slot.py rồi ghi vào config.js).
   Cùng hợp đồng với app MacBook (07d-game.js): game mở toàn màn hình trong iframe với ?embed=1; nút "Đóng" của game
   gửi {type: "lucas-game-close"}, vỏ đóng khung và gỡ trang game (tiếng game tắt theo).
   Nút chỉ hiện trong khoảng ngày from…until (until = ngày nút bắt đầu ẩn).
   Trang trò chơi không tới nơi (Wi-Fi chớp) thì khung đỏ trống che kín app, không có cả nút "Đóng": lấy lại trang rồi dựng khung mới
   vài lần, vẫn không được thì tự về màn hình đầu. Biết game đã lên nhờ nút "Đóng" của nó (.hq-exit) hiện ra. */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var REMOVE_AFTER_MS = 360;
  var LOOK_MS = 5000;
  var AGAIN_MS = [400, 2000, 5000];

  function alive(frame) {
    try {
      var exit = frame.contentDocument.querySelector(".hq-exit");
      return exit ? !exit.hidden : !!frame.contentDocument.querySelector("button, canvas");
    } catch (err) {
      return false;   // the browser's own error page
    }
  }

  function fetchPage(url) { return w.LucasBoot ? w.LucasBoot.get(url, "reload") : Promise.resolve(); }

  function createGame(opts) {
    var cfg = opts.cfg;
    var frame = null;
    var openedAt = 0;
    var tries = 0;
    var watch = 0;

    function live() { return LS.util.gameLive(cfg.game, Date.now()); }

    function sync() {
      var on = live();
      opts.button.hidden = !on;
      if (!on || !cfg.game) return;
      opts.label.textContent = cfg.game.label;
      opts.title.textContent = cfg.game.title;
      opts.button.setAttribute("aria-label", "Mở trò chơi " + (cfg.game.title || cfg.game.label));
    }

    function address() {
      var url = new URL(cfg.game.url, w.location.href);
      url.searchParams.set("embed", "1");
      return url.href;
    }

    function mount() {
      var mine = d.createElement("iframe");
      frame = mine;
      mine.className = "lx-gameframe";
      mine.title = "Trò chơi " + (cfg.game.title || cfg.game.label);
      mine.setAttribute("allow", "autoplay; fullscreen");
      mine.addEventListener("load", function () {
        if (frame !== mine) return;
        if (opts.onLoad) opts.onLoad(mine);
        look(mine);
      });
      mine.src = address();
      opts.box.appendChild(mine);
      clearTimeout(watch);
      watch = setTimeout(function () { look(mine); }, LOOK_MS);
    }

    function look(mine) {
      if (frame !== mine) return;
      clearTimeout(watch);
      if (alive(mine)) return;
      if (tries >= AGAIN_MS.length) { close(); return; }
      watch = setTimeout(function () { renew(mine); }, AGAIN_MS[tries]);
      tries += 1;
    }

    function renew(mine) {
      fetchPage(address()).then(function () {
        if (frame !== mine || alive(mine)) return;
        mine.remove();
        mount();
      }).catch(function () { look(mine); });
    }

    function open() {
      if (frame || !live()) return false;
      tries = 0;
      mount();
      opts.box.setAttribute("aria-hidden", "false");
      openedAt = LS.util.now();
      w.requestAnimationFrame(function () { opts.box.classList.add("is-on"); });
      if (opts.onOpen) opts.onOpen();
      return true;
    }

    function close() {
      if (!frame) return false;
      var old = frame;
      frame = null;
      clearTimeout(watch);
      opts.box.classList.remove("is-on");
      opts.box.setAttribute("aria-hidden", "true");
      setTimeout(function () { old.remove(); }, REMOVE_AFTER_MS);
      if (opts.onClose) opts.onClose();
      return true;
    }

    w.addEventListener("message", function (e) {
      if (!frame || e.source !== frame.contentWindow) return;
      if (e.origin !== w.location.origin) return;
      var data = e.data;
      if (data && typeof data === "object" && data.type === "lucas-game-close") close();
    });
    opts.button.addEventListener("click", open);
    sync();

    return {
      open: open,
      close: close,
      sync: sync,
      isOpen: function () { return !!frame; },
      openedAt: function () { return openedAt; }
    };
  }

  LS.createGame = createGame;
})(window, document);
