/* Lucas 3D, giao diện Tết: dáng và nhịp của con dê vàng (tet-goat.js giữ khớp, file này giữ chuyển động).
   - stander: dê đứng, thở, liếc nhìn, ve vẩy đuôi tai, gõ chân trước; chạm vào thì nhún rồi nhảy tại chỗ.
   - leaper:  dê phóng, lơ lửng quay chậm; chạm vào thì phi nước đại hai nhịp.
   Mọi dáng tính theo thời gian (giây), không phụ thuộc số khung hình. */
(function (w) {
  "use strict";
  var LT = w.LucasTet;
  if (!LT || !LT.on) return;
  var TAU = Math.PI * 2;
  /* A stride of the gallop: angle of each leg part stretched out and tucked in (con_de.py). The leaping pose rests stretched. */
  var STRIDE = {
    fore: { out: [[-29, 2, -104, -127], [-9, 14, -84, -120]], tuck: [[-112, -72, -148, -172], [-104, -62, -138, -162]], lag: [0, .04, .09, .12] },
    hind: { out: [[-113, -154, -127, -138], [-93, -142, -116, -128]], tuck: [[-58, -126, -74, -62], [-50, -120, -66, -54]], lag: [-.05, -.01, .04, .07] }
  };
  /* Times of one jump: crouch, push off, fly, land, stand up again (s). */
  var HOP = { crouch: .17, push: .07, fly: .46, land: .09, rise: .30 };
  var HOP_TIME = HOP.crouch + HOP.push + HOP.fly + HOP.land + HOP.rise;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function smooth(t) { var k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function follow(now, goal, speed, dt) { return now + (goal - now) * (1 - Math.exp(-speed * dt)); }

  function rest() {
    return { x: 0, y: 0, lean: 0, spine: 0, neck: 0, head: 0, tail: 0, beard: 0, ear0: 0, ear1: 0, legs: [] };
  }

  /* t = seconds since the jump began. up = height 0..1, dip = how deep the body sinks on its legs, tuck = legs drawn in. */
  function hop(t) {
    var a = HOP.crouch, b = a + HOP.push, c = b + HOP.fly, d = c + HOP.land;
    if (t < 0 || t >= HOP_TIME) return { up: 0, dip: 0, tuck: 0, lean: 0, neck: 0, on: false };
    if (t < a) { var k = smooth(t / a); return { up: 0, dip: k, tuck: 0, lean: -3 * k, neck: -9 * k, on: true }; }
    if (t < b) { var p = (t - a) / HOP.push; return { up: 0, dip: mix(1, -.35, p), tuck: 0, lean: mix(-3, 11, p), neck: mix(-9, 6, p), on: true }; }
    if (t < c) {
      var f = (t - b) / HOP.fly;
      return { up: 4 * f * (1 - f), dip: -.35 * (1 - f), tuck: Math.pow(Math.sin(Math.PI * f), .8), lean: mix(11, -9, smooth(f)), neck: mix(6, -5, f), on: true };
    }
    if (t < d) { var q = smooth((t - c) / HOP.land); return { up: 0, dip: .85 * q, tuck: 0, lean: mix(-9, -2, q), neck: mix(-5, -12, q), on: true }; }
    var r = (t - d) / HOP.rise, back = 1 - smooth(r);
    return { up: 0, dip: .85 * back - .10 * Math.sin(Math.PI * r), tuck: 0, lean: -2 * back, neck: -12 * back + 3 * Math.sin(Math.PI * r), on: true };
  }

  /* Turns of the 4 parts of one leg at phase u of the stride (0 = stretched out, .5 = tucked in), k = how far of it. */
  function stride(kind, side, u, k) {
    var s = STRIDE[kind];
    return s.lag.map(function (lag, i) {
      return (s.tuck[side][i] - s.out[side][i]) * (.5 - .5 * Math.cos(TAU * (u - lag - .045 * side))) * k;
    });
  }

  function legs(u, k) { return [["fore", 0], ["fore", 1], ["hind", 0], ["hind", 1]].map(function (l) { return { turn: stride(l[0], l[1], u, k) }; }); }

  /* A small habit now and then: returns 0..1..0 over its length, at random times. */
  function habit(every, length, seed) {
    var next = every * (.35 + seed), begun = -1;
    return function (t, now) {
      if (now) { begun = t; next = t + every; }
      if (begun < 0 && t > next) begun = t;
      if (begun < 0) return -1;
      var p = (t - begun) / length;
      if (p >= 1) {
        begun = -1;
        next = t + every * (.6 + Math.random() * .9);
        return -1;
      }
      return p;
    };
  }

  /* opts: seed, floor(x) = height of the ground under a hoof at x (goat units, 0 = level). */
  function createStander(opts) {
    var seed = opts.seed || 0, floor = opts.floor || function () { return 0; };
    var tail = habit(5.5, .9, seed), ear = habit(4.2, .5, (seed + .4) % 1), paw = habit(11, 1.5, (seed + .7) % 1), nod = habit(9, 1.1, (seed + .2) % 1);
    var began = -99, power = 1, look = .4, tip = 0, feet = null;

    function planted(rig, h, i) {
      var at = rig.hooves[i], ground = floor(at[0]);
      var front = i < 2;
      return { plant: true, x: h.tuck * (front ? -.16 : -.10), y: ground + h.tuck * (front ? .30 : .24), roll: h.tuck * (front ? -62 : -48) };
    }

    return {
      jump: function (t, strength) {
        if (t - began < HOP_TIME * .8) return false;
        began = t;
        power = strength || 1;
        return true;
      },
      jumping: function (t) { return t - began < HOP_TIME; },
      /* → {state, up, look}: up = height of the jump in goat units, look = turn of the head towards the viewer (radians) */
      update: function (rig, t, dt, aim) {
        var s = rest(), h = hop(t - began), breath = Math.sin(t * 1.75 + seed * 6);
        feet = [0, 1, 2, 3].map(function (i) { return floor(rig.hooves[i][0]); });
        var front = feet[0], back = (feet[2] + feet[3]) / 2;
        look = follow(look, aim.look, 5.5, dt);
        tip = follow(tip, aim.tip, 5.5, dt);
        s.y = (front + back) / 2 - .15 * h.dip + .007 * breath;
        s.lean = Math.atan2(front - back, .95) * 57.3 * .8 + h.lean;
        s.spine = -.4 * h.dip + .35 * breath;
        s.neck = h.neck + .9 * breath + tip * .35;
        s.head = tip * .65 - h.neck * .35 + 2 * Math.sin(t * .63 + seed * 9);
        s.beard = 5 * Math.sin(t * 1.3 + seed * 4) - 14 * h.tuck - h.lean;
        var flick = tail(t, h.dip > .9), prick = ear(t), beat = paw(t), bow = nod(t);
        s.tail = (flick >= 0 ? 24 * Math.sin(flick * TAU * 2.5) * (1 - flick) : 0) + 16 * h.tuck + 3 * breath;
        s.ear0 = prick >= 0 ? 16 * Math.sin(prick * TAU * 1.5) * (1 - prick) : 0;
        s.ear1 = -s.ear0 * .4 - 10 * h.tuck;
        if (bow >= 0) s.head -= 11 * Math.sin(Math.PI * bow) * Math.sin(Math.PI * bow);
        /* the raised front leg paws the ground; in the air it tucks in like the others */
        var kick = beat >= 0 && !h.on ? Math.sin(beat * TAU * 1.5) * Math.sin(Math.PI * beat) : 0;
        var raised = { turn: [9 * kick - 26 * h.tuck, -16 * kick - 30 * h.tuck, 26 * kick - 24 * h.tuck, 30 * kick - 18 * h.tuck] };
        s.legs = [planted(rig, h, 0), raised, planted(rig, h, 2), planted(rig, h, 3)];
        return { state: s, up: h.up * power, look: look };
      }
    };
  }

  /* The leaping goat. phase() goes slowly around the stretched pose; dash() adds full strides at a gallop. */
  function createLeaper(opts) {
    var seed = (opts || {}).seed || 0;
    var look = .3, tip = 0, u = 0, gallop = 0, strides = 0;

    return {
      dash: function (count) { strides = Math.max(strides, count || 2); },
      running: function () { return strides > 0 || gallop > .02; },
      update: function (t, dt, aim) {
        var s = rest();
        gallop = follow(gallop, strides > 0 ? 1 : 0, strides > 0 ? 9 : 3.2, dt);
        if (strides > 0) {
          u += dt * 2.15 * (.35 + .65 * gallop);
          if (u >= 1) { u -= 1; strides -= 1; }
          if (strides <= 0) { strides = 0; }
        }
        /* Slow motion: the legs open and close a third of the way, so the goat always reads as leaping. */
        var slow = .16 + .10 * Math.sin(t * .85 + seed);
        var phase = strides > 0 ? u : slow, reachOut = strides > 0 ? mix(.55, 1, gallop) : mix(.62, 1, gallop);
        var beat = Math.cos(TAU * phase), wave = Math.sin(TAU * phase);
        look = follow(look, aim.look * (1 - .7 * gallop), 5, dt);
        tip = follow(tip, aim.tip, 5, dt);
        var close = .5 - .5 * Math.cos(TAU * (phase - .03));
        s.lean = -7 * wave * gallop + 2.2 * Math.sin(t * .85 + seed + .8) * (1 - gallop);
        s.y = .06 * beat * gallop;
        s.spine = 3.5 - 7 * close * reachOut;
        s.neck = 8 * close * reachOut - 1 + tip * .3;
        s.head = 6 * close * reachOut + tip * .6;
        s.tail = 13 * Math.sin(TAU * (phase - .2)) * gallop + 8 * Math.sin(t * 2.6 + seed) * (1 - gallop * .5);
        s.beard = -6 + 7 * Math.sin(t * 5.2 + seed) - 10 * gallop;
        s.ear0 = 6 * Math.sin(t * 4.1 + seed) - 8 * gallop;
        s.ear1 = 6 * Math.sin(t * 3.7 + 1 + seed) - 8 * gallop;
        s.legs = legs(phase, reachOut);
        return { state: s, look: look, gallop: gallop, phase: phase };
      }
    };
  }

  LT.act = { stander: createStander, leaper: createLeaper, hop: hop, hopTime: HOP_TIME, stride: stride, rest: rest, follow: follow, clamp: clamp, smooth: smooth, mix: mix };
})(window);
