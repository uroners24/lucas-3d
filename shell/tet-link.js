/* Lucas 3D, giao diện Tết: nối vỏ app với phần MacBook / iPad đang mở (cùng origin, xem sections.js).
   - nhạc Tết im khi phần đó chiếu phim hoặc mở trò chơi có nhạc riêng, nút nhạc trong phần đó dùng chung một công tắc với màn hình đầu;
   - thêm một món vào giỏ: xu vàng bay ra từ chỗ vừa chạm, dê vàng cạnh máy nhảy mừng (tet-section.js).
   Trang của một phần bị gỡ thì mọi thứ đã gắn được gỡ theo (release), để máy không giữ lại trang cũ. */
(function (w) {
  "use strict";
  var LT = w.LucasTet, LS = w.LucasShell;
  if (!LT || !LT.on || !LS) return;
  var SHARED = !!(LS.cfg && LS.cfg.game && LS.cfg.game.music === "app");   // the game plays on top of the app's own music
  var LOUD = ["is-movie", "is-video"].concat(SHARED ? [] : ["is-game"]);
  var TOUCH_MS = 4000;

  function within(frame, find) {
    try { return find(frame.contentWindow, frame.contentDocument); } catch (err) { return null; }
  }

  function createLink(tet) {
    var links = new Map();
    var active = null;
    var gaming = false;

    /* The section opened a game that shares the music: quieter under it; when it is gone, so is its wish for silence. */
    function share(link) {
      var now = SHARED && !!link && !!link.stage && link.stage.classList.contains("is-game");
      if (now === gaming) return;
      gaming = now;
      if (!now) tet.sound.guest(false);
      tet.sound.place(now ? "game" : active ? "section" : "home");
    }

    function busy(link) {
      return !!link && !!link.stage && LOUD.some(function (name) { return link.stage.classList.contains(name); });
    }

    function sync() {
      var link = active ? links.get(active) : null;
      share(link);
      tet.sound.hold("phan", busy(link));
    }

    function release(name) {
      var link = links.get(name);
      if (!link) return;
      links.delete(name);
      link.off.forEach(function (stop) { stop(); });
      sync();
    }

    /* A section page has loaded. */
    function adopt(name, frame) {
      release(name);
      within(frame, function (win, doc) {
        var stage = doc.querySelector(".ldm"), touch = { at: 0, x: 0, y: 0 }, off = [];
        tet.sound.watch(win);
        win.addEventListener("pointerdown", function (e) {
          touch.at = w.performance.now();
          touch.x = e.clientX;
          touch.y = e.clientY;
        }, { passive: true, capture: true });
        Array.prototype.forEach.call(doc.querySelectorAll(".lx-tet-music"), function (button) {
          off.push(LT.bindSoundButton(tet.sound, button));
        });
        if (stage && win.MutationObserver) {
          var eye = new win.MutationObserver(sync);
          eye.observe(stage, { attributes: true, attributeFilter: ["class"] });
          off.push(function () { eye.disconnect(); });
        }
        links.set(name, { frame: frame, stage: stage, touch: touch, off: off });
      });
      sync();
    }

    /* name of the section on screen, or null on the home screen */
    function focus(name) {
      active = name || null;
      sync();
    }

    function cart(name, count, before) {
      var link = links.get(name);
      if (!link || name !== active || !(count > before)) return;
      var fresh = w.performance.now() - link.touch.at < TOUCH_MS;
      tet.cart(fresh ? { x: link.touch.x, y: link.touch.y } : { x: w.innerWidth * .82, y: w.innerHeight * .86 });
      within(link.frame, function (win) { if (win.LucasTet && win.LucasTet.cheer) win.LucasTet.cheer(); });
    }

    /* A tap on the golden goat of a section (tet-stage.js). */
    LT.burst = function (x, y) { if (active) tet.cart({ x: x, y: y }); };

    return { adopt: adopt, release: release, focus: focus, cart: cart };
  }

  LS.createTetLink = createLink;
})(window);
