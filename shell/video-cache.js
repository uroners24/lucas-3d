/* Lucas 3D (app gộp), vỏ app: giữ phim TVC ngay trên iPad (IndexedDB) để màn hình treo quầy phát lặp cả ngày mà không
   tải lại từ mạng mỗi vòng, rớt Wi-Fi vẫn chạy tiếp.
   - src(file) trả lời NGAY: địa chỉ blob: của bản đã lưu, chưa có thì chính đường dẫn mạng. Phải đồng bộ vì iOS chỉ cho
     phát có tiếng khi play() nằm gọn trong cú chạm.
   - warm(files) tải lần lượt những phim chưa có; stop() dừng tải (đang tải dở thì bỏ).
   - Khoá = đường dẫn kèm ?v=<mã nội dung> do build_app.py ghi: phim đổi thì khoá đổi, bản cũ tự xoá.
   Không lưu được (chế độ riêng tư, hết chỗ) thì vẫn phát từ mạng như thường. */
(function (w) {
  "use strict";
  var LS = w.LucasShell;
  var DB = "lucas-video";
  var STORE = "files";
  var RETRY_MS = 20000;
  var DOWNLOAD_MS = 240000;  /* one film is 30-60 MB: leave room for a slow shop Wi-Fi over the internet */

  function request(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("IndexedDB")); };
    });
  }

  function openDB() {
    if (!w.indexedDB) return Promise.reject(new Error("no IndexedDB"));
    var req = w.indexedDB.open(DB, 1);
    req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
    return request(req);
  }

  function createVideoCache(files) {
    var known = files.slice();
    var urls = new Map();
    var db = null;
    var job = null;
    var retry = 0;

    function store(mode) { return db.transaction(STORE, mode).objectStore(STORE); }

    /* The blob read back from the store is backed by a file, so a long film does not sit in memory. */
    function adopt(file) {
      return request(store("readonly").get(file)).then(function (blob) {
        if (blob && blob.size > 0 && !urls.has(file)) urls.set(file, w.URL.createObjectURL(blob));
        return urls.has(file);
      });
    }

    function dropOld(keys) {
      var old = keys.filter(function (key) { return known.indexOf(key) < 0; });
      if (old.length) old.reduce(function (box, key) { box.delete(key); return box; }, store("readwrite"));
      return keys.filter(function (key) { return known.indexOf(key) >= 0; });
    }

    var ready = Promise.resolve().then(openDB).then(function (opened) {
      db = opened;
      return request(store("readonly").getAllKeys());
    }).then(function (keys) {
      return Promise.all(dropOld(keys).map(adopt));
    }).catch(function () {
      db = null;
    });

    /* "put" answers before the film is really on the disk: with no room left the browser says yes, then cancels the whole
       transaction. Only the end of the transaction tells. */
    function write(blob, file) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readwrite");
        tx.oncomplete = resolve;
        tx.onerror = tx.onabort = function () { reject(tx.error || new Error("IndexedDB")); };
        tx.objectStore(STORE).put(blob, file);
      });
    }

    /* A storage failure (no room left, the database closed by the system) ends the saving for this visit: trying again
       would download the same film over and over. A network failure is tried again later. */
    function keep(blob, file) {
      return write(blob, file).then(function () { return adopt(file); }).catch(function () { db = null; });
    }

    function fetchOne(file, signal) {
      var controller = new w.AbortController();
      function cancel() { controller.abort(); }
      var timer = setTimeout(cancel, DOWNLOAD_MS);
      signal.addEventListener("abort", cancel, {once: true});
      return w.fetch(file, {signal: controller.signal, priority: "low"}).then(function (res) {
        // Range responses and fallback HTML pages must never replace a complete movie.
        if (res.status !== 200 || /text\/html/i.test(res.headers.get("Content-Type") || "")) {
          throw new Error("Invalid movie: " + res.status);
        }
        return res.blob();
      }).then(function (blob) {
        if (signal.aborted || !blob.size) throw new Error("incomplete movie");
        return keep(blob, file);
      }).finally(function () {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
      });
    }

    function warm(wanted) {
      stop();
      if (!w.AbortController || !w.fetch) return;
      var control = new w.AbortController();
      job = control;
      var failed = [];
      ready.then(function () {
        if (!db) return null;
        return wanted.reduce(function (chain, file) {
          return chain.then(function () {
            if (control.signal.aborted || !db || urls.has(file)) return null;
            return fetchOne(file, control.signal).catch(function () { failed.push(file); });
          });
        }, Promise.resolve());
      }).then(function () {
        if (!db || control.signal.aborted || !failed.length) return;
        retry = setTimeout(function () { warm(failed); }, RETRY_MS);
      });
    }

    /* The saved copy does not play (the system dropped its file): back to the network, and save it again later. */
    function forget(file) {
      if (!urls.has(file)) return false;
      w.URL.revokeObjectURL(urls.get(file));
      urls.delete(file);
      try { store("readwrite").delete(file); } catch (err) { db = null; }
      return true;
    }

    function stop() {
      clearTimeout(retry);
      if (job) job.abort();
      job = null;
    }

    return {
      ready: ready,
      src: function (file) { return urls.get(file) || file; },
      has: function (file) { return urls.has(file); },
      forget: forget,
      warm: warm,
      stop: stop
    };
  }

  LS.createVideoCache = createVideoCache;
})(window);
