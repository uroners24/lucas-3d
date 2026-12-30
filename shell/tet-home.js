/* Lucas 3D, giao diện Tết: màn hình đầu. Ba con dê vàng 3D (hai con đứng trên hai vòm bao lì xì, một con phóng qua khe giữa),
   cánh mai rơi, sao lấp lánh, xu vàng tung khi chạm dê hoặc mở bao; nối nhạc Tết với cả app.
   Chỗ đứng của dê đo từ khung hai bao lì xì trên trang (.lx-card), nên máy nào, để ngang hay dọc cũng khớp.
   Khung vẽ chỉ chạy khi màn hình đầu đang hiện; vào phần 3D, mở phim hay trò chơi là dừng hẳn. */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet, LS = w.LucasShell;
  if (!LT || !LT.on || !LS) return;
  var THREE_FILE = "./macbook/assets/three-r149.min.js";
  var FOV = 13;
  var PIXELS = 1900000;
  var CALM_AFTER_S = 25;
  var SHOW_EVERY_S = 26;
  var WAIT_MS = 420;
  /* Hidden longer than this: the big picture is given back, the 3D of the open section needs the memory. */
  var PARK_MS = 1400;
  /* An iPad may take the 3D context away (long pause, little memory): the goats are built again, a few times at most. */
  var REBUILDS = 5;
  var REBUILD_MS = 1200;
  var RELOAD_MS = 8000;
  /* This long without a loss (or after giving up): the count starts again, the counter iPad runs for days. */
  var REBUILD_REST_MS = 600000;
  /* Full turn of the head (radians): past this the face points at the glass and stops reading as a goat. */
  var LOOK = .62;
  /* The two envelope pictures: top of the flap, half width and height of the flap, mouth of the pocket (parts of the card). */
  var FLAP = {
    tall: { top: .058, half: .443, high: .494, mouth: .60 },
    wide: { top: .070, half: .432, high: .400, mouth: .53 }
  };
  var STAGE = {
    land: { stand: .50, size: .098, leap: .122, gapY: .13 },
    port: { stand: .63, size: .080, leap: .118, gapY: .02 }
  };

  function el(tag, cls) {
    var node = d.createElement(tag);
    node.className = cls;
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  /* Height (page px) of the flap's rim at dx from its middle. */
  function rim(flap, dx) {
    var u = Math.min(.985, Math.abs(dx) / flap.a);
    var up = Math.pow(1 - Math.pow(u, 1.95), 1 / 2.1);
    return flap.top + flap.b * (1 - up);
  }

  function flapOf(card, home) {
    var r = card.getBoundingClientRect(), f = r.width > r.height ? FLAP.wide : FLAP.tall;
    return {
      x: r.left - home.left + r.width / 2, top: r.top - home.top + f.top * r.height, a: f.half * r.width, b: f.high * r.height,
      mouth: r.top - home.top + f.mouth * r.height, w: r.width, h: r.height, bottom: r.bottom - home.top
    };
  }

  /* Where the goats go, in page px. s = px for one goat unit (a standing goat is about 2.25 units tall). */
  function layout(root) {
    var home = root.getBoundingClientRect(), cards = root.querySelectorAll(".lx-card");
    var A = flapOf(cards[0], home), B = flapOf(cards[1], home), side = B.x - A.x > A.w * .5;
    var c = side ? STAGE.land : STAGE.port, s = Math.max(24, Math.min(66, A.w * c.size));
    var left = { flap: A, dx: -A.a * c.stand, dir: 1, s: s }, right = { flap: side ? B : A, dx: A.a * c.stand, dir: -1, s: s };
    var leap = side
      ? { x: (A.x + B.x) / 2, y: A.top + A.b * c.gapY + s * .5, s: A.w * c.leap, dir: 1 }
      : { x: B.x + B.a * .60, y: (A.bottom + B.top) / 2 + B.b * .10, s: A.w * c.leap * .74, dir: -1 };
    var low = side ? A.mouth : B.mouth;
    return { w: home.width, h: Math.min(home.height, Math.ceil(low + 30)), standers: [left, right], leap: leap, side: side };
  }

  function softShadow(THREE) {
    var c = d.createElement("canvas"), g = c.getContext("2d"), n = 128;
    c.width = c.height = n;
    var fill = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    [[0, .9], [.35, .55], [.7, .14], [1, 0]].forEach(function (s) { fill.addColorStop(s[0], "rgba(255,255,255," + s[1] + ")"); });
    g.fillStyle = fill;
    g.fillRect(0, 0, n, n);
    return new THREE.CanvasTexture(c);
  }

  function shade(THREE, map, color, opacity) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: map, color: color, transparent: true, opacity: opacity, depthWrite: false, toneMapped: false
    }));
    m.renderOrder = -1;
    return m;
  }

  /* The drawing of the home screen: canvas, camera, light, three goats. */
  function createScene(THREE, data, canvas) {
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.45;
    renderer.debug.checkShaderErrors = LS.cfg.debug;
    var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 100, 9000), room = LT.goat.room(THREE, renderer);
    var key = new THREE.DirectionalLight(0xfff0d8, 1.25), back = new THREE.DirectionalLight(0xff9a4a, .9);
    key.position.set(-.55, .85, .95);
    back.position.set(.9, .2, -.5);
    scene.add(key, back);
    var soft = softShadow(THREE);

    function add(pose, act) {
      var goat = LT.goat.create(THREE, data, pose, room), box = new THREE.Group();
      var under = shade(THREE, soft, pose === "dung" ? 0x5a1c02 : 0x4a0008, 0);
      box.add(goat.mesh);
      scene.add(under, box);
      return { goat: goat, box: box, under: under, act: act, at: { x: 0, y: 0 }, s: 40, dir: 1, born: 0, seen: 0, aim: { look: .4, tip: 0, until: 0, next: 0 } };
    }
    return { renderer: renderer, scene: scene, camera: camera, add: add, ratio: 1, w: 1, h: 1 };
  }

  function resize(view, box) {
    var ratio = Math.min(w.devicePixelRatio || 1, 2, Math.sqrt(PIXELS / (box.w * box.h))) * view.ratio;
    if (view.w === box.w && view.h === box.h && view.pr === ratio) return;
    view.w = box.w;
    view.h = box.h;
    view.pr = ratio;
    view.renderer.setPixelRatio(ratio);
    view.renderer.setSize(box.w, box.h, false);
    view.renderer.domElement.style.height = box.h + "px";
    view.camera.aspect = box.w / box.h;
    view.camera.position.set(0, 0, box.h / 2 / Math.tan(FOV * Math.PI / 360));
    view.camera.updateProjectionMatrix();
  }

  /* opts = {root: #lx, home: #lx-home, pickButton…}. Returns the hooks main.js calls. */
  function createTet(opts) {
    var root = opts.root, home = opts.home, cards = Array.prototype.slice.call(home.querySelectorAll(".lx-card"));
    var sound = LT.createSound();
    var canvas = el("canvas", "lx-tet-gl"), stars = el("div", "lx-tet-stars");
    var view = null, goats = [], map = null, raf = 0, covered = false, clock = 0, last = 0, touched = 0, showAt = SHOW_EVERY_S, dead = false;
    var point = null, slow = 0, counted = 0, parkTimer = 0, parts = null, broken = false, rebuilt = 0, lostAt = 0;

    LT.sound = sound;
    for (var i = 0; i < 9; i++) stars.appendChild(d.createElement("i"));
    home.insertBefore(stars, home.firstChild);
    home.appendChild(canvas);
    LT.fx.petals(home, 15);
    LT.fx.petals(home, 4, true);
    Array.prototype.forEach.call(root.querySelectorAll(".lx-tet-music"), function (b) { LT.bindSoundButton(sound, b); });

    function visible() { return !covered && !d.hidden && !home.classList.contains("is-away"); }

    function place() {
      if (!view) return;
      map = layout(home);
      resize(view, map);
      goats.forEach(function (g, i) {
        if (i < 2) {
          var spot = map.standers[i];
          g.s = spot.s;
          g.dir = spot.dir;
          g.spot = spot;
          g.at = { x: spot.flap.x + spot.dx, y: rim(spot.flap, spot.dx) };
        } else {
          g.s = map.leap.s;
          g.dir = map.leap.dir;
          g.at = { x: map.leap.x, y: map.leap.y };
        }
      });
    }

    /* The hooves follow the curve of the flap they stand on. */
    function ground(g) {
      return function (x) {
        if (!g.spot) return 0;
        var px = g.spot.dx + g.dir * x * .9 * g.s;
        return (g.at.y - rim(g.spot.flap, px)) / g.s;
      };
    }

    function aim(g, t) {
      var a = g.aim, x = g.at.x + g.dir * .7 * g.s, y = g.at.y - .4 * g.s;
      if (point && t - point.t < 2.6) {
        a.look = LT.act.clamp(.62 - g.dir * (point.x - x) / 520, -.15, 1.15);
        a.tip = LT.act.clamp(-(point.y - y) / 16, -20, 15);
        a.next = t + 1;
        return a;
      }
      if (t > a.next) {
        a.next = t + 1.8 + Math.random() * 3.4;
        a.look = [.12, .45, .80, 1.0][Math.floor(Math.random() * 4)];
        a.tip = [-6, 0, 0, 5][Math.floor(Math.random() * 4)];
      }
      return a;
    }

    function set(g, x, y, yaw, fade) {
      g.box.position.set(x - view.w / 2, view.h / 2 - y, 0);
      g.box.scale.setScalar(g.s);
      g.box.rotation.y = g.dir > 0 ? -yaw : Math.PI + yaw;
      g.goat.fade(fade);
    }

    function drawStander(g, t, dt) {
      var p = LT.act.smooth((t - g.born) / .62), age = t - g.born;
      var m = g.act.update(g.goat.rig, t, dt, aim(g, t));
      /* arrives with one long jump from outside the screen */
      var from = (1 - p) * g.dir * -g.s * 3.4, arc = age < .62 ? Math.sin(Math.PI * p) * g.s * 1.5 : 0;
      set(g, g.at.x + from, g.at.y - g.s * .985 - arc - m.up * g.s * 1.5, .40, age < 0 ? 0 : LT.act.clamp(age / .12, 0, 1));
      g.goat.set(m.state, -g.dir * m.look * LOOK);
      var lift = LT.act.clamp(1 - m.up * 1.2 - (1 - p), 0, 1);
      g.under.position.set(g.box.position.x, view.h / 2 - g.at.y - g.s * .04, -g.s * 1.2);
      g.under.scale.set(g.s * 2.3, g.s * .42, 1);
      g.under.material.opacity = .55 * lift;
    }

    function drawLeaper(g, t, dt) {
      var age = t - g.born, p = LT.act.smooth(age / 1.05);
      var m = g.act.update(t, dt, aim(g, t));
      var drift = Math.sin(t * .85) * g.s * .07, lap = g.lap ? (t - g.lap) / 1.15 : 1;
      var x = g.at.x - (1 - p) * g.dir * (view.w * .62), y = g.at.y + drift - Math.sin(Math.PI * p) * g.s * .8 * (age < 1.05 ? 1 : 0);
      if (lap < 1) y -= Math.sin(Math.PI * lap) * g.s * .95;
      set(g, x, y, .34, age < 0 ? 0 : 1);
      g.box.rotation.z = g.dir * (.05 + .04 * Math.sin(t * .85 + .6) + (lap < 1 ? .16 * Math.cos(Math.PI * lap) : 0));
      g.goat.set(m.state, -g.dir * m.look * LOOK);
      g.under.position.set(x - view.w / 2 + g.s * .1, view.h / 2 - y - g.s * .16, -g.s * 2.5);
      g.under.scale.set(g.s * 3.7, g.s * 3.1, 1);
      g.under.material.opacity = .40 * LT.act.clamp(p * 2 - 1, 0, 1);
    }

    function draw(t, dt) {
      drawStander(goats[0], t, dt);
      drawStander(goats[1], t, dt);
      drawLeaper(goats[2], t, dt);
      view.renderer.render(view.scene, view.camera);
    }

    /* Slow iPads get a coarser picture instead of a slower one. */
    function judge(ms) {
      if (ms > 120) return;
      counted += 1;
      if (ms > 24) slow += 1;
      if (counted < 24) return;
      if (slow > 8 && view.ratio > .62) {
        view.ratio *= .8;
        resize(view, map);
      }
      counted = slow = 0;
    }

    function frame(now) {
      raf = 0;
      if (!view || !visible()) { last = 0; return; }
      raf = w.requestAnimationFrame(frame);
      var ms = last ? now - last : 16.7;
      if (ms < (clock - touched > CALM_AFTER_S ? 31 : 12)) return;
      last = now;
      if (clock - touched <= CALM_AFTER_S) judge(ms);
      var dt = Math.min(.05, ms / 1000);
      clock += dt;
      if (clock > showAt) perform();
      draw(clock, dt);
    }

    function wake() {
      if (dead && w.performance.now() - lostAt > REBUILD_REST_MS) {
        dead = false;
        broken = true;
        rebuilt = 0;
      }
      if (broken && visible()) revive();
      if (view && !raf && visible()) raf = w.requestAnimationFrame(frame);
    }

    function park() {
      clearTimeout(parkTimer);
      parkTimer = setTimeout(function () {
        if (!view || visible()) return;
        view.renderer.setPixelRatio(1);
        view.renderer.setSize(4, 4, false);
        view.w = 0;
      }, PARK_MS);
    }

    function lost() {
      var now = w.performance.now();
      if (now - lostAt > REBUILD_REST_MS) rebuilt = 0;
      lostAt = now;
      if (view) view.renderer.dispose();
      view = null;
      goats = [];
      broken = rebuilt < REBUILDS;
      dead = !broken;
      canvas.classList.remove("is-on");
      setTimeout(wake, REBUILD_MS);
    }

    function revive() {
      var fresh = el("canvas", "lx-tet-gl");
      broken = false;
      rebuilt += 1;
      canvas.replaceWith(fresh);
      canvas = fresh;
      try { build(); } catch (err) { lost(); }
    }

    function burst(g, count) {
      LT.fx.coins(home, g.at.x, g.at.y - g.s * .6, { count: count, power: 1, wide: .8 });
    }

    /* Nobody touches the counter for a while: the goats play by themselves (no sound). */
    function perform() {
      showAt = clock + SHOW_EVERY_S * (.8 + Math.random() * .5);
      dash(goats[2]);
      [260, 480].forEach(function (ms, i) {
        setTimeout(function () { if (goats[i] && visible()) goats[i].act.jump(clock, .8); }, ms);
      });
    }

    function dash(g) {
      if (g.lap && clock - g.lap < 1.15) return false;
      g.lap = clock;
      g.act.dash(2);
      return true;
    }

    function hit(x, y) {
      return goats.find(function (g) {
        var dx = (x - g.at.x) / g.s, dy = (y - g.at.y) / g.s;
        return Math.abs(dx) < 1.35 && (g.spot ? dy > -2.5 && dy < .25 : Math.abs(dy) < 1.35);
      }) || null;
    }

    function poke(g) {
      var moved = g.spot ? g.act.jump(clock) : dash(g);
      if (!moved) return;
      burst(g, 12);
      sound.play(g.spot ? "day" : "phi", .8);
      sound.play("xu", .75);
    }

    function pageXY(e) {
      var r = home.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    /* A touch on a goat belongs to the goat, not to the envelope below it. */
    var mine = 0;
    home.addEventListener("pointerdown", function (e) {
      var p = pageXY(e);
      touched = clock;
      showAt = clock + SHOW_EVERY_S;
      point = { x: p.x, y: p.y, t: clock };
      wake();
      var g = view && !e.button ? hit(p.x, p.y) : null;
      mine = g ? w.performance.now() : 0;
      if (!g) return;
      e.stopPropagation();
      poke(g);
    }, true);
    home.addEventListener("click", function (e) {
      if (!mine || w.performance.now() - mine > 900 || (e.target.closest && e.target.closest(".lx-head"))) return;
      mine = 0;
      e.stopPropagation();
      e.preventDefault();
    }, true);
    home.addEventListener("pointermove", function (e) {
      var p = pageXY(e);
      point = { x: p.x, y: p.y, t: clock };
    }, { passive: true });

    function enter() {
      goats.forEach(function (g, i) {
        g.born = clock + [.30, .46, .05][i];
        g.lap = 0;
      });
      if (goats[2]) goats[2].act.dash(2);
    }

    function build() {
      view = createScene(w.THREE, parts, canvas);
      goats = [
        view.add("dung", null), view.add("dung", null), view.add("phong", LT.act.leaper({ seed: 1.3 }))
      ];
      goats[0].act = LT.act.stander({ seed: .13, floor: ground(goats[0]) });
      goats[1].act = LT.act.stander({ seed: .61, floor: ground(goats[1]) });
      goats[1].aim.look = .8;
      canvas.addEventListener("webglcontextlost", lost);
      place();
      enter();
      canvas.classList.add("is-on");
      wake();
    }

    function script(src) {
      return new Promise(function (done, fail) {
        if (w.THREE) { done(); return; }
        var s = d.createElement("script");
        s.src = src;
        s.onload = done;
        s.onerror = fail;
        d.head.appendChild(s);
      });
    }

    function start() {
      sound.prepare();
      if (LT.calm) return;
      Promise.all([LT.goat.load(), script(THREE_FILE)]).then(function (got) {
        parts = got[0];
        try { build(); } catch (err) { lost(); }   // no 3D picture to be had right now: tried again like a lost one
      }).catch(function () { setTimeout(start, RELOAD_MS); });   // the shop Wi-Fi dropped out
    }

    /* Something hides the home screen (a section, a film, the game): nothing here draws until it is back. */
    function cover(on) {
      covered = on;
      if (on) { park(); return; }
      place();
      wake();
    }

    function show() {
      sound.place("home");
      place();
      enter();
      touched = clock;
      showAt = clock + SHOW_EVERY_S;
      wake();
    }

    function pick(name) {
      var card = home.querySelector('.lx-card[data-section="' + name + '"]');
      sound.place("section");
      sound.play("mo", .9);
      park();
      if (!card) return;
      var f = flapOf(card, home.getBoundingClientRect());
      LT.fx.coins(root, f.x, f.mouth, { count: 20, power: 1.25, wide: 1.15 });
    }

    /* One more product in the cart of a section: coins fly out of the button that was touched. */
    function cart(at) {
      LT.fx.coins(root, at.x, at.y, { count: 14, power: .9, wide: .7 });
      sound.play("xu", .9);
    }

    w.addEventListener("resize", function () {
      setTimeout(function () {
        if (!visible()) return;
        place();
        wake();
      }, 60);
    });
    d.addEventListener("visibilitychange", wake);
    if (d.fonts && d.fonts.ready) d.fonts.ready.then(function () { place(); });
    setTimeout(start, WAIT_MS);

    return {
      cover: cover, show: show, pick: pick, cart: cart, sound: sound,
      state: function () {
        return {
          ready: !!view, dead: dead, rebuilt: rebuilt, parked: !!view && !view.w, running: !!raf, clock: clock, goats: goats.map(function (g) { return { x: g.at.x, y: g.at.y, s: g.s }; }),
          ratio: view ? view.pr : 0, size: view ? [view.w, view.h] : null, calls: view ? view.renderer.info.render.calls : 0,
          triangles: view ? view.renderer.info.render.triangles : 0, sound: sound.state()
        };
      }
    };
  }

  LS.createTet = createTet;
})(window, document);
