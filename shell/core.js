/* Lucas 3D (app gộp), vỏ app: cấu hình và tiện ích dùng chung.
   Cấu hình đọc từ window.LUCAS_APP (shell/config.js do build_app.py ghi). Tham số URL để thử:
   ?keep=none|last|all  giữ phần đã mở khi về màn hình đầu (mặc định theo config)
   ?idle=<giây>         tự về màn hình đầu khi không ai chạm (0 = tắt)
   ?rest=<giây>         màn hình đầu không ai chạm bấy lâu thì nhả phần 3D đang giữ sẵn (mặc định 180, 0 = giữ mãi)
   ?tvc=1               màn hình treo quầy: mở là phát phim, đóng rồi 120 giây không ai chạm thì tự phát lại
                        (?tvc=<giây> để đổi thời gian đó)
   ?tet=1 / ?tet=0      ép bật / tắt giao diện Tết (mặc định theo ngày, xem tet.js)
   ?debug=1             mở window.lucasShell cho QC; debug, ipad, noel, music, fx, tet được chuyển xuống từng phần. */
(function (w) {
  "use strict";

  var KEEP = ["none", "last", "all"];
  var PILL_SPOTS = ["auto", "bl", "br", "tl", "tr"];
  var KIOSK_BACK_S = 120;
  var PASS_PARAMS = ["debug", "ipad", "noel", "music", "fx", "pick"];
  var DEFAULTS = {
    sections: {
      macbook: { url: "./macbook/index.html", label: "MacBook", pill: "auto" },
      ipad: { url: "./ipad/index.html", label: "iPad", pill: "auto" }
    },
    game: null,
    videos: [],
    keep: "last",
    idleHomeSec: 0,
    restFreeSec: 180,
    fallbackMs: 3000,
    built: ""
  };

  function num(value, fallback, min, max) {
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function oneOf(value, allowed, fallback) {
    return allowed.indexOf(value) >= 0 ? value : fallback;
  }

  function cleanSection(name, raw) {
    var base = DEFAULTS.sections[name] || {};
    var src = raw || {};
    return Object.freeze({
      url: typeof src.url === "string" && src.url ? src.url : base.url,
      label: typeof src.label === "string" && src.label ? src.label : (base.label || name),
      pill: oneOf(src.pill, PILL_SPOTS, base.pill || "auto")
    });
  }

  function cleanGame(raw) {
    if (!raw || typeof raw.url !== "string" || !raw.url) return null;
    return Object.freeze({
      url: raw.url,
      label: typeof raw.label === "string" && raw.label ? raw.label : "Trò chơi",
      title: typeof raw.title === "string" ? raw.title : "",
      from: typeof raw.from === "string" ? raw.from : "",
      until: typeof raw.until === "string" ? raw.until : "",
      music: raw.music === "app" ? "app" : "",   // "app": the game shares the shell's Tết music (tro_choi.json "nhac")
      files: Object.freeze((Array.isArray(raw.files) ? raw.files : []).filter(function (file) { return typeof file === "string"; }))
    });
  }

  /* ?tvc=1 → the screen hanging at the counter, with the usual waiting time; ?tvc=<seconds> → its own time; else 0. */
  function kioskSeconds(value) {
    if (value === "1") return KIOSK_BACK_S;
    return num(value === null || value === "" ? 0 : value, 0, 0, 3600);
  }

  function text(value, fallback) { return typeof value === "string" && value ? value : fallback; }

  /* Films of the "Video" button (video/phim.json, written into config.js by build_app.py). A film without both cuts
     (wide 16:9, tall 9:16) is left out. */
  function cleanVideos(raw) {
    var list = Array.isArray(raw) ? raw : [];
    return Object.freeze(list.filter(function (v) {
      return !!v && !!text(v.wide, "") && !!text(v.tall, "");
    }).map(function (v, i) {
      return Object.freeze({
        key: text(v.key, "phim-" + (i + 1)),
        name: text(v.name, "Video"),
        section: text(v.section, ""),
        wide: v.wide,
        tall: v.tall,
        thumb: text(v.thumb, ""),
        tint: /^\d{1,3}, ?\d{1,3}, ?\d{1,3}$/.test(v.tint) ? v.tint : "29, 91, 255"
      });
    }));
  }

  function readConfig() {
    var raw = w.LUCAS_APP || {};
    var q = new URLSearchParams(w.location.search);
    var names = Object.keys(Object.assign({}, DEFAULTS.sections, raw.sections || {}));
    var sections = {};
    names.forEach(function (name) { sections[name] = cleanSection(name, (raw.sections || {})[name]); });
    return Object.freeze({
      sections: Object.freeze(sections),
      game: cleanGame(raw.game),
      videos: cleanVideos(raw.videos),
      scripts: Object.freeze(Object.assign({}, raw.scripts)),
      kioskBackSec: kioskSeconds(q.get("tvc")),
      keep: oneOf(q.get("keep"), KEEP, oneOf(raw.keep, KEEP, DEFAULTS.keep)),
      idleHomeSec: num(q.has("idle") ? q.get("idle") : raw.idleHomeSec, DEFAULTS.idleHomeSec, 0, 3600),
      restFreeSec: num(q.has("rest") ? q.get("rest") : raw.restFreeSec, DEFAULTS.restFreeSec, 0, 3600),
      fallbackMs: num(raw.fallbackMs, DEFAULTS.fallbackMs, 500, 20000),
      built: typeof raw.built === "string" ? raw.built : "",
      debug: q.has("debug")
    });
  }

  /* Day "YYYY-MM-DD" at local midnight, like 07d-game.js of the MacBook app. */
  function dayStart(day) {
    var t = new Date(day + "T00:00:00").getTime();
    return isFinite(t) ? t : NaN;
  }

  function gameLive(game, now) {
    if (!game) return false;
    if (game.from && dayStart(game.from) > now) return false;
    if (game.until && now >= dayStart(game.until)) return false;
    return true;
  }

  /* A message from a section page, checked field by field; anything else is ignored. */
  function sectionMessage(data) {
    if (!data || typeof data !== "object" || data.type !== "lucas-section") return null;
    if (data.event === "home") return { event: "home" };
    if (data.event === "ready") {
      return { event: "ready", shellAware: data.shellAware === true, early: data.stage === "ui" };
    }
    if (data.event === "cart") {
      var count = Number(data.count);
      if (!isFinite(count) || count < 0) return null;
      return { event: "cart", count: Math.min(999, Math.floor(count)) };
    }
    return null;
  }

  function sectionURL(entry, shellQuery) {
    var url = new URL(entry.url, w.location.href);
    url.searchParams.set("shell", "1");
    PASS_PARAMS.forEach(function (key) {
      if (shellQuery.has(key)) url.searchParams.set(key, shellQuery.get(key));
    });
    /* One season for the whole app: a section never decides differently from the shell, and Noel is over. */
    if (w.LucasTet) {
      url.searchParams.set("tet", w.LucasTet.on ? "1" : "0");
      if (w.LucasTet.on) {
        url.searchParams.set("noel", "0");
        url.searchParams.set("music", "0");   // the Tết music plays in the shell
      }
    }
    return url.href;
  }

  function now() { return Math.round(w.performance.now()); }

  /* Same-origin target for postMessage ("*" only for file:// pages, whose origin is the string "null"). */
  function target() { return w.location.origin && w.location.origin !== "null" ? w.location.origin : "*"; }

  w.LucasShell = {
    cfg: readConfig(),
    util: Object.freeze({
      gameLive: gameLive,
      sectionMessage: sectionMessage,
      sectionURL: sectionURL,
      now: now,
      target: target
    })
  };
})(window);
