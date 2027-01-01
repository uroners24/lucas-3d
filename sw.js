/* Lucas 3D: giữ sẵn trên iPad những file mà tên hoặc địa chỉ đã mang mã nội dung (ảnh, phông, phim quà của trò chơi, mã 3D, trang đi kèm).
   Nội dung đổi thì địa chỉ đổi, nên bản đã giữ không bao giờ cũ: mở lại là có ngay, Wi-Fi yếu cũng không khựng.
   Trang chính index.html và mọi file không có mã vẫn lấy từ mạng như thường, nên đăng bản mới là iPad nhận ngay.
   Không đụng phim TVC (shell/video-cache.js lo), giá, tồn kho, hay địa chỉ ngoài app. */
"use strict";
var STORE = "lucas-3d-giu-1";
var NAMED = /\/(?:tro-choi\/[0-9a-f]{16}\.[a-z0-9]+|viewer-[0-9a-f]{16}\.js|three-r\d+\.min\.js)$/;
var STAMP = /^[0-9a-f]{8,64}$/;

function keeps(req) {
  if (req.method !== "GET" || req.headers.has("range")) return false;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || url.href.indexOf(self.registration.scope) !== 0) return false;
  if (/\/video\//.test(url.pathname)) return false;
  return NAMED.test(url.pathname) || STAMP.test(url.searchParams.get("v") || "");
}

/* Cùng một file dù vỏ app gắn thêm tham số (?embed=1, ?debug=…): trang tự đọc tham số từ địa chỉ của nó. */
function keyOf(req) {
  var url = new URL(req.url);
  var v = url.searchParams.get("v");
  return url.origin + url.pathname + (v ? "?v=" + v : "");
}

function answer(event) {
  var key = keyOf(event.request);
  return caches.open(STORE).then(function (box) {
    return box.match(key).then(function (hit) {
      if (hit) return hit;
      return fetch(event.request).then(function (res) {
        if (res.status === 200 && res.type === "basic" && !res.redirected) {
          event.waitUntil(box.put(key, res.clone()).catch(function () { return null; })); /* hết chỗ thì thôi, vẫn chạy từ mạng */
        }
        return res;
      });
    });
  }).catch(function () { return fetch(event.request); });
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
    return Promise.all(names.filter(function (name) { return /^lucas-3d-giu-/.test(name) && name !== STORE; }).map(function (name) { return caches.delete(name); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (event) { if (keeps(event.request)) event.respondWith(answer(event)); });
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "lucas-tidy" && Array.isArray(event.data.files)) event.waitUntil(tidy(event.data.files));
});
