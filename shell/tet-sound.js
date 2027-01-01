/* Lucas 3D, giao diện Tết: nhạc nền và tiếng động (chỉ chạy ở vỏ app; hai phần gọi nhờ qua LucasTet.host()).
   Bài "Vui Xuân Cùng Em Yêu" của NDBproduction, lấy ở Pixabay (dùng tự do, không cần ghi tên), cắt thành một vòng 73,7 giây bằng
   Lucas sale/tet_2027/nhac_moi/cat_vong.py. nhac.mp3 dài hơn một vòng 1 giây (nửa giây đầu và nửa giây cuối chép lại phần kế bên),
   nên vòng lặp không hở dù trình duyệt giải mã lệch vài chục mili giây.
   Nhạc bắt đầu sau lần chạm đầu tiên (luật của trình duyệt), tự im khi chiếu phim hoặc trang bị ẩn. Trò chơi khai báo "nhac": "app"
   trong tro_choi.json thì dùng chung bản này: nhạc nhỏ lại chứ không dừng, game gọi guest(true) khi khách tắt tiếng hoặc chiếu phim quà.
   Nút nốt nhạc tắt / bật, nhớ trên máy. ?music=0 tắt, ?music=1 bật cho lần mở đó. */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var KEY = "lucas-tet-music";
  var LOOP = { from: 0.25, length: 73.71594, enter: 5.643 };
  var CUES = { xu: [0, 1.5], mo: [1.62, 1.9], phi: [3.64, 1.5], day: [5.26, .9] };
  var LEVEL = { home: .42, section: .25, game: .2, fx: .85 };
  var GESTURES = ["pointerup", "touchend", "click", "keydown"];
  var TABLET_PX = 700;
  var OPEN_MS = 1400;

  function readOn() {
    var asked = new URLSearchParams(w.location.search).get("music");
    if (asked === "0") return false;
    if (asked === "1") return true;
    try { return w.localStorage.getItem(KEY) !== "0"; } catch (err) { return true; }
  }

  function saveOn(on) {
    try { w.localStorage.setItem(KEY, on ? "1" : "0"); } catch (err) { /* private mode: only for this visit */ }
  }

  /* An iPad set to silent still plays the films but mutes Web Audio: the counter would lose its music. Phones keep their silence. */
  function speakUp() {
    var session = w.navigator && w.navigator.audioSession;
    if (!session || Math.min(w.screen.width, w.screen.height) < TABLET_PX) return;
    try { session.type = "playback"; } catch (err) { /* older iPadOS: follows the silent mode */ }
  }

  function createSound() {
    var Context = w.AudioContext || w.webkitAudioContext;
    var on = readOn();
    var ctx = null, music = null, fx = null, source = null;
    var bytes = { nhac: null, tieng: null };
    var sounds = { nhac: null, tieng: null };
    var held = new Set();
    var place = "home";
    var touchedAt = -1e9;
    var listeners = [];

    function fetchBytes(name) {
      if (!bytes[name]) {
        bytes[name] = w.fetch(LT.file(name + ".mp3")).then(function (res) {
          if (!res.ok) throw new Error(name);
          return res.arrayBuffer();
        }).catch(function () {
          bytes[name] = null;
          return null;
        });
      }
      return bytes[name];
    }

    function decode(name) {
      if (!sounds[name]) {
        sounds[name] = fetchBytes(name).then(function (data) {
          if (!data) { sounds[name] = null; return null; }
          return new Promise(function (done) {
            ctx.decodeAudioData(data, done, function () { done(null); });
          });
        });
      }
      return sounds[name];
    }

    function wanted() { return on && !held.size ? LEVEL[place] : 0; }

    function apply(speed) {
      if (!ctx) return;
      music.gain.cancelScheduledValues(ctx.currentTime);
      music.gain.setTargetAtTime(wanted(), ctx.currentTime, speed || .35);
      if (wanted() > 0) startMusic();
    }

    function startMusic() {
      if (source) return;
      source = "waiting";
      decode("nhac").then(function (buffer) {
        if (!buffer) { source = null; return; }
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = LOOP.from;
        source.loopEnd = LOOP.from + LOOP.length;
        source.connect(music);
        source.start(0, LOOP.enter);
      });
    }

    /* Opening the audio device takes a moment, which the first touch used to wait for: it is opened (still silent) while
       nobody touches anything. */
    function open() {
      if (ctx || !Context) return;
      speakUp();
      ctx = new Context();
      music = ctx.createGain();
      fx = ctx.createGain();
      music.gain.value = 0;
      fx.gain.value = LEVEL.fx;
      music.connect(ctx.destination);
      fx.connect(ctx.destination);
      decode("tieng");
      if (on) decode("nhac");   // ready before the first touch: that touch also starts a 3D section
    }

    /* Must run inside a touch: the browser only lets sound start from one. */
    function unlock() {
      if (!Context) return;
      touchedAt = w.performance.now();
      var first = !source;
      open();
      if (first) apply(.6);
      if (ctx.state !== "running" && !d.hidden) ctx.resume().catch(function () { return null; });
    }

    /* Right after the first touch the context is still waking up: a sound started then plays as soon as it does. */
    function play(name, volume) {
      if (!ctx || !on || held.size || !CUES[name]) return;
      if (ctx.state !== "running" && w.performance.now() - touchedAt > 900) return;
      decode("tieng").then(function (buffer) {
        if (!buffer) return;
        var one = ctx.createBufferSource();
        var gain = ctx.createGain();
        one.buffer = buffer;
        gain.gain.value = volume || 1;
        one.connect(gain);
        gain.connect(fx);
        one.start(0, CUES[name][0], CUES[name][1]);
      });
    }

    function tell() { listeners.forEach(function (fn) { fn(on); }); }

    function toggle() {
      on = !on;
      saveOn(on);
      unlock();
      apply(on ? .3 : .12);
      tell();
      return on;
    }

    /* reason = who wants silence ("phim", "game", "an"...): music comes back when nobody does. */
    function hold(reason, quiet) {
      if (held.has(reason) === !!quiet) return;
      held = new Set(quiet ? Array.from(held).concat([reason]) : Array.from(held).filter(function (r) { return r !== reason; }));
      apply(quiet ? .1 : .5);
    }

    function watch(target) {
      GESTURES.forEach(function (name) { target.addEventListener(name, unlock, { passive: true, capture: true }); });
    }

    watch(d);
    d.addEventListener("visibilitychange", function () {
      hold("an", d.hidden);
      if (!ctx) return;
      (d.hidden ? ctx.suspend() : ctx.resume()).catch(function () { return null; });
    });

    return {
      play: play,
      hold: hold,
      guest: function (quiet) { hold("game", quiet); },   // called by a game that shares this music
      toggle: toggle,
      watch: watch,
      prepare: function () {
        if (on) fetchBytes("nhac");
        fetchBytes("tieng");
        setTimeout(function () { try { open(); } catch (err) { ctx = null; } }, OPEN_MS);
      },
      place: function (where) { place = LEVEL[where] ? where : "home"; apply(.5); },
      on: function () { return on; },
      onChange: function (fn) {
        listeners = listeners.concat([fn]);
        fn(on);
        return function () { listeners = listeners.filter(function (other) { return other !== fn; }); };
      },
      state: function () {
        return { on: on, ctx: ctx ? ctx.state : "", playing: !!source && source !== "waiting", held: Array.from(held), level: wanted(), place: place };
      }
    };
  }

  /* A note button (home or section page) that follows the same switch. Returns the function that lets go of it. */
  function bindButton(sound, button) {
    button.addEventListener("click", function () { sound.toggle(); });
    return sound.onChange(function (on) {
      button.classList.toggle("off", !on);
      button.setAttribute("aria-pressed", String(on));
      button.setAttribute("aria-label", on ? "Tắt nhạc Tết" : "Bật nhạc Tết");
    });
  }

  LT.createSound = createSound;
  LT.bindSoundButton = bindButton;
})(window, document);
