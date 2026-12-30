/* Chucking Out Time: bangs, smoke, fire, splashes, the charge, and the things that go off. Drawn like
   the snacks: an ink line, flat colour, and one drawing held for a beat before the next, so a bang is
   a white star, then a burst, then a ball of fire breaking up into smoke. Only for looks. */
(function () {
  'use strict';
  var K = window.CoScene, INK = K.INK, TAU = 6.2832, disc = K.disc, oval = K.oval, rr = K.rr, poly = K.poly, ink = K.ink, put = K.put, line = K.line, lumps = K.lumps;
  function rand(a, b) { return a + Math.random() * (b - a); }
  /* A burst: a star with n fat points out to r and dips in to r2, every point and dip rounded off
     (by soft, as a share of r) so that it sits with the lumpy smoke and the round snacks. */
  function burst(c, x, y, r, r2, n, a, soft) {
    var i, t, P = [], m = n * 2, q = (soft || 0.15) * r;
    for (i = 0; i < m; i++) { t = a + i * Math.PI / n; P.push([x + Math.cos(t) * (i % 2 ? r2 : r), y + Math.sin(t) * (i % 2 ? r2 : r)]); }
    c.beginPath(); c.moveTo((P[m - 1][0] + P[0][0]) / 2, (P[m - 1][1] + P[0][1]) / 2);
    for (i = 0; i < m; i++) { c.arcTo(P[i][0], P[i][1], P[(i + 1) % m][0], P[(i + 1) % m][1], i % 2 ? q * 0.7 : q); }
    c.closePath();
  }

  // a cross with round corners: a, half as wide as an arm; l, how far each reaches; r, how round
  function cross(c, x, y, a, l, r) { K.soft(c, [x - a, y - l, x + a, y - l, x + a, y - a, x + l, y - a, x + l, y + a, x + a, y + a, x + a, y + l, x - a, y + l, x - a, y + a, x - l, y + a, x - l, y - a, x - a, y - a], r); }

  // ---------- bangs ----------
  /* The colours of a bang: a, b, c from the outside of the burst in, then its smoke and the light on it. */
  var PAL = {
    fire: ['#e2452a', '#ff9a2c', '#ffe88a', '#6b5d57', '#9d8f86'],
    foam: ['#e5a02c', '#ffe3a0', '#ffffff', '#e6d2a2', '#fff8e4'],
    gold: ['#e0861a', '#ffd03a', '#fffbe0', '#9a7a3c', '#e2c26c'],
    gas: ['#5c8c2a', '#a9d84e', '#f0ffb8', '#6d8d3a', '#a9c95e'],
    dust: ['#b98a52', '#e8cb94', '#fff3d2', '#a98f74', '#d9c6a6'],
    eggs: ['#e8b84a', '#fff0c8', '#ffffff', '#e2d2ac', '#fffaea'], olives: ['#5f8a2c', '#a8cc52', '#f2ffc8', '#7d9a52', '#b9d08a'],
    scotch: ['#b5672a', '#f0b04e', '#fff0c0', '#a57a50', '#dcb68a'], cheese: ['#ef8a1c', '#ffc94e', '#fff6c8', '#d8a050', '#ffdf9a']
  };
  var BANG_MS = 55, BANG_N = 15;
  function bang(x, y, r, kind) {            // a new one: how its lumps are laid out is settled here
    var n = r < 20 ? 7 : r < 45 ? 9 : 12, L = [], i;
    for (i = 0; i < n; i++) { L.push([i * TAU / n + rand(-0.25, 0.25), rand(0.42, 0.72), rand(0.36, 0.52), Math.floor(rand(0, 4))]); }
    L.push([0, 0, 0.62, 1]);
    return { k: 'bang', x: x, y: y, r: r * 1.08, pal: PAL[kind] || PAL.fire, L: L, a: rand(0, 1), life: 0, max: BANG_MS * BANG_N / 1000 };
  }
  function drawBang(c, b) {
    var f = Math.floor(b.life * 1000 / BANG_MS), r = b.r, P = b.pal, w = Math.max(1.4, Math.min(3, r * 0.05)), i, l, t, s, q, p = [];
    c.save(); c.translate(b.x, b.y);
    if (f === 0) { burst(c, 0, 0, r * 1.32, r * 0.74, 8, b.a); put(c, '#ffffff', w + 1); }
    else if (f === 1) { burst(c, 0, 0, r * 1.52, r * 1.02, 9, b.a + 0.2); put(c, P[1], w + 0.6); burst(c, 0, 0, r * 1.06, r * 0.7, 9, b.a + 0.2); put(c, P[2], 0); }
    else {
      for (i = 0; i < b.L.length && f > 2; i++) {        // the smoke, each lump going in its own time
        l = b.L[i]; t = (f - 3 - l[3] * 0.6) / 9.5;
        if (t < 0 || t >= 1) { continue; }
        q = r * l[2] * (0.92 + 0.3 * Math.min(1, t * 3)) * (t > 0.42 ? 1 - (t - 0.42) / 0.58 : 1);
        p.push(Math.cos(l[0]) * r * l[1] * (1.05 + t * 0.55), Math.sin(l[0]) * r * l[1] * (1.0 + t * 0.4) - r * t * 0.62, q);
      }
      if (p.length) { lumps(c, p, P[3], w, INK); lumps(c, K.shift(p, -0.2, -0.28, 0.6), P[4], 0); }
      s = [0, 0, 0.84, 1.04, 1, 0.74, 0.42][f] || 0;
      if (s) {                                           // the ball of fire inside it
        [[1, 1, P[0]], [0.86, 0.72, P[1]], [0.62, 0.42, P[2]]].forEach(function (g, gi) {
          var o = []; if (gi === 2 && f > 4) { return; }
          b.L.forEach(function (m) { o.push(Math.cos(m[0]) * r * m[1] * 0.86 * s * g[0], Math.sin(m[0]) * r * m[1] * 0.86 * s * g[0], r * m[2] * 1.02 * s * g[1]); });
          lumps(c, o, g[2], gi ? 0 : w, INK);
        });
      }
      if (f < 5) {                                       // and lines flying off it
        for (i = 0; i < 8; i++) { t = b.a + i * 0.785; q = r * (1.2 + (f - 2) * 0.24); line(c, Math.cos(t) * q, Math.sin(t) * q, Math.cos(t) * (q + r * 0.24), Math.sin(t) * (q + r * 0.24), w * (5 - f) * 0.6, '#fff6dc'); }
      }
    }
    c.restore();
  }

  // ---------- bits in the air ----------
  /* A small thing in the air, by its shape: cloud (dust, smoke), drop (beer, thrown), ball (froth,
     crumbs), spark, plus (a pick-me-up). It keeps its size, then shrinks away in steps. */
  function drawDot(c, b) {
    var k = 1 - b.life / b.max, s = k > 0.5 ? 1 : Math.ceil(k * 6) / 4, r = b.r * 1.15 * Math.min(1, s), x = b.x, y = b.y, w = Math.min(1.3, 0.5 + r * 0.22);
    if (r < 0.35) { return; }
    if (b.s === 'cloud') { lumps(c, [x, y - r * 0.2, r, x - r * 0.95, y + r * 0.3, r * 0.68, x + r * 0.95, y + r * 0.25, r * 0.72], b.col, w, INK); }
    else if (b.s === 'drop') {
      c.save(); c.translate(x, y); c.rotate(Math.atan2(b.vy, b.vx)); c.beginPath(); c.arc(0, 0, r, -1.9, 1.9); c.quadraticCurveTo(-r * 1.1, r * 0.52, -r * 1.75, r * 0.42); c.arc(-r * 1.75, 0, r * 0.42, 1.5708, 4.7124); c.quadraticCurveTo(-r * 1.1, -r * 0.52, Math.cos(-1.9) * r, Math.sin(-1.9) * r); c.closePath(); put(c, b.col, w); c.restore();
    } else if (b.s === 'spark') { burst(c, x, y, r * 2, r * 0.85, 4, b.life * 9 | 0, 0.2); put(c, b.col, w * 0.8); }
    else if (b.s === 'plus') { cross(c, x, y, r * 0.6, r * 1.7, r * 0.45); put(c, b.col, 1.3); }
    else { c.fillStyle = INK; disc(c, x, y, r + w * 0.8); c.fill(); c.fillStyle = b.col; disc(c, x, y, r); c.fill(); if (r > 1.6) { c.fillStyle = 'rgba(255,255,255,0.6)'; disc(c, x - r * 0.3, y - r * 0.35, r * 0.3); c.fill(); } }
  }
  // a lump of floor, a splinter or a bit of brick, turning over in steps
  function drawChunk(c, b) {
    c.save(); c.translate(b.x, b.y); c.rotate(Math.round(b.rot / 0.5236) * 0.5236); K.soft(c, b.pts, 0.9); put(c, b.col, 1.2); c.restore();
  }
  // a burst of light where a shot leaves: dir is the way it goes
  function drawFlash(c, b) {
    var f = Math.floor(b.life / 0.045); c.save(); c.translate(b.x, b.y); c.rotate(b.dir);
    if (f < 2) { c.scale(1.5, 1); burst(c, 3 + f * 2, 0, 9.6 + f * 3, 5 + f * 1.6, 6, 0.2 + f); put(c, f ? '#ffb23a' : '#fff6d0', 1.3); if (f) { burst(c, 5, 0, 7.4, 4, 6, 1.2); put(c, '#fff2b4', 0); } }
    else { var d = 5 + (f - 2) * 5, r = 5 - (f - 2) * 1.1; lumps(c, [d, 0, r, d - r, -r * 0.7, r * 0.7, d - r * 0.8, r * 0.8, r * 0.75, d + r, r * 0.2, r * 0.6], '#e9e0d2', 1.2, INK); }
    c.restore();
  }
  // a smack: a star with a white middle, for a snack that has just been hurt
  function drawPow(c, b) {
    var f = Math.floor(b.life / 0.06), r = b.r * [0.7, 1.15, 1, 0.8, 0.5][Math.min(4, f)]; burst(c, b.x, b.y, r * 1.08, r * 0.62, 7, b.a + f * 0.12); put(c, f < 1 ? '#ffffff' : '#ffd23e', 1.6); if (f > 0) { burst(c, b.x, b.y, r * 0.62, r * 0.36, 7, b.a + f * 0.12); put(c, '#fff8d8', 0); }
  }
  // two rings going out from where something popped or landed
  function drawRing(c, b) {
    var f = Math.floor(b.life / 0.05), r = b.r * (0.62 + f * 0.17), w = Math.max(0.6, 3.6 - f * 0.7); disc(c, b.x, b.y, r); ink(c, w + 2.2, INK); ink(c, w, b.col || '#fff6dc');
  }
  // gone in a twist of light, and back somewhere else
  function drawSwirl(c, b) {
    var f = Math.floor(b.life / 0.06), k; for (k = 0; k < 4; k++) { var u = (k + f * 0.5) % 4 / 4, w = 13 * Math.sin((u * 0.8 + 0.2) * 3) * (1 - f * 0.11); if (w > 1) { oval(c, b.x, b.y + 12 - u * 30, w, w * 0.3); ink(c, 4, INK); ink(c, 2, k % 2 ? '#ffffff' : '#8fd0ff'); } }
  }
  /* A squirt from x, y to x2, y2: a tapering jet, then its drops. cols: the liquid and the light in it. */
  function drawJet(c, b) {
    var f = Math.floor(b.life / 0.045), dx = b.x2 - b.x, dy = b.y2 - b.y, L = Math.sqrt(dx * dx + dy * dy) || 1, k, w = b.w || 3, n = Math.max(3, Math.round(L / 16)), P = b.cols || ['#a9dcf4', '#f2fcff'];
    c.save(); c.translate(b.x, b.y); c.rotate(Math.atan2(dy, dx));
    if (f < 2) {
      c.beginPath(); c.moveTo(0, -w * 0.4); for (k = 1; k <= n; k++) { c.lineTo(L * k / n, -w * (0.5 + 0.5 * k / n) + ((k + f) % 2 ? 1.1 : -0.5)); } c.lineTo(L + 3, 0); for (k = n; k > 0; k--) { c.lineTo(L * k / n, w * (0.5 + 0.5 * k / n) + ((k + f) % 2 ? 0.6 : -0.9)); } c.lineTo(0, w * 0.4); c.closePath(); put(c, P[0], 2.4);
      c.fillStyle = P[0]; c.fill(); line(c, 4, -0.4, L * 0.92, -0.6, w * 0.36, P[1]);
    } else { for (k = 1; k <= n; k++) { var r = w * (0.62 - (f - 2) * 0.2) * (0.6 + (k * 7 % 5) / 8); if (r > 0.4) { oval(c, L * k / n - 5, ((k * 5) % 3 - 1) * 1.8 + (f - 2) * 2, r * 1.7, r); put(c, P[0], 1); } } }
    c.restore();
  }
  /* Something going into the drink: sheets of beer thrown up in a crown, and coming down. s: how big.
     The crown is a mound with five fat fingers out of it, round at the ends like the smoke off a bang,
     and a blob off the end of each. One ink line goes round the lot. */
  function drawCrown(c, b) {
    var f = Math.floor(b.life / 0.062), up = [0.35, 0.8, 1, 0.98, 0.82, 0.58, 0.32, 0.14][f] || 0, s = b.s2, w = s * (0.5 + f * 0.075), j, T = b.cols;
    if (!up) { return; }
    c.save(); c.translate(b.x, b.y + 4);
    function sheet(k, h, col, lw) {
      var fat = w * k * 0.4;
      function lay(more, paint) {
        K.soft(c, [-w * k * 0.9, 7, -w * k * (1.02 + up * 0.14), -h * 0.42, w * k * (1.02 + up * 0.14), -h * 0.42, w * k * 0.9, 7], [5, fat * 0.6, fat * 0.6, 5]); if (more) { ink(c, more, paint); } c.fillStyle = paint; c.fill();
        for (j = 0; j < 5; j++) {
          var u = -1 + j * 0.5, tip = (j % 2 ? 0.74 : 1) * h * (1 - Math.abs(u) * 0.14);
          c.beginPath(); c.moveTo(u * w * k * 0.8, -h * 0.12); c.quadraticCurveTo(u * w * k * 0.86, -tip * 0.55, u * w * (1 + up * 0.4) * k, -Math.max(h * 0.2, tip - fat * 0.5)); ink(c, fat * (j % 2 ? 0.86 : 1) + more, paint);
        }
      }
      if (lw) { lay(lw * 2, INK); }
      lay(0, col);
    }
    sheet(1, s * 1.42 * up, T.top, 1.7); sheet(0.6, s * 0.9 * up, T.line, 0);
    for (j = 0; j < 5; j++) { var u2 = -1 + j * 0.5, h2 = s * (1.72 + f * 0.1) * up * (j % 2 ? 0.8 : 1.05), rb = s * (0.125 - f * 0.012); disc(c, u2 * w * 1.55, -h2, Math.max(0.6, rb)); put(c, T.top, 1.3); }
    c.restore();
  }
  var DRAW = { bang: drawBang, dot: drawDot, chunk: drawChunk, flash: drawFlash, pow: drawPow, ring: drawRing, swirl: drawSwirl, beam: drawJet, crown: drawCrown };

  // ---------- fire ----------
  /* Tongues of flame on the ground, one ink line round the lot. T: a list of { l, gl, r, gr, x, gc, h, lean },
     the foot of each on the ground at its left, its right and its middle. n: the beat. */
  function flames(c, T, n, i) {
    function tongue(t, j, k, d) {
      var m = (n + j * 3 + i) % 4, h = t.h * [1, 0.84, 1.1, 0.92][m] * k, bw = (t.r - t.l) / 2, sway = [-0.4, 0.18, 0.46, -0.12][m] * bw, foot = Math.min(t.gl, t.gr, t.gc), l = t.x - (t.x - t.l) * k, r = t.x + (t.r - t.x) * k;
      c.moveTo(l, t.gl + d); c.bezierCurveTo(l - bw * 0.3 * k, foot - h * 0.34, t.x - bw * 0.05 + sway * k, foot - h * 0.55, t.x + (t.lean + sway) * k, foot - h);
      c.bezierCurveTo(t.x + bw * 0.42 * k + t.lean * 0.6 * k, foot - h * 0.6, r + bw * 0.34 * k, foot - h * 0.36, r, t.gr + d); c.quadraticCurveTo(t.x, t.gc + d + 1.5, l, t.gl + d); c.closePath();
    }
    [[1, 1.5, '#e8472a'], [0.68, 1, '#ff9b2e'], [0.38, 0.4, '#fff0a0']].forEach(function (g, gi) {
      c.beginPath(); T.forEach(function (t, j) { tongue(t, j, g[0], g[1]); }); c.fillStyle = g[2];
      if (!gi) { ink(c, 2.8, INK); } c.fill();
    });
    if ((n + i) % 4 === 2 && T.length) { var u = T[Math.min(1, T.length - 1)]; oval(c, u.x + u.lean * 1.3, Math.min(u.gl, u.gr) - u.h * 1.36, 1.7, 2.8); put(c, '#ff9b2e', 1.2); }
  }
  // a flame in the air, falling: a ball with its tail streaming the other way
  function fireball(c, vx, vy, r, n) {
    var m = n % 3; c.save(); c.rotate(Math.atan2(vy, vx || 0.01));
    [[1, '#e8472a'], [0.7, '#ff9b2e'], [0.4, '#fff0a0']].forEach(function (g, gi) { var k = r * g[0]; c.beginPath(); c.moveTo(k * 0.3, -k); c.quadraticCurveTo(k * 1.7, 0, k * 0.3, k); c.quadraticCurveTo(-k * 1.1, k * 0.9, -k * (2.4 + m * 0.4), k * [0.5, -0.4, 0.1][m]); c.quadraticCurveTo(-k * 1.2, k * 0.1, -k * 1.7, -k * 0.6); c.quadraticCurveTo(-k * 0.6, -k * 0.6, k * 0.3, -k); c.closePath(); if (!gi) { ink(c, 2.6, INK); } c.fillStyle = g[1]; c.fill(); });
    c.restore();
  }

  /* The Vindaloo Blast on its way: a fat round ball, three tongues streaming off the back of it that
     change places every drawing, bigger as it gets going (g, 0 to 1). */
  function curry(c, vx, vy, g, n) {
    var r = 5 + 4.4 * g, m = n % 3;
    c.save(); c.rotate(Math.atan2(vy, vx || 0.01));
    [[1, '#e2452a'], [0.68, '#ff9a2c'], [0.38, '#ffe88a']].forEach(function (q, qi) {
      var k = r * q[0], L = [[2.7, 1.9, 2.3], [1.9, 2.8, 2.1], [2.3, 2, 2.9]][m];
      c.beginPath(); c.arc(0, 0, k, -Math.PI / 2, Math.PI / 2);
      c.quadraticCurveTo(-k * 0.8, k * 1.02, -k * L[0], k * 0.86); c.quadraticCurveTo(-k * 1.1, k * 0.5, -k * 1.2, k * 0.34);
      c.quadraticCurveTo(-k * 1.6, k * 0.2, -k * L[1] - k * 0.5, 0); c.quadraticCurveTo(-k * 1.6, -k * 0.2, -k * 1.2, -k * 0.34);
      c.quadraticCurveTo(-k * 1.1, -k * 0.5, -k * L[2], -k * 0.86); c.quadraticCurveTo(-k * 0.8, -k * 1.02, 0, -k); c.closePath();
      if (!qi) { ink(c, 2.8, INK); } c.fillStyle = q[1]; c.fill();
    });
    c.restore();
  }

  // ---------- the charge ----------
  /* Holding fire: a cone of beer building out of the snack the way it is aiming, 0, 0 its middle and
     x the way it points. It gets longer and wider the longer fire is held, through gold and orange to
     red, with froth on the front of it; at full power it shudders, then draws back in. */
  var CONE = { at: 16, len: 64, wide: 16 };
  function coneLen(p) { return 7 + (CONE.len - 7) * p; }
  function coneWide(p) { return 2.6 + (CONE.wide - 2.6) * Math.pow(p, 1.18); }
  function cone(c, p, n) {
    var x0 = CONE.at, L = coneLen(p), hw = coneWide(p), j, u, m = 3 + Math.round(p * 4), F = [], bulge = hw * 0.34;
    c.save(); if (p > 0.93) { c.translate(n % 2 ? 0.8 : -0.4, n % 2 ? -0.9 : 0.9); }
    function body() { c.beginPath(); c.moveTo(x0, -2.2); c.lineTo(x0 + L, -hw); c.quadraticCurveTo(x0 + L + bulge * 2, 0, x0 + L, hw); c.lineTo(x0, 2.2); c.quadraticCurveTo(x0 - 2.4, 0, x0, -2.2); c.closePath(); }
    for (j = 0; j < m; j++) { u = m > 1 ? -1 + 2 * j / (m - 1) : 0; F.push(x0 + L + bulge * (1 - u * u) + [0, 0.9, -0.6][(n + j) % 3], u * hw * 0.9, hw / m * 1.28 + 0.9 + [0.5, 0, 0.3][(n + j * 2) % 3]); }
    body(); ink(c, 4, INK); lumps(c, F, INK, 2, INK);
    c.save(); body(); c.clip();
    [[9, '#e23c2a'], [0.8, '#ff7426'], [0.56, '#ffa62b'], [0.3, '#ffd548']].forEach(function (b) { disc(c, x0 - 4, 0, 4 + CONE.len * b[0] + [0, 1.4, -1][n % 3]); c.fillStyle = b[1]; c.fill(); });
    poly(c, [x0, -1.3, x0 + L, -hw * 0.72, x0 + L, -hw * 0.42, x0, -0.5]); c.fillStyle = 'rgba(255,250,220,0.5)'; c.fill();
    c.fillStyle = 'rgba(255,250,225,0.9)'; for (j = 0; j < 7; j++) { u = (n * 0.11 + j * 0.147) % 1; disc(c, x0 + L * u, Math.sin(j * 2.4) * hw * u * 0.62, 0.5 + 1.7 * u * (0.5 + p * 0.5)); c.fill(); }
    c.restore();
    lumps(c, F, p > 0.93 && n % 2 ? '#ffe0b0' : '#fff6dc', 0); lumps(c, K.shift(F, 0.1, 0.34, 0.5), '#efd9a4', 0); lumps(c, K.shift(F, -0.16, -0.24, 0.5), '#ffffff', 0);
    c.restore();
  }
  // where this snack's last shot was let go: a mark across the cone at that power
  function coneMark(c, p) {
    var x = CONE.at + coneLen(p), h = coneWide(p) + 3.5; [[4.2, INK], [2, '#ffffff']].forEach(function (g) { c.beginPath(); c.moveTo(x, -h); c.quadraticCurveTo(x + h * 0.36, 0, x, h); ink(c, g[0], g[1]); });
  }
  // the sight at the end of it
  function sight(c, x, y) {
    [[4, INK], [1.9, '#ffffff']].forEach(function (g) { disc(c, x, y, 6); ink(c, g[0], g[1]); [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(function (d) { line(c, x + d[0] * 3.4, y + d[1] * 3.4, x + d[0] * 10, y + d[1] * 10, g[0], g[1]); }); });
  }

  // ---------- things that go off ----------
  /* A bottle top: the mine. It dozes until it has set itself, then keeps an eye out; fizzing, it panics.
     mood: 'doze', 'watch' or 'panic'. look: -1 to 1, the way it is looking. n: the beat. */
  function mine(c, col, mood, look, n) {
    var bad = mood === 'panic', red = bad && n % 2;
    burst(c, 0, 0, 8.3, 6.6, 13, 0, 0.1); put(c, red ? '#b3261c' : K.mix(col, INK, 0.3), 1.6);
    disc(c, 0, 0, 5.9); put(c, red ? '#ff6a4a' : col, 0); c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.arc(0, 0, 5.1, 3.5, 5.1); c.lineWidth = 1.2; c.strokeStyle = 'rgba(255,255,255,0.65)'; c.stroke();
    if (mood === 'doze') { [-2.4, 2.4].forEach(function (x) { c.beginPath(); c.arc(x, -0.9, 1.5, 0.2, 2.94); ink(c, 1.1, INK); }); disc(c, 0.3, 2.5, 0.8 + (n % 12 > 5 ? 0.4 : 0)); c.fillStyle = INK; c.fill(); return; }
    var blink = mood === 'watch' && n % 29 === 0, ew = bad ? 2.3 : 1.9, eh = bad ? 2.7 : 2.1;
    [-2.3, 2.3].forEach(function (x) {
      if (blink) { line(c, x - 1.5, -0.8, x + 1.5, -0.8, 1.1, INK); return; }
      oval(c, x, -1, ew, eh); put(c, '#ffffff', 0.9); c.fillStyle = INK; disc(c, x + look * 0.8 + (bad ? (n % 2 ? 0.3 : -0.3) : 0), -0.8, bad ? 0.65 : 1); c.fill();
      if (!bad) { line(c, x - 1.9, -3.5 + (x < 0 ? -0.2 : 1.1), x + 1.9, -3.5 + (x < 0 ? 1.1 : -0.2), 1.3, INK); }
    });
    if (bad) { rr(c, -2.8, 2, 5.6, 2.5, 1); put(c, '#ffffff', 0.9); line(c, -1, 2.2, -1, 4.3, 0.6, INK); line(c, 1, 2.2, 1, 4.3, 0.6, INK); } else { line(c, -1.5, 3.1, 1.5, 3.1, 1.1, INK); }
  }
  // froth coming out of it, more each beat
  function froth(c, n) { var m = n % 4; lumps(c, [-4, -7.4, 1.8 + m * 0.3, 0, -9.2 - m * 0.5, 2.6 + (m % 2) * 0.6, 4, -7.6, 1.9 + ((m + 1) % 2) * 0.5], '#fffaf0', 1.2, INK); }
  /* A spirit cask, stood on its end with its foot at 0, 0: W either side and H high. Painted red, with a
     flame on it, so nobody can say they were not told. lit: it is about to go. */
  function cask(c, W, H, lit, n) {
    var sw = lit ? [0, 1.3, 0.5, 1.8][n % 4] : 0, hot = lit && n % 2, k, b = W + 1.4 + sw;
    c.beginPath(); c.moveTo(-W + 1.2, 0); c.quadraticCurveTo(-b - 0.8, -H / 2, -W + 1.2, -H); c.lineTo(W - 1.2, -H); c.quadraticCurveTo(b + 0.8, -H / 2, W - 1.2, 0); c.closePath(); ink(c, 3.2, INK); c.save(); c.clip();
    c.fillStyle = hot ? '#ff8a4a' : '#d23a2c'; c.fillRect(-b - 2, -H, b * 2 + 4, H); c.fillStyle = hot ? '#e85a30' : '#9c2620'; c.fillRect(W * 0.42, -H, W * 2, H); c.fillStyle = hot ? '#ffd0a0' : '#f0705a'; c.fillRect(-W * 0.72, -H, W * 0.26, H);
    [-0.3, 0.3].forEach(function (u) { line(c, u * W, -H, u * W * 1.2, 0, 0.9, 'rgba(60,14,10,0.6)'); });
    [-H + 3.4, -3.4].forEach(function (y) { c.beginPath(); c.rect(-b - 2, y - 1.7, b * 2 + 4, 3.4); put(c, '#8d989f', 1.1); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(-W * 0.7, y - 1, W * 0.6, 1); });
    c.restore();
    disc(c, 0, -H / 2, 4.5); put(c, '#ffe7a8', 1.2); c.beginPath(); c.moveTo(-2, -H / 2 + 2.6); c.quadraticCurveTo(-3.2, -H / 2 - 0.6, -0.4, -H / 2 - 3.4); c.quadraticCurveTo(0.3, -H / 2 - 1.2, 1.3, -H / 2 - 1.6); c.quadraticCurveTo(3.1, -H / 2 + 0.8, 1.8, -H / 2 + 2.6); c.closePath(); c.fillStyle = '#d23a2c'; c.fill();
    rr(c, -2, -H - 2.4, 4, 3, 1); put(c, '#6a4326', 1.1);
    if (lit) { burst(c, 1.5, -H - 5 - (n % 2), 5.6, 2.9, 5, n); put(c, n % 2 ? '#fff6c0' : '#ffb23a', 1.2); for (k = 0; k < 2; k++) { var u2 = ((n + k * 2) % 4) / 4; lumps(c, [k * 5 - 1 + u2 * 4, -H - 8 - u2 * 13, 3.4 * (1 - u2 * 0.6), k * 5 + 2 + u2 * 4, -H - 7 - u2 * 13, 2.4 * (1 - u2 * 0.6)], '#8d8078', 1.2, INK); } }
  }
  // a crate off the dray: a wooden one with a question mark (a weapon), or a green tin with a cross (a pick-me-up)
  function crate(c, weapon) {
    if (weapon) {
      c.save(); rr(c, -9, -8, 18, 15.5, 3); ink(c, 3, INK); c.clip(); [0, 1, 2].forEach(function (k) { c.fillStyle = ['#dba55e', '#c88f4a', '#d49c56'][k]; c.fillRect(-9, -8 + k * 5.2, 18, 5.2); line(c, -9, -8 + k * 5.2, 9, -8 + k * 5.2, 1.1, INK); });
      [-9, 5.8].forEach(function (x) { c.beginPath(); c.rect(x, -8, 3.2, 16); put(c, '#a56e36', 1); }); c.restore();
      disc(c, 0, -0.3, 5); put(c, '#fff0c4', 1.3); c.font = '700 9.5px "Zilla Slab", Georgia, serif'; c.textAlign = 'center'; c.fillStyle = '#b8321f'; c.fillText('?', 0, 3);
    } else {
      c.beginPath(); c.arc(0, -8, 3.6, Math.PI, 0); ink(c, 3.4, INK); ink(c, 1.4, '#dfe8e4');
      rr(c, -9, -7.5, 18, 15, 3); ink(c, 3, INK); c.save(); c.clip(); c.fillStyle = '#4fb07c'; c.fillRect(-9, -8, 18, 16); c.fillStyle = '#86d6a4'; c.fillRect(-9, -8, 18, 4.4); c.fillStyle = '#358a5c'; c.fillRect(-9, 4.6, 18, 4); c.restore();
      line(c, -9, -3.2, 9, -3.2, 1.1, INK); cross(c, 0, 0.1, 1.7, 4.8, 1); put(c, '#ffffff', 1.2);
    }
  }
  // a crate going up in flames: it blackens, sags and is gone
  function drawChar(c, b) {
    var f = Math.floor(b.life / 0.085), k = Math.min(1, f / 8), g = 7.5;
    c.save(); c.translate(b.x, b.y);
    c.save(); c.translate(0, g); c.scale(1 - k * 0.18, 1 - k * 0.72); c.translate(0, -g); crate(c, b.kind === 1); rr(c, -9, -8, 18, 15.5, 3); c.fillStyle = 'rgba(30,12,8,' + (0.2 + 0.7 * k).toFixed(2) + ')'; c.fill(); c.restore();
    if (f < 9) { flames(c, [{ l: -9, gl: g, r: -1, gr: g, x: -5, gc: g, h: 17 - f, lean: -1 }, { l: 0, gl: g, r: 9, gr: g, x: 5, gc: g, h: 19 - f, lean: 1 }, { l: -6, gl: g, r: 6, gr: g, x: 0, gc: g, h: 27 - f * 1.8, lean: 0 }], f, 1); }
    c.restore();
  }
  DRAW.char = drawChar;
  // the paper cocktail umbrella that lets a crate down
  function umbrella(c, n) {
    var k, w = 19, tip = -43, a = [-0.05, 0, 0.05, 0][n % 4]; c.save(); c.rotate(a); line(c, 0, -7, 0, tip, 3, INK); line(c, 0, -7, 0, tip, 1.3, '#ecd2a0');
    for (k = 0; k < 6; k++) { var x0 = -w + k * w / 3, x1 = x0 + w / 3; c.beginPath(); c.moveTo(0, tip); c.quadraticCurveTo(x0 * 0.62, tip + 5, x0, -24); c.quadraticCurveTo((x0 + x1) / 2, -21, x1, -24); c.quadraticCurveTo(x1 * 0.62, tip + 5, 0, tip); c.closePath(); put(c, ['#f0604c', '#ffd66a', '#f0604c', '#fff0d0', '#f0604c', '#ffd66a'][k], 1.3); }
    disc(c, 0, tip - 1, 1.8); put(c, '#d2452f', 1); c.restore();
  }

  // ---------- gas and beer ----------
  // the stink bomb's cloud, all its puffs run together: P is [x, y, r, ...]. Drawn solid; the caller thins it.
  function gas(c, P, n) {
    var i, k; lumps(c, P, '#7fae3c', 2.2, '#33491a'); lumps(c, K.shift(P, -0.16, -0.24, 0.66), '#a9d552', 0); lumps(c, K.shift(P, -0.28, -0.4, 0.28), '#d6f08a', 0);
    for (i = 0; i < P.length; i += 9) { k = (n + i) % 10; var x = P[i] - 4, y = P[i + 1] - P[i + 2] * 0.7 - k * 1.6; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 5, y - 4, x, y - 8); c.quadraticCurveTo(x - 5, y - 12, x, y - 16); ink(c, 3.4, '#33491a'); ink(c, 1.5, '#d6f08a'); }
  }
  /* The flood: beer or porter to y, from x0 to x1 and down to bot. A swell behind, flat bands darker on
     the way down, an ink line, and a head of froth that bobs on the beat. n: the beat, t: the slow clock. */
  function flood(c, F, y, x0, x1, bot, t, n) {
    var x, k;
    function top(px) { return y + Math.sin(px / 38 + t) * 2.4 + Math.sin(px / 17 - t * 1.4) * 1.1; }
    function band(d, col, wob) { c.beginPath(); c.moveTo(x0, bot); for (x = x0; x <= x1 + 12; x += 12) { c.lineTo(x, d ? y + d + Math.sin(x / 61 + t * 0.6 + d) * wob : top(x)); } c.lineTo(x1 + 12, bot); c.closePath(); c.fillStyle = col; c.fill(); }
    c.beginPath(); c.moveTo(x0, bot); for (x = x0; x <= x1 + 12; x += 12) { c.lineTo(x, y - 7 + Math.sin(x / 57 - t * 0.7) * 3.4 + Math.sin(x / 23 + t * 0.5) * 1.3); } c.lineTo(x1 + 12, bot); c.closePath(); ink(c, 2.6, INK); c.fillStyle = F.back; c.fill();
    band(0, F.top, 0); band(24, F.mid, 4); band(62, F.low, 5);
    var P = [];                                         // the head: lumps along the top
    for (x = Math.floor(x0 / 11) * 11; x <= x1 + 11; x += 11) { k = Math.abs(Math.round(x / 11)); P.push(x + Math.sin(k * 1.7) * 3, top(x) - 0.6, 5 + (k * 7 % 5) * 0.75 + ((n >> 2) + k) % 3 * 0.45); }
    lumps(c, P, F.head, 2, INK); c.save(); c.beginPath(); c.moveTo(x0, bot); for (x = x0; x <= x1 + 12; x += 12) { c.lineTo(x, top(x) + 3.4); } c.lineTo(x1 + 12, bot); c.closePath(); c.clip(); c.fillStyle = F.top; c.fillRect(x0, y - 6, x1 - x0 + 24, 36); band(24, F.mid, 4); c.restore();
    c.beginPath(); for (x = x0; x <= x1 + 12; x += 12) { if (x > x0) { c.lineTo(x, top(x) + 3.4); } else { c.moveTo(x, top(x) + 3.4); } } ink(c, 1.5, F.shade);
    lumps(c, K.shift(P, -0.12, -0.3, 0.45), '#ffffff', 0);
  }

  window.CoEffects = {
    PAL: PAL, DRAW: DRAW, bang: bang, flames: flames, fireball: fireball, curry: curry, cone: cone, coneMark: coneMark, sight: sight, CONE: CONE,
    mine: mine, froth: froth, cask: cask, crate: crate, umbrella: umbrella, gas: gas, flood: flood
  };
})();
