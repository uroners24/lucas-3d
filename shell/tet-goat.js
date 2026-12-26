/* Lucas 3D, giao diện Tết: con dê vàng Đinh Mùi có khớp. Hình nặn ở 4-studio/posters/2027-02-06_tet_li_xi/app_3d/dung/de_web.py,
   gói thành tet/de.bin (tools/pack_tet.py). Hai dáng: "dung" (đứng) và "phong" (phóng).
   Mỗi xương chỉ quay và dời trong mặt phẳng của con dê, nên hoà các xương bằng số phức đôi (góc nửa): khớp vai, hông gập mạnh mà
   không bị bóp lép. Đầu quay thêm quanh trục đứng để nhìn theo ngón tay.
   Dùng với three.js r149 của app (vỏ app và hai phần MacBook, iPad dùng chung file này). */
(function (w) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var RAD = Math.PI / 180;
  var MAGIC = 0x44455631;
  var EYE = { seg: 14, ring: 9 };
  var BEARD = [.285, -.142];
  var EAR = [-.055, .020];
  /* how much of the head turn each part takes */
  var TURN = { co1: .10, co2: .48, dau: 1, rau: 1, tai0: 1, tai1: 1 };
  var LEGS = [["tt", "fore", 0], ["tp", "fore", 1], ["st", "hind", 0], ["sp", "hind", 1]];
  var loading = null;

  function parse(buf) {
    var head = new DataView(buf);
    if (head.getUint32(0, false) !== MAGIC) throw new Error("de.bin");
    var size = head.getUint32(4, true);
    return { info: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, size))), buf: buf, base: 8 + size };
  }

  function load() {
    if (!loading) {
      loading = w.fetch(LT.file("de.bin")).then(function (res) {
        if (!res.ok) throw new Error("de.bin " + res.status);
        return res.arrayBuffer();
      }).then(parse).catch(function (err) {
        loading = null;
        throw err;
      });
    }
    return loading;
  }

  /* One eye as extra points of the same mesh: [positions, normals, triangles]. */
  function ball(e) {
    var pos = [], idx = [];
    for (var j = 0; j <= EYE.ring; j++) {
      for (var i = 0; i <= EYE.seg; i++) {
        var a = j / EYE.ring * Math.PI, b = i / EYE.seg * Math.PI * 2;
        pos.push([Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]);
        if (i < EYE.seg && j < EYE.ring) {
          var p = j * (EYE.seg + 1) + i, q = p + EYE.seg + 1;
          idx.push(p, p + 1, q, p + 1, q + 1, q);
        }
      }
    }
    return { at: e, pos: pos, idx: idx };
  }

  /* GPU buffers of one pose: position, normal, bones, weights and "ax" (shade, share of the head turn, ruby). */
  function geometry(THREE, data, pose) {
    var q = data.info.poses[pose], at = data.base, n = q.v, eyes = q.eyes.map(ball), names = data.info.bones;
    var share = names.map(function (name) { return TURN[name] || 0; }), headBone = names.indexOf("dau");
    var total = n + eyes.reduce(function (sum, e) { return sum + e.pos.length; }, 0);
    var P = new Int16Array(total * 4), N = new Int8Array(total * 4), B = new Uint8Array(total * 4);
    var W = new Uint8Array(total * 4), X = new Uint8Array(total * 4);
    P.set(new Int16Array(data.buf, at + q.p, n * 4));
    N.set(new Int8Array(data.buf, at + q.n, n * 4));
    B.set(new Uint8Array(data.buf, at + q.b, n * 4));
    W.set(new Uint8Array(data.buf, at + q.w, n * 4));
    for (var i = 0; i < n; i++) {
      var k = i * 4, turn = 0;
      for (var j = 0; j < 4; j++) turn += share[B[k + j]] * W[k + j];
      X[k] = Math.max(0, P[k + 3]) / 32767 * 255;
      X[k + 1] = Math.min(255, turn);
    }
    var index = new Uint16Array(q.f * 3 + eyes.reduce(function (sum, e) { return sum + e.idx.length; }, 0));
    index.set(new Uint16Array(data.buf, at + q.i, q.f * 3));
    var vertex = n, tri = q.f * 3, unit = 32767 / data.info.size;
    eyes.forEach(function (e) {
      e.pos.forEach(function (d, m) {
        var o = (vertex + m) * 4;
        for (var c = 0; c < 3; c++) {
          P[o + c] = (e.at[c] + d[c] * e.at[3]) * unit;
          N[o + c] = d[c] * 127;
        }
        B[o] = headBone;
        W[o] = 255;
        X[o] = 255;
        X[o + 1] = 255;
        X[o + 2] = 255;
      });
      e.idx.forEach(function (v, m) { index[tri + m] = vertex + v; });
      vertex += e.pos.length;
      tri += e.idx.length;
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 4, true));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 4, true));
    g.setAttribute("bi", new THREE.BufferAttribute(B, 4, false));
    g.setAttribute("bw", new THREE.BufferAttribute(W, 4, true));
    g.setAttribute("ax", new THREE.BufferAttribute(X, 4, true));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    return g;
  }

  /* The room the gold reflects: narrow warm soft boxes in a dark amber room, so the gold keeps deep shades next to its
     highlights (a bright room turns it champagne). */
  var ROOM = "varying vec3 d;\n" +
    "float box(vec3 v, vec3 c, float r, float s) { return smoothstep(r + s, r, acos(clamp(dot(v, normalize(c)), -1., 1.))); }\n" +
    "void main() { vec3 v = normalize(d); float up = v.y * .5 + .5;\n" +
    "  vec3 c = mix(vec3(.10,.022,.010), vec3(.13,.05,.018), smoothstep(.22, .66, up));\n" +
    "  c = mix(c, vec3(.62,.38,.17), smoothstep(.62, .97, up));\n" +
    "  c += vec3(8.4,6.4,4.0) * box(v, vec3(-.62,.60,.52), .20, .11);\n" +
    "  c += vec3(4.2,2.8,1.5) * box(v, vec3(.92,.22,.34), .12, .10);\n" +
    "  c += vec3(2.2,1.4,.7) * box(v, vec3(.10,.46,-.95), .32, .22);\n" +
    "  c += vec3(.42,.25,.11) * box(v, vec3(.05,.10,1.), .18, .44);\n" +
    "  c += vec3(.74,.16,.05) * box(v, vec3(.35,-.75,.45), .30, .40);\n" +
    "  gl_FragColor = vec4(c, 1.); }";

  function goldRoom(THREE, renderer) {
    var scene = new THREE.Scene();
    var sky = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fragmentShader: ROOM,
      vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }"
    }));
    scene.add(sky);
    var maker = new THREE.PMREMGenerator(renderer);
    var map = maker.fromScene(scene, 0, .1, 100).texture;
    maker.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    return map;
  }

  var VERTEX_HEAD = "attribute vec4 bi; attribute vec4 bw; attribute vec4 ax;\n" +
    "uniform vec4 bone[BONES]; uniform vec2 turn; varying vec2 vAx;\n" +
    "void main() {";
  var VERTEX_NORMAL = "vec4 bq = bone[int(bi.x + .5)] * bw.x + bone[int(bi.y + .5)] * bw.y + bone[int(bi.z + .5)] * bw.z + bone[int(bi.w + .5)] * bw.w;\n" +
    "bq /= length(bq.xy);\n" +
    "vec2 br = vec2(bq.x * bq.x - bq.y * bq.y, 2. * bq.x * bq.y);\n" +
    "vec2 bt = 2. * vec2(bq.x * bq.z - bq.y * bq.w, bq.x * bq.w + bq.y * bq.z);\n" +
    "float hc = cos(turn.x * ax.y), hs = sin(turn.x * ax.y);\n" +
    "vec3 objectNormal = vec3(br.x * normal.x - br.y * normal.y, br.y * normal.x + br.x * normal.y, normal.z);\n" +
    "objectNormal = vec3(objectNormal.x * hc + objectNormal.z * hs, objectNormal.y, objectNormal.z * hc - objectNormal.x * hs);\n" +
    "vAx = ax.xz;";
  var VERTEX_POINT = "vec3 transformed = position * GOAT_SIZE;\n" +
    "transformed.xy = vec2(br.x * transformed.x - br.y * transformed.y, br.y * transformed.x + br.x * transformed.y) + bt;\n" +
    "float hx = transformed.x - turn.y;\n" +
    "transformed.x = turn.y + hx * hc + transformed.z * hs;\n" +
    "transformed.z = transformed.z * hc - hx * hs;";
  var DITHER = "if (fade < .999) { float dg = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (dg > fade) discard; }";
  /* Folds of gold get darker and redder, never grey. */
  var SHADE = "float ao = smoothstep(.06, .92, vAx.x);\n" +
    "vec3 deep = pow(vec3(ao), vec3(.95, 1.55, 2.3));\n" +
    "reflectedLight.indirectDiffuse *= ao;\n" +
    "reflectedLight.indirectSpecular *= deep;\n" +
    "reflectedLight.directSpecular *= mix(deep, vec3(1.), .35);";

  /* Any opaque material that can melt away without sorting problems. */
  function fading(material, fade) {
    material.onBeforeCompile = function (shader) {
      shader.uniforms.fade = fade;
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", "uniform float fade;\nvoid main() {")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + DITHER);
    };
    material.customProgramCacheKey = function () { return "tet-fade"; };
    return material;
  }

  function goldMaterial(THREE, info, room, uniforms) {
    var gold = new THREE.MeshStandardMaterial({ metalness: 1, roughness: .235, envMap: room, envMapIntensity: 1 });
    gold.color.setRGB(1, .56, .125);
    gold.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", VERTEX_HEAD.replace("BONES", String(info.bones.length)))
        .replace("#include <beginnormal_vertex>", VERTEX_NORMAL)
        .replace("#include <begin_vertex>", VERTEX_POINT.replace("GOAT_SIZE", info.size.toFixed(4)));
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform float fade; varying vec2 vAx;\nvoid main() {")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + DITHER)
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26, .006, .018), vAx.y);")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .10, vAx.y);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .12, vAx.y);")
        .replace("#include <aomap_fragment>", SHADE);
    };
    gold.customProgramCacheKey = function () { return "tet-goat"; };
    return gold;
  }

  /* ---------- Bones ---------- */
  function angle(a, b) { return Math.atan2(b[1] - a[1], b[0] - a[0]); }
  function gap(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }
  function wrap(a) { return a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI; }

  /* Moves the chain P (4 points) so that it starts at from and ends at to, keeping every length. A few passes back
     and forth from the resting shape: small moves bend all joints a little, like a real leg. */
  function reach(P, L, from, to) {
    var p = P.map(function (q, i) {
      var k = 1 - i / 3;
      return [q[0] + (from[0] - P[0][0]) * k, q[1] + (from[1] - P[0][1]) * k];
    });
    function pull(i, j, length) {
      var d = gap(p[i], p[j]) || 1e-6, k = length / d;
      p[j] = [p[i][0] + (p[j][0] - p[i][0]) * k, p[i][1] + (p[j][1] - p[i][1]) * k];
    }
    for (var n = 0; n < 7; n++) {
      p[3] = [to[0], to[1]];
      pull(3, 2, L[2]);
      pull(2, 1, L[1]);
      p[0] = [from[0], from[1]];
      pull(0, 1, L[0]);
      pull(1, 2, L[1]);
      pull(2, 3, L[2]);
    }
    return p;
  }

  /* The skeleton of one goat. pose(s) fills the uniform; s is in degrees and goat units:
     {x, y, lean, spine, neck, head, tail, beard, ear0, ear1, legs: [front near, front far, hind near, hind far]};
     a leg is {plant: true, x, y, roll} (hoof held at its resting place, moved by x, y) or {turn: [4 angles]}. */
  function createRig(info, pose) {
    var q = info.poses[pose], id = {}, n = info.bones.length;
    info.bones.forEach(function (name, i) { id[name] = i; });
    var out = Array.from({ length: n }, function () { return [1, 0, 0, 0]; });
    var data = new Float32Array(n * 4);
    var at = q.head[0], tilt = q.head[1] * RAD;
    function onHead(p) { return [at[0] + p[0] * Math.cos(tilt) - p[1] * Math.sin(tilt), at[1] + p[0] * Math.sin(tilt) + p[1] * Math.cos(tilt)]; }
    var beard = onHead(BEARD), ear = onHead(EAR), top = q.neck[3], turnAt = [0, 0];
    var legs = LEGS.map(function (l) {
      var J = q[l[1]][l[2]];
      return {
        bones: [0, 1, 2, 3].map(function (k) { return id[l[0] + k]; }), root: l[1] === "fore" ? id.nguc : id.hong, J: J,
        L: [0, 1, 2, 3].map(function (k) { return gap(J[k], J[k + 1]); }), A: [0, 1, 2, 3].map(function (k) { return angle(J[k], J[k + 1]); })
      };
    });

    /* bone i turns by a (radians) about its resting point p, which goes to q */
    function put(i, a, p, to) {
      var c = Math.cos(a), s = Math.sin(a), x = to[0] - (c * p[0] - s * p[1]), y = to[1] - (s * p[0] + c * p[1]);
      var hc = Math.cos(a / 2), hs = Math.sin(a / 2);
      out[i] = [c, s, x, y];
      data[i * 4] = hc;
      data[i * 4 + 1] = hs;
      data[i * 4 + 2] = (x * hc + y * hs) / 2;
      data[i * 4 + 3] = (y * hc - x * hs) / 2;
    }
    function go(i, p) {
      var t = out[i];
      return [t[0] * p[0] - t[1] * p[1] + t[2], t[1] * p[0] + t[0] * p[1] + t[3]];
    }

    function freeLeg(leg, body, turn) {
      var point = go(leg.root, leg.J[0]);
      leg.bones.forEach(function (bone, k) {
        var a = body + turn[k] * RAD;
        put(bone, a, leg.J[k], point);
        point = go(bone, leg.J[k + 1]);
      });
    }

    function plantedLeg(leg, x, y, roll) {
      var J = leg.J, p = reach(J.slice(0, 4), leg.L, go(leg.root, J[0]), [J[3][0] + x, J[3][1] + y]);
      for (var k = 0; k < 3; k++) put(leg.bones[k], wrap(angle(p[k], p[k + 1]) - leg.A[k]), J[k], p[k]);
      put(leg.bones[3], roll * RAD, J[3], p[3]);
    }

    function poseTo(s) {
      var lean = s.lean * RAD, spine = s.spine * RAD, chest = lean + spine, hip = lean - spine;
      put(id.than, lean, [0, 0], [s.x, s.y]);
      put(id.nguc, chest, [.06, 0], go(id.than, [.06, 0]));
      put(id.hong, hip, [-.12, 0], go(id.than, [-.12, 0]));
      var low = chest + s.neck * RAD * .5, high = low + s.neck * RAD * .5, head = high + s.head * RAD;
      put(id.co1, low, q.neck[0], go(id.nguc, q.neck[0]));
      put(id.co2, high, q.neck[1], go(id.co1, q.neck[1]));
      put(id.dau, head, top, go(id.co2, top));
      put(id.rau, head + s.beard * RAD, beard, go(id.dau, beard));
      put(id.tai0, head + s.ear0 * RAD, ear, go(id.dau, ear));
      put(id.tai1, head + s.ear1 * RAD, ear, go(id.dau, ear));
      put(id.duoi, hip + s.tail * RAD, q.tail[0], go(id.hong, q.tail[0]));
      s.legs.forEach(function (l, i) {
        if (l.plant) plantedLeg(legs[i], l.x || 0, l.y || 0, l.roll || 0);
        else freeLeg(legs[i], legs[i].root === id.nguc ? chest : hip, l.turn);
      });
      turnAt = go(id.co2, [top[0] - .06, top[1]]);
    }

    return {
      data: data,
      pose: poseTo,
      point: go,
      bone: id,
      neckX: function () { return turnAt[0]; },
      head: function () { return go(id.dau, at); },
      hooves: legs.map(function (leg) { return leg.J[4]; })
    };
  }

  /* One goat: {mesh, rig, set(state, look), fade(0..1), dispose()}. look = radians the head turns about the vertical. */
  function createGoat(THREE, data, pose, room) {
    var rig = createRig(data.info, pose);
    var bones = { value: rig.data }, turn = { value: new THREE.Vector2(0, 0) }, fade = { value: 1 };
    var mesh = new THREE.Mesh(geometry(THREE, data, pose), goldMaterial(THREE, data.info, room, { bone: bones, turn: turn, fade: fade }));
    mesh.frustumCulled = false;
    return {
      mesh: mesh,
      rig: rig,
      set: function (state, look) {
        rig.pose(state);
        turn.value.set(look || 0, rig.neckX());
      },
      fade: function (v) {
        fade.value = v;
        mesh.visible = v > .004;
      },
      dispose: function () {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    };
  }

  LT.goat = { load: load, parse: parse, create: createGoat, rig: createRig, reach: reach, room: goldRoom, fading: fading };
})(window);
