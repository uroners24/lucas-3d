/* Lucas 3D, giao diện Tết: tìm khoảng trống trên sân khấu cho góc Tết (cây mai và dê, chật quá thì chỉ dê, không có chỗ thì thôi).
   Chụp một bóng nhỏ của máy và phụ kiện ở đúng góc nhìn đang hiện, tô thêm các nút đang nổi trên cảnh, rồi dò chỗ trống lớn nhất
   gần máy. Nhờ vậy dê không che sản phẩm và không bị bảng bên phải cắt mất, dù bàn phím, chân đế hay kính cường lực đứng kiểu gì.
   LucasTet.spot.find(S, wish) → {kind, side, x, z, size, yaw, …} hoặc null. Phần dò (search) không cần WebGL: tools/test_tet.js. */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  /* Layer of the machine and its accessories on both pages (08-post.js, CASTER_LAYER): no floor, no shadow, no decoration. */
  var CASTERS = 2;
  var PAD = 1;
  var STEPS = 9;
  /* What must stay free, seen from the front in units of the decoration: [left, right, up, down] from its foot point
     (measured: tools/qc_tet.py measure).
     max, min = its width as a part of the stage's width. */
  var KINDS = [
    { kind: "full", parts: [[-1.24, -.10, 1.30, .16], [-.42, 1.60, 2.00, .24]], max: .31, min: .165, weight: 1 },
    { kind: "goat", parts: [[-.64, .52, 1.30, .14]], max: .15, min: .075, weight: .66 }
  ];

  function span(kind) {
    var all = kind.parts.map(function (p) { return p[1]; }).concat(kind.parts.map(function (p) { return -p[0]; }));
    return Math.max.apply(null, all.slice(0, kind.parts.length)) + Math.max.apply(null, all.slice(kind.parts.length));
  }

  /* Cells of the stage: taken = 1. Rectangles in cells, right and bottom edge not included. */
  function createMap(cols, rows) {
    var taken = new Uint8Array(cols * rows), sum = null;
    function clip(v, top) { return Math.max(0, Math.min(top, v)); }
    return {
      cols: cols, rows: rows, taken: taken,
      fill: function (x0, y0, x1, y1) {
        sum = null;
        for (var y = clip(Math.floor(y0), rows); y < clip(Math.ceil(y1), rows); y++) {
          for (var x = clip(Math.floor(x0), cols); x < clip(Math.ceil(x1), cols); x++) taken[y * cols + x] = 1;
        }
      },
      /* Is the whole rectangle on the stage and empty? (summed-area table, so every question costs four reads) */
      free: function (x0, y0, x1, y1) {
        if (x0 < 0 || y0 < 0 || x1 > cols || y1 > rows) return false;
        if (!sum) {
          sum = new Uint32Array((cols + 1) * (rows + 1));
          for (var y = 0; y < rows; y++) {
            for (var x = 0, line = 0; x < cols; x++) {
              line += taken[y * cols + x];
              sum[(y + 1) * (cols + 1) + x + 1] = sum[y * (cols + 1) + x + 1] + line;
            }
          }
        }
        var n = cols + 1;
        return sum[y1 * n + x1] - sum[y0 * n + x1] - sum[y1 * n + x0] + sum[y0 * n + x0] === 0;
      }
    };
  }

  /* unit = cells per unit of the decoration. side 1 = right of the machine, -1 = left of it, mirrored. */
  function fits(map, kind, side, x, y, unit) {
    return kind.parts.every(function (p) {
      var a = side > 0 ? p[0] : -p[1], b = side > 0 ? p[1] : -p[0];
      return map.free(Math.floor(x + a * unit) - PAD, Math.floor(y - p[2] * unit) - PAD, Math.ceil(x + b * unit) + PAD, Math.ceil(y + p[3] * unit) + PAD);
    });
  }

  /* wish = {x, y, top}: the nicest foot point and the highest line a foot may stand on (further up is too far away), in cells.
     The largest decoration nearest to the wish wins; a spot on the right is worth a little more. */
  function search(map, wish) {
    var best = null;
    KINDS.forEach(function (kind) {
      for (var s = 0; s <= STEPS; s++) {
        var wide = kind.max + (kind.min - kind.max) * s / STEPS, unit = wide * map.cols / span(kind);
        var most = kind.weight * wide / kind.max + .06;
        if (best && best.score >= most) return;
        for (var y = Math.max(0, Math.ceil(wish.top)); y < map.rows; y++) {
          for (var x = 0; x < map.cols; x++) {
            var far = Math.hypot(x - wish.x, (y - wish.y) * 1.3) / map.cols;
            for (var side = 1; side >= -1; side -= 2) {
              var score = most - (side > 0 ? 0 : .06) - .42 * far;
              if (side > 0 ? x < wish.middle : x > wish.middle) continue;
              if (best && score <= best.score) continue;
              if (fits(map, kind, side, x, y, unit)) best = { kind: kind.kind, side: side, x: x, y: y, unit: unit, score: score };
            }
          }
        }
      }
    });
    return best;
  }

  function still(map, spot) {
    var kind = KINDS.find(function (k) { return k.kind === spot.kind; });
    return fits(map, kind, spot.side, spot.x, spot.y, spot.unit * .97);
  }

  /* Faded parts and touch areas are "visible" for three.js but nobody sees them. */
  function clear(m) { return m.visible === false || (m.transparent && m.opacity < .02); }
  function unseen(o) { return Array.isArray(o.material) ? o.material.every(clear) : clear(o.material); }

  var kept = { target: null, material: null, camera: null };

  /* The machine and its accessories as white on black, two pixels per cell, read back once while nothing moves. */
  function silhouette(S, cols, rows) {
    var THREE = w.THREE, r = S.renderer, W = cols * 2, H = rows * 2, hidden = [];
    if (!kept.material) kept.material = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false, fog: false });
    if (!kept.target || kept.target.width !== W || kept.target.height !== H) {
      if (kept.target) kept.target.dispose();
      kept.target = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    }
    var cam = S.camera.clone(), before = r.getRenderTarget(), alpha = r.getClearAlpha(), tint = r.getClearColor(new THREE.Color());
    var bytes = new Uint8Array(W * H * 4);
    cam.layers.set(CASTERS);
    S.scene.traverseVisible(function (o) {
      if (o.isMesh && o.layers.isEnabled(CASTERS) && unseen(o)) hidden.push(o);
    });
    hidden.forEach(function (o) { o.layers.disable(CASTERS); });
    S.scene.overrideMaterial = kept.material;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(kept.target);
    r.clear();
    r.render(S.scene, cam);
    r.readRenderTargetPixels(kept.target, 0, 0, W, H, bytes);
    r.setRenderTarget(before);
    r.setClearColor(tint, alpha);
    S.scene.overrideMaterial = null;
    hidden.forEach(function (o) { o.layers.enable(CASTERS); });
    return { bytes: bytes, width: W, height: H };
  }

  function stamp(map, shot) {
    var seen = 0;
    for (var y = 0; y < shot.height; y++) {
      for (var x = 0; x < shot.width; x++) {
        if (!shot.bytes[(y * shot.width + x) * 4 + 3]) continue;
        map.taken[(map.rows - 1 - (y >> 1)) * map.cols + (x >> 1)] = 1;
        seen++;
      }
    }
    return seen;
  }

  /* Everything that floats over the canvas: buttons, titles, notes. Wrappers as wide as the stage are opened, not counted. */
  function overlays(canvas) {
    var stage = canvas.closest(".ldm-stage"), room = canvas.getBoundingClientRect(), out = [];
    function look(node, depth) {
      if (node === canvas || node.contains(canvas) || node.classList.contains("tet-petals")) {
        if (node !== canvas && !node.classList.contains("tet-petals") && depth < 4) Array.from(node.children).forEach(function (n) { look(n, depth + 1); });
        return;
      }
      var r = node.getBoundingClientRect(), css = w.getComputedStyle(node);
      if (!r.width || !r.height || css.visibility === "hidden" || css.display === "none" || +css.opacity < .05) return;
      if (depth < 4 && node.children.length && r.width * r.height > room.width * room.height * .10) {
        Array.from(node.children).forEach(function (n) { look(n, depth + 1); });
        return;
      }
      out.push({ l: r.left - room.left, t: r.top - room.top, r: r.right - room.left, b: r.bottom - room.top });
    }
    if (stage) look(stage, 0);
    return out;
  }

  /* From a point of the picture (px) to the floor y = 0: {x, z, near} with near = px per unit of the world there; null above the floor. */
  function floorAt(S, px, py, W, H) {
    var cam = S.camera, eye = cam.position, dir = new w.THREE.Vector3(px / W * 2 - 1, 1 - py / H * 2, .5).unproject(cam).sub(eye);
    if (dir.y >= -.0001) return null;
    var p = dir.multiplyScalar(-eye.y / dir.y), ahead = cam.getWorldDirection(new w.THREE.Vector3()).dot(p);
    return { x: eye.x + p.x, z: eye.z + p.z, depth: ahead, near: H / 2 / Math.tan(cam.fov * Math.PI / 360) / ahead };
  }

  function wishIn(S, point, cols, rows, cell) {
    var W = S.sizeW, H = S.sizeH, V = w.THREE.Vector3;
    function cellOf(v) {
      var p = v.clone().project(S.camera);
      return { x: (p.x + 1) / 2 * W / cell, y: (1 - p.y) / 2 * H / cell };
    }
    var wish = cellOf(new V(point.x, 0, point.z)), base = cellOf(new V(point.cx, 0, point.cz)), limit = S.camera.position.distanceTo(S.target) * 1.75, top = rows;
    while (top > 0) {
      var at = floorAt(S, wish.x * cell, (top - 1) * cell, W, H);
      if (!at || at.depth > limit) break;
      top--;
    }
    return { x: wish.x, y: wish.y, middle: Math.max(cols * .2, Math.min(cols * .8, base.x)), top: top };
  }

  /* point = {x, z, cx, cz}: where the decoration would look best and the middle of the machine, on the floor.
     last = the spot in use: kept while it is still free and nothing clearly better has opened up. */
  function find(S, point, last) {
    var W = S.sizeW, H = S.sizeH, cell = Math.max(4, Math.min(9, W / 100)), cols = Math.floor(W / cell), rows = Math.floor(H / cell);
    if (cols < 30 || rows < 24) return null;
    var map = createMap(cols, rows);
    if (!stamp(map, silhouette(S, cols, rows))) return null;
    overlays(S.renderer.domElement).forEach(function (r) { map.fill(r.l / cell, r.t / cell, r.r / cell, r.b / cell); });
    var hit = search(map, wishIn(S, point, cols, rows, cell));
    if (!hit) return null;
    if (last && last.hit && last.W === W && last.H === H && last.hit.kind === hit.kind && hit.score < last.hit.score + .10 && still(map, last.hit)) hit = last.hit;
    var at = floorAt(S, hit.x * cell, hit.y * cell, W, H);
    if (!at) return null;
    return {
      kind: hit.kind, side: hit.side, x: at.x, z: at.z, size: hit.unit * cell / at.near,
      yaw: Math.atan2(S.camera.position.x - at.x, S.camera.position.z - at.z),
      wide: Math.round(hit.unit * cell * 10) / 10, hit: hit, W: W, H: H
    };
  }

  LT.spot = { find: find, search: search, createMap: createMap, still: still, kinds: KINDS };
})(window, document);
