/* Lucas 3D: giữ sẵn trên iPad những file mà tên hoặc địa chỉ đã mang mã nội dung (ảnh, phông, phim quà của trò chơi, mã 3D, trang đi kèm).
   Nội dung đổi thì địa chỉ đổi, nên bản đã giữ không bao giờ cũ: mở lại là có ngay, Wi-Fi yếu cũng không khựng.
   File không có mã (mô hình .bin, ảnh hộp, hình màn hình đầu, trang chính) vẫn lấy từ mạng như thường, nên đăng bản mới là iPad nhận ngay.
   Chỉ khi mạng hỏng, hoặc đứng im quá PATIENCE_MS, mới dùng bản giữ từ lần trước (kho SPARE): Wi-Fi tiệm nghẽn thì phần 3D không đứng chờ.
   Phông chữ be-vietnam không có mã nhưng coi như không đổi: đổi phông thì tăng số ở STORE (tools/test_sw.js canh giùm).
   Không đụng phim TVC (shell/video-cache.js lo), giá, tồn kho, hay địa chỉ ngoài app. */
"use strict";
var STORE = "lucas-3d-giu-2";
var SPARE = "lucas-3d-du-phong-1";
var NAMED = /\/(?:tro-choi\/[0-9a-f]{16}\.[a-z0-9]+|viewer-[0-9a-f]{16}\.js|assets\/be-vietnam[\w-]*\.(?:css|woff2))$/;
var STAMP = /^[0-9a-f]{8,64}$/;
var PLAIN = /\.(?:bin|webp|png|css|woff2?|mp3|js)$/;
var PATIENCE_MS = 1500;
var PAGE_PATIENCE_MS = 6000;   /* trang chính: chờ lâu hơn, để mạng chậm vẫn nhận bản vừa đăng */
var DOUBT_MS = 30000;
var GIVE_UP_MS = 20000;        /* mạng chết lặng: lượt tải treo mãi sẽ giữ chỗ, lần mở app sau phải chờ theo cả trăm giây (đo 2/1/2027) */
var doubtUntil = 0;            /* mạng vừa đứng im: trong lúc này cái gì có sẵn thì đưa ngay, khỏi chờ từng file */

function nothing() { return null; }

/* Địa chỉ của một file trong app mà kho được đụng tới, không phải thì null. */
function inApp(req) {
  if (req.method !== "GET" || req.headers.has("range")) return null;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || url.href.indexOf(self.registration.scope) !== 0) return null;
  return /\/video\/.*\.mp4$/.test(url.pathname) ? null : url;
}

function isMain(url) {
  var root = new URL(self.registration.scope).pathname;
  return url.pathname === root || url.pathname === root + "index.html";
}

function keeps(req) {
  var url = inApp(req);
  return !!url && (NAMED.test(url.pathname) || STAMP.test(url.searchParams.get("v") || ""));
}

function spares(req) {
  var url = inApp(req);
  return !!url && (isMain(url) || PLAIN.test(url.pathname));
}

/* Cùng một file dù vỏ app gắn thêm tham số (?embed=1, ?debug=…): trang tự đọc tham số từ địa chỉ của nó. */
function keyOf(req) {
  var url = new URL(req.url);
  var v = url.searchParams.get("v");
  if (isMain(url)) return self.registration.scope;
  return url.origin + url.pathname + (v ? "?v=" + v : "");
}

function whole(res) { return res.status === 200 && res.type === "basic" && !res.redirected; }

/* Hỏi mạng, quá GIVE_UP_MS không thấy gì về thì bỏ. Trang chính để nguyên: mỗi lần mở app chỉ có một lượt. */
function ask(req) {
  if (req.mode === "navigate" || typeof AbortController !== "function") return fetch(req);
  var stop = new AbortController();
  var late = setTimeout(function () { stop.abort(); }, GIVE_UP_MS);
  if (req.signal) req.signal.addEventListener("abort", function () { stop.abort(); });
  return fetch(req, { signal: stop.signal }).then(function (res) { clearTimeout(late); return res; },
    function (err) { clearTimeout(late); throw err; });
}

/* Mạng chớp một cái thì hỏi lại ngay một lần. Đã chờ hết hạn rồi thì thôi, báo hỏng để trang tự liệu. */
function askTwice(req) {
  return ask(req).catch(function (err) {
    if (err && err.name === "AbortError") throw err;
    return ask(req);
  });
}

/* Xem trong kho. Kho trục trặc thì coi như chưa giữ gì, app vẫn chạy từ mạng. */
function look(store, key) {
  return caches.open(store).then(function (box) {
    return box.match(key).then(function (kept) { return { box: box, kept: kept }; });
  }).catch(function () { return {}; });
}

function keep(event, box, key, res) {
  if (box && whole(res)) event.waitUntil(box.put(key, res.clone()).catch(nothing)); /* hết chỗ thì thôi */
}

function answer(event) {
  var key = keyOf(event.request);
  return look(STORE, key).then(function (has) {
    if (has.kept) return has.kept;
    return askTwice(event.request).then(function (res) {
      keep(event, has.box, key, res);
      return res;
    });
  });
}

function same(res, kept) {
  var tag = res.headers.get("etag");
  return !!(kept && tag && tag === kept.headers.get("etag"));
}

/* Mạng trước, bản giữ sau. Trang chính không giữ ở đây mà ở keepPage: chỉ giữ bản đã chạy được trọn vẹn. */
function answerFresh(event) {
  var key = keyOf(event.request), page = event.request.mode === "navigate";
  return look(SPARE, key).then(function (has) {
    var kept = has.kept, late = 0;
    var net = askTwice(event.request).then(function (res) {
      clearTimeout(late);
      doubtUntil = 0;
      if (kept && res.status >= 429) return kept;   /* máy chủ quá tải */
      if (!isMain(new URL(event.request.url)) && !same(res, kept)) keep(event, has.box, key, res);
      return res;
    });
    if (!kept) return net;
    event.waitUntil(net.catch(nothing));
    if (Date.now() < doubtUntil) return kept;
    return Promise.race([
      net.catch(function () { clearTimeout(late); return kept; }),
      new Promise(function (done) {
        late = setTimeout(function () { doubtUntil = Date.now() + DOUBT_MS; done(kept); }, page ? PAGE_PATIENCE_MS : PATIENCE_MS);
      })
    ]);
  });
}

/* App vừa mở được trọn vẹn: giữ trang chính của đúng bản này, để lần sau không có mạng vẫn mở được app.
   Trên mạng đã có bản mới hơn (gọi những file chưa có trong kho) thì chưa giữ: lần mở sau bản mới chạy xong sẽ tự giữ. */
function keepPage(current) {
  var home = self.registration.scope;
  var own = current.map(function (file) { return new URL(file, home).href; }).filter(function (href) { return href.indexOf(home + "shell/") === 0; });
  return ask(home).then(function (res) {
    if (!whole(res)) return null;
    return res.clone().text().then(function (html) {
      if (!own.every(function (href) { return html.indexOf(href.slice(home.length)) >= 0; })) return null;
      return look(SPARE, home).then(function (has) { return has.box && !same(res, has.kept) ? has.box.put(home, res) : null; });
    });
  }).catch(nothing);
}

/* Vỏ app gửi danh sách file của bản đang chạy: file trò chơi, mã 3D của bản cũ thì bỏ. */
function tidy(current) {
  var names = current.map(function (file) { return new URL(file, self.registration.scope); });
  var paths = names.map(function (url) { return url.pathname; });
  var full = names.map(function (url) { return url.href; });
  return caches.open(STORE).then(function (box) {
    return box.keys().then(function (reqs) {
      return Promise.all(reqs.filter(function (req) {
        var url = new URL(req.url);
        if (/\/(?:tro-choi\/|viewer-)/.test(url.pathname)) return paths.indexOf(url.pathname) < 0;
        return url.searchParams.has("v") && paths.indexOf(url.pathname) >= 0 && full.indexOf(url.href) < 0;
      }).map(function (req) { return box.delete(req); }));
    });
  });
}

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (name) {
      return /^lucas-3d-(?:giu|du-phong)-/.test(name) && name !== STORE && name !== SPARE;
    }).map(function (name) { return caches.delete(name); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (event) {
  if (keeps(event.request)) event.respondWith(answer(event));
  else if (spares(event.request)) event.respondWith(answerFresh(event));
});
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "lucas-tidy" && Array.isArray(event.data.files)) {
    event.waitUntil(Promise.all([tidy(event.data.files), keepPage(event.data.files)]));
  }
});
