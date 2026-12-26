/* Lucas 3D (app gộp), vỏ app: màn hình đầu "Bạn đang dùng máy nào?".
   Hai thẻ máy (MacBook, iPad): chạm xuống là bắt đầu nạp phần đó (prepare), nhấc tay là mở (pick).
   Viền thẻ sáng theo ngón tay / chuột; mỗi lần quay về, tiêu đề và hai thẻ hiện lại nhẹ nhàng. */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var RELEASE_MS = 160;

  function spot(card, e) {
    var r = card.getBoundingClientRect();
    card.style.setProperty("--mx", (e.clientX - r.left).toFixed(1) + "px");
    card.style.setProperty("--my", (e.clientY - r.top).toFixed(1) + "px");
  }

  function bindHome(opts) {
    var root = opts.root;
    var cards = Array.prototype.slice.call(root.querySelectorAll(".lx-card[data-section]"));
    var pressed = null;
    var moveFrame = 0;
    var lastMove = null;

    function release() {
      if (!pressed) return;
      var card = pressed;
      pressed = null;
      setTimeout(function () { card.classList.remove("is-press"); }, RELEASE_MS);
    }

    function flushMove() {
      moveFrame = 0;
      if (lastMove) spot(lastMove.card, lastMove.e);
      lastMove = null;
    }

    cards.forEach(function (card) {
      var name = card.dataset.section;
      card.addEventListener("pointerdown", function (e) {
        if (e.button) return;
        spot(card, e);
        card.classList.add("is-press");
        pressed = card;
        opts.onPrepare(name);
      }, { passive: true });
      card.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        lastMove = { card: card, e: e };
        if (!moveFrame) moveFrame = w.requestAnimationFrame(flushMove);
      }, { passive: true });
      card.addEventListener("click", function () {
        cards.forEach(function (c) { c.classList.toggle("is-going", c === card); });
        opts.onPick(name, LS.util.now());
      });
    });
    w.addEventListener("pointerup", release, { passive: true });
    w.addEventListener("pointercancel", release, { passive: true });

    function replayEntrance() {
      root.classList.remove("is-in");
      void root.offsetWidth;
      root.classList.add("is-in");
    }

    function show() {
      cards.forEach(function (c) { c.classList.remove("is-going", "is-press"); });
      root.classList.remove("is-away");
      root.removeAttribute("aria-hidden");
      root.inert = false;
      replayEntrance();
    }

    function hide() {
      root.classList.add("is-away");
      root.setAttribute("aria-hidden", "true");
      root.inert = true;
    }

    return { show: show, hide: hide, visible: function () { return !root.classList.contains("is-away"); } };
  }

  LS.bindHome = bindHome;
})(window, document);
