/* Lucas 3D, giao diện Tết: cây mai vàng dáng bonsai trong chậu sơn son viền vàng, treo mấy bao lì xì nhỏ. Dựng bằng mã, không có
   file mô hình. Đơn vị: cây cao khoảng 2,1; gốc chậu ở (0, 0, 0), y hướng lên. Dùng cho hai phần MacBook và iPad (tet-stage.js). */
(function (w, d) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var TURN = Math.PI * 2;
  var POT = { h: .46, r: .40 };

  function random(seed) {
    var s = seed;
    return function () {
      s = s * 16807 % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function geometry(THREE, list) {
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(list.pos, 3));
    if (list.col) g.setAttribute("color", new THREE.Float32BufferAttribute(list.col, 3));
    g.setIndex(list.idx);
    g.computeVertexNormals();
    return g;
  }

  /* A round limb along a smooth path, r0 at the foot and r1 at the tip, a little knotty. Adds itself to out. */
  function limb(THREE, out, path, r0, r1, sides, knots) {
    var n = Math.max(5, Math.round(path.getLength() * 16)), frames = path.computeFrenetFrames(n, false), first = out.pos.length / 3;
    for (var i = 0; i <= n; i++) {
      var t = i / n, p = path.getPointAt(t), N = frames.normals[i], B = frames.binormals[i], r = r0 + (r1 - r0) * Math.pow(t, .75);
      for (var k = 0; k < sides; k++) {
        var a = k / sides * TURN, lump = 1 + knots * (Math.sin(a * 2 + t * 17) + .6 * Math.sin(a * 3 - t * 29));
        var c = Math.cos(a) * r * lump, s = Math.sin(a) * r * lump;
        out.pos.push(p.x + N.x * c + B.x * s, p.y + N.y * c + B.y * s, p.z + N.z * c + B.z * s);
        if (i < n) {
          var u = first + i * sides + k, v = first + i * sides + (k + 1) % sides;
          out.idx.push(u, v, u + sides, v, v + sides, u + sides);
        }
      }
    }
  }

  /* Trunk in an S, branches around it by the golden angle, two or three twigs on each. Returns the wood and where blossoms can sit. */
  function grow(THREE, rnd) {
    var V = function (x, y, z) { return new THREE.Vector3(x, y, z); }, wood = { pos: [], idx: [] }, spots = [], tips = [];
    var trunk = new THREE.CatmullRomCurve3([V(0, POT.h - .06, 0), V(.10, .68, .02), V(.02, .94, -.03), V(-.09, 1.18, .02), V(.03, 1.46, .02), V(.01, 1.80, 0)]);
    limb(THREE, wood, trunk, .078, .014, 9, .07);
    function bloom(path, from, count) {
      for (var i = 0; i < count; i++) {
        var t = from + (1 - from) * (i + .3 + rnd() * .5) / count, p = path.getPointAt(Math.min(.995, t));
        var out = V(p.x * 1.1, (p.y - 1.05) * .75 + .22, p.z * 1.1).add(V(rnd() - .5, rnd() * .7 - .15, rnd() - .5).multiplyScalar(.9)).normalize();
        spots.push({ p: p.clone().addScaledVector(out, .022 + rnd() * .03), n: out, y: p.y });
      }
    }
    for (var b = 0; b < 13; b++) {
      var h = b / 12, start = trunk.getPointAt(.30 + .66 * h), a = b * 2.39996 + .5, len = .60 * Math.pow(1 - h, .62) + .15;
      var dir = V(Math.cos(a), 0, Math.sin(a)), rise = .10 + .34 * h;
      var way = function (k, up) { return start.clone().addScaledVector(dir, len * k).add(V(0, len * up, 0)); };
      var path = new THREE.CatmullRomCurve3([start, way(.36, rise * .30 + .06), way(.70, rise * .55), way(1, rise + .16)]);
      limb(THREE, wood, path, .030 - .012 * h, .007, 6, .05);
      bloom(path, .38, Math.round(4 + len * 9));
      tips.push({ p: path.getPointAt(.80), len: len });
      for (var k = 0; k < 3; k++) {
        var foot = path.getPointAt(.42 + k * .2), side = a + (k % 2 ? .95 : -.95) + (rnd() - .5) * .3, l = len * (.50 - k * .08);
        var twig = new THREE.CatmullRomCurve3([foot, V(foot.x + Math.cos(side) * l * .5, foot.y + l * .22, foot.z + Math.sin(side) * l * .5),
          V(foot.x + Math.cos(side) * l, foot.y + l * (.40 + rnd() * .3), foot.z + Math.sin(side) * l)]);
        limb(THREE, wood, twig, .013, .005, 5, 0);
        bloom(twig, .30, 3 + (rnd() > .5 ? 1 : 0));
      }
    }
    return { wood: geometry(THREE, wood), spots: spots, tips: tips };
  }

  function ink(THREE, hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  /* Five round cupped petals and a tuft of stamens, radius 1, facing +z. */
  function blossom(THREE) {
    var L = { pos: [], col: [], idx: [] }, deep = ink(THREE, 0xd97c00), body = ink(THREE, 0xffae00), tip = ink(THREE, 0xffc61e), heart = ink(THREE, 0xa83c08);
    function add(x, y, z, c) {
      L.pos.push(x, y, z);
      L.col.push(c.r, c.g, c.b);
      return L.pos.length / 3 - 1;
    }
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * TURN, ca = Math.cos(a), sa = Math.sin(a), rows = [];
      [[.10, .06, deep, .02], [.42, .32, body, .10], [.74, .42, body, .20], [.98, .20, tip, .26]].forEach(function (r) {
        rows.push([-1, 0, 1].map(function (u) {
          var x = r[0] + (u ? 0 : .04), y = r[1] * u, z = r[3] + (u ? .06 : 0) + (i % 2 ? .015 : 0);
          return add(x * ca - y * sa, x * sa + y * ca, z, r[2]);
        }));
      });
      for (var k = 0; k < 3; k++) {
        for (var j = 0; j < 2; j++) L.idx.push(rows[k][j], rows[k + 1][j], rows[k][j + 1], rows[k][j + 1], rows[k + 1][j], rows[k + 1][j + 1]);
      }
    }
    var top = add(0, 0, .30, tip), ring = [];
    for (var s = 0; s < 8; s++) ring.push(add(Math.cos(s / 8 * TURN) * .20, Math.sin(s / 8 * TURN) * .20, .08, heart));
    for (s = 0; s < 8; s++) L.idx.push(top, ring[s], ring[(s + 1) % 8]);
    return geometry(THREE, L);
  }

  /* The little lucky-money envelope: red paper, gold border, gold coin. Both faces. */
  function paper(THREE) {
    var c = d.createElement("canvas"), g = c.getContext("2d");
    c.width = 96;
    c.height = 144;
    g.fillStyle = "#c4101f";
    g.fillRect(0, 0, 96, 144);
    g.strokeStyle = "#ffc65a";
    g.lineWidth = 5;
    g.strokeRect(7, 7, 82, 130);
    g.beginPath();
    g.arc(48, 0, 40, 0, Math.PI);
    g.lineWidth = 4;
    g.stroke();
    g.beginPath();
    g.arc(48, 88, 21, 0, TURN);
    g.fillStyle = "#ffc65a";
    g.fill();
    g.fillStyle = "#c4101f";
    g.fillRect(40, 80, 16, 16);
    var map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;
    return map;
  }

  function pot(THREE) {
    var r = POT.r, h = POT.h, P = function (x, y) { return new THREE.Vector2(x * r, y * h); };
    var body = new THREE.LatheGeometry([P(0, .05), P(.60, .05), P(.70, .10), P(.90, .34), P(.98, .60), P(.95, .84), P(.90, .92)], 48);
    var trim = new THREE.LatheGeometry([P(.52, 0), P(.72, 0), P(.74, .05), P(.70, .10), P(.60, .11)], 48);
    var rim = new THREE.LatheGeometry([P(.84, .90), P(1.02, .90), P(1.06, .945), P(1.02, 1), P(.86, 1), P(.84, .95)], 48);
    var soil = new THREE.CircleGeometry(r * .88, 32);
    soil.rotateX(-Math.PI / 2);
    soil.translate(0, h * .94, 0);
    return { body: body, trim: trim, rim: rim, soil: soil };
  }

  /* n copies of geo; set(i, dummy) places each one. */
  function many(THREE, geo, material, n, set) {
    var mesh = new THREE.InstancedMesh(geo, material, n), dummy = new THREE.Object3D();
    for (var i = 0; i < n; i++) {
      dummy.position.set(0, 0, 0);
      dummy.quaternion.identity();
      dummy.scale.set(1, 1, 1);
      set(i, dummy);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    return mesh;
  }

  /* room = the reflections of the gold; fade = {value 0..1} shared by the whole decoration. */
  function createTree(THREE, room, fade) {
    var rnd = random(2027), tree = new THREE.Group(), kept = [], plant = grow(THREE, rnd), z = new THREE.Vector3(0, 0, 1);
    function mat(spec) {
      var m = LT.goat.fading(new THREE.MeshStandardMaterial(spec), fade);
      kept.push(m);
      return m;
    }
    function add(geo, material) {
      var mesh = new THREE.Mesh(geo, material);
      kept.push(geo);
      tree.add(mesh);
      return mesh;
    }
    var gold = mat({ color: new THREE.Color(1, .56, .125), metalness: 1, roughness: .26, envMap: room, envMapIntensity: 1.2 });
    var lacquer = mat({ color: ink(THREE, 0xb30d1e), roughness: .20, metalness: 0 });
    var bark = mat({ color: ink(THREE, 0x7a5a44), roughness: .9 });
    var parts = pot(THREE);
    add(parts.body, lacquer);
    add(parts.trim, gold);
    add(parts.rim, gold);
    add(parts.soil, mat({ color: ink(THREE, 0x3b2a1f), roughness: 1 }));
    add(plant.wood, bark);

    /* the goat coin on the belly of the pot, turned to the camera of the overview */
    var coin = new THREE.TextureLoader().load(LT.file("xu.webp"));
    coin.encoding = THREE.sRGBEncoding;
    var seal = add(new THREE.CircleGeometry(.155, 40), mat({ map: coin, alphaTest: .5, roughness: .34, metalness: .1 }));
    seal.position.set(0, POT.h * .56, POT.r * .985);
    seal.rotation.x = -.06;
    kept.push(coin);

    var flower = blossom(THREE), petal = mat({ vertexColors: true, roughness: .9, envMapIntensity: .35, side: THREE.DoubleSide, emissive: ink(THREE, 0x9a5200), emissiveIntensity: .35 });
    kept.push(flower);
    tree.add(many(THREE, flower, petal, plant.spots.length, function (i, o) {
      var s = plant.spots[i];
      o.position.copy(s.p);
      o.quaternion.setFromUnitVectors(z, s.n);
      o.rotateZ(rnd() * TURN);
      o.scale.setScalar(.066 + rnd() * .030);
    }));
    var ball = new THREE.SphereGeometry(1, 8, 6);
    kept.push(ball);
    tree.add(many(THREE, ball, mat({ color: ink(THREE, 0xc7b53a), roughness: .6 }), 54, function (i, o) {
      var s = plant.spots[Math.floor(rnd() * plant.spots.length)];
      o.position.copy(s.p).addScaledVector(s.n, .05 + rnd() * .05);
      o.position.x += (rnd() - .5) * .07;
      o.scale.set(.015, .021, .015);
    }));
    var leaf = new THREE.PlaneGeometry(1, .42, 2, 1);
    leaf.attributes.position.setZ(1, .10);
    leaf.attributes.position.setZ(4, .10);
    leaf.computeVertexNormals();
    kept.push(leaf);
    tree.add(many(THREE, leaf, mat({ color: ink(THREE, 0x86a52c), roughness: .55, side: THREE.DoubleSide }), 46, function (i, o) {
      var s = plant.spots[Math.floor(rnd() * plant.spots.length)];
      o.position.copy(s.p).addScaledVector(s.n, .03);
      o.quaternion.setFromUnitVectors(z, s.n);
      o.rotateZ(rnd() * TURN);
      o.rotateY(.5);
      o.scale.setScalar(.10 + rnd() * .05);
    }));

    /* five envelopes on gold strings, on the branches that face the camera */
    var front = plant.tips.filter(function (t) { return t.p.z > -.12 && t.p.y < 1.62; }).slice(0, 6), map = paper(THREE);
    var card = new THREE.BoxGeometry(.145, .22, .008), string = new THREE.CylinderGeometry(.0035, .0035, 1, 5);
    kept.push(map, card, string);
    tree.add(many(THREE, string, gold, front.length, function (i, o) {
      o.position.copy(front[i].p).add(new THREE.Vector3(0, -.055, 0));
      o.scale.y = .11;
    }));
    tree.add(many(THREE, card, mat({ map: map, roughness: .48 }), front.length, function (i, o) {
      o.position.copy(front[i].p).add(new THREE.Vector3(0, -.22, 0));
      o.rotation.set(0, -.25 + rnd() * .7, (rnd() - .5) * .16);
    }));

    /* a few petals on the floor */
    var fallen = new THREE.CircleGeometry(1, 7);
    kept.push(fallen);
    tree.add(many(THREE, fallen, mat({ color: ink(THREE, 0xffb000), roughness: .9, envMapIntensity: .4, side: THREE.DoubleSide }), 16, function (i, o) {
      var a = rnd() * TURN, r = .50 + rnd() * .55;
      o.position.set(Math.cos(a) * r, .006, Math.sin(a) * r * .8);
      o.rotation.set(-Math.PI / 2 + (rnd() - .5) * .3, 0, rnd() * TURN);
      o.scale.set(.028 + rnd() * .012, .022, 1);
    }));
    return {
      group: tree,
      blossoms: plant.spots.length,
      dispose: function () { kept.forEach(function (k) { k.dispose(); }); }
    };
  }

  LT.createTree = createTree;
})(window, document);
