/* Lucas 3D (app gộp), vỏ app: nạp từng phần (MacBook, iPad) trong iframe với ?shell=1.
   Hợp đồng ở trang-ipad-3d/KE_HOACH_V3.md mục 5b:
   - phần → vỏ: {type: "lucas-section", event: "ready" | "home" | "cart"};
     "ready" có stage "ui" = nút bấm được, 3D còn tải; không có stage = mô hình đã hiện;
   - vỏ → phần: {type: "lucas-shell", action: "pause" | "resume"}.
   Màn "Đang mở…" của vỏ giữ từ lúc chạm tới khi mô hình đã hiện, để khách không thấy trang còn trống; chậm quá
   VEIL_AFTER_LOAD_MS sau khi trang tải xong thì mở ra, phần đó có màn tải riêng.
   Phần chưa báo shellAware sau cfg.fallbackMs (3 s) thì vỏ hiện nút nổi "Đổi máy".
   Giữ phần đã mở theo cfg.keep:
   - none: về màn hình đầu là gỡ phần đó (giải phóng WebGL / GPU);
   - last: giữ (tạm dừng) phần vừa dùng khi ở màn hình đầu, mở máy kia thì gỡ nó trước: lúc nào cũng tối đa 1 phần;
   - all: giữ mọi phần đã mở, phần bị ẩn thì tạm dừng.
   Phần không shellAware thì không dừng được, nên luôn bị gỡ khi ẩn. Iframe chỉ được tạo mới và gỡ hẳn, không đổi src,
   để không sinh thêm mục lịch sử (vuốt quay lại của Safari). */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var UNLOAD_AFTER_MS = 420;
  var PREPARED_MS = 5000;
  var VEIL_AFTER_LOAD_MS = 1400;
  var LOG_MAX = 60;

  /* Free the GPU memory of a section's three.js canvas right away instead of waiting for garbage collection
     (Safari keeps a removed page's WebGL contexts until then and caps live contexts per page). */
  function loseGL(frame) {
    var doc = null;
    try { doc = frame.contentDocument; } catch (err) { return; }
    if (!doc) return;
    Array.prototype.forEach.call(doc.querySelectorAll('canvas[data-engine^="three.js"]'), function (canvas) {
      try {
        var gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        var ext = gl ? gl.getExtension("WEBGL_lose_context") : null;
        if (ext) ext.loseContext();
      } catch (err) {
        /* the context is already gone */
      }
    });
  }

  function createSections(opts) {
    var cfg = opts.cfg;
    var util = LS.util;
    var query = new URLSearchParams(w.location.search);
    var records = new Map();
    var active = null;
    var held = false;
    var log = [];
    var counts = {};

    function rec(name) { return records.get(name) || null; }
    function patch(name, changes) {
      var next = Object.freeze(Object.assign({}, records.get(name), changes));
      records.set(name, next);
      return next;
    }
    function note(entry) { log = log.concat([Object.freeze(entry)]).slice(-LOG_MAX); }
    function amendLast(name, changes) {
      var at = -1;
      log.forEach(function (entry, i) { if (entry.name === name && entry.kind !== "home") at = i; });
      if (at < 0) return;
      log = log.map(function (entry, i) { return i === at ? Object.freeze(Object.assign({}, entry, changes)) : entry; });
    }

    function post(name, action) {
      var r = rec(name);
      if (!r || !r.aware) return;
      try {
        r.frame.contentWindow.postMessage({ type: "lucas-shell", action: action }, util.target());
      } catch (err) {
        /* the page is navigating away */
      }
    }

    function show(frame, on) {
      frame.classList.toggle("is-on", on);
      frame.setAttribute("aria-hidden", on ? "false" : "true");
      if (!on) return;
      try { frame.focus({ preventScroll: true }); } catch (err) { /* old browsers */ }
    }

    function syncPill() {
      var r = active ? rec(active) : null;
      var due = !!r && !r.aware && util.now() - r.createdAt >= cfg.fallbackMs;
      opts.pill(due ? cfg.sections[active].pill : null, due ? r.frame : null);
    }

    function armFallback(name) {
      var r = rec(name);
      if (!r) return;
      clearTimeout(r.fallbackTimer);
      if (r.aware) {
        syncPill();
        return;
      }
      var wait = Math.max(0, cfg.fallbackMs - (util.now() - r.createdAt)) + 20;
      patch(name, { fallbackTimer: setTimeout(syncPill, wait) });
      syncPill();
    }

    /* The loading page over the open section: until its model shows, or VEIL_AFTER_LOAD_MS after its page loaded. */
    function syncVeil(name) {
      var r = rec(name);
      if (!r || active !== name) return;
      clearTimeout(r.veilTimer);
      if (r.readyAt) { opts.veil(false); return; }
      opts.veil(true, cfg.sections[name].label);
      if (!r.loadAt) return;
      patch(name, {
        veilTimer: setTimeout(function () { if (active === name) opts.veil(false); }, VEIL_AFTER_LOAD_MS)
      });
    }

    function unload(name) {
      var r = rec(name);
      if (!r) return;
      clearTimeout(r.unloadTimer);
      clearTimeout(r.fallbackTimer);
      clearTimeout(r.veilTimer);
      records.delete(name);
      if (active === name) active = null;
      if (opts.onUnload) opts.onUnload(name);
      loseGL(r.frame);
      r.frame.remove();
      note({ name: name, kind: "unload", at: util.now() });
    }

    function unloadLater(name, ms, keepIf) {
      var r = rec(name);
      if (!r) return;
      clearTimeout(r.unloadTimer);
      patch(name, {
        unloadTimer: setTimeout(function () {
          if (active !== name && !keepIf()) unload(name);
        }, ms)
      });
    }

    function onLoad(name, frame) {
      var r = rec(name);
      if (!r || r.frame !== frame) return;
      if (!r.loadAt) patch(name, { loadAt: util.now() });
      if (opts.onLoad) opts.onLoad(name, frame);
      syncVeil(name);
    }

    function create(name) {
      var entry = cfg.sections[name];
      var frame = d.createElement("iframe");
      frame.className = "lx-frame";
      frame.title = entry.label;
      frame.dataset.section = name;
      frame.setAttribute("allow", "autoplay; fullscreen");
      frame.setAttribute("aria-hidden", "true");
      frame.src = util.sectionURL(entry, query);
      frame.addEventListener("load", function () { onLoad(name, frame); });
      patch(name, {
        name: name, frame: frame, aware: false, createdAt: util.now(),
        loadAt: 0, uiAt: 0, readyAt: 0, unloadTimer: 0, fallbackTimer: 0, veilTimer: 0
      });
      opts.stage.appendChild(frame);
      return rec(name);
    }

    /* Before showing one section: the others go, except paused shell-aware ones when keep = "all". */
    function dropOthers(name) {
      Array.from(records.keys()).forEach(function (other) {
        if (other === name) return;
        var r = rec(other);
        if (cfg.keep === "all" && r.aware) {
          show(r.frame, false);
          post(other, "pause");
          return;
        }
        unload(other);
      });
    }

    /* Finger down on a device card: start loading right away; the click a moment later shows it. Never opened
       (finger slid away): after PREPARED_MS it goes, unless it is shell-aware (then paused) and keep is not "none". */
    function prepare(name) {
      if (!cfg.sections[name] || rec(name)) return;
      dropOthers(name);
      create(name);
      unloadLater(name, PREPARED_MS, function () {
        var r = rec(name);
        return cfg.keep !== "none" && !!r && r.aware;
      });
      note({ name: name, kind: "prepare", at: util.now() });
    }

    function open(name, tapAt) {
      if (!cfg.sections[name]) return false;
      var t0 = tapAt || util.now();
      dropOthers(name);
      var r = rec(name);
      var kind = !r ? "cold" : (r.readyAt ? "resume" : "warm");
      if (!r) r = create(name);
      clearTimeout(r.unloadTimer);
      active = name;
      show(r.frame, true);
      post(name, held ? "pause" : "resume");
      syncVeil(name);
      var shownAt = util.now();
      note({ name: name, kind: kind, tapAt: t0, shownAt: shownAt, readyAt: kind === "resume" ? shownAt : (r.readyAt || 0) });
      armFallback(name);
      return true;
    }

    function home() {
      var name = active;
      active = null;
      syncPill();
      if (!name) return;
      var r = rec(name);
      if (!r) return;
      show(r.frame, false);
      post(name, "pause");
      note({ name: name, kind: "home", at: util.now() });
      if (cfg.keep === "none" || !r.aware) unloadLater(name, UNLOAD_AFTER_MS, function () { return false; });
    }

    /* A full-screen layer of the shell (the films) covers the open section: it stops drawing and playing meanwhile. */
    function hold(on) {
      if (held === on) return;
      held = on;
      if (active) post(active, on ? "pause" : "resume");
    }

    /* The game inside a section runs in a frame of its own: touches there do not reach the shell. */
    function playing() {
      var r = active ? rec(active) : null;
      try {
        return !!r && !!r.frame.contentDocument.querySelector(".ldm.is-game");
      } catch (err) {
        return false;
      }
    }

    function onReady(name, msg) {
      var r = rec(name);
      if (!r) return;
      var t = util.now();
      var changes = {};
      if (msg.shellAware && !r.aware) changes.aware = true;
      if (msg.early && !r.uiAt) changes.uiAt = t;
      if (!msg.early && !r.readyAt) changes.readyAt = t;
      r = patch(name, changes);
      if (changes.readyAt) {
        amendLast(name, { readyAt: t });
        syncVeil(name);
      }
      if (changes.aware) armFallback(name);
      if ((active !== name || held) && r.aware) post(name, "pause");
    }

    function sourceName(source) {
      var found = null;
      records.forEach(function (r, name) {
        if (r.frame.contentWindow === source) found = name;
      });
      return found;
    }

    w.addEventListener("message", function (e) {
      if (e.origin !== w.location.origin) return;
      var name = sourceName(e.source);
      if (!name) return;
      var msg = util.sectionMessage(e.data);
      if (!msg) return;
      if (msg.event === "ready") onReady(name, msg);
      else if (msg.event === "home") {
        if (active === name) opts.goHome();
      } else if (msg.event === "cart") {
        var next = {}, before = counts[name];
        next[name] = msg.count;
        counts = Object.assign({}, counts, next);
        if (opts.onCart && before !== undefined) opts.onCart(name, msg.count, before);
      }
    });

    function state() {
      var out = {};
      records.forEach(function (r, name) {
        out[name] = {
          aware: r.aware, shown: name === active, createdAt: r.createdAt,
          loadAt: r.loadAt, uiAt: r.uiAt, readyAt: r.readyAt
        };
      });
      return { active: active, keep: cfg.keep, sections: out, counts: Object.assign({}, counts) };
    }

    return {
      open: open,
      home: home,
      hold: hold,
      playing: playing,
      prepare: prepare,
      unload: unload,
      active: function () { return active; },
      state: state,
      log: function () { return log.slice(); }
    };
  }

  LS.createSections = createSections;
})(window, document);
