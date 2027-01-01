/* Lucas 3D (app gộp), vỏ app: ghép màn hình đầu, các phần, nút đổi máy dự phòng, trò chơi, phim TVC, giao diện Tết
   và tự về màn hình đầu.
   ?debug=1 mở window.lucasShell (trạng thái, nhật ký thời gian, mở / về / trò chơi) cho QC. */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var cfg = LS.cfg;
  var PILL_HIDE_MS = 320;
  var PILL_TRACK_MS = 1500;
  var VEIL_OUT_MS = 420;

  function byId(id) { return d.getElementById(id); }

  var ui = {
    root: byId("lx"),
    home: byId("lx-home"),
    stage: byId("lx-stage"),
    veil: byId("lx-veil"),
    veilText: byId("lx-veil-t"),
    pill: byId("lx-pill"),
    gameButton: byId("lx-game-btn"),
    gameBox: byId("lx-gamebox"),
    gameLabel: byId("lx-game-label"),
    gameTitle: byId("lx-game-title"),
    videoButton: byId("lx-video-btn"),
    videoBox: byId("lx-video")
  };
  var pillTimer = 0;
  var pillTrack = 0;
  var veilTimer = 0;
  var idle = null;
  var kiosk = null;
  var video = null;

  /* sw.js giữ trên iPad các file có mã nội dung trong tên (trò chơi, mã 3D): mở lại không phải hỏi mạng. Chỉ chạy trên https hoặc máy này;
     QC (?debug) bỏ qua để không lẫn bản cũ, trừ khi có ?sw=1. */
  function keepOffline() {
    var box = w.navigator.serviceWorker;
    if (!box || !w.isSecureContext || (cfg.debug && !/[?&]sw=1(&|$)/.test(w.location.search))) return;
    var files = [cfg.scripts.three, cfg.scripts.ipad, cfg.scripts.macbook, cfg.sections.ipad.url, cfg.sections.macbook.url];
    if (cfg.game) files = files.concat(cfg.game.url, cfg.game.files || []);
    /* file của chính vỏ app (shell/…?v=…) */
    files = files.concat(Array.from(d.querySelectorAll("script[src],link[href]")).map(function (n) { return n.src || n.href; }));
    box.register("./sw.js").then(function () { return box.ready; }).then(function (reg) {
      if (reg.active) reg.active.postMessage({type: "lucas-tidy", files: files.filter(Boolean)});
    }).catch(function () { return null; });
  }

  // Cache bytes only. No hidden WebGL contexts, stock requests or video downloads.
  // The foreground viewer can use the same in-flight HTTP request as the home page.
  function warmHome() {
    var net = w.navigator.connection;
    if (!w.fetch || !w.AbortController || cfg.kioskBackSec || !/^https?:$/.test(w.location.protocol)) return;
    if (net && (net.saveData || /2g|3g/.test(net.effectiveType))) return;
    var files = [cfg.scripts.three, cfg.scripts.ipad, cfg.scripts.macbook, "./macbook/models/air13.bin"].filter(Boolean);
    if (LS.util.gameLive(cfg.game, Date.now())) files = files.concat(cfg.game.url + (/\?/.test(cfg.game.url) ? "&" : "?") + "embed=1", cfg.game.files);
    function fetchNext() {
      if (!files.length || d.hidden || !home.visible() || showing() || game.isOpen()) return;
      var file = files.shift();
      if (!file || !/^\.\/(ipad|macbook)\//.test(file)) return;
      var control = new w.AbortController();
      var timer = setTimeout(function () { control.abort(); }, 15000);
      w.fetch(file, {signal: control.signal, priority: "low", mode: "same-origin"}).then(function (res) {
        if (!res.ok) throw new Error("skip");
        return res.blob();
      }).then(function () {
        clearTimeout(timer);
        setTimeout(fetchNext, 120);
      }).catch(function () { clearTimeout(timer); });
    }
    setTimeout(fetchNext, 650);
  }

  function setVeil(on, label) {
    if (on && label) ui.veilText.textContent = "Đang mở " + label + "…";
    if (!on && ui.veil.classList.contains("is-on")) {
      clearTimeout(veilTimer);
      ui.veil.classList.add("is-leaving");
      veilTimer = setTimeout(function () { ui.veil.classList.remove("is-leaving"); }, VEIL_OUT_MS);
    }
    ui.veil.classList.toggle("is-on", !!on);
    ui.veil.setAttribute("aria-hidden", on ? "false" : "true");
  }

  /* "auto": ngay dưới khối tên máy của phần đang mở (.ldm-identity, cùng origin nên đọc được), để không đè thanh
     nút dưới đáy của app; khối tên bị ẩn (phim, màn hẹp) thì về góc dưới trái. Đo lại mỗi PILL_TRACK_MS. */
  function titleAnchor(frame) {
    try {
      var host = frame.contentDocument ? frame.contentDocument.querySelector(".ldm-identity") : null;
      var r = host ? host.getBoundingClientRect() : null;
      return r && r.height > 0 && r.bottom < w.innerHeight * 0.5 ? { top: Math.round(r.bottom + 12), left: Math.round(r.left) } : null;
    } catch (err) {
      return null;
    }
  }

  function placePill(spot, frame) {
    var at = spot === "auto" && frame ? titleAnchor(frame) : null;
    ui.pill.classList.toggle("at-auto", !!at);
    ui.pill.style.top = at ? at.top + "px" : "";
    ui.pill.style.left = at ? at.left + "px" : "";
  }

  function setPill(spot, frame) {
    clearTimeout(pillTimer);
    clearInterval(pillTrack);
    if (!spot) {
      ui.pill.classList.remove("is-on");
      pillTimer = setTimeout(function () { ui.pill.hidden = true; }, PILL_HIDE_MS);
      return;
    }
    var wasOn = !ui.pill.hidden && ui.pill.classList.contains("is-on");
    ui.pill.className = "lx-pill at-" + (spot === "auto" ? "bl" : spot) + (wasOn ? " is-on" : "");
    placePill(spot, frame);
    if (spot === "auto") pillTrack = setInterval(function () { placePill(spot, frame); }, PILL_TRACK_MS);
    ui.pill.hidden = false;
    w.requestAnimationFrame(function () { ui.pill.classList.add("is-on"); });
  }

  /* Giao diện Tết (tet-home.js, tet-link.js): null ngoài mùa Tết. */
  var tet = LS.createTet ? LS.createTet({ root: ui.root, home: ui.home }) : null;
  var link = tet && LS.createTetLink ? LS.createTetLink(tet) : null;

  /* A film or the game is over the app: no goats drawing behind it, no Tết music under a film. A game that shares the app's music
     (tro_choi.json "nhac": "app") keeps it, quieter, and asks for silence itself (sound.guest). */
  function syncTet() {
    if (!tet) return;
    var playing = game.isOpen();
    var shared = playing && cfg.game.music === "app";
    tet.sound.hold("phim", showing());
    if (!shared) tet.sound.hold("game", playing);
    tet.sound.place(shared ? "game" : sections.active() ? "section" : "home");
    tet.cover(showing() || playing);
  }

  var sections = LS.createSections({
    cfg: cfg,
    stage: ui.stage,
    veil: setVeil,
    pill: setPill,
    goHome: goHome,
    onLoad: function (name, frame) {
      if (idle) idle.watch(frame);
      if (kiosk) kiosk.watch(frame);
      if (video) LS.attachVideoButton(frame, function () { video.open(name); });
      if (link) link.adopt(name, frame);
    },
    onUnload: function (name) { if (link) link.release(name); },
    onCart: function (name, count, before) { if (link) link.cart(name, count, before); }
  });
  var game = LS.createGame({
    cfg: cfg,
    box: ui.gameBox,
    button: ui.gameButton,
    label: ui.gameLabel,
    title: ui.gameTitle,
    onOpen: function () {
      sections.free();   // the game gets the memory of the 3D section kept from before
      syncTet();
    },
    onLoad: function (frame) { if (tet) tet.sound.watch(frame.contentWindow); },   // a touch in the game wakes the music after the iPad slept
    onClose: syncTet
  });
  var home = LS.bindHome({
    root: ui.home,
    onPrepare: function (name) { if (!game.isOpen()) sections.prepare(name); },
    onPick: pick
  });
  idle = LS.createIdle({
    seconds: cfg.idleHomeSec,
    active: function () { return !!sections.active() && !showing(); },
    onIdle: goHome
  });

  function showing() { return !!video && video.isOpen(); }

  /* The last guest left the home screen alone for a while: the section kept ready behind it goes. After a day of products and films it
     holds close to 1 GB (1/1/2027), and it opens again in about a second. */
  LS.createIdle({
    seconds: cfg.restFreeSec,
    active: function () { return home.visible() && !showing() && !game.isOpen(); },
    onIdle: sections.free
  });

  /* Films of the "Video" button. ?tvc=1 (the screen hanging at the counter): they start by themselves, and again when
     somebody closed them and nobody has touched the app for a while. */
  if (cfg.videos.length) {
    video = LS.createVideo({
      box: ui.videoBox,
      films: cfg.videos,
      onOpen: function () {
        ui.root.classList.add("is-video");
        sections.hold(true);
        syncTet();
      },
      onClose: function () {
        ui.root.classList.remove("is-video");
        sections.hold(d.hidden);
        syncTet();
        idle.bump();
        if (kiosk) kiosk.bump();
      }
    });
    ui.videoButton.hidden = false;
    ui.videoButton.addEventListener("click", function () { video.open(""); });
    if (cfg.kioskBackSec > 0) {
      kiosk = LS.createIdle({
        seconds: cfg.kioskBackSec,
        active: function () { return !showing() && !game.isOpen() && !sections.playing(); },
        onIdle: function () { video.open(sections.active() || ""); }
      });
      video.open("");
    }
  }

  function pick(name, tapAt) {
    if (game.isOpen() || !cfg.sections[name]) return false;
    home.hide();
    idle.bump();
    if (tet) tet.pick(name);
    if (link) link.focus(name);
    return sections.open(name, tapAt);
  }

  function goHome() {
    sections.home();
    setVeil(false);
    game.sync();
    home.show();
    if (link) link.focus(null);
    if (tet) tet.show();
  }

  ui.pill.addEventListener("click", goHome);
  setInterval(function () { if (home.visible()) game.sync(); }, 60000);
  home.show();
  LS.ready = true;   // the home screen answers touches from here on; without it index.html opens the page again
  keepOffline();
  warmHome();

  function syncHold() { sections.hold(showing() || d.hidden); }
  d.addEventListener("visibilitychange", syncHold);
  w.addEventListener("pagehide", function () { sections.hold(true); });
  w.addEventListener("pageshow", syncHold);

  if (cfg.debug) {
    w.lucasShell = Object.freeze({
      config: cfg,
      state: function () {
        return Object.assign(sections.state(), {
          home: home.visible(),
          game: game.isOpen(),
          gameButton: !ui.gameButton.hidden,
          pill: !ui.pill.hidden && ui.pill.classList.contains("is-on"),
          veil: ui.veil.classList.contains("is-on"),
          tet: tet ? tet.state() : null
        });
      },
      log: sections.log,
      open: function (name) { return pick(name, LS.util.now()); },
      home: goHome,
      game: game.open,
      closeGame: game.close,
      video: video
    });
  }
})(window, document);
