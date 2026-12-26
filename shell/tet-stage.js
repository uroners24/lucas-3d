/* Lucas 3D, giao diện Tết: góc Tết cạnh máy trong cảnh 3D của hai phần MacBook, iPad: cây mai vàng (tet-tree.js) và một con dê vàng.
   Nền trắng giữ nguyên để thấy rõ sản phẩm. Góc Tết chỉ hiện quanh góc nhìn Toàn cảnh, ở khoảng trống mà tet-spot.js tìm được nên không
   che máy; đổi máy, đổi phụ kiện thì tan đi rồi hiện ở chỗ trống mới; xoay sang hướng khác, xem gần, hướng dẫn, phim, danh mục cũng tan.
   Dê chỉ động khi có việc (lúc hiện ra, chạm vào nó, thêm vào giỏ, khách đang xoay máy): bộ vẽ hạ độ nét khi có chuyển động liên tục
   (counter-stage.js), nên dê tự nhúc nhích hoài thì sản phẩm sẽ lúc nét lúc mờ.
   pack_counter.py gọi LucasTet.createStage(S) lúc dựng sân khấu và S.tet.tick(dt) sau mỗi khung hình. */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var QUIET_MS = 450;
  var GROW_S = .95;
  var BUSY = ["is-guide", "is-catalog", "is-kit", "is-box", "is-movie", "is-game", "is-video", "is-free", "is-cmp"];
  var GOAT = { x: -.62, z: .34, size: .54 };
  var TREE = { x: .58, z: -.12 };
  var TAP = { ms: 450, px: 12 };
  /* A change of framing above this (scene units, about 10 px on an iPad) needs a new place. */
  var REFRAME = .14;

  function shadowMap(THREE) {
    var c = d.createElement("canvas"), g = c.getContext("2d"), n = 128, fill;
    c.width = c.height = n;
    fill = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    [[0, .85], [.35, .5], [.7, .13], [1, 0]].forEach(function (s) { fill.addColorStop(s[0], "rgba(255,255,255," + s[1] + ")"); });
    g.fillStyle = fill;
    g.fillRect(0, 0, n, n);
    return new THREE.CanvasTexture(c);
  }

  function shade(THREE, map, sx, sz) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: map, color: 0x1a0f08, transparent: true, opacity: 0, depthWrite: false, toneMapped: false
    }));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(sx, sz, 1);
    m.position.y = .004;
    m.renderOrder = -1;
    return m;
  }

  /* Where the corner looks best if there is room: behind the machine, on the right of the overview. cx, cz = middle of the machine. */
  function wish(S) {
    if (S.mac) {
      var s = S.mac.D / 2.15;
      return { x: S.mac.W * .5 + 1.20 * s, z: -S.mac.D * .5 - .88 * s, cx: 0, cz: 0 };
    }
    var a = S.contact.area, wide = (a.w - .7) / 1.3, deep = (a.d - .7) / 1.3;
    return { x: a.x + wide / 2 + 1.12, z: a.z - deep / 2 + .16, cx: a.x, cz: a.z };
  }

  function onStage(S) { return S.mac ? S.mac.root.visible : !!(S.device && S.device.root.visible); }

  function createStage(S) {
    var root = S.host.closest(".ldm"), canvas = S.renderer.domElement, fade = { value: 0 };
    var box = null, goat = null, act = null, tree = null, shadows = null, spot = null, goal = null, fitted = null, took = 0;
    var clock = 0, vis = 0, born = 0, building = false, seenAt = 0, aim = { look: .5, tip: 0 };

    function allowed() {
      if (S.cine || S.view !== "overview" || (S.dimGain !== undefined && S.dimGain < .97)) return 0;
      if (BUSY.some(function (name) { return root.classList.contains(name); })) return 0;
      if (!spot) return 0;
      var A = LT.act, near = Math.cos(S.yaw - spot.from);
      return A.smooth((near - .86) / .07) * A.smooth((.76 - S.pitch) / .1) * A.smooth((S.pitch - .10) / .08);
    }

    function put(at) {
      spot = at;
      if (!at) return;
      var full = at.kind === "full";
      box.position.set(at.x, 0, at.z);
      box.scale.setScalar(at.size);
      box.rotation.y = at.yaw;
      tree.group.visible = shadows[0].visible = full;
      tree.group.position.x = shadows[0].position.x = TREE.x * at.side;
      goat.mesh.position.z = shadows[1].position.z = full ? GOAT.z : 0;
      /* the goat always looks at the machine */
      goat.mesh.rotation.y = at.side > 0 ? Math.PI + .30 : -.30;
      born = clock;
    }

    function pose(dt) {
      var A = LT.act, age = clock - born, p = A.smooth(age / GROW_S), swell = p + .10 * Math.sin(Math.PI * p) * (1 - p), full = spot.kind === "full";
      tree.group.scale.set(.55 + .45 * swell, .35 + .65 * swell, .55 + .45 * swell);
      /* the goat leaps in, from behind the tree when there is one */
      var late = full ? .35 : .05, q = A.smooth((age - late) / .62), m = act.update(goat.rig, clock, dt, aim);
      var arc = q < 1 ? Math.sin(Math.PI * q) * .55 : 0, home = full ? GOAT.x * spot.side : 0;
      goat.mesh.position.x = home + (1 - q) * 1.5 * spot.side;
      goat.mesh.position.y = GOAT.size * .985 + arc + m.up * GOAT.size * 1.35;
      goat.set(m.state, m.look * .62 * spot.side);
      goat.fade(age < late ? 0 : fade.value);
      var low = A.clamp(1 - m.up * 1.1 - arc * 1.6, 0, 1) * fade.value * (age < late ? 0 : 1);
      shadows[0].material.opacity = .30 * fade.value * p;
      shadows[1].material.opacity = .42 * low;
      shadows[1].position.x = goat.mesh.position.x;
    }

    /* Where the page is sending the camera (distance, middle, shift of the picture in hundreds of px). */
    function frame() { return [S.gDist, S.gTarget.x, S.gTarget.y, S.gTarget.z, (S.gOx || 0) / 100, (S.gOy || 0) / 100]; }

    /* Something else stands on the table, or the page frames it another way, than when the place was chosen. */
    function replaced() {
      var c = S.contact, a = c ? c.area : null, f = fitted;
      if (!f || !a || c.mac !== f.mac) return true;
      if (Math.abs(a.w - f.w) + Math.abs(a.d - f.d) + Math.abs(a.x - f.x) + Math.abs(a.z - f.z) > .25) return true;
      if (S.orbitChanged || Math.abs((S.zoom || 1) - 1) > .02) return false;
      return frame().reduce(function (sum, v, i) { return sum + Math.abs(v - f.frame[i]); }, 0) > REFRAME;
    }

    function tick(dt) {
      seenAt = w.performance.now();
      if (!box) return;
      clock += dt;
      var want = spot && spot === goal && onStage(S) && !replaced() ? allowed() : 0;
      if (spot !== goal && vis < .03) put(goal);
      var next = Math.abs(want - vis) > .004 ? LT.act.follow(vis, want, 9, dt) : want, changing = next !== vis || spot !== goal;
      vis = next;
      fade.value = vis;
      box.visible = !!spot && vis > .01;
      if (box.visible) pose(dt);
      if (changing || (box.visible && (clock - born < 1.4 || act.jumping(clock)))) S.wake = Math.max(S.wake, .06);
    }

    function look() {
      var c = S.contact, p = S.camera.position, a = c.area;
      return {
        mac: c.mac, x: a.x, z: a.z, w: a.w, d: a.d, frame: frame(),
        key: [S.sizeW, S.sizeH, c.key.toFixed(3), p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2), Math.round(S.ox || 0), Math.round(S.oy || 0)].join("|")
      };
    }

    /* At rest in the overview, as framed by the page itself: is the place still free, is there a better one? */
    function settle() {
      if (S.view !== "overview" || S.orbitChanged || S.cine || !S.contact || !S.contact.mac || !onStage(S) || Math.abs((S.zoom || 1) - 1) > .02) return;
      if (BUSY.some(function (name) { return root.classList.contains(name); })) return;
      var now = look();
      if (fitted && fitted.key === now.key && fitted.mac === now.mac) return;
      var began = w.performance.now(), found = LT.spot.find(S, wish(S), goal);
      took = w.performance.now() - began;
      fitted = now;
      if (found) found.from = S.yaw;
      var same = found && goal && found.kind === goal.kind && found.side === goal.side &&
        Math.abs(found.x - goal.x) + Math.abs(found.z - goal.z) < .05 && Math.abs(found.size - goal.size) < .02;
      if (!same) goal = found;
      S.wake = Math.max(S.wake, .1);
    }

    /* One jump for joy. Called by the shell (something went into the cart) and by a tap on the goat. */
    function cheer() {
      if (!box || !spot || vis < .5 || !act.jump(clock)) return false;
      aim = { look: .95, tip: 4 };
      S.wake = Math.max(S.wake, LT.act.hopTime + .1);
      return true;
    }

    function build(data) {
      var THREE = w.THREE, room = LT.goat.room(THREE, S.renderer), soft = shadowMap(THREE);
      box = new THREE.Group();
      box.name = "tet";
      tree = LT.createTree(THREE, room, fade);
      goat = LT.goat.create(THREE, data, "dung", room);
      act = LT.act.stander({ seed: .37 });
      goat.mesh.scale.setScalar(GOAT.size);
      goat.mesh.material.envMapIntensity = 1.25;
      shadows = [shade(THREE, soft, 1.9, 1.35), shade(THREE, soft, 1.35, .55)];
      shadows[0].position.set(0, .003, TREE.z);
      tree.group.position.set(0, 0, TREE.z);
      box.add(tree.group, goat.mesh, shadows[0], shadows[1]);
      box.visible = false;
      S.scene.add(box);
      canvas.addEventListener("webglcontextrestored", function () {
        var again = LT.goat.room(THREE, S.renderer);
        box.traverse(function (o) { if (o.material && o.material.envMap) o.material.envMap = again; });
      });
      S.wake = Math.max(S.wake, .3);
    }

    /* Works only while the machine is on screen and nothing moves, so nobody sees the short pause of building or of looking for room. */
    setInterval(function () {
      if (d.hidden || !(S.mac || S.device) || !S.running || S.paused || S.dragging || S.pinching) return;
      if (!seenAt || w.performance.now() - seenAt < QUIET_MS) return;
      if (box) { settle(); return; }
      if (building) return;
      building = true;
      LT.goat.load().then(build).catch(function () { box = null; });
    }, 200);

    var down = null;
    canvas.addEventListener("pointerdown", function (e) { down = { x: e.clientX, y: e.clientY, at: w.performance.now() }; }, { passive: true });
    canvas.addEventListener("pointerup", function (e) {
      var from = down;
      down = null;
      if (!from || !goat || vis < .6 || w.performance.now() - from.at > TAP.ms) return;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP.px || !hit(e)) return;
      if (cheer() && LT.host() && LT.host().burst) LT.host().burst(e.clientX, e.clientY);
    }, { passive: true });

    function hit(e) {
      var r = canvas.getBoundingClientRect(), V = w.THREE.Vector3;
      function px(y) {
        var p = new V(0, y, 0).applyMatrix4(goat.mesh.matrixWorld).project(S.camera);
        return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];
      }
      var middle = px(.25), foot = px(-1), size = Math.hypot(foot[0] - middle[0], foot[1] - middle[1]);
      return Math.hypot(e.clientX - middle[0], e.clientY - middle[1]) < size * 1.15;
    }

    LT.cheer = cheer;
    return {
      tick: tick,
      cheer: cheer,
      state: function () {
        return {
          built: !!box, vis: vis, clock: clock, jumping: !!act && act.jumping(clock), looked: !!fitted, ms: Math.round(took * 10) / 10, waiting: spot !== goal,
          at: spot && { kind: spot.kind, side: spot.side, wide: spot.wide, x: spot.x, z: spot.z, size: spot.size, score: spot.hit.score }
        };
      }
    };
  }

  LT.createStage = createStage;
})(window, document);
