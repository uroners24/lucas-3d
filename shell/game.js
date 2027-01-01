/* Lucas 3D (app gộp), vỏ app: trò chơi của chương trình đang chạy (khai báo DUY NHẤT ở
   trang-dan-macbook-3d/tro_choi.json, build_app.py đọc qua tools/game_slot.py rồi ghi vào config.js).
   Cùng hợp đồng với app MacBook (07d-game.js): game mở toàn màn hình trong iframe với ?embed=1; nút "Đóng" của game
   gửi {type: "lucas-game-close"}, vỏ đóng khung và gỡ trang game (tiếng game tắt theo).
   Nút chỉ hiện trong khoảng ngày from…until (until = ngày nút bắt đầu ẩn). */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var REMOVE_AFTER_MS = 360;

  function createGame(opts) {
    var cfg = opts.cfg;
    var frame = null;
    var openedAt = 0;

    function live() { return LS.util.gameLive(cfg.game, Date.now()); }

    function sync() {
      var on = live();
      opts.button.hidden = !on;
      if (!on || !cfg.game) return;
      opts.label.textContent = cfg.game.label;
      opts.title.textContent = cfg.game.title;
      opts.button.setAttribute("aria-label", "Mở trò chơi " + (cfg.game.title || cfg.game.label));
    }

    function open() {
      if (frame || !live()) return false;
      var url = new URL(cfg.game.url, w.location.href);
      url.searchParams.set("embed", "1");
      frame = d.createElement("iframe");
      frame.className = "lx-gameframe";
      frame.title = "Trò chơi " + (cfg.game.title || cfg.game.label);
      frame.setAttribute("allow", "autoplay; fullscreen");
      if (opts.onLoad) frame.addEventListener("load", function () { if (frame) opts.onLoad(frame); });
      frame.src = url.href;
      opts.box.appendChild(frame);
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
