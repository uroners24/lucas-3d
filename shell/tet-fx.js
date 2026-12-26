/* Lucas 3D, giao diện Tết: cánh mai rơi và xu vàng tung. Chỉ dùng transform và opacity (chạy trên card hình), nên vẫn mượt khi
   máy đang dựng mô hình 3D. Dùng chung cho vỏ app và hai phần MacBook, iPad. */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var COIN_MAX = 44;
  var STEPS = 14;
  var GRAVITY = 1500;
  var flying = 0;

  function between(a, b) { return a + Math.random() * (b - a); }

  /* count petals falling through host (a positioned box). Each one starts part of the way down, so the air is never empty.
     front = a few in front of everything, kept to the two edges so that they never cross the words. */
  function petals(host, count, front) {
    if (LT.calm) return null;
    var box = d.createElement("div");
    box.className = "tet-petals" + (front ? " is-front" : "");
    box.setAttribute("aria-hidden", "true");
    for (var i = 0; i < count; i++) {
      var leaf = d.createElement("i");
      var time = between(11, 20);
      var set = leaf.style;
      set.setProperty("--x", (front ? between(-3, 7) + (i % 2 ? 90 : 0) : between(-4, 100)).toFixed(1) + "%");
      set.setProperty("--sway", (front ? between(-24, 24) : between(-90, 120)).toFixed(0) + "px");
      set.setProperty("--size", (front ? between(1.2, 1.7) : between(.62, 1.25)).toFixed(2));
      set.setProperty("--ax", between(-1, 1).toFixed(2));
      set.setProperty("--ay", between(.2, 1).toFixed(2));
      set.setProperty("--turn", between(380, 900).toFixed(0) + "deg");
      set.animationDuration = time.toFixed(1) + "s";
      set.animationDelay = (-time * (i + Math.random()) / count).toFixed(1) + "s";
      box.appendChild(leaf);
    }
    host.appendChild(box);
    return box;
  }

  /* The path of one coin thrown from (0, 0): up, over, down, turning about its own axis. Linear steps, so that the
     whole flight is one compositor animation. */
  function flight(throwX, throwY, spin, tilt, time) {
    var frames = [];
    for (var i = 0; i <= STEPS; i++) {
      var p = i / STEPS;
      var t = p * time;
      var x = throwX * t;
      var y = throwY * t + GRAVITY * t * t / 2;
      frames.push({
        transform: "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) rotateZ(" + tilt.toFixed(0) + "deg) rotateY(" +
          (spin * p).toFixed(0) + "deg) scale(" + (.45 + .55 * Math.min(1, p * 5)).toFixed(2) + ")",
        opacity: p > .82 ? ((1 - p) / .18).toFixed(2) : 1
      });
    }
    return frames;
  }

  /* n coins from the point (x, y) of host. power = height of the throw (1 = about 190 px), wide = spread. */
  function coins(host, x, y, opts) {
    var o = opts || {};
    var n = Math.min(o.count || 12, COIN_MAX - flying);
    if (LT.calm || !host || !host.animate) return;
    for (var i = 0; i < n; i++) {
      var coin = d.createElement("i");
      var side = (i + .5) / n * 2 - 1;
      var time = between(.85, 1.25);
      coin.className = "tet-coin";
      coin.style.left = x + "px";
      coin.style.top = y + "px";
      coin.style.setProperty("--size", between(.7, 1.2).toFixed(2));
      host.appendChild(coin);
      flying += 1;
      var run = coin.animate(flight(side * between(190, 560) * (o.wide || 1), -between(360, 860) * Math.sqrt(o.power || 1),
        between(500, 1100), between(-28, 28), time), {duration: time * 1000, delay: i * 6, fill: "both", easing: "linear"});
      run.onfinish = run.oncancel = drop(coin);
    }
  }

  function drop(coin) {
    var gone = false;
    return function () {
      if (gone) return;
      gone = true;
      flying -= 1;
      coin.remove();
    };
  }

  LT.fx = { petals: petals, coins: coins, flight: flight };
})(window, document);
