/* Lucas 3D: lúc màn hình đầu rảnh thì lấy dần những file sắp dùng, mỗi lúc một file, để sw.js giữ trên iPad.
   Chỉ lấy dữ liệu: không dựng 3D, không hỏi tồn kho, không tải phim. Khách đang xem thì nhường đường truyền, họ xong thì lấy tiếp.
   Mạng chớp hoặc đứng im thì file đó về cuối hàng, lát sau lấy lại. Kiểm: node tools/test_warm_home.js */
(function (w) {
  "use strict";
  var LS = w.LucasShell = w.LucasShell || {};
  var FIRST_MS = 650;
  var NEXT_MS = 120;
  var BUSY_MS = 4000;
  var LOST_MS = 20000;
  var LIMIT_MS = 45000;
  var LOST_MAX = 30;

  function take(file) {
    var control = new w.AbortController();
    var timer = w.setTimeout(function () { control.abort(); }, LIMIT_MS);
    function done() { w.clearTimeout(timer); }
    return w.fetch(file, {signal: control.signal, priority: "low", mode: "same-origin"}).then(function (res) {
      if (res.status >= 429) throw new Error("máy chủ quá tải");
      return res.ok ? res.blob() : null;   // 404: bản mới đã thay file này
    }).then(done, function (err) { done(); throw err; });
  }

  /* options: files, busy() → đang có khách xem hay màn hình tắt. */
  LS.createWarm = function (options) {
    var queue = options.files.slice();
    var lost = 0;
    var stopped = false;

    function later(ms) { w.setTimeout(step, ms); }

    function step() {
      var file = queue[0];
      if (stopped || !queue.length) return;
      if (options.busy()) {
        later(BUSY_MS);
        return;
      }
      queue = queue.slice(1);
      take(file).then(function () { later(NEXT_MS); }, function () {
        lost += 1;
        if (lost > LOST_MAX) return;
        queue = queue.concat(file);
        later(LOST_MS);
      });
    }

    later(FIRST_MS);
    return {
      left: function () { return queue.length; },
      stop: function () { stopped = true; }
    };
  };
})(window);
