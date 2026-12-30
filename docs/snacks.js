/* Chucking Out Time: the snacks, drawn as cartoon characters.

   Each snack is a body with noodle arms and legs, mitts, boots and a hat made from something
   behind the bar, inked with a dark line. The hat and boots are in the squad's colour.

   They move the way a drawn cartoon does. Every move is a list of drawings, each one held for a
   beat (BEAT ms, twelve a second) and then swapped for the next. Walking, jumping and landing
   have a drawing in between as well (between()), since those are watched the closest. A
   drawing is a pose: where the feet and hands are, how the body is squashed and tipped, and the
   face. pick() chooses the drawing for what the snack is doing, draw() puts it on the canvas.

   Drawing only: the rules (game.js) never see any of this. Everything here is laid out for a snack
   facing right, its middle at 0, 0 and the floor at y 9; draw() turns it round to face left. */
(function () {
  'use strict';

  var INK = '#26140f', TAU = Math.PI * 2, BEAT = 83, FLOOR = 9;
  var SEAT = 3.9, BIG = 0.94;          // the height the body is carried at, on its legs, and its size

  // ---------- colours ----------
  var mixed = {};
  function mix(a, b, t) {
    var k = a + b + t;
    if (mixed[k]) { return mixed[k]; }
    var i, o = '#';
    for (i = 1; i < 7; i += 2) { o += ('0' + Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16)).slice(-2); }
    return (mixed[k] = o);
  }

  // ---------- the four casts ----------
  /* base, shade and light are the three flat tones each body is painted in; limb is the colour of
     its arms and legs; top is the height of the crown of the head, where the hat sits. */
  var CAST = {
    eggs: { base: '#fbf0d6', shade: '#dcbf8b', light: '#ffffff', limb: '#ecd7a8', cheek: '#f2a48c', top: -12, half: 7.7, mid: -3.2 },
    olives: { base: '#9cbd42', shade: '#66862a', light: '#dcee9a', limb: '#7f9f35', cheek: '#c9d65a', top: -12.4, half: 7.2, mid: -3.6 },
    scotch: { base: '#dd9a43', shade: '#a8651f', light: '#f8ca80', limb: '#bb7a2e', cheek: '#f08a4e', top: -11.4, half: 8.4, mid: -3.1 },
    cheese: { base: '#ffa92e', shade: '#e2760c', light: '#ffe08a', limb: '#f28d1c', cheek: '#ff7a3c', top: -11.6, half: 8.5, mid: -3.1 }
  };
  var bodies = {};
  function body(cast) {
    if (bodies[cast]) { return bodies[cast]; }
    var p = new Path2D(), i, a, r, n;
    if (cast === 'eggs') {
      p.moveTo(0, -12.2);
      p.bezierCurveTo(4.9, -12.2, 7.9, -5.2, 7.9, -1); p.bezierCurveTo(7.9, 3.4, 4.7, 5.6, 0, 5.6);
      p.bezierCurveTo(-4.7, 5.6, -7.9, 3.4, -7.9, -1); p.bezierCurveTo(-7.9, -5.2, -4.9, -12.2, 0, -12.2);
    } else if (cast === 'olives') { p.ellipse(0, -3.5, 7.2, 9.2, 0, 0, TAU); }
    else {
      n = cast === 'cheese' ? 9 : 20;
      for (i = 0; i <= n * 6; i++) {
        a = i / (n * 6) * TAU;
        r = cast === 'cheese' ? 7.7 + 1.35 * Math.abs(Math.sin(a * n / 2)) : 8.4 + 0.24 * Math.sin(a * n) + 0.25 * Math.sin(a * 3 + 1);
        if (i) { p.lineTo(Math.cos(a) * r, -3.1 + Math.sin(a) * r); } else { p.moveTo(Math.cos(a) * r, -3.1 + Math.sin(a) * r); }
      }
    }
    p.closePath();
    return (bodies[cast] = p);
  }

  // ---------- drawing bits ----------
  function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
  function oval(c, x, y, rx, ry, a) { c.beginPath(); c.ellipse(x, y, rx, ry, a || 0, 0, TAU); }
  function ink(c, w, path) { c.strokeStyle = INK; c.lineWidth = w || 1.25; c.lineJoin = 'round'; c.lineCap = 'round'; if (path) { c.stroke(path); } else { c.stroke(); } }
  function noodle(c, x0, y0, x1, y1, bend, col, w) {
    var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) || 1;
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 - dy / L * bend, (y0 + y1) / 2 + dx / L * bend, x1, y1);
    c.strokeStyle = INK; c.lineWidth = w + 2; c.stroke();
    c.strokeStyle = col; c.lineWidth = w; c.stroke();
  }
  // a mitt: shut, open with its fingers out, or pointing. a: which way it points
  function mitt(c, x, y, a, kind) {
    c.save(); c.translate(x, y); c.rotate(a || 0);
    c.fillStyle = '#fff6e2';
    if (kind === 'open') {
      c.beginPath();
      [[2.6, -1.9], [3.3, 0], [2.6, 1.9]].forEach(function (f) { c.moveTo(0, 0); c.lineTo(f[0], f[1]); });
      c.moveTo(0, 0); c.lineTo(0.4, -2.9);
      c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); c.strokeStyle = '#fff6e2'; c.lineWidth = 1.4; c.stroke();
      disc(c, 0, 0, 1.9); c.fill();
    } else if (kind === 'fist') {      // a big one, balled up, knuckles to the front
      c.beginPath(); c.moveTo(-3.2, 0); c.arcTo(-3.2, -3.4, 0, -3.4, 2.9); c.arcTo(3.6, -3.4, 3.6, 0, 2.9); c.arcTo(3.6, 3.4, 0, 3.4, 2.9); c.arcTo(-3.2, 3.4, -3.2, 0, 2.9); c.closePath(); c.fill(); ink(c, 1.3);
      c.beginPath(); c.moveTo(3.2, -1.2); c.lineTo(1.5, -1.2); c.moveTo(3.4, 0.7); c.lineTo(1.7, 0.7); c.moveTo(-0.6, 3); c.quadraticCurveTo(-1.6, 0.8, 0.4, -0.2); ink(c, 0.8);
    } else if (kind === 'point') {
      disc(c, 0, 0, 2.2); c.fill(); ink(c, 1.1);
      c.beginPath(); c.moveTo(1, -0.4); c.lineTo(5, -0.4); c.strokeStyle = INK; c.lineWidth = 2.9; c.stroke(); c.strokeStyle = '#fff6e2'; c.lineWidth = 1.4; c.stroke();
    } else {
      disc(c, 0, 0, 2.35); c.fill(); ink(c, 1.1);
      c.beginPath(); c.arc(0.7, -0.5, 1.1, -0.4, 1.7); ink(c, 0.7);
    }
    c.restore();
  }
  // a boot, its sole at 0, 0, the toe to the right
  function boot(c, x, y, a, col) {
    c.save(); c.translate(x, y); c.rotate(a || 0);
    c.beginPath(); c.moveTo(-2.3, -3.6); c.lineTo(0.9, -3.6); c.quadraticCurveTo(1.1, -2.6, 2.5, -2.4); c.quadraticCurveTo(4.6, -2, 4.4, 0); c.lineTo(-2.5, 0); c.closePath();
    c.fillStyle = col; c.fill(); ink(c, 1.2);
    c.beginPath(); c.moveTo(-2.4, -0.35); c.lineTo(4.3, -0.35); c.strokeStyle = mix(col, INK, 0.6); c.lineWidth = 0.9; c.stroke();
    c.restore();
  }

  // ---------- hats: each from behind the bar, in the squad's colour ----------
  function hat(c, cast, col, flap) {
    var dk = mix(col, INK, 0.38), lt = mix(col, '#ffffff', 0.45), i;
    if (cast === 'eggs') {               // the lid off the pickling jar
      c.save(); c.translate(0.2, -11); c.rotate(-0.09);
      c.beginPath(); c.moveTo(-5.9, 0.7); c.lineTo(-5.6, -3); c.quadraticCurveTo(-5.4, -3.9, -4.4, -3.9); c.lineTo(4.4, -3.9); c.quadraticCurveTo(5.4, -3.9, 5.6, -3); c.lineTo(5.9, 0.7); c.quadraticCurveTo(0, 2.3, -5.9, 0.7); c.closePath();
      c.fillStyle = col; c.fill(); ink(c, 1.25);
      c.strokeStyle = dk; c.lineWidth = 0.7; c.beginPath(); for (i = -4; i <= 4; i += 2) { c.moveTo(i, -2); c.lineTo(i * 1.03, 0.6); } c.stroke();
      c.strokeStyle = lt; c.lineWidth = 0.9; c.beginPath(); c.moveTo(-4, -3); c.lineTo(1.2, -3); c.stroke();
      c.restore();
    } else if (cast === 'olives') {      // a strip of bar towel tied round the head, the ends flying; the pimento pokes out on top
      c.fillStyle = '#e0402e'; oval(c, 0.2, -12.2, 3.1, 1.8); c.fill(); ink(c, 1.1);
      c.fillStyle = '#ff8a6c'; oval(c, 1, -12.7, 1.1, 0.5); c.fill();
      [[-13.2, -9.6 + flap * 1.5, 1.2], [-12, -6 + flap * 2.1, -0.4]].forEach(function (t) {
        c.beginPath(); c.moveTo(-6.2, -8.8); c.quadraticCurveTo(-9.6, -9 - flap * 1.5 + t[2], t[0], t[1]); c.lineTo(t[0] + 0.8, t[1] + 2.3); c.quadraticCurveTo(-9, -6.4 - flap + t[2], -5.8, -7); c.closePath();
        c.fillStyle = dk; c.fill(); ink(c, 1);
      });
      c.beginPath(); c.moveTo(-6.4, -9.2); c.quadraticCurveTo(0.6, -7, 6.2, -9.7); c.lineTo(6.9, -6.9); c.quadraticCurveTo(0.6, -4.4, -7.1, -6.4); c.closePath();
      c.fillStyle = col; c.fill(); ink(c, 1.2);
      c.strokeStyle = lt; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-5.6, -7.9); c.quadraticCurveTo(0.6, -5.9, 6.1, -8.3); c.stroke();
      c.fillStyle = dk; disc(c, -6.5, -7.9, 1.6); c.fill(); ink(c, 1);
    } else if (cast === 'scotch') {      // a tam o' shanter, being a Scotch egg
      c.save(); c.translate(-0.4, -10.3); c.rotate(-0.13 + flap * 0.03);
      var tam = new Path2D('M-6.6 0.8C-11 -0.6 -9.6 -5.2 -1 -5C8.6 -4.8 9.8 -1.6 6.6 0.8Z');
      c.fillStyle = col; c.fill(tam); c.save(); c.clip(tam);
      c.strokeStyle = dk; c.lineWidth = 1; c.beginPath(); for (i = -9; i <= 9; i += 4) { c.moveTo(i, -6); c.lineTo(i + 1.4, 2); } c.moveTo(-11, -2.3); c.lineTo(11, -2.3); c.stroke();
      c.strokeStyle = lt; c.lineWidth = 0.5; c.beginPath(); for (i = -7.4; i <= 9; i += 4) { c.moveTo(i, -6); c.lineTo(i + 1.4, 2); } c.moveTo(-11, -0.9); c.lineTo(11, -0.9); c.stroke();
      c.restore(); ink(c, 1.25, tam);
      c.beginPath(); c.moveTo(-6.7, 0.2); c.quadraticCurveTo(0, 2, 6.7, 0.2); c.lineTo(6.5, 2.1); c.quadraticCurveTo(0, 3.7, -6.5, 2.1); c.closePath(); c.fillStyle = dk; c.fill(); ink(c, 1);
      c.fillStyle = '#fff6e2'; disc(c, -0.6, -5.9, 1.9); c.fill(); ink(c, 1);
      c.restore();
    } else {                             // a crown cap for a tin hat
      c.save(); c.translate(0, -9.6); c.rotate(0.06);
      c.beginPath(); c.moveTo(-7.6, 0.6); c.lineTo(-5.9, -3.9); c.quadraticCurveTo(-5.5, -4.9, -4.3, -4.9); c.lineTo(4.3, -4.9); c.quadraticCurveTo(5.5, -4.9, 5.9, -3.9); c.lineTo(7.6, 0.6);
      for (i = 0; i < 6; i++) { c.quadraticCurveTo(7.6 - i * 2.533 - 1.27, 3, 7.6 - (i + 1) * 2.533, 0.6); }
      c.closePath(); c.fillStyle = col; c.fill(); ink(c, 1.25);
      c.strokeStyle = dk; c.lineWidth = 0.8; c.beginPath(); for (i = 1; i < 6; i++) { c.moveTo(7.6 - i * 2.533, 0.4); c.lineTo((7.6 - i * 2.533) * 0.8, -3); } c.stroke();
      c.strokeStyle = lt; c.lineWidth = 1; c.beginPath(); c.moveTo(-4.2, -3.8); c.lineTo(0.8, -3.8); c.stroke();
      c.restore();
    }
  }

  // ---------- faces ----------
  /* eyes: open, wide, half (lids down), shut, happy, wince, x, scared, cross
     mouth: smile, grin, o, yawn, grit, flat, frown, laugh, wobble, puff, smirk
     px, py: where the pupils look, -1 to 1. brow: how far the brows tip in (cross) or out (worried) */
  function eyesArt(c, p) {
    var kind = p.eyes, E = [[0.5, -5.1, 2.5, 3.1], [5.1, -5.2, 2.1, 2.8]], i, e, s, big = kind === 'wide' || kind === 'scared' ? 1.16 : 1;
    if (kind === 'shut' || kind === 'happy' || kind === 'wince' || kind === 'x') {
      c.beginPath();
      for (i = 0; i < 2; i++) {
        e = E[i]; s = e[2] * 0.95;
        if (kind === 'shut') { c.moveTo(e[0] - s, e[1]); c.quadraticCurveTo(e[0], e[1] + 1.9, e[0] + s, e[1]); }
        else if (kind === 'happy') { c.moveTo(e[0] - s, e[1] + 1); c.quadraticCurveTo(e[0], e[1] - 2.6, e[0] + s, e[1] + 1); }
        else if (kind === 'wince') { var d = i ? -1 : 1; c.moveTo(e[0] - s * 0.8 * d, e[1] - 1.7); c.lineTo(e[0] + s * 0.8 * d, e[1]); c.lineTo(e[0] - s * 0.8 * d, e[1] + 1.7); }
        else { c.moveTo(e[0] - 1.7, e[1] - 1.8); c.lineTo(e[0] + 1.7, e[1] + 1.8); c.moveTo(e[0] + 1.7, e[1] - 1.8); c.lineTo(e[0] - 1.7, e[1] + 1.8); }
      }
      ink(c, 1.35);
    } else {
      for (i = 1; i >= 0; i--) {
        e = E[i];
        oval(c, e[0], e[1], e[2] * big, e[3] * big); c.fillStyle = '#ffffff'; c.fill();
        c.save(); c.clip();
        var pr = kind === 'scared' ? 0.75 : 1.35, qx = e[0] + 0.7 + (p.px || 0) * 1.1, qy = e[1] + 0.3 + (p.py || 0) * 1.4;
        c.fillStyle = '#1b0f0b'; oval(c, qx, qy, pr, pr * 1.25); c.fill();
        c.fillStyle = '#ffffff'; disc(c, qx + 0.45, qy - 0.65, pr * 0.36); c.fill();
        if (kind === 'half') { c.fillStyle = p.lid; c.fillRect(e[0] - 4, e[1] - 5, 8, 4.7); c.beginPath(); c.moveTo(e[0] - 4, e[1] - 0.3); c.lineTo(e[0] + 4, e[1] - 0.3); ink(c, 1); }
        c.restore();
        oval(c, e[0], e[1], e[2] * big, e[3] * big); ink(c, 1.1);
      }
    }
    var b = p.brow || 0, up = (p.lift || 0) + (kind === 'wide' || kind === 'scared' ? 1.1 : 0);
    if (b || up) {
      c.beginPath();
      c.moveTo(E[0][0] - 2.3, E[0][1] - 3.9 - up - b * 0.9); c.lineTo(E[0][0] + 1.7, E[0][1] - 3.9 - up + b * 0.9);
      c.moveTo(E[1][0] - 1.4, E[1][1] - 3.8 - up + b * 0.9); c.lineTo(E[1][0] + 1.9, E[1][1] - 3.8 - up - b * 0.9);
      ink(c, 1.5);
    }
  }
  function mouthArt(c, p) {
    var m = p.mouth, x = 3.1, y = 0.6;
    if (m === 'laugh' || m === 'yawn' || m === 'o') {
      var g = new Path2D();
      if (m === 'laugh') { g.moveTo(x - 3.6, y - 1); g.quadraticCurveTo(x, y - 0.3, x + 3.4, y - 1.1); g.quadraticCurveTo(x + 2.8, y + 3.7, x - 0.2, y + 3.7); g.quadraticCurveTo(x - 3.2, y + 3.6, x - 3.6, y - 1); g.closePath(); }
      else { g.ellipse(x, y + 0.9, m === 'yawn' ? 2.4 : 1.6, m === 'yawn' ? 3 : 1.9, 0, 0, TAU); }
      c.fillStyle = '#5a1410'; c.fill(g); c.save(); c.clip(g);
      c.fillStyle = '#f0705c'; oval(c, x, y + (m === 'o' ? 2.6 : 3.8), 2, 1.5); c.fill();
      if (m === 'laugh') { c.fillStyle = '#ffffff'; c.fillRect(x - 4, y - 1.6, 8, 1.6); }
      c.restore(); ink(c, 1.1, g); return;
    }
    if (m === 'grin' || m === 'grit') {
      c.beginPath();
      if (m === 'grin') { c.moveTo(x - 3.4, y - 0.7); c.quadraticCurveTo(x, y + 0.5, x + 3.2, y - 0.9); c.quadraticCurveTo(x + 2.3, y + 2.7, x - 0.1, y + 2.7); c.quadraticCurveTo(x - 2.8, y + 2.6, x - 3.4, y - 0.7); }
      else { c.moveTo(x - 3, y - 0.8); c.lineTo(x + 2.8, y - 0.8); c.quadraticCurveTo(x + 3.7, y + 0.5, x + 2.8, y + 1.8); c.lineTo(x - 3, y + 1.8); c.quadraticCurveTo(x - 3.9, y + 0.5, x - 3, y - 0.8); }
      c.closePath(); c.fillStyle = '#ffffff'; c.fill(); ink(c, 1.1);
      c.beginPath(); [-1.5, 0.1, 1.6].forEach(function (d) { c.moveTo(x + d, y - 0.5); c.lineTo(x + d, y + 1.7); }); if (m === 'grit') { c.moveTo(x - 3, y + 0.5); c.lineTo(x + 3, y + 0.5); } ink(c, 0.6);
      return;
    }
    c.beginPath();
    if (m === 'flat') { c.moveTo(x - 2, y + 0.6); c.lineTo(x + 1.9, y + 0.4); }
    else if (m === 'frown') { c.moveTo(x - 2.4, y + 1.7); c.quadraticCurveTo(x, y - 1, x + 2.3, y + 1.6); }
    else if (m === 'wobble') { c.moveTo(x - 2.8, y + 0.8); c.quadraticCurveTo(x - 2, y - 0.6, x - 1.2, y + 0.7); c.quadraticCurveTo(x - 0.4, y + 1.9, x + 0.5, y + 0.7); c.quadraticCurveTo(x + 1.3, y - 0.5, x + 2.3, y + 0.7); }
    else if (m === 'puff') { c.moveTo(x - 0.9, y + 0.3); c.lineTo(x + 0.9, y + 0.9); c.moveTo(x + 0.9, y + 0.3); c.lineTo(x - 0.9, y + 0.9); }
    else if (m === 'smirk') { c.moveTo(x - 2, y + 0.9); c.quadraticCurveTo(x + 1.2, y + 1.4, x + 2.7, y - 0.6); }
    else { c.moveTo(x - 2.6, y - 0.1); c.quadraticCurveTo(x, y + 2.6, x + 2.6, y - 0.3); }
    ink(c, 1.3);
  }

  // what makes each one the snack it is, painted inside its outline
  function skin(c, cast, C) {
    var P = body(cast), i;
    c.fillStyle = C.shade; c.fill(P);
    c.save(); c.clip(P);
    c.save(); c.translate(1.5, -1.9); c.fillStyle = C.base; c.fill(P); c.restore();          // lit from the front and above: a crescent of shade is left behind it
    if (cast === 'eggs') {
      c.fillStyle = '#6b4a2a'; [[-5.2, 1.6, 0.75], [-3.4, 3.4, 0.6], [5.8, 2.6, 0.6]].forEach(function (s) { disc(c, s[0], s[1], s[2]); c.fill(); });          // peppercorns off the jar
    } else if (cast === 'scotch') {
      var CR = [[-1, 3.6], [6.6, 1.4], [-3, -9], [3.6, 4], [6.6, -7.4], [-5.6, -7.2], [-2.8, 1.4], [0.6, -10]];
      for (i = 0; i < CR.length; i++) { c.fillStyle = i % 2 ? C.light : C.shade; disc(c, CR[i][0], CR[i][1], 0.85); c.fill(); }
      c.fillStyle = '#a65a48'; disc(c, -8, -4.4, 5); c.fill(); ink(c, 1);          // the bite out of the back: meat, white, yolk
      c.fillStyle = '#fffaf0'; disc(c, -8.4, -4.4, 3.6); c.fill();
      c.fillStyle = '#ffbf3a'; disc(c, -8.7, -4.4, 2.2); c.fill();
    } else if (cast === 'cheese') {
      var DU = [[-5.4, 1.2], [-3, 3.8], [6.2, 2], [-6, -4.4], [-2.6, -8], [7, -3.4], [0.4, 4.4]];
      for (i = 0; i < DU.length; i++) { c.fillStyle = i % 2 ? C.light : C.shade; disc(c, DU[i][0], DU[i][1], i % 2 ? 0.8 : 1); c.fill(); }
    }
    c.fillStyle = C.light; c.globalAlpha *= 0.85;
    oval(c, -4.1, -6.4, 1.2, 2.5, 0.5); c.fill(); disc(c, -5.3, -2.6, 0.7); c.fill();
    c.restore();
  }

  // ---------- poses ----------
  /* nf, ff: near and far foot [x, y, turn]. nh, fh: near and far hand [x, y, turn, kind].
     nb, fb: how far each arm bows out. bx, by, br, sx, sy: the body's place, tip and squash.
     x, y, rot, pv: the whole figure's. hx, hy, hr: the hat's own shift. */
  var REST = {
    x: 0, y: 0, rot: 0, pv: 8, bx: 0, by: 0, br: 0, sx: 1, sy: 1, hx: 0, hy: 0, hr: 0, flap: 0,
    nf: [-3.4, FLOOR, 0], ff: [2.4, FLOOR, 0], nh: [-8.2, 3.4, 1.4], fh: [8.6, 3, 1.7], nb: 1.6, fb: -1.6,
    eyes: 'open', mouth: 'smile', brow: 0, lift: 0, px: 0, py: 0
  };
  function pose() {
    var o = {}, i, k;
    for (k in REST) { o[k] = REST[k]; }
    for (i = 0; i < arguments.length; i++) { if (arguments[i]) { for (k in arguments[i]) { o[k] = arguments[i][k]; } } }
    return o;
  }
  // the drawing part of the way from one to another: places and turns go across, a face or a kind of hand is one or the other
  function between(a, b, k) {
    var o = {}, i;
    function mid(p, q) { return typeof p === 'number' && typeof q === 'number' ? p + (q - p) * k : k < 0.5 ? p : q; }
    for (i in a) { o[i] = Array.isArray(a[i]) && Array.isArray(b[i]) ? (k < 0.5 ? a[i] : b[i]).map(function (v, j) { return mid(a[i][j] === undefined ? v : a[i][j], b[i][j] === undefined ? v : b[i][j]); }) : mid(a[i], b[i]); }
    for (i in b) { if (!(i in o)) { o[i] = b[i]; } }
    return o;
  }
  // a move: a list of [beats, drawing]. at() finds the one showing after so many beats (null once it is over)
  function at(list, n, loop) {
    var t = 0, i;
    for (i = 0; i < list.length; i++) { t += list[i][0]; }
    if (n < 0 || (!loop && n >= t)) { return null; }
    n = n % t;
    for (i = 0; i < list.length; i++) { if (n < list[i][0]) { return list[i][1]; } n -= list[i][0]; }
    return null;
  }

  var BREATHE = [0, 0, 0.25, 0.5, 0.75, 0.75, 0.75, 0.5, 0.25, 0].map(function (d) { return { by: d, sx: 1 + d * 0.03, sy: 1 - d * 0.035, nh: [-8.2 - d * 0.3, 3.4 + d * 0.7, 1.4], fh: [8.6 + d * 0.3, 3 + d * 0.7, 1.7] }; });

  // things they do to pass the time, when it is somebody else's go
  var FIDGET = {
    look: [[4, { px: -1.3, br: -0.05 }], [7, { px: -1.5, br: -0.07 }], [1, { eyes: 'shut' }], [8, { px: 1.2, br: 0.05 }], [1, { eyes: 'shut' }]],
    tap: (function () {
      var o = [], i;
      for (i = 0; i < 9; i++) { o.push([2, { eyes: 'half', mouth: 'flat', nh: [-5.4, 2.4, 0], fh: [6.4, 2.4, 3], nb: 4.4, fb: -4.4, ff: [2.6, FLOOR, i % 2 ? -0.55 : 0] }]); }
      return o;
    })(),
    yawn: [[2, { eyes: 'half', mouth: 'flat', by: 0.6, sy: 0.95, sx: 1.04 }], [2, { eyes: 'shut', mouth: 'o', nh: [-10, -4, -2, 'open'], fh: [10, -5, -1.2, 'open'], sy: 1.05, sx: 0.97 }],
      [9, { eyes: 'shut', mouth: 'yawn', nh: [-9.6, -12, -1.9, 'open'], fh: [9.8, -12.4, -1.3, 'open'], sy: 1.12, sx: 0.93, by: -0.4, lift: 1 }], [2, { eyes: 'shut', mouth: 'puff', nh: [-10, -2, 0], fh: [10, -2, 0], sy: 0.94, sx: 1.05 }], [4, { eyes: 'half', mouth: 'smile' }]],
    hat: [[2, { nh: [-7.6, -8, -1], nb: 4, py: -1 }], [2, { nh: [-5.8, -11, -0.6], nb: 4.4, py: -1.2, hx: 0.5, hr: 0.1 }], [2, { nh: [-5.4, -12.6, -0.6], nb: 4.4, hy: -2.4, hr: -0.14, py: -1.3, lift: 0.8 }],
      [3, { nh: [-5.8, -10.8, -0.6], nb: 4.4, hy: 0.5, sy: 0.96, sx: 1.03, eyes: 'shut' }], [5, { mouth: 'grin', eyes: 'happy' }]],
    flex: (function () {
      var a = { eyes: 'cross', mouth: 'grin', brow: 1, nh: [-10.4, -6.4, -1.4], fh: [10.4, -6.4, -1.7], nb: -4.4, fb: 4.4, sy: 1.04, sx: 0.99 }, b = { eyes: 'cross', mouth: 'grit', brow: 1.2, nh: [-8.6, -8.8, -1.1], fh: [8.8, -8.8, -2], nb: -5, fb: 5, sy: 0.95, sx: 1.07, by: 0.6 };
      return [[3, a], [3, b], [3, a], [3, b], [3, a], [5, b]];
    })(),
    scuff: (function () {
      var o = [], i;
      for (i = 0; i < 4; i++) { o.push([2, { px: 0.4, py: 1.3, mouth: 'smirk', nh: [-7, 4.6, 1.2], ff: [5.2, FLOOR - 0.4, -0.35], br: 0.05 }]); o.push([2, { px: 0.4, py: 1.3, mouth: 'smirk', nh: [-7, 4.6, 1.2], ff: [1.2, FLOOR - 0.2, 0.3], br: -0.03 }]); }
      return o;
    })()
  };
  var HABITS = { eggs: ['look', 'yawn', 'hat', 'look', 'scuff'], olives: ['flex', 'look', 'tap', 'flex', 'hat'], scotch: ['tap', 'hat', 'yawn', 'look', 'tap'], cheese: ['scuff', 'look', 'hat', 'flex', 'yawn'] };

  /* The walk: eight drawings to two steps, and one between each and the next. The near foot goes through FOOT in order and the far one
     is half way round from it. While a foot is down it goes back at the speed of the floor. */
  var FOOT = [[5.6, 8.5, -0.38], [3, FLOOR, 0], [0.3, FLOOR, 0], [-2.4, FLOOR, 0.05], [-5, 8.5, 0.5], [-4.9, 6, 0.95], [-0.8, 4.9, 0.4], [3.6, 6.2, -0.25]];
  var STRIDE = 1.35;                   // how far the floor goes by for each drawing
  var WALK = []; FOOT.map(function (f, i) {
    var g = FOOT[(i + 4) % 8], s = Math.cos(i / 8 * TAU), up = [0.5, 1.3, 0.1, -1, 0.5, 1.3, 0.1, -1][i];
    return { nf: f, ff: [g[0] - 0.6, g[1], g[2]], by: up, sx: 1 + up * 0.045, sy: 1 - up * 0.05, br: 0.07 + 0.035 * s, nh: [-4 - 5.2 * s, 2.6 - 1.7 * Math.abs(s), 1.2 + s], fh: [5 + 4.6 * s, 2 - 1.9 * Math.abs(s), 1.2 - s], nb: 1.8 + s, fb: -2, hy: -up * 0.45, flap: -up, mouth: 'smile', px: 0.5 };
  }).forEach(function (p, i, all) { WALK.push(p, between(p, all[(i + 1) % 8], 0.5)); });

  var LAND = [[1, { sx: 1.3, sy: 0.68, nh: [-11, 4.6, 2.6, 'open'], fh: [11, 4.6, 0.5, 'open'], nf: [-5, FLOOR, 0], ff: [4.4, FLOOR, 0], eyes: 'wince', mouth: 'grit', hy: 1.4, flap: 2 }],
    [1, { sx: 1.16, sy: 0.82, nh: [-10.4, 2, 2.4, 'open'], fh: [10.4, 2, 0.7, 'open'], nf: [-4.4, FLOOR, 0], ff: [3.8, FLOOR, 0], eyes: 'shut', mouth: 'grit', hy: -2, flap: 1 }],
    [1, { sx: 0.93, sy: 1.08, nh: [-8.8, 0, 2], fh: [9, 0, 1], hy: -1.2, flap: -1 }], [1, { sx: 1.03, sy: 0.97 }]];
  var LEAP = [{ sx: 0.9, sy: 1.12, br: 0.08, nh: [-8, 4.4, 1.2], fh: [8.6, -10, -1, 'open'], nf: [-5, 9.4, 0.8], ff: [1.4, 9, 0.5], mouth: 'grin', py: -1, lift: 0.8, flap: 2, hy: 0.4 },
    { sx: 0.93, sy: 1.08, br: 0.08, nh: [-8.4, 3.4, 1.2], fh: [8.8, -9.4, -1, 'open'], nf: [-5, 9, 0.9], ff: [1.8, 8.4, 0.4], mouth: 'grin', py: -1, lift: 0.8, flap: 1.4 }];
  var HANG = [{ nh: [-9.6, -3.4, -2.6, 'open'], fh: [9.8, -4, -0.6, 'open'], nf: [-3.6, 7, 0.35], ff: [3, 6.4, -0.1], mouth: 'o', eyes: 'wide', hy: -1.4 }];
  var FALL = [{ sx: 0.95, sy: 1.06, nh: [-9.4, -9.4, -2, 'open'], fh: [9.4, -10.4, -1.1, 'open'], nf: [-4.6, 8.4, 0.3], ff: [4, 9.4, -0.35], mouth: 'o', eyes: 'wide', py: 1.2, hy: -2.4, flap: -2 },
    { sx: 0.95, sy: 1.06, nh: [-10.6, -6.6, -2.4, 'open'], fh: [10.6, -7.4, -0.7, 'open'], nf: [-3.6, 9.4, 0.1], ff: [4.8, 8.2, -0.5], mouth: 'o', eyes: 'wide', py: 1.2, hy: -3, flap: -1 }];
  var TUCK = { pv: -2, nf: [-1.6, 6, 0.4], ff: [3.4, 5.8, 0.2], nh: [-1.4, 4.4, 0.3], fh: [6, 3.6, 2.6], nb: 3, fb: -2, sx: 1.05, sy: 0.92, eyes: 'happy', mouth: 'grin', flap: 2 };
  var TUMBLE = [0, 1, 2, 3].map(function (i) {
    var a = i * TAU / 4;
    return { pv: -2, nh: [-9.4 + 2 * Math.cos(a), -5 + 5 * Math.sin(a), -2 + Math.sin(a), 'open'], fh: [9.6 + 2 * Math.sin(a), -5 - 5 * Math.cos(a), -1 + Math.cos(a), 'open'], nf: [-5 + 2 * Math.sin(a), 8.4 + Math.cos(a), 0.6 * Math.cos(a)], ff: [4.6 + 2 * Math.cos(a), 8.2 - Math.sin(a), -0.6 * Math.sin(a)], eyes: i % 2 ? 'x' : 'wide', mouth: i % 2 ? 'o' : 'yawn', hy: -1.6, flap: i % 2 ? 2 : -2 };
  });
  var SKID = [0, 1, 2, 3].map(function (i) {
    var a = -i * TAU / 4;
    return { rot: -0.2, nh: [-7 + 5 * Math.cos(a), -3 + 6 * Math.sin(a), a, 'open'], fh: [8 + 3 * Math.cos(a + 3), -3 + 6 * Math.sin(a + 3), a, 'open'], nf: [2.6, FLOOR - 0.2, -0.25], ff: [6.8, FLOOR - 0.3, -0.35], eyes: 'wide', mouth: 'grit', sx: 1.04, sy: 0.95, flap: 2 };
  });
  // hit: one drawing of the blow landing, thrown back, then a head full of bells
  var HIT = [[1, { sx: 1.24, sy: 0.76, br: -0.16, nh: [-10.6, -1, -2.6, 'open'], fh: [10, 0.6, -0.3, 'open'], eyes: 'wince', mouth: 'grit', hy: -3.4, hr: -0.3, flap: 2 }],
    [1, { sx: 0.86, sy: 1.16, x: -1.4, br: -0.26, nh: [-10.4, -9, -2, 'open'], fh: [10, -9.6, -1, 'open'], nf: [-4.6, FLOOR, 0.2], ff: [3.8, 6.4, -0.6], eyes: 'x', mouth: 'yawn', hy: -5, hr: -0.45, flap: -2 }],
    [2, { sx: 1.07, sy: 0.93, x: -0.8, br: 0.13, nh: [-9.4, -2, -2.4, 'open'], fh: [9.6, 3, 0.4, 'open'], eyes: 'x', mouth: 'wobble', hy: -1.2, hr: 0.2 }],
    [2, { br: -0.1, nh: [-9, 2, 2, 'open'], fh: [9.4, -2, -0.4, 'open'], eyes: 'x', mouth: 'wobble', hr: -0.12 }], [2, { br: 0.05, eyes: 'half', mouth: 'wobble', nh: [-4.6, -10.8, -0.4], nb: 4.4 }]];
  var CHEER = [[1, { y: 0, sx: 1.14, sy: 0.84, nh: [-10, 2, 2, 'open'], fh: [10.4, 2, 1, 'open'], eyes: 'happy', mouth: 'grin' }], [1, { y: -4, sx: 0.92, sy: 1.1, nh: [-8.8, -11.4, -1.9, 'open'], fh: [9, -11.8, -1.2, 'open'], nf: [-4.6, 9, 0.5], ff: [3.4, 8.8, 0.2], eyes: 'happy', mouth: 'laugh', flap: 2 }],
    [2, { y: -7, sx: 0.96, sy: 1.04, nh: [-7.8, -13, -1.7, 'open'], fh: [8, -13.4, -1.4, 'open'], nf: [-4.8, 6.8, 0.8], ff: [3, 6.4, 0.3], eyes: 'happy', mouth: 'laugh', hy: -1.4 }], [1, { y: -4, nh: [-9.4, -9.4, -2, 'open'], fh: [9.6, -9.8, -1.1, 'open'], eyes: 'happy', mouth: 'laugh', hy: -3, flap: -2 }]];
  var COWER = [0, 1].map(function (i) { return { x: i ? 0.35 : -0.35, sx: 1.12, sy: 0.82, nh: [-3.6, -10 + i * 0.3, -0.4], fh: [7.4, -9.4 - i * 0.3, -2.6], nb: 5, fb: -5, nf: [-2.2, FLOOR, 0.1], ff: [1.4, FLOOR, -0.1], eyes: 'scared', mouth: 'wobble', brow: -1.2, hy: 0.8 }; });
  var DRINK = [[1, { fh: [9.4, -2, -0.4] }], [1, { fh: [7.6, -3.4, -0.7], br: -0.08, eyes: 'happy', held: [6.9, -4.2, -0.5] }],
    [3, { fh: [6.4, -3.8, -1], br: -0.24, eyes: 'shut', mouth: 'puff', held: [5.4, -5.6, -1.35], sy: 1.03 }], [3, { fh: [6.4, -4.2, -1], br: -0.3, eyes: 'shut', mouth: 'puff', held: [5.2, -6.2, -1.6], sx: 1.05, sy: 0.98 }], [3, { fh: [6.4, -3.8, -1], br: -0.32, eyes: 'shut', mouth: 'puff', held: [5.2, -6.6, -1.8], sy: 1.04 }],
    [5, { fh: [9.6, 2, 0.2], held: [10.4, 0.4, 0.15], nh: [-9.4, -3, -2, 'open'], eyes: 'happy', mouth: 'laugh', sx: 1.05, sy: 0.96 }]];
  var STOMP = [[2, { y: -3, nh: [-8.6, -12, -1.8, 'open'], fh: [8.8, -12, -1.3, 'open'], nf: [-4.2, 8, 0.3], ff: [3.4, 6, -0.2], eyes: 'cross', mouth: 'laugh', brow: 1 }], [2, { sx: 1.2, sy: 0.8, nh: [-10.6, 3, 2.2], fh: [10.8, 3, 0.8], eyes: 'cross', mouth: 'grit', brow: 1.2, hy: -2.4, flap: 2 }]];
  // after it has let go: for a throw, a gun kicking, a jab, and pointing at the sky
  var THROW = [[1, { br: 0.06, sx: 0.92, sy: 1.1, nh: [1, -13.4, -0.8, 'open'], fh: [9, 1, 0.4], nb: 1, eyes: 'cross', mouth: 'grit', brow: 1, swish: 1 }],
    [1, { br: 0.26, x: 1.4, nh: [11.4, -4.6, 0.3, 'open'], fh: [-6, 3.4, 2.4], nb: -2, fb: 3, nf: [-5.6, 7.4, 0.7], ff: [3.4, FLOOR, 0], eyes: 'cross', mouth: 'yawn', brow: 1, swish: 2, flap: -2 }],
    [2, { br: 0.32, x: 2, nh: [10.8, 3, 1.1, 'open'], fh: [-6.4, 2, 2.6], nb: -2, fb: 3, nf: [-6.4, 6, 1], ff: [3.4, FLOOR, 0], sx: 1.05, sy: 0.96, eyes: 'wide', mouth: 'o', flap: -1 }],
    [2, { br: 0.14, x: 1, nh: [7.6, 4.8, 1.4], nb: -2, nf: [-5, 8.4, 0.4], eyes: 'wide', mouth: 'o', px: 1 }], [6, { px: 1.3, py: -0.5, mouth: 'smirk', nh: [-5.4, 2.4, 0], nb: 4.4 }]];
  var KICK = [[1, { x: -2.4, br: -0.24, kick: 3.4, eyes: 'wince', mouth: 'grit', sx: 1.1, sy: 0.92, hy: -2.4, flap: -2, ff: [3.4, 7.8, -0.4] }], [1, { x: -1.6, br: -0.16, kick: 2, eyes: 'wince', mouth: 'grit', hy: -1.4 }], [2, { x: -0.6, br: -0.06, kick: 0.7, eyes: 'wide', mouth: 'o' }], [6, { px: 1.2, mouth: 'smirk' }]];
  var JAB = [[2, { x: 3.4, br: 0.24, kick: -4.4, nf: [-7, 8, 0.5], ff: [5, FLOOR, 0], eyes: 'cross', mouth: 'yawn', brow: 1.2, sx: 1.08, sy: 0.95, flap: -2 }], [2, { x: 2, br: 0.14, kick: -2, nf: [-5.4, FLOOR, 0.2], eyes: 'cross', mouth: 'grit', brow: 1 }], [5, { mouth: 'grin', eyes: 'happy' }]];
  var CALL = [[2, { nh: [-3, -15, -1.4, 'point'], nb: 3, fh: [7, 3.4, 2], y: -1, sy: 1.08, sx: 0.95, py: -1.4, mouth: 'laugh' }], [10, { nh: [-3.4, -14, -1.4, 'point'], nb: 3, fh: [6.4, 2.4, 3], fb: -4, py: -1.5, px: 0.6, mouth: 'grin' }]];
  var PLACE = [[2, { br: 0.34, sx: 1.08, sy: 0.88, nh: [9.4, 6, 0.9, 'open'], fh: [11.4, 5.4, 0.7, 'open'], nb: -2, py: 1.3, mouth: 'puff' }], [2, { br: 0.12, nh: [6, 3, 0.7, 'open'], fh: [10, 2, 0.4, 'open'], nb: -2, py: 1 }], [6, { nh: [-5.4, 2.4, 0], nb: 4.4, fh: [6.4, 2.4, 3], fb: -4.4, mouth: 'grin' }]];
  // knocked out: it swells, its hat lifting, flapping harder and harder until it pops
  function swell(f, n) {
    var s = n % 2 ? 1 : -1;
    return { sx: 1 + 0.42 * f * f + 0.05 * s, sy: 1 + 0.36 * f * f - 0.05 * s, by: -3 * f, nh: [-9 - 5 * f, -4 + 6 * s * (0.4 + f), -2.4 - s * 0.5, 'open'], fh: [9 + 5 * f, -4 - 6 * s * (0.4 + f), -0.7 - s * 0.5, 'open'], nf: [-4.6 - f * 1.6, FLOOR - 1.5 * (s > 0 ? 1 : 0), 0.3 * s], ff: [4 + f * 1.6, FLOOR - 1.5 * (s < 0 ? 1 : 0), -0.3 * s], eyes: f < 0.35 ? 'wide' : 'scared', mouth: f < 0.5 ? 'yawn' : 'puff', brow: -1.4, hy: -2 - 5 * f, hr: 0.14 * s, flap: 2 * s, flash: f > 0.4 && s > 0 };
  }
  var SINK = [0, 1, 2, 3].map(function (i) { var s = Math.sin(i / 4 * TAU); return { rot: 0.16 * s, pv: -2, nh: [-9.4, -7 + 4 * s, -2.2, 'open'], fh: [5.4 + 2.4 * s, -13.6, -1.4 + 0.4 * s, 'open'], nf: [-4 + 1.6 * s, 8.6, 0.6], ff: [3 - 1.6 * s, 8.6, 0.2], eyes: 'scared', mouth: 'puff', brow: -1.4, hy: -2.4, sx: 1.08, sy: 0.96 }; });
  var GHOST = { nf: [-1.6, 8, 1], ff: [2.4, 8.2, 1], nh: [3.4, 2.8, -1.2], fh: [6.2, 2.4, -1.9], nb: -2, fb: -2, eyes: 'shut', mouth: 'smile', sx: 0.96 };

  /* How each kind of weapon is held while it lines up a shot: held out along the aim, drawn back
     to throw, hands full, or an arm up to call something down. */
  var GRIP = { ball: 'palms', shot: 'gun', homing: 'gun', ray: 'gun', hose: 'gun', burst: 'gun', rope: 'gun', dig: 'gun', prod: 'gun', lob: 'throw', strike: 'call', build: 'carry', mine: 'carry', turret: 'carry', pie: 'carry', magnet: 'carry', heal: 'drink', quake: 'stomp', hop: 'carry', brolly: 'carry', bat: 'bat', punch: 'fist' };
  // the swing of the bat, and the big punch on its way up
  var SWAT = [[2, { bat: 1, x: 2.6, br: 0.24, nf: [-6.4, 7.8, 0.6], ff: [4.8, FLOOR, 0], eyes: 'cross', mouth: 'yawn', brow: 1.2, sx: 1.06, sy: 0.95, flap: -2 }],
    [2, { bat: 2, x: 2, br: 0.1, nf: [-6, 8, 0.5], ff: [4.4, FLOOR, 0], eyes: 'cross', mouth: 'grit', brow: 1, sx: 0.97, sy: 1.04, flap: 1 }],
    [7, { bat: 3, br: -0.1, eyes: 'wide', mouth: 'grin', px: 1.4, py: -0.8 }]];
  var UPPER = [{ sx: 0.86, sy: 1.17, br: -0.1, nh: [5.4, -16.6, -1.5, 'fist'], nb: 1.5, fh: [-7.4, 5.4, 2.2], fb: 3, nf: [-5.6, 9.6, 0.9], ff: [1.6, 8.2, 0.4], eyes: 'cross', mouth: 'yawn', brow: 1.2, py: -1.4, hy: -0.6, flap: 2 },
    { sx: 0.89, sy: 1.13, br: -0.06, nh: [5.2, -16, -1.5, 'fist'], nb: 1.5, fh: [-7.8, 4.8, 2.2], fb: 3, nf: [-5, 9.4, 0.8], ff: [2.2, 8.6, 0.5], eyes: 'cross', mouth: 'yawn', brow: 1.2, py: -1.4, hy: -1.2, flap: 1.4 }];
  // both palms out behind a Vindaloo Blast: shoved forward, held there, then a shake of the hands
  var PALMS = [[2, { x: 2.4, br: 0.2, sx: 1.08, sy: 0.93, nh: [13.4, -1.6, 0, 'open'], fh: [14.2, 3, 0, 'open'], nb: -2, fb: 2, nf: [-7, 8, 0.4], ff: [5.2, FLOOR, 0], eyes: 'cross', mouth: 'yawn', brow: 1.2, flap: -2 }],
    [5, { x: 0.8, br: 0.1, nh: [12.6, -1.4, 0, 'open'], fh: [13.2, 3, 0, 'open'], nb: -2, fb: 2, nf: [-6, FLOOR, 0.1], ff: [5, FLOOR, 0], eyes: 'cross', mouth: 'grit', brow: 1 }],
    [3, { br: -0.04, nh: [9.4, -6.4, -0.8, 'open'], fh: [11, -2, -0.6, 'open'], nb: -1, eyes: 'happy', mouth: 'grin', px: 1.2 }]];
  var AFTER = { palms: PALMS, bat: SWAT, gun: KICK, throw: THROW, call: CALL, carry: PLACE, drink: DRINK, stomp: STOMP };

  /* The drawing for a snack just now. s is what it is up to: all times are ms since the thing
     happened (negative or huge if it has not), directions already turned to face right.
       n (beats since the page opened), i (which snack), cast
       air, blast, vx, vy, skid, walking, dist (how far it has walked), spin
       flip, land, landAmt, hurt, fired, kind (weapon kind for fired and aiming), rope [x, y], brolly
       aiming, elev [cos, sin], charge 0 to 1, up (its go), talk, cheer, scared, watch [x, y], hp, sick */
  function pick(s) {
    var n = s.n, p, k, g, d;
    function beats(ms) { return Math.floor(ms / BEAT); }
    if (s.cheer) { p = pose(at(CHEER, n + s.i * 2, true)); }
    else if (s.rope) {
      d = Math.sqrt(s.rope[0] * s.rope[0] + s.rope[1] * s.rope[1]) || 1;
      var ux = s.rope[0] / d, uy = s.rope[1] / d, lag = Math.max(-5, Math.min(5, -s.vx / 40));
      p = pose({ pv: -2, nh: [ux * 13, -2 + uy * 13, Math.atan2(uy, ux)], fh: [ux * 9 + 1, -2 + uy * 9, Math.atan2(uy, ux)], nb: 1, fb: -1, br: Math.max(-0.5, Math.min(0.5, ux * 0.5)), nf: [-3.4 + lag, 9.6, 0.5], ff: [2.4 + lag * 0.8, 9.2, 0.3], mouth: 'grit', eyes: 'wide', px: ux, py: uy, flap: n % 2 ? 1.6 : 0.6, sy: 1.05, sx: 0.97 });
    }
    else if (s.brolly) { p = pose({ fh: [8.6, -3.4, -1.5], fb: -3, nh: s.air ? [-9.4, -5 + (n % 4 < 2 ? 1 : 0), -2.4, 'open'] : REST.nh, nf: s.air ? [-3.8 + (n % 4 < 2 ? 0.7 : 0), 9.6, 0.4] : REST.nf, ff: s.air ? [2.4 - (n % 4 < 2 ? 0.7 : 0), 9.2, 0.2] : REST.ff, mouth: 'grin', py: s.air ? 0.9 : 0, sy: s.air ? 1.04 : 1, flap: n % 2 ? 1.4 : 0.4 }); }
    else if (s.air) {
      if (s.kind === 'punch' && s.fired >= 0 && s.fired < 640 && !s.blast && s.vy < 20) { p = pose(UPPER[n % 2]); }
      else if (s.blast) { p = pose(TUMBLE[n % 4], { rot: s.spin }); }
      else if (s.flip >= 0 && s.flip < 640) { p = pose(TUCK, { rot: -TAU * Math.min(1, s.flip / (BEAT * 7)) }); }
      else {                           // up, over the top and down, by how fast it is going, with the drawings between
        k = Math.max(-1, Math.min(1, Math.round((s.vy - 10) / 160 * 4) / 4));
        p = between(pose(HANG[0]), pose((k < 0 ? LEAP : FALL)[n % 2]), Math.abs(k));
        p.rot = Math.max(-0.2, Math.min(0.2, s.vx / 800)) * Math.max(0, Math.min(1, -s.vy / 120));
      }
    }
    else if (s.skid) { p = pose(SKID[n % 4]); }
    else {
      k = Math.floor(s.land / BEAT * 2) / 2; g = Math.floor(k);
      p = s.land >= 0 && s.landAmt > 0.13 && g < LAND.length ? between(pose(LAND[g][1]), pose((LAND[g + 1] || [])[1]), k - g) : null;
      if (p) {
        k = Math.min(1, s.landAmt / 0.34);
        p = pose(p, { sx: 1 + (p.sx - 1) * k, sy: 1 + (p.sy - 1) * k });
      }
      else if (s.walking) { p = pose(WALK[((Math.floor(s.dist / STRIDE) % 16) + 16) % 16]); }
      else if (s.fired >= 0 && (k = at(s.kind === 'prod' ? JAB : AFTER[GRIP[s.kind]] || KICK, beats(s.fired)))) {
        p = pose(k); p.after = true;
        g = GRIP[s.kind];
        if (g === 'gun' && s.elev) { gun(p, s, p.kick || 0); }
        if (g === 'bat') { bat(p, s, p.bat); }
        if (g === 'drink') { p.item = p.held || [11, -1.6, 0.1]; }
      }
      else if (s.aiming) {
        g = GRIP[s.kind] || 'carry'; p = pose(BREATHE[n % 10]); p.px = s.elev[0] * 0.9; p.py = -s.elev[1] * 1.2;
        if (g === 'gun') { p.eyes = 'open'; p.mouth = s.charge > 0 ? 'grit' : 'smirk'; p.brow = 0.9; p.br = -s.elev[1] * 0.14; gun(p, s, s.charge > 0 ? s.charge * 2.4 + (n % 2) * 0.5 * s.charge : 0); }
        else if (g === 'bat') { p.br = -0.1; p.mouth = 'smirk'; p.brow = 1; p.nf = [-5, FLOOR, 0]; p.ff = [4.6, FLOOR, 0]; bat(p, s, 0, n % 8 < 4 ? 0 : 0.12); }
        else if (g === 'palms') {              // both hands drawn back to the hip, cupped round something hot
          k = n % 4 < 2 ? 0 : 0.6;
          p.br = 0.1; p.by += 1; p.sy *= 0.95; p.sx *= 1.03; p.mouth = 'grit'; p.brow = 1; p.nf = [-6, FLOOR, 0]; p.ff = [5.2, FLOOR, 0];
          p.nh = [-8.6 + k, 3.6, 0.5, 'open']; p.nb = 3; p.fh = [-3.4 - k, 6.6, -0.6, 'open']; p.fb = 4; p.glow = [-6.4, 4.4, n % 3];
        }
        else if (g === 'fist') {
          p.br = 0.12; p.by += 1.4; p.sy *= 0.93; p.sx *= 1.05; p.mouth = 'smirk'; p.brow = 1; p.nf = [-5, FLOOR, 0]; p.ff = [4.6, FLOOR, 0]; p.py = -1;
          p.nh = [-9.4, 3.4 + (n % 6 < 3 ? 0 : 0.7), -0.7, 'fist']; p.nb = 3; p.fh = [9, -3.4, -1]; p.fb = -3;
        }
        else if (g === 'throw') {
          k = s.charge || 0;
          p.br = -0.06 - 0.2 * k; p.bx = -1.2 * k; p.mouth = k ? 'grit' : 'smirk'; p.brow = 0.9;
          p.nh = [-9 - 2 * k + (n % 2 && k ? 0.4 : 0), -7.6 - 1.4 * k, -1.8]; p.nb = 3.4;
          p.item = [p.nh[0] - 1.6, p.nh[1] - 4.6, -0.35 - 0.5 * k];
          p.fh = [s.elev[0] * 11, -1 - s.elev[1] * 11, Math.atan2(-s.elev[1], s.elev[0]), 'point']; p.fb = 0;
          if (k) { p.ff = [4.4, 7.8, -0.35]; }
        }
        else if (g === 'call') { p.nh = [-5.4, -11.6 + (n % 10 < 5 ? 0 : 0.6), -1.5, 'point']; p.nb = 4; p.fh = [6.4, 2.4, 3]; p.fb = -4.4; p.py = -1.1; p.mouth = 'smirk'; }
        else if (g === 'stomp') { p.nh = [-10, 1 + (n % 4 < 2 ? -1.6 : 0), 0]; p.fh = [10, 1 + (n % 4 < 2 ? 0 : -1.6), 3]; p.mouth = 'grin'; p.brow = 0.8; }
        else { p.item = [11.6, -1.8 + p.by, g === 'drink' ? 0.05 : 0]; p.fh = [9.6, 1.6 + p.by, -0.2]; p.nh = [6.4, 3.4 + p.by, -0.1]; p.nb = -2.4; p.fb = -1; p.mouth = 'smirk'; }
      }
      else if (s.scared) { p = pose(COWER[n % 2]); }
      else {
        p = pose(BREATHE[(n + s.i * 3) % 10]);
        if (!s.up) {                   // passing the time: every so often one of its habits, each snack on its own clock
          var span = 74 + (s.i * 13) % 31, m = n + s.i * 41, turn = Math.floor(m / span), H = HABITS[s.cast];
          k = s.watch ? null : at(FIDGET[H[(turn * 3 + s.i) % H.length]], m % span - 30);
          if (k) { p = pose(k); }
        }
        if (s.watch) { p.px = s.watch[0]; p.py = s.watch[1]; if (s.watch[2]) { p.mouth = 'o'; p.lift = 0.6; } }
      }
      if (s.up && !s.walking) { p.lift = Math.max(p.lift, 0.4); }
      if (s.hp <= 30 && !s.cheer && (p.mouth === 'smile' || p.mouth === 'smirk')) { p.mouth = 'wobble'; p.brow = p.brow || -0.9; }
      if (s.sick && !p.after) { p.mouth = 'puff'; if (p.eyes === 'open') { p.eyes = 'half'; } }
    }
    if (s.hurt >= 0 && s.hurt < 700 && (k = at(HIT, beats(s.hurt)))) {
      p = s.air ? pose(p, { eyes: k.eyes || 'x', mouth: 'yawn', hy: k.hy }) : pose(k);
      p.flash = s.hurt < BEAT * 1.5;
    }
    if (s.talk && p.mouth !== 'puff') { p.mouth = ['laugh', 'smile', 'o', 'grin'][(n + s.i) % 4]; }
    if (p.eyes === 'open' && (n + s.i * 17) % 44 < 2) { p.eyes = 'shut'; }
    return p;
  }
  // both hands on something held out along the aim, pulled back by so much
  function gun(p, s, back) {
    var cx = s.elev[0], sy = -s.elev[1], a = Math.atan2(sy, cx), r = 11.4 - back;
    p.item = [cx * r + 0.6, 0.4 + sy * r, a];
    p.nh = [cx * (r - 3.6) + 0.2, 1.9 + sy * (r - 3.6), a]; p.nb = -2.6;
    p.fh = [cx * (r + 0.8) + 0.8, 1.6 + sy * (r + 0.8), a]; p.fb = -0.8;
  }

  /* Both hands round the bat. step: 0 back over the shoulder, 1 as it hits (along the aim), 2 on
     its way through, 3 come to rest over the other shoulder. */
  function bat(p, s, step, wag) {
    var a = Math.atan2(-s.elev[1], s.elev[0]), cx = s.elev[0], sy = -s.elev[1], g;
    if (step === 1) { g = [cx * 8.6 + 0.6, 0.6 + sy * 8.6, a + 0.12]; p.swish = 3; p.sa = a; }
    else if (step === 2) { g = [6.4, -5.4, a - 1.25]; }
    else if (step === 3) { g = [2.6, -8.4, -2.35]; }
    else { g = [-6.4, -4.6, -1.95 - (wag || 0)]; }
    p.item = g;
    p.fh = [g[0] - Math.cos(g[2]) * 1.6, g[1] - Math.sin(g[2]) * 1.6, g[2]]; p.fb = step ? -1.4 : -2.6;
    p.nh = [g[0] + Math.cos(g[2]) * 2.4, g[1] + Math.sin(g[2]) * 2.4, g[2]]; p.nb = step ? -2 : 3;
  }

  // ---------- putting it on the canvas ----------
  /* k: cast, col, face (1 or -1), sick, hp, item (draws what it is holding, round 0, 0), trim
     (false: no squad-colour line round the outside). */
  function draw(c, p, k) {
    var C = CAST[k.cast] || CAST.eggs, bt = mix(k.col, INK, 0.12), P = body(k.cast);
    p.lid = C.base;
    // where a spot on the body ends up once the body is moved, tipped and squashed about its seat
    var cb = Math.cos(p.br), sb = Math.sin(p.br);
    function spot(x, y) { var X = x * p.sx * BIG, Y = (y - 5) * p.sy * BIG; return [p.bx + X * cb - Y * sb, SEAT + p.by + X * sb + Y * cb]; }
    c.save();
    c.scale(k.face < 0 ? -1 : 1, 1);
    c.translate(p.x, p.y + p.pv); c.rotate(p.rot); c.translate(0, -p.pv);
    var hipN = spot(-2.8, 3.6), hipF = spot(2.6, 3.6), shN = spot(-5.2, 0.6), shF = spot(6.2, 0.2);
    noodle(c, hipF[0], hipF[1], p.ff[0] - 0.7 * Math.cos(p.ff[2]), p.ff[1] - 3, -0.8, mix(C.limb, INK, 0.2), 1.9); boot(c, p.ff[0], p.ff[1], p.ff[2], mix(bt, INK, 0.2));
    noodle(c, hipN[0], hipN[1], p.nf[0] - 0.7 * Math.cos(p.nf[2]), p.nf[1] - 3, -0.8, C.limb, 1.9); boot(c, p.nf[0], p.nf[1], p.nf[2], bt);
    noodle(c, shF[0], shF[1], p.fh[0], p.fh[1], p.fb, mix(C.limb, INK, 0.2), 1.8);
    if (!p.item) { mitt(c, p.fh[0], p.fh[1], p.fh[2], p.fh[3]); }

    c.save();
    c.translate(p.bx, SEAT + p.by); c.rotate(p.br); c.scale(p.sx * BIG, p.sy * BIG); c.translate(0, -5);
    if (k.trim !== false) { c.strokeStyle = k.col; c.lineWidth = 3.1; c.lineJoin = 'round'; c.stroke(P); }
    skin(c, k.cast, C);
    if (k.sick) { c.globalAlpha *= 0.34; c.fillStyle = '#7fc043'; c.fill(P); c.globalAlpha /= 0.34; }
    c.fillStyle = C.cheek; var ga = c.globalAlpha; c.globalAlpha = ga * 0.6; oval(c, -2.3, -1.2, 1.6, 1); c.fill(); c.globalAlpha = ga;
    if (k.hp <= 30) {                  // a plaster on it
      c.save(); c.translate(-3.4, 2.2); c.rotate(-0.6); c.fillStyle = '#f3c9a0';
      [0, 1].forEach(function (q) { c.save(); c.rotate(q * 1.5); c.beginPath(); c.moveTo(-2.7, -0.9); c.lineTo(2.7, -0.9); c.lineTo(2.7, 0.9); c.lineTo(-2.7, 0.9); c.closePath(); c.fill(); ink(c, 0.7); c.restore(); });
      c.restore();
    }
    if (p.flash) { c.globalAlpha = ga * 0.55; c.fillStyle = '#ff5a3c'; c.fill(P); c.globalAlpha = ga; }
    c.strokeStyle = INK; c.lineWidth = 1.45; c.lineJoin = 'round'; c.stroke(P);
    eyesArt(c, p); mouthArt(c, p);
    c.save(); c.translate(p.hx, p.hy + C.top); c.rotate(p.hr); c.translate(0, -C.top); hat(c, k.cast, k.col, p.flap); c.restore();
    if (k.hp <= 30 && !k.still) { c.fillStyle = '#bfe6ff'; c.beginPath(); c.moveTo(8.6, -9.4); c.quadraticCurveTo(10.6, -6.4, 8.8, -5.8); c.quadraticCurveTo(6.8, -6, 8.6, -9.4); c.fill(); ink(c, 0.7); }
    c.restore();

    if (p.item && k.item) {
      c.save(); c.translate(p.item[0], p.item[1]); c.rotate(p.item[2]); k.item(c); c.restore();
      mitt(c, p.fh[0], p.fh[1], p.fh[2], p.fh[3]);
    }
    if (p.swish) {                     // the sweep of the arm, for the one drawing where it moves too fast to see
      c.save(); c.globalAlpha = ga * 0.8; c.fillStyle = '#fffaf0'; c.beginPath();
      if (p.swish === 3) { c.arc(1, -1, 27, p.sa + 0.16, p.sa + 2.3); c.arc(1 + 3.4 * Math.cos(p.sa + 0.9), -1 + 3.4 * Math.sin(p.sa + 0.9), 21.4, p.sa + 2.36, p.sa + 0.06, true); }
      else if (p.swish === 1) { c.arc(0, -2, 13.4, -2.5, -1.35); c.arc(0.6, -1.4, 10.6, -1.35, -2.5, true); } else { c.arc(1, -1, 14.4, -1.5, 0.1); c.arc(0.4, 0, 10.6, 0.1, -1.5, true); }
      c.closePath(); c.fill(); c.restore();
    }
    noodle(c, shN[0], shN[1], p.nh[0], p.nh[1], p.nb, C.limb, 1.9);
    mitt(c, p.nh[0], p.nh[1], p.nh[2], p.nh[3]);
    if (p.glow) {                      // something hot between its hands
      [[3.6, '#e2452a'], [2.5, '#ff9a2c'], [1.4, '#ffe88a']].forEach(function (g, i) { disc(c, p.glow[0], p.glow[1], g[0] + [0, 0.5, 0.25][p.glow[2]]); c.fillStyle = g[1]; c.fill(); if (!i) { ink(c, 1); } });
    }
    c.restore();
  }

  window.CoSnacks = {
    BEAT: BEAT, INK: INK, CASTS: Object.keys(CAST), pick: pick, draw: draw, pose: pose, swell: swell, SINK: SINK, GHOST: GHOST,
    gripOf: function (kind) { return GRIP[kind] || 'carry'; },
    // its hat or a boot by itself, for when they come off
    loose: function (c, what, cast, col) { c.save(); if (what === 'hat') { c.translate(0, -(CAST[cast] || CAST.eggs).top); hat(c, cast, col, 1); } else { c.translate(-1, 2); boot(c, 0, 0, 0, col); } c.restore(); }
  };
})();
