/* Lucas 3D (app gộp): giao diện Tết Đinh Mùi 2027 (Admin 26/12/2026). File này chạy ngay trong <head> của vỏ app và của hai
   phần MacBook, iPad: đúng mùa thì gắn lớp "tet" vào <html>; mọi file tet-*.js và tet*.css chỉ làm việc khi có lớp đó.
   Hết mùa, app tự trở về giao diện trắng, không phải đăng lại.
   ?tet=1 / ?tet=0 ép bật / tắt để thử. Mùa: 26/12/2026 tới hết Rằm tháng Giêng (20/02/2027). */
(function (w, d) {
  "use strict";
  var FROM = "2026-12-26";
  var UNTIL = "2027-02-21";
  var SKY = "#a30d1b";

  function dayStart(day) { return new Date(day + "T00:00:00").getTime(); }

  function inSeason(now) { return now >= dayStart(FROM) && now < dayStart(UNTIL); }

  function wanted(search, now) {
    var forced = new URLSearchParams(search).get("tet");
    if (forced === "0") return false;
    if (forced === "1") return true;
    return inSeason(now);
  }

  var script = d.currentScript;
  var base = script && script.src ? new URL("../tet/", script.src).href : "./tet/";
  var on = wanted(w.location.search, Date.now());

  /* The shell's own LucasTet, seen from a section page (same origin); null when the page is opened alone. */
  function host() {
    if (w.parent === w) return null;
    try {
      return w.parent.LucasTet && w.parent.LucasTet.on ? w.parent.LucasTet : null;
    } catch (err) {
      return null;
    }
  }

  w.LucasTet = {
    on: on,
    inSeason: inSeason,
    wanted: wanted,
    host: host,
    calm: !!(w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches),
    file: function (name) { return base + name; }
  };
  if (!on) return;
  d.documentElement.classList.add("tet");
  var bar = d.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute("content", SKY);
})(window, document);
