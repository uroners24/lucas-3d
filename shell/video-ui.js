/* Lucas 3D (app gộp), vỏ app: giao diện của màn phim TVC (không giữ trạng thái phát, xem video.js).
   Hai trạng thái: "phim" (chỉ có phim, nền đen) và "điều khiển" (chạm vào: phim thu nhẹ lại, lộ hàng phim bên dưới và
   nút Tiếng, Đóng bên trên, không gì đè lên phim). Khung phim tính bằng frameFilm() rồi đặt vào biến CSS. */
(function (w, d) {
  "use strict";
  var LS = w.LucasShell;
  var NS = "http://www.w3.org/2000/svg";
  var SIDE = 20;
  var GAP = 18;
  var ICONS = {
    x: ["M6.6 6.6l10.8 10.8M17.4 6.6L6.6 17.4"],
    on: ["M4 9.7v4.6h3.2l4.4 3.6V6.1L7.2 9.7z", "M15 9.3a3.9 3.9 0 0 1 0 5.4", "M17.6 6.9a7.3 7.3 0 0 1 0 10.2"],
    off: ["M4 9.7v4.6h3.2l4.4 3.6V6.1L7.2 9.7z", "M15.4 9.9l4.4 4.4M19.8 9.9l-4.4 4.4"],
    play: ["M8.2 5.6v12.8a.8.8 0 0 0 1.2.7l10-6.4a.8.8 0 0 0 0-1.4l-10-6.4a.8.8 0 0 0-1.2.7z"]
  };

  function el(tag, cls, text) {
    var node = d.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function icon(name) {
    var svg = d.createElementNS(NS, "svg");
    svg.setAttribute("class", "lx-ico lv-ico-" + name);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    ICONS[name].forEach(function (path) {
      var p = d.createElementNS(NS, "path");
      p.setAttribute("d", path);
      svg.appendChild(p);
    });
    return svg;
  }

  function button(cls, label) {
    var b = el("button", cls);
    b.type = "button";
    b.setAttribute("aria-label", label);
    return b;
  }

  /* The film at full size (fw × fh, whole picture, centred) and, while the controls are up, scaled by k and moved by y
     into the room between the top bar and the strip. */
  function frameFilm(size, bars, ratio) {
    var fw = Math.min(size.w, size.h * ratio);
    var fh = fw / ratio;
    var room = { w: Math.max(80, size.w - 2 * SIDE), h: Math.max(80, size.h - bars.top - bars.bottom - 2 * GAP) };
    var k = Math.min(1, room.w / fw, room.h / fh);
    return {
      fw: Math.round(fw), fh: Math.round(fh), k: Math.round(k * 1e4) / 1e4,
      y: Math.round((bars.top - bars.bottom) / 2)
    };
  }

  function card(film, i, on) {
    var b = button("lv-card", "Xem phim " + film.name);
    var thumb = el("span", "lv-thumb");
    if (film.thumb) {
      var img = el("img");
      img.src = film.thumb;
      img.alt = "";
      img.draggable = false;
      img.decoding = "async";
      thumb.appendChild(img);
    }
    var bar = el("i", "lv-bar");
    thumb.appendChild(bar);
    b.append(thumb, el("span", "lv-card-t", film.name));
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      on.pick(i);
    });
    return { node: b, bar: bar };
  }

  /* on = {pick(i), sound(), close(), tap(), move()} */
  function createVideoUI(box, films, on) {
    var glow = el("div", "lv-glow");
    var film = el("div", "lv-film");
    var video = el("video", "lv-video");
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    video.setAttribute("disablepictureinpicture", "");
    video.setAttribute("x-webkit-airplay", "deny");
    video.preload = "auto";
    film.appendChild(video);

    var top = el("header", "lv-top");
    var name = el("p", "lv-name");
    var sound = button("lv-btn lv-sound", "Tắt tiếng");
    var soundText = el("span", "", "Tiếng");
    sound.append(icon("on"), icon("off"), soundText);
    var close = button("lv-btn lv-close", "Đóng video");
    close.append(icon("x"), el("span", "", "Đóng"));
    var tools = el("div", "lv-tools");
    tools.append(sound, close);
    top.append(name, tools);

    var strip = el("nav", "lv-strip");
    strip.setAttribute("aria-label", "Chọn phim");
    var cards = films.map(function (f, i) { return card(f, i, on); });
    cards.forEach(function (c) { strip.appendChild(c.node); });

    var start = button("lv-start", "Phát phim");
    start.append(icon("play"), el("span", "", "Chạm để phát"));
    var note = el("p", "lv-note");
    note.setAttribute("role", "status");
    box.append(glow, film, top, strip, start, note);
    box.tabIndex = -1;

    function stopAnd(fn) {
      return function (e) {
        e.stopPropagation();
        fn();
      };
    }
    sound.addEventListener("click", stopAnd(on.sound));
    close.addEventListener("click", stopAnd(on.close));
    box.addEventListener("click", on.tap);
    box.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse") on.move(); }, { passive: true });

    function set(prop, value) { box.style.setProperty(prop, value); }

    function layout(ratio) {
      var size = { w: box.clientWidth, h: box.clientHeight };
      if (!size.w || !size.h) return;
      var f = frameFilm(size, { top: top.offsetHeight, bottom: strip.offsetHeight }, ratio);
      set("--fw", f.fw + "px");
      set("--fh", f.fh + "px");
      set("--fk", String(f.k));
      set("--fy", f.y + "px");
    }

    function select(i) {
      cards.forEach(function (c, k) {
        c.node.classList.toggle("is-on", k === i);
        if (k === i) c.node.setAttribute("aria-current", "true");
        else c.node.removeAttribute("aria-current");
        c.bar.style.transform = "scaleX(0)";
      });
      name.textContent = films[i].name;
      set("--tint", films[i].tint);
      var left = cards[i].node.offsetLeft - (strip.clientWidth - cards[i].node.offsetWidth) / 2;
      if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: left, behavior: "smooth" });
    }

    function setSound(off, asked) {
      sound.classList.toggle("is-off", off);
      sound.classList.toggle("is-asked", !!asked);
      sound.setAttribute("aria-label", off ? "Bật tiếng" : "Tắt tiếng");
      soundText.textContent = off ? "Bật tiếng" : "Tiếng";
    }

    return {
      video: video,
      layout: layout,
      select: select,
      setSound: setSound,
      progress: function (i, part) { cards[i].bar.style.transform = "scaleX(" + part.toFixed(4) + ")"; },
      show: function (open) {
        box.classList.toggle("is-on", open);
        box.setAttribute("aria-hidden", open ? "false" : "true");
        if (open) box.focus({ preventScroll: true });
      },
      controls: function (up) { box.classList.toggle("is-ui", up); },
      dim: function (dark) { box.classList.toggle("is-cut", dark); },
      askTap: function (ask) { box.classList.toggle("is-ask", ask); },
      note: function (line) { note.textContent = line || ""; }
    };
  }

  LS.frameFilm = frameFilm;
  LS.createVideoUI = createVideoUI;
})(window, document);
