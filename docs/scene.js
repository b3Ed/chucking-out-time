/* Chucking Out Time: everything on the picture that is not a snack or a weapon in the hand. The far
   wall and the scenery in front of it for each kind of cellar, the ground and what is built on it,
   barrels, bottle tops and crates, and what bangs, fires, smoke and beer look like. All of it is
   drawn here in code, in the same hand as snacks.js: a dark ink line, flat colour in two or three
   tones, and drawings held for a beat instead of sliding smoothly.
   Only for looks: nothing here is ever asked by the rules. */
(function () {
  'use strict';
  var INK = '#26140f', BEAT = 83, TAU = 6.2832, pen = INK;

  // ---------- the drawing kit ----------
  function dice(s) {
    s = s | 0;
    return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function mix(a, b, k) { var p = hex(a), q = hex(b); return '#' + [0, 1, 2].map(function (i) { return ('0' + Math.round(p[i] + (q[i] - p[i]) * k).toString(16)).slice(-2); }).join(''); }
  function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); }
  function oval(c, x, y, rx, ry, a) { c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), a || 0, 0, TAU); }
  function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) { c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); return; } c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function poly(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) { c.lineTo(p[i], p[i + 1]); } c.closePath(); }
  /* A closed shape through the points with every corner rounded off, the way the points of a bang are:
     r is how round, one number or one for each corner. A corner between short sides takes what there is room for. */
  function soft(c, p, r) {
    var n = p.length, i, ax, ay, bx, by, x, y, la, lb, k, t;
    c.beginPath(); c.moveTo((p[n - 2] + p[0]) / 2, (p[n - 1] + p[1]) / 2);
    for (i = 0; i < n; i += 2) {
      x = p[i]; y = p[i + 1]; ax = p[(i + n - 2) % n] - x; ay = p[(i + n - 1) % n] - y; bx = p[(i + 2) % n] - x; by = p[(i + 3) % n] - y;
      la = Math.sqrt(ax * ax + ay * ay) || 0.01; lb = Math.sqrt(bx * bx + by * by) || 0.01;
      t = Math.tan(Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / la / lb))) / 2);          // half the corner's angle
      k = Math.max(0, Math.min(typeof r === 'number' ? r : r[i / 2], Math.min(la, lb) * 0.5 * t));
      c.arcTo(x, y, x + bx, y + by, k);
    }
    c.closePath();
  }
  function curve(c, p) {               // a smooth closed shape through the points
    var n = p.length / 2, i, j; c.beginPath(); c.moveTo((p[0] + p[2 * n - 2]) / 2, (p[1] + p[2 * n - 1]) / 2);
    for (i = 0; i < n; i++) { j = (i + 1) % n; c.quadraticCurveTo(p[2 * i], p[2 * i + 1], (p[2 * i] + p[2 * j]) / 2, (p[2 * i + 1] + p[2 * j + 1]) / 2); }
    c.closePath();
  }
  function ink(c, w, col) { c.strokeStyle = col || pen; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
  function put(c, fill, w) { c.fillStyle = fill; c.fill(); if (w) { ink(c, w); } }
  function line(c, x0, y0, x1, y1, w, col) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); ink(c, w, col); }
  /* Pictures kept. Drawing shapes and lettering is the slow part of a frame, so anything that comes out
     the same again and again is painted once, at the size it is wanted, and stamped from then on.
     key: what to file it under; x, y: where its own 0, 0 goes; box: what it covers [x0, y0, x1, y1] about
     that (or a function that works it out); paint: draws it about 0, 0. crisp: at exactly this size and
     on whole pixels, for lettering; the rest are kept at the next quarter up and drawn to fit. The
     ones not used for longest go when there is KEEP of them, in pixels. */
  var KEEP = 4e6, kept = new Map(), keptPx = 0;
  function stamp(c, key, x, y, box, paint, crisp) {
    var t = c.getTransform(), s = Math.sqrt(t.a * t.a + t.b * t.b), flat = crisp && !t.b && !t.c && t.a > 0, q = flat ? Math.round(s * 1000) / 1000 : Math.max(0.5, Math.min(6, Math.ceil(s * 4 - 0.02) / 4)), id = key + '@' + q, e = kept.get(id), g;
    if (e) { kept.delete(id); }
    else {
      if (typeof box === 'function') { box = box(); }
      e = { cv: document.createElement('canvas'), x: Math.floor(box[0] * q), y: Math.floor(box[1] * q), q: q };
      e.w = e.cv.width = Math.max(1, Math.ceil(box[2] * q) - e.x); e.h = e.cv.height = Math.max(1, Math.ceil(box[3] * q) - e.y);
      g = e.cv.getContext('2d'); g.setTransform(q, 0, 0, q, -e.x, -e.y); paint(g);
      keptPx += e.w * e.h;
    }
    kept.set(id, e);
    while (keptPx > KEEP && kept.size > 1) { var old = kept.entries().next().value; kept.delete(old[0]); keptPx -= old[1].w * old[1].h; }
    if (flat) { c.setTransform(1, 0, 0, 1, Math.round(t.e + x * t.a) + e.x, Math.round(t.f + y * t.a) + e.y); c.drawImage(e.cv, 0, 0); c.setTransform(t); }
    else { c.drawImage(e.cv, x + e.x / q, y + e.y / q, e.w / q, e.h / q); }
  }
  // drop them all: the browser has lost its pictures, or the lettering has only just arrived
  function forget() { kept.clear(); keptPx = 0; }
  function keeping() { return { n: kept.size, px: keptPx }; }
  // a lump made of discs with one ink line round the lot: [x, y, r, ...]
  function lumps(c, p, fill, w, line2) {
    var i; if (w) { c.fillStyle = line2 || pen; c.beginPath(); for (i = 0; i < p.length; i += 3) { if (p[i + 2] > 0.2) { c.moveTo(p[i] + p[i + 2] + w, p[i + 1]); c.arc(p[i], p[i + 1], p[i + 2] + w, 0, TAU); } } c.fill(); }
    c.fillStyle = fill; c.beginPath(); for (i = 0; i < p.length; i += 3) { if (p[i + 2] > 0.2) { c.moveTo(p[i] + p[i + 2], p[i + 1]); c.arc(p[i], p[i + 1], p[i + 2], 0, TAU); } } c.fill();
  }
  function shift(p, dx, dy, k) { var o = [], i; for (i = 0; i < p.length; i += 3) { o.push(p[i] + dx * p[i + 2], p[i + 1] + dy * p[i + 2], p[i + 2] * k); } return o; }
  function star(c, x, y, r, r2, n, a) { var i, t; c.beginPath(); for (i = 0; i < n * 2; i++) { t = a + i * Math.PI / n; c.lineTo(x + Math.cos(t) * (i % 2 ? r2 : r), y + Math.sin(t) * (i % 2 ? r2 : r)); } c.closePath(); }
  // flat bands of colour down a wall or a sky, with a wavering edge between them
  function bands(c, W, H, cols, at, amp, q) {
    c.fillStyle = cols[0]; c.fillRect(0, 0, W, H);
    for (var k = 1; k < cols.length; k++) {
      var y = H * at[k - 1], x, a = q() * 6, b = q() * 6;
      c.fillStyle = cols[k]; c.beginPath(); c.moveTo(0, H); c.lineTo(0, y);
      for (x = 0; x <= W + 20; x += 20) { c.lineTo(x, y + Math.sin(x / 130 + a) * amp + Math.sin(x / 47 + b) * amp * 0.4); }
      c.lineTo(W + 20, H); c.closePath(); c.fill();
    }
  }
  // a few bricks showing through, the way a cartoon says "brick wall"
  function bricks(c, x, y, rows, q, cols, w, h) {
    for (var r = 0; r < rows; r++) {
      var n = 1 + Math.floor(q() * 3.2), x0 = x + (r % 2) * w * 0.5 - (q() < 0.5 ? w : 0);
      for (var k = 0; k < n; k++) { rr(c, x0 + k * w + q() * 1.2, y + r * h + q(), w - 3, h - 3, 3); put(c, cols[Math.floor(q() * cols.length)], 1.5); }
    }
  }

  /* How each kind of cellar is coloured. far: the bands behind everything. The ground: hi and top are
     the lit edge and the layer on it, lip the shadow under that, then the soil in three tones on the
     way down. haze: what the scenery is washed with, to push it behind the fight. */
  var THEME = {
    cellar: { far: ['#1b343d', '#234651', '#2d5a60', '#264b52'], at: [0.16, 0.42, 0.82], pen: '#12262d', haze: 'rgba(36,72,80,0.46)', sky: ['#1b343d', '#2d5a60'],
      hi: [255, 238, 188], top: [240, 206, 134], lip: [148, 94, 50], soil: [176, 114, 66], mid: [152, 94, 55], deep: [118, 70, 45], topN: 6, flood: 'beer' },
    garden: { far: ['#161d44', '#222a5e', '#3a3978', '#63498a', '#a1608a', '#df9078'], at: [0.17, 0.33, 0.47, 0.58, 0.67], pen: '#141636', haze: 'rgba(34,40,96,0.44)', sky: ['#222a5e', '#a1608a'],
      hi: [186, 232, 104], top: [116, 190, 66], lip: [52, 100, 40], soil: [152, 102, 68], mid: [128, 82, 58], deep: [98, 60, 48], topN: 8, flood: 'beer' },
    brewery: { far: ['#33283f', '#41314c', '#523c57', '#46344d'], at: [0.14, 0.4, 0.84], pen: '#21182b', haze: 'rgba(66,48,76,0.46)', sky: ['#33283f', '#523c57'],
      hi: [255, 240, 168], top: [248, 208, 98], lip: [172, 112, 44], soil: [190, 124, 60], mid: [160, 98, 50], deep: [122, 70, 42], topN: 6, flood: 'porter' }
  };
  var FLOODS = {
    beer: { back: '#b8741c', top: '#f0a92e', mid: '#d98a1e', low: '#a85f14', line: '#fff6dc', head: '#fff3d2', shade: '#ead39c', fizz: '#ffe3a0' },
    porter: { back: '#3a2013', top: '#6b3a1e', mid: '#4c2714', low: '#2c150a', line: '#f0dcb0', head: '#f2dfb6', shade: '#cfb27e', fizz: '#a8743e' }
  };

  // ---------- things that turn up in more than one place ----------
  /* A cask on its side, seen end on: staves, an iron hoop, the boards of its head and a bung. */
  function caskEnd(c, x, y, r, n) {
    var k, w = Math.max(1, Math.min(2, r * 0.07)), hr = r * 0.74, cols = ['#d29a58', '#bf8343', '#cb9150', '#b67a3c'];
    disc(c, x, y, r); put(c, '#8a5528', w);
    c.save(); disc(c, x, y, r); c.clip();
    for (k = 0; k < 14; k++) { var a = k * TAU / 14 + 0.2; line(c, x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, x + Math.cos(a) * r, y + Math.sin(a) * r, w * 0.6); }
    c.restore();
    disc(c, x, y, r * 0.87); c.strokeStyle = pen; c.lineWidth = r * 0.17 + w * 1.2; c.stroke(); c.strokeStyle = '#7f8a90'; c.lineWidth = r * 0.17; c.stroke();
    c.beginPath(); c.arc(x, y, r * 0.87, 3.4, 4.9); c.strokeStyle = '#c9d3d6'; c.lineWidth = r * 0.07; c.lineCap = 'round'; c.stroke();
    c.save(); disc(c, x, y, hr); c.clip();
    for (k = 0; k < 5; k++) { c.fillStyle = cols[(k + n) % 4]; c.fillRect(x - hr + k * hr * 0.4, y - hr, hr * 0.4 + 1, hr * 2); }
    c.fillStyle = 'rgba(78,38,16,0.3)'; c.beginPath(); c.arc(x, y, hr, 0, TAU); c.arc(x - hr * 0.22, y - hr * 0.24, hr, 0, TAU, true); c.fill('evenodd');
    for (k = 1; k < 5; k++) { line(c, x - hr + k * hr * 0.4, y - hr, x - hr + k * hr * 0.4 + (k % 2 ? 0.6 : -0.6), y + hr, w * 0.62); }
    c.restore();
    disc(c, x, y, hr); ink(c, w * 0.9);
    disc(c, x + hr * 0.02, y + hr * 0.46, Math.max(1.5, r * 0.1)); put(c, '#5a3216', w * 0.8);
  }
  function bottle(c, x, y, w, h, col, kind) {         // stood at x, y (the middle of its foot)
    var n = kind === 1 ? 0.34 : 0.46, nw = w * (kind === 2 ? 0.34 : 0.26);
    c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x - w / 2, y - h * (1 - n)); c.quadraticCurveTo(x - w / 2, y - h * (1 - n * 0.62), x - nw, y - h * (1 - n * 0.5));
    c.lineTo(x - nw, y - h); c.lineTo(x + nw, y - h); c.lineTo(x + nw, y - h * (1 - n * 0.5)); c.quadraticCurveTo(x + w / 2, y - h * (1 - n * 0.62), x + w / 2, y - h * (1 - n)); c.lineTo(x + w / 2, y); c.closePath();
    put(c, col, 1.5);
    c.fillStyle = '#efe2bf'; c.fillRect(x - w / 2 + 0.8, y - h * 0.4, w - 1.6, h * 0.22);
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x - w / 2 + 1.6, y - h * 0.58, 1.4, h * 0.46);
    rr(c, x - nw - 0.6, y - h - 1.5, nw * 2 + 1.2, 4, 1); put(c, '#d9b450', 1.1);
  }
  function lampShade(c, x, y, s, col) {
    c.beginPath(); c.moveTo(x - 5 * s, y - 12 * s); c.lineTo(x + 5 * s, y - 12 * s); c.quadraticCurveTo(x + 8 * s, y - 5 * s, x + 17 * s, y); c.lineTo(x - 17 * s, y); c.quadraticCurveTo(x - 8 * s, y - 5 * s, x - 5 * s, y - 12 * s); c.closePath(); put(c, col, 2);
    c.fillStyle = 'rgba(255,255,255,0.28)'; poly(c, [x - 4 * s, y - 11 * s, x - 1.5 * s, y - 11 * s, x - 7 * s, y - 1.5 * s, x - 12 * s, y - 1.5 * s]); c.fill();
    rr(c, x - 3 * s, y - 16 * s, 6 * s, 5 * s, 1.5); put(c, '#59646a', 1.6);
  }

  // ---------- the far wall, still ----------
  function back(c, theme, W, H) {
    var T = THEME[theme], q = dice(theme.length * 7919 + 77), i;
    pen = T.pen;
    bands(c, W, H, T.far, T.at, theme === 'garden' ? 5 : 9, q);
    if (theme === 'garden') { skyline(c, W, H, q); pen = INK; return; }
    if (theme === 'brewery') { windows(c, W, H, q); pen = INK; return; }
    var tones = [T.far[1], T.far[2], mix(T.far[2], '#6f9a94', 0.24), mix(T.far[2], '#8a6a58', 0.3)];
    for (i = 0; i < Math.round(W / 34); i++) { bricks(c, q() * W, q() * H * 0.92, 1 + Math.floor(q() * 3), q, tones, 31, 14); }
    [[0, 0, 1], [W, 0, -1]].forEach(function (k) {          // cobwebs in the corners
      var j, m, s = k[2]; c.save(); c.translate(k[0], k[1]); c.scale(s, 1); c.strokeStyle = 'rgba(206,226,224,0.28)'; c.lineWidth = 1.3; c.lineCap = 'round';
      for (j = 0; j < 5; j++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(j * 0.39) * 116, Math.sin(j * 0.39) * 116); c.stroke(); }
      for (m = 1; m < 5; m++) { c.beginPath(); for (j = 0; j < 4; j++) { var a0 = j * 0.39, a1 = a0 + 0.39, d = m * 24; if (!j) { c.moveTo(d, 0); } c.quadraticCurveTo(Math.cos(a0 + 0.195) * d * 0.82, Math.sin(a0 + 0.195) * d * 0.82, Math.cos(a1) * d, Math.sin(a1) * d); } c.stroke(); }
      c.restore();
    });
    pen = INK;
  }
  // the garden at dusk: the moon, stars, and the village on the hill
  function skyline(c, W, H, q) {
    var i, x, y, mx = W * 0.8, my = 92;
    for (i = 0; i < 90; i++) { x = q() * W; y = q() * H * 0.46; c.fillStyle = q() < 0.8 ? '#cfd4ff' : '#fff0c0'; if (i % 5) { disc(c, x, y, 0.6 + q() * 0.7); } else { star(c, x, y, 2.6 + q() * 1.8, 0.7, 4, 0); } c.fill(); }
    [[78, 0.07], [56, 0.1], [40, 0.16]].forEach(function (r) { c.fillStyle = 'rgba(255,238,190,' + r[1] + ')'; disc(c, mx, my, r[0]); c.fill(); });
    disc(c, mx, my, 28); put(c, '#fbeec2', 2.2);
    c.save(); disc(c, mx, my, 27); c.clip(); c.fillStyle = '#e6d29a'; disc(c, mx + 9, my + 8, 27); c.arc(mx - 3, my - 3, 27, 0, TAU, true); c.fill('evenodd'); [[-9, -8, 6], [7, -13, 3.4], [-3, 9, 4.6], [11, 3, 5]].forEach(function (k) { disc(c, mx + k[0], my + k[1], k[2]); c.fill(); }); c.restore();
    function hill(y0, amp, col, seed) { c.beginPath(); c.moveTo(-10, H + 10); for (var hx = -10; hx <= W + 20; hx += 14) { c.lineTo(hx, y0 + Math.sin(hx / 170 + seed) * amp + Math.sin(hx / 61 + seed * 2) * amp * 0.3); } c.lineTo(W + 20, H + 10); c.closePath(); put(c, col, 2.2); }
    function hy(y0, amp, seed, hx) { return y0 + Math.sin(hx / 170 + seed) * amp + Math.sin(hx / 61 + seed * 2) * amp * 0.3; }
    hill(334, 20, '#7a5590', 1.1);
    var church = W * (0.3 + q() * 0.25);
    for (x = 20; x < W - 20; x += 26 + q() * 34) {          // the village, its windows lit
      y = hy(334, 20, 1.1, x) + 5; var w = 18 + q() * 14, h = 14 + q() * 12, rf = 9 + q() * 7;
      if (church && x > church) { church = 0; poly(c, [x - 6, y, x - 6, y - 40, x, y - 74, x + 6, y - 40, x + 6, y]); put(c, '#4a3c74', 1.8); c.fillStyle = '#ffd98a'; rr(c, x - 2, y - 36, 4, 8, 1.8); c.fill(); continue; }
      c.beginPath(); c.rect(x - w / 2, y - h, w, h); put(c, '#4f3f7a', 1.8);
      poly(c, [x - w / 2 - 3, y - h, x - w * 0.2, y - h - rf, x + w * 0.2, y - h - rf, x + w / 2 + 3, y - h]); put(c, '#3a3164', 1.8);
      c.beginPath(); c.rect(x + w * 0.14, y - h - rf - 4, 4, 7); put(c, '#3a3164', 1.4);
      if (q() < 0.75) { c.fillStyle = '#ffd98a'; c.fillRect(x - w * 0.28, y - h * 0.68, 4, 5); if (q() < 0.6) { c.fillRect(x + w * 0.1, y - h * 0.68, 4, 5); } }
    }
    hill(388, 14, '#463d7c', 3.4); hill(424, 12, '#2c2c60', 5.2);
    for (x = 8; x < W; x += 20 + q() * 46) { y = hy(388, 14, 3.4, x) + 6; var tr = 7 + q() * 9; lumps(c, [x, y - tr, tr, x - tr * 0.8, y - tr * 0.5, tr * 0.7, x + tr * 0.8, y - tr * 0.5, tr * 0.75], '#372f69', 1.7); }
  }
  // the brewhouse wall: tall windows, and the chimneys of the town outside them at sundown
  function windows(c, W, H, q) {
    var T = THEME.brewery, i, k, x, n = Math.max(3, Math.round(W / 250)), sp = W / n, tones = [T.far[1], T.far[2], mix(T.far[2], '#8a5a5c', 0.4)];
    for (i = 0; i < Math.round(W / 40); i++) { bricks(c, q() * W, q() * H * 0.92, 1 + Math.floor(q() * 3), q, tones, 29, 13); }
    for (i = 0; i < n; i++) {
      var wx = i * sp + sp / 2 - 58, wy = 74, ww = 116, wh = 290;
      function arch(g) { c.beginPath(); c.moveTo(wx - g, wy + wh + g); c.lineTo(wx - g, wy + ww / 2); c.arc(wx + ww / 2, wy + ww / 2, ww / 2 + g, Math.PI, 0); c.lineTo(wx + ww + g, wy + wh + g); c.closePath(); }
      arch(11); put(c, '#5d4560', 2.4);
      c.save(); arch(0); c.clip();
      bandsAt(c, wx, wy, ww, wh, ['#5a5a94', '#8a6a9c', '#c47e8e', '#eda57c', '#f7c98a'], q);
      for (k = 0; k < 5; k++) { x = wx + q() * ww; var bh = 60 + q() * 60; c.fillStyle = k % 2 ? '#5a3f62' : '#6c4a6a'; if (k < 2) { poly(c, [x - 6, wy + wh, x - 4, wy + wh - bh - 60, x + 4, wy + wh - bh - 60, x + 6, wy + wh]); } else { c.beginPath(); c.rect(x - 24, wy + wh - bh, 48, bh); } c.fill(); }
      c.fillStyle = 'rgba(255,255,255,0.13)'; poly(c, [wx + 8, wy + wh, wx + 60, wy, wx + 86, wy, wx + 34, wy + wh]); c.fill();
      c.restore();
      arch(0); ink(c, 2.6);
      for (k = 1; k < 3; k++) { line(c, wx + ww * k / 3, wy + (k === 1 ? 5 : 5), wx + ww * k / 3, wy + wh, 3.4); }
      for (k = 0; k < 5; k++) { line(c, wx, wy + 58 + k * 52, wx + ww, wy + 58 + k * 52, 3.4); }
      rr(c, wx - 18, wy + wh + 6, ww + 36, 13, 3); put(c, '#745874', 2.2);
    }
  }
  function bandsAt(c, x, y, w, h, cols, q) { for (var k = 0; k < cols.length; k++) { c.fillStyle = cols[k]; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + h * k / cols.length); c.quadraticCurveTo(x + w * 0.5, y + h * k / cols.length + (q() - 0.5) * 18, x + w, y + h * k / cols.length); c.lineTo(x + w, y + h); c.closePath(); c.fill(); } }

  /* The scenery in front of the far wall. id: which cellar; q: its dice. Its lights are painted into it and
     stay lit. Returns what moves in it, for alive() to draw on top each frame: smoke and steam. */
  function mid(x, theme, id, Wd, Hd, q) {
    var T = THEME[theme], live = [], glow = [];
    pen = T.pen;
    (theme === 'garden' ? midGarden : theme === 'brewery' ? midBrew : midCellar)(x, id, Wd, Hd, q, live, glow);
    x.save(); x.globalCompositeOperation = 'source-atop'; x.fillStyle = T.haze; x.fillRect(0, 0, Wd, Hd); x.restore();
    glow.forEach(function (f) { f(); });         // what is lit shows through the haze
    pen = INK;
    live.forEach(function (o) { if (o.k !== 'smoke') { light(x, T, o); } });
    return live.filter(function (o) { return o.k === 'smoke'; });
  }
  function midCellar(x, id, Wd, Hd, q, live) {
    var sp = 300, bx, k, j, floor = Hd - 6, stone = ['#8f978f', '#a2a79a', '#7f8a86', '#98988a'], rackW;
    for (bx = -70 + q() * 60; bx < Wd + sp; bx += sp) {
      var px = bx + 17, ax = px + sp / 2, ay = 172, R = sp / 2 - 12, left = bx + 42, right = bx + sp - 8;
      furniture(id, left, right, floor);
      for (k = 0; k < 13; k++) {               // the arch, stone by stone, with a keystone
        var a0 = Math.PI + k * Math.PI / 13, a1 = a0 + Math.PI / 13, g = k === 6 ? 7 : (k % 2) * 2.5;
        x.beginPath(); x.arc(ax, ay, R - 1, a0, a1); x.arc(ax, ay, R + 24 + g, a1, a0, true); x.closePath(); put(x, stone[(k * 3 + Math.floor(q() * 2)) % 4], 2.2);
      }
      for (k = ay; k < floor; k += 25) { var jw = (Math.floor(k / 25) % 2) * 3; rr(x, bx - jw, k, 34 + jw * 2, 24, 4); put(x, stone[Math.floor(q() * 4)], 2.2); x.fillStyle = 'rgba(255,255,255,0.14)'; x.fillRect(bx + 3, k + 3, 20, 3); }
      rr(x, bx - 8, ay - 12, 50, 14, 4); put(x, '#b2b3a2', 2.2);
      if (q() < 0.45) { board(px, 250); } else if (id === 'snug' || q() < 0.35) { dartboard(px, 246); }
      line(x, ax, ay - R, ax, 84, 2.4); lampShade(x, ax, 100, 1, '#3f7f66');
      live.push({ k: 'lamp', x: ax, y: 101, s: 1 });
    }
    function board(cx, cy) {              // today's guest ale, in chalk
      rr(x, cx - 20, cy, 40, 50, 2); put(x, '#7a4c26', 2); x.beginPath(); x.rect(cx - 16, cy + 4, 32, 42); put(x, '#2d3a38', 1.6);
      for (var u = 0; u < 4; u++) { line(x, cx - 11, cy + 12 + u * 8.5, cx - 11 + 12 + ((u * 7) % 10), cy + 12 + u * 8.5, 1.8, '#dfe8e2'); }
    }
    function dartboard(cx, cy) {
      disc(x, cx, cy, 25); put(x, '#2c2622', 2.2);
      for (var u = 0; u < 20; u++) { x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 19.5, u * TAU / 20, (u + 1) * TAU / 20); x.closePath(); x.fillStyle = u % 2 ? '#e6d6a8' : '#34302a'; x.fill(); }
      disc(x, cx, cy, 13); x.strokeStyle = '#b5402f'; x.lineWidth = 2.4; x.stroke(); disc(x, cx, cy, 3.4); put(x, '#b5402f', 1.4);
    }
    function furniture(what, l, r, fl) {
      var w = r - l, c2 = (l + r) / 2, row, cols, cr, h, y;
      if (what === 'snug') {                    // the back bar: a dresser of bottles, optics over it and a mirror
        x.beginPath(); x.rect(l + 6, 152, w - 12, fl - 152); put(x, '#6d4527', 2.4);
        for (k = l + 6; k < r - 14; k += 22) { line(x, k, 154, k, fl, 1, 'rgba(30,16,8,0.35)'); }
        rr(x, c2 - 46, 172, 92, 62, 6); put(x, '#d3a24a', 2.2); rr(x, c2 - 40, 178, 80, 50, 4); put(x, '#a9c6c6', 1.8);
        x.fillStyle = 'rgba(255,255,255,0.45)'; poly(x, [c2 - 30, 226, c2 - 6, 180, c2 + 6, 180, c2 - 18, 226]); x.fill();
        [300, 366, 432].forEach(function (sy, si) {
          for (j = l + 22; j < r - 20; j += 15 + q() * 7) { if (q() < 0.88) { bottle(x, j, sy, 10 + q() * 4, 32 + q() * 18, ['#3f7a4c', '#8a4a24', '#b5402f', '#c98a2c', '#3c6a86', '#d9c79a'][Math.floor(q() * 6)], Math.floor(q() * 3)); } }
          rr(x, l + 2, sy, w - 4, 9, 2); put(x, si % 2 ? '#8d5c33' : '#9a6638', 2.2);
        });
        [-1, 1].forEach(function (s) { for (j = 0; j < 2; j++) { var ox = c2 + s * (66 + j * 26); rr(x, ox - 6, 176, 12, 32, 4); put(x, ['#c98a2c', '#dfe6e4', '#8a4a24', '#5a8a5c'][j + (s > 0 ? 2 : 0)], 1.7); rr(x, ox - 4, 208, 8, 9, 2); put(x, '#8d979c', 1.6); line(x, ox, 217, ox, 223, 2.4); } });
        rr(x, l - 6, 470, w + 12, 16, 3); put(x, '#b07a42', 2.4); x.beginPath(); x.rect(l, 486, w, fl - 486); put(x, '#7d5230', 2.2);
        for (k = l + 30; k < r - 20; k += 56) { rr(x, k - 20, 498, 44, 90, 3); put(x, '#8d5e36', 1.8); }
      } else if (what === 'long' || what === 'deep') {          // casks racked three high on timber
        cr = 31; cols = 4; row = w / (cols * cr * 2); x.save(); x.translate(l + 2, 0); x.scale(row, 1);
        for (row = 0; row < 3; row++) {
          y = fl - 32 - cr - row * (cr * 2 + 15);
          for (j = 0; j < cols; j++) { if (row === 2 && q() < 0.2) { continue; } caskEnd(x, cr + j * cr * 2, y, cr - 1.5, j + row); if (q() < 0.35) { x.font = '700 17px "Zilla Slab", Georgia, serif'; x.textAlign = 'center'; x.fillStyle = '#f6eed8'; x.fillText(['X', 'XX', '7', 'XXX', '12'][Math.floor(q() * 5)], cr + j * cr * 2, y - 2); } }
          rr(x, -2, y + cr - 3, cols * cr * 2 + 2, 14, 2); put(x, '#7b5231', 2.2);
          for (j = 0; j <= cols; j += 2) { poly(x, [j * cr * 2 - 8, y + cr - 3, j * cr * 2, y + cr - 14, j * cr * 2 + 8, y + cr - 3]); put(x, '#94673e', 1.8); }
        }
        x.restore();
      } else if (what === 'isles') {            // a great tun: hooped, numbered, with a ladder up it
        var tw = 84 + q() * 16, th = 300 + q() * 50, ty = fl - th;
        x.beginPath(); x.moveTo(c2 - tw * 0.86, ty); x.lineTo(c2 + tw * 0.86, ty); x.quadraticCurveTo(c2 + tw * 1.06, fl - th * 0.4, c2 + tw, fl); x.lineTo(c2 - tw, fl); x.quadraticCurveTo(c2 - tw * 1.06, fl - th * 0.4, c2 - tw * 0.86, ty); x.closePath(); put(x, '#a76c38', 2.6);
        x.save(); x.clip();
        for (k = -5; k <= 5; k++) { x.fillStyle = k % 2 ? 'rgba(255,220,160,0.12)' : 'rgba(70,34,14,0.12)'; x.fillRect(c2 + k * tw / 5.2 - tw / 10.4, ty, tw / 5.2, th); line(x, c2 + k * tw / 5.2 + tw / 10.4, ty, c2 + k * tw / 5.2 + tw / 10.4, fl, 1.4); }
        x.fillStyle = 'rgba(50,22,10,0.3)'; x.fillRect(c2 + tw * 0.5, ty, tw, th); x.fillStyle = 'rgba(255,232,186,0.2)'; x.fillRect(c2 - tw * 0.72, ty, tw * 0.18, th);
        for (k = 0; k < 4; k++) { y = ty + 22 + k * (th - 70) / 3; x.beginPath(); x.rect(c2 - tw * 1.2, y, tw * 2.4, 13); put(x, '#7d888e', 2); x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(c2 - tw * 0.8, y + 2.5, tw * 0.6, 2.5); }
        x.restore();
        rr(x, c2 - 27, fl - th * 0.62, 54, 40, 5); put(x, '#efe1ba', 2.2); x.fillStyle = '#5b3a1e'; x.font = '700 20px "Zilla Slab", Georgia, serif'; x.textAlign = 'center'; x.fillText('No ' + (1 + Math.floor(q() * 9)), c2, fl - th * 0.62 + 27);
        [-9, 9].forEach(function (s) { line(x, c2 + tw + 16 + s, ty - 16, c2 + tw + 16 + s, fl, 5.4); line(x, c2 + tw + 16 + s, ty - 16, c2 + tw + 16 + s, fl, 2.6, '#b98a50'); });
        for (y = ty; y < fl; y += 19) { line(x, c2 + tw + 7, y, c2 + tw + 25, y, 4.6); line(x, c2 + tw + 7, y, c2 + tw + 25, y, 2.1, '#d0a262'); }
      } else {                                  // wine racks: a lattice full of bottle ends
        h = 330; rackW = w - 14; x.beginPath(); x.rect(l + 7, fl - h, rackW, h); put(x, '#4b2f1f', 2.4);
        x.save(); x.beginPath(); x.rect(l + 7, fl - h, rackW, h); x.clip();
        for (y = 0; y < h / 21 + 1; y++) { for (j = 0; j < rackW / 42 + 1; j++) { if (q() < 0.82) { var ex = l + 7 + j * 42 + (y % 2) * 21, ey = fl - h + y * 21; disc(x, ex, ey, 9.4); put(x, ['#3e6b49', '#2f5a44', '#6b3a34', '#87602c'][Math.floor(q() * 4)], 1.6); disc(x, ex, ey, 4.6); put(x, ['#c23a2e', '#d8b04a', '#e8dcb8'][Math.floor(q() * 3)], 1.2); } } }
        for (j = -20; j < rackW / 42 + 20; j++) { [1, -1].forEach(function (s) { line(x, l + 7 + j * 42 + 21, fl - h, l + 7 + j * 42 + 21 + s * h, fl, 6); line(x, l + 7 + j * 42 + 21, fl - h, l + 7 + j * 42 + 21 + s * h, fl, 3.2, '#8f6237'); }); }
        x.restore();
        x.beginPath(); x.rect(l + 7, fl - h, rackW, h); ink(x, 7); ink(x, 3.6, '#a06f40');
        rr(x, l, fl - h - 9, w, 13, 3); put(x, '#a06f40', 2.2);
      }
    }
  }
  function tree(c, x, y, h, r, q) {
    c.beginPath(); c.moveTo(x - 9, y); c.quadraticCurveTo(x - 4, y - h * 0.5, x - 6, y - h); c.lineTo(x + 6, y - h); c.quadraticCurveTo(x + 5, y - h * 0.5, x + 11, y); c.closePath(); put(c, '#6f4a34', 2.2);
    line(c, x + 3, y - h * 0.62, x + 22, y - h * 0.9, 5);
    var p = [x, y - h - r * 0.4, r, x - r * 0.9, y - h + r * 0.05, r * 0.72, x + r * 0.9, y - h - r * 0.02, r * 0.76, x - r * 0.5, y - h - r * 1.0, r * 0.7, x + r * 0.55, y - h - r * 0.95, r * 0.68];
    lumps(c, p, '#3f7a4a', 2.6); c.save(); c.beginPath(); for (var i = 0; i < p.length; i += 3) { c.moveTo(p[i] + p[i + 2], p[i + 1]); c.arc(p[i], p[i + 1], p[i + 2], 0, TAU); } c.clip();
    lumps(c, shift(p, -0.22, -0.3, 0.8), '#5c9a55', 0); lumps(c, shift(p, -0.36, -0.48, 0.42), '#86bd66', 0); c.restore();
    for (i = 0; i < 9; i++) { var a = q() * TAU, d = q() * r; c.beginPath(); c.arc(x + Math.cos(a) * d, y - h - r * 0.4 + Math.sin(a) * d, 6, 0.4, 2.5); ink(c, 1.5); }
  }
  function midGarden(x, id, Wd, Hd, q, live, glow) {
    var floor = Hd - 6, px, k, i;
    // the back of the pub, every so often, with its windows lit
    function pub(bx) {
      var w = 270, h = 176, y = floor - 60, lx, up;
      x.beginPath(); x.rect(bx + 206, y - h - 116, 30, 66); put(x, '#9a5a48', 2.4); x.beginPath(); x.rect(bx + 201, y - h - 122, 40, 10); put(x, '#b06a54', 2.2);
      live.push({ k: 'smoke', x: bx + 221, y: y - h - 126, s: 1, col: '#8f8bb6', n: Math.floor(q() * 40) });
      x.beginPath(); x.rect(bx, y - h, w, h + 60); put(x, '#e2cfa4', 2.6);
      [0, 88, 178, 262].forEach(function (d) { x.beginPath(); x.rect(bx + d, y - h, 9, h + 60); put(x, '#5b3a28', 1.8); });
      x.beginPath(); x.rect(bx, y - h * 0.5, w, 9); put(x, '#5b3a28', 1.8);
      poly(x, [bx + 9, y - h * 0.5, bx + 80, y - h, bx + 88, y - h, bx + 88, y - h + 6, bx + 20, y - h * 0.5]); put(x, '#5b3a28', 1.8);
      poly(x, [bx - 18, y - h + 2, bx + 24, y - h - 78, bx + w - 24, y - h - 78, bx + w + 18, y - h + 2]); put(x, '#8d4a42', 2.6);
      x.save(); x.clip(); for (i = 0; i < 6; i++) { for (k = 0; k < 24; k++) { x.beginPath(); x.arc(bx - 14 + k * 14 + (i % 2) * 7, y - h - 78 + i * 14, 7, 0, Math.PI); ink(x, 1.4); } } x.restore();
      [[26, 0.86], [112, 0.86], [202, 0.86], [26, 0.34], [202, 0.34]].forEach(function (d) {
        lx = bx + d[0]; up = y - h * d[1]; x.beginPath(); x.rect(lx - 4, up - 4, 54, 48); put(x, '#5b3a28', 2);
        glow.push(function () { x.fillStyle = '#ffce6e'; x.fillRect(lx0(d), up0(d), 46, 40); x.fillStyle = '#ffe9ae'; x.fillRect(lx0(d) + 4, up0(d) + 4, 16, 14); pen = '#3a2a38'; line(x, lx0(d) + 23, up0(d), lx0(d) + 23, up0(d) + 40, 3); line(x, lx0(d), up0(d) + 20, lx0(d) + 46, up0(d) + 20, 3); x.beginPath(); x.rect(lx0(d), up0(d), 46, 40); ink(x, 2.2); });
      });
      function lx0(d) { return bx + d[0]; } function up0(d) { return y - h * d[1]; }
      rr(x, bx + 106, y - h * 0.4, 54, 130, 3); put(x, '#3c6a55', 2.4); disc(x, bx + 150, y - h * 0.4 + 64, 3); put(x, '#d9b450', 1.4);
      line(x, bx + w + 4, y - h + 18, bx + w + 54, y - h + 18, 5); rr(x, bx + w + 14, y - h + 26, 40, 50, 4); put(x, '#2f5a8a', 2.4);       // the sign: a pint, no name
      poly(x, [bx + w + 26, y - h + 38, bx + w + 42, y - h + 38, bx + w + 40, y - h + 66, bx + w + 28, y - h + 66]); put(x, '#f0a92e', 1.8); rr(x, bx + w + 24, y - h + 33, 20, 8, 3); put(x, '#fff3d2', 1.6);
    }
    function parasol(bx) {
      var h = 128 + q() * 20, w = 74, y = floor - 24, cols = [['#d2533f', '#f4e6c2'], ['#3f8a6a', '#f4e6c2'], ['#d99a2e', '#f4e6c2']][Math.floor(q() * 3)];
      line(x, bx, y, bx, y - h, 7); line(x, bx, y, bx, y - h, 3.4, '#d8c7a0');
      for (k = 0; k < 6; k++) { var x0 = bx - w + k * w / 3, x1 = x0 + w / 3; x.beginPath(); x.moveTo(bx, y - h - 40); x.quadraticCurveTo((bx + x0) / 2 - (bx - x0) * 0.1, y - h - 26, x0, y - h + 8); x.quadraticCurveTo((x0 + x1) / 2, y - h + 18, x1, y - h + 8); x.quadraticCurveTo((bx + x1) / 2 - (bx - x1) * 0.1, y - h - 26, bx, y - h - 40); x.closePath(); put(x, cols[k % 2], 2); }
      disc(x, bx, y - h - 42, 4); put(x, '#d9b450', 1.6);
      rr(x, bx - 56, y - 44, 112, 9, 2); put(x, '#b98450', 2.2); [-40, 40].forEach(function (d) { poly(x, [bx + d - 4, y - 35, bx + d + 4, y - 35, bx + d * 1.24 + 4, y, bx + d * 1.24 - 4, y]); put(x, '#95683c', 1.9); });
      rr(x, bx - 74, y - 20, 34, 7, 2); put(x, '#b98450', 1.9); rr(x, bx + 40, y - 20, 34, 7, 2); put(x, '#b98450', 1.9);
      [-22, 16].forEach(function (d) { poly(x, [bx + d - 5, y - 60, bx + d + 5, y - 60, bx + d + 4, y - 44, bx + d - 4, y - 44]); put(x, '#f0a92e', 1.6); rr(x, bx + d - 6, y - 64, 12, 6, 2.4); put(x, '#fff3d2', 1.4); });
    }
    for (px = 40 + q() * 60; px < Wd + 60; px += 150 + q() * 90) { tree(x, px, floor - 46, 120 + q() * 70, 44 + q() * 18, q); }
    var posts = [], pubs = [];
    for (px = 30; px < Wd + 240; px += 230 + q() * 50) { posts.push(px); line(x, px, 118, px, floor, 8.4); line(x, px, 118, px, floor, 4.6, '#7b5136'); disc(x, px, 116, 5); put(x, '#a8784c', 1.8); }
    for (px = 130 + q() * 120; px < Wd - 60; px += 820 + q() * 200) { pubs.push(px); pub(px); }
    function clearOf(at) { return pubs.every(function (p) { return at < p - 84 || at > p + 330; }); }
    for (px = 0; px < Wd + 16; px += 17) { var fh = 84 + ((px * 7) % 5); poly(x, [px + 1, floor, px + 1, floor - fh, px + 8.5, floor - fh - 9, px + 16, floor - fh, px + 16, floor]); put(x, (px / 17) % 3 === 0 ? '#9a6c48' : '#8a5e3e', 1.9); }          // the fence
    [70, 26].forEach(function (d) { x.beginPath(); x.rect(-4, floor - d, Wd + 8, 8); put(x, '#7b5136', 1.9); });
    for (px = 20; px < Wd; px += 60 + q() * 130) { var br = 14 + q() * 10; lumps(x, [px, floor - br, br, px - br, floor - br * 0.6, br * 0.8, px + br, floor - br * 0.6, br * 0.8], '#3a7048', 2.2); lumps(x, [px - 4, floor - br * 1.3, br * 0.6, px - br, floor - br * 0.9, br * 0.4], '#5c9a55', 0); }
    for (px = 90 + q() * 200; px < Wd; px += 200 + q() * 120) { if (clearOf(px)) { parasol(px); } }
    for (i = 0; i + 1 < posts.length; i++) {              // festoon lights sagging between the posts, and bunting under some
      var a = posts[i], b = posts[i + 1], sag = 36 + q() * 26, flag = q() < 0.5;
      x.beginPath(); x.moveTo(a, 122); x.quadraticCurveTo((a + b) / 2, 122 + sag * 2, b, 122); ink(x, 2.2);
      for (k = 1; k < 9; k++) { var t = k / 9; live.push({ k: 'bulb', x: a + (b - a) * t, y: 122 + 4 * t * (1 - t) * sag + 5, n: k + i * 3 }); }
      if (flag) { x.beginPath(); x.moveTo(a, 146); x.quadraticCurveTo((a + b) / 2, 146 + sag * 2, b, 146); ink(x, 1.8); for (k = 1; k < 12; k++) { t = k / 12; var fx = a + (b - a) * t, fy = 146 + 4 * t * (1 - t) * sag; poly(x, [fx - 7, fy, fx + 7, fy, fx, fy + 15]); put(x, ['#d2533f', '#f4e6c2', '#d99a2e', '#4f8ab0'][k % 4], 1.6); } }
    }
  }
  function midBrew(x, id, Wd, Hd, q, live) {
    var floor = Hd - 6, px, k, j, copper = '#c9713e', hi = '#eda066', lo = '#92482a';
    // girders and a gantry across the top
    x.beginPath(); x.rect(-4, 34, Wd + 8, 13); put(x, '#6d7884', 2.2); x.beginPath(); x.rect(-4, 80, Wd + 8, 11); put(x, '#5f6a76', 2.2);
    for (px = 0; px < Wd; px += 40) { line(x, px, 48, px + 20, 79, 6.6); line(x, px, 48, px + 20, 79, 3.4, '#6d7884'); line(x, px + 20, 79, px + 40, 48, 6.6); line(x, px + 20, 79, px + 40, 48, 3.4, '#6d7884'); disc(x, px, 41, 2); put(x, '#a7b0b8', 1); }
    for (px = 40 + q() * 60; px < Wd + 200; px += 300 + q() * 80) {
      x.beginPath(); x.rect(px - 11, 91, 22, floor - 91); put(x, '#69737f', 2.2); x.fillStyle = 'rgba(255,255,255,0.2)'; x.fillRect(px - 7, 92, 4, floor); for (k = 110; k < floor; k += 30) { disc(x, px + 5, k, 1.8); put(x, '#a7b0b8', 0.9); }
      line(x, px + 60, 91, px + 60, 116, 2.2); lampShade(x, px + 60, 132, 0.95, '#b8493a'); live.push({ k: 'lamp', x: px + 60, y: 133, s: 0.95 });
      var cx = px + 156, r = 74 + q() * 18, h = 150 + q() * 40, top = floor - h;
      if (q() < 0.78) { kettle(cx, top, r, h); live.push({ k: 'smoke', x: cx, y: 176, s: 1.25, col: '#b9a9c4', n: Math.floor(q() * 40) }); } else { sacks(cx, floor); }
      if (q() < 0.5) { hops(px + 262, 91); }
    }
    function kettle(cx, top, r, h) {                 // a copper: a drum, a dome, a chimney and its pipework
      x.beginPath(); x.moveTo(cx + r - 4, top + 34); x.lineTo(cx + r + 38, top + 34); x.quadraticCurveTo(cx + r + 52, top + 34, cx + r + 52, top + 20); x.lineTo(cx + r + 52, 92); ink(x, 15); ink(x, 10.4, lo); x.save(); x.translate(-2, -2); ink(x, 3, hi); x.restore();
      [[cx + r + 14, top + 26, 8, 16], [cx + r + 43, 200, 18, 8]].forEach(function (f) { x.beginPath(); x.rect(f[0], f[1], f[2], f[3]); put(x, '#d98a50', 1.8); });
      disc(x, cx + r + 52, 262, 12); put(x, '#f3ead2', 2.4); line(x, cx + r + 52, 262, cx + r + 58, 255, 2, '#b5402f');          // a gauge
      poly(x, [cx - 13, top - r + 14, cx - 9, 182, cx + 9, 182, cx + 13, top - r + 14]); put(x, copper, 2.2); rr(x, cx - 15, 174, 30, 10, 3); put(x, hi, 2);
      x.beginPath(); x.arc(cx, top, r, Math.PI, 0); x.lineTo(cx + r, floor); x.lineTo(cx - r, floor); x.closePath(); put(x, copper, 2.8);
      x.save(); x.clip();
      x.fillStyle = lo; x.beginPath(); x.arc(cx, top, r, -1.1, 0); x.lineTo(cx + r, floor); x.lineTo(cx + r * 0.5, floor); x.lineTo(cx + r * 0.5, top); x.closePath(); x.fill();
      x.fillStyle = hi; x.beginPath(); x.ellipse(cx - r * 0.5, top - r * 0.36, r * 0.14, r * 0.4, 0.62, 0, TAU); x.fill(); x.fillRect(cx - r * 0.74, top + 8, r * 0.17, h);
      [0, 0.52].forEach(function (d) { x.beginPath(); x.rect(cx - r - 3, top + d * h, r * 2 + 6, 13); put(x, '#a95a30', 2); for (j = -r + 9; j < r; j += 17) { disc(x, cx + j, top + d * h + 6.5, 2.1); put(x, '#f2b888', 1); } });
      x.restore();
      disc(x, cx - 4, top + h * 0.3, 19); put(x, '#8d979c', 2.4); disc(x, cx - 4, top + h * 0.3, 12.5); put(x, '#ffb84a', 1.9); x.fillStyle = '#ffe3a0'; disc(x, cx - 8, top + h * 0.3 - 4, 4); x.fill();
    }
    function sacks(cx, fl) {                          // malt, piled up
      [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]].forEach(function (s, n) {
        var sx = cx - 58 + s[0] * 58, sy = fl - 24 - s[1] * 42; curve(x, [sx - 33, sy - 16, sx, sy - 23, sx + 33, sy - 16, sx + 31, sy + 18, sx, sy + 23, sx - 31, sy + 18]); put(x, n % 2 ? '#d3b27a' : '#c5a269', 2.2);
        x.fillStyle = 'rgba(110,70,30,0.25)'; oval(x, sx + 10, sy + 10, 17, 9); x.fill(); x.font = '700 13px "Zilla Slab", Georgia, serif'; x.textAlign = 'center'; x.fillStyle = '#7a4f28'; x.fillText('MALT', sx, sy + 5);
      });
    }
    function hops(hx, hy) {                           // a bine hung up to dry
      var n = 7 + Math.floor(q() * 4); x.beginPath(); x.moveTo(hx, hy); for (k = 0; k < n; k++) { x.quadraticCurveTo(hx + (k % 2 ? 9 : -9), hy + 10 + k * 21, hx, hy + 21 + k * 21); } ink(x, 3, '#4d6a34');
      for (k = 0; k < n; k++) { [-1, 1].forEach(function (s) { var ax = hx + s * 11, ay = hy + 18 + k * 21; for (j = 0; j < 3; j++) { oval(x, ax, ay + 7 - j * 4.4, 7 - (2 - j) * 1.5, 4.4); put(x, j === 1 ? '#a6c763' : '#8fb552', 1.4); } }); }
    }
  }

  // a lamp with its flat cone of light, or a bulb on a string with a glow round it
  function light(c, T, o) {
    var x = o.x, y = o.y, s = o.s;
    if (o.k === 'lamp') {
      c.fillStyle = 'rgba(255,222,140,0.1)';
      poly(c, [x - 15 * s, y, x + 15 * s, y, x + 118 * s, y + 230 * s, x - 118 * s, y + 230 * s]); c.fill();
      poly(c, [x - 11 * s, y, x + 11 * s, y, x + 66 * s, y + 196 * s, x - 66 * s, y + 196 * s]); c.fill();
      disc(c, x, y + 2, 26 * s); c.fill();
      c.beginPath(); c.arc(x, y - 0.5, 8 * s, 0, Math.PI); c.closePath(); c.fillStyle = '#fff3c4'; c.fill(); ink(c, 1.8, T.pen);
    } else {
      c.fillStyle = 'rgba(255,214,120,0.17)'; disc(c, x, y + 2, 12); c.fill();
      oval(c, x, y + 2.4, 3, 3.9); c.fillStyle = ['#ffe08a', '#ffc46a', '#fff1be'][o.n % 3]; c.fill(); ink(c, 1.4, T.pen); c.fillStyle = T.pen; c.fillRect(x - 1.6, y - 4, 3.2, 3);
    }
  }
  /* What moves in the scenery, drawn each frame over the top of it: smoke going up in puffs. n: the
     beat. ox, oy: where the scenery is. */
  function alive(c, theme, live, n, ox, oy, W) {
    var x, y, k, T = THEME[theme];
    live.forEach(function (o) {
      x = o.x + ox; y = o.y + oy;
      if (x < -160 || x > W + 160) { return; }
      for (k = 0; k < 5; k++) {
        var a = ((n * 0.5 + o.n + k * 9) % 45) / 45, r = Math.round((5 + a * 13) * o.s * (a > 0.72 ? (1 - a) / 0.28 : 1));
        if (r < 1) { continue; }
        stamp(c, 'puff' + theme + o.col + r, x + Math.sin(a * 5 + k) * 5 + a * 26, y - a * 92 * o.s, [-r * 1.4 - 3, -r - 3, r * 1.4 + 3, r + 3], function (g) {
          g.globalAlpha = 0.72; lumps(g, [0, 0, r, -r * 0.7, r * 0.3, r * 0.6, r * 0.75, r * 0.2, r * 0.55], o.col, 1.6, T.pen);
        });
      }
    });
  }
  // clouds going slowly over the garden, behind everything but the sky
  function clouds(c, W, now) {
    [[0.1, 128, 1.1, 5], [0.42, 72, 0.8, 8], [0.66, 168, 1.35, 4], [0.9, 108, 0.7, 7]].forEach(function (k, i) {
      var s = k[2] * 20;
      stamp(c, 'cloud' + i, ((k[0] * (W + 300) + now / 1000 * k[3]) % (W + 300)) - 150, k[1], [-s * 2.5 - 3, -s - 3, s * 2.7 + 3, s * 1.1 + 3], function (g) {
        var p = [0, 0, s, -s * 1.1, s * 0.3, s * 0.72, s * 1.15, s * 0.25, s * 0.78, s * 2.1, s * 0.5, s * 0.5, -s * 2, s * 0.55, s * 0.45];
        lumps(g, p, '#5b5796', 2, '#1c2050'); lumps(g, shift(p, -0.14, -0.22, 0.74), '#7b73ae', 0);
      });
    });
  }

  // ---------- the ground ----------
  /* The pattern in the soil of each kind of cellar, as a square that repeats: lighter and darker
     patches, stones with an ink line, and little cracks. Laid over the soil's own three tones. */
  var N = 256, soils = {};
  function wrap(c, draw, x, y, m) { [-N, 0, N].forEach(function (dx) { [-N, 0, N].forEach(function (dy) { if (x + dx > -m && x + dx < N + m && y + dy > -m && y + dy < N + m) { c.save(); c.translate(x + dx, y + dy); draw(); c.restore(); } }); }); }
  function soil(theme) {
    if (soils[theme]) { return soils[theme]; }
    var cv = document.createElement('canvas'), c, q = dice(theme.length * 31 + 5), i, k;
    cv.width = N; cv.height = N; c = cv.getContext('2d', { willReadFrequently: true });
    function lump(rx, ry, n) { var p = [], a0 = q() * 6; for (var j = 0; j < n; j++) { var a = a0 + j * TAU / n, w = 0.78 + q() * 0.4; p.push(Math.cos(a) * rx * w, Math.sin(a) * ry * w); } return p; }
    function each(count, make) { for (i = 0; i < count; i++) { var f = make(); wrap(c, f, q() * N, q() * N, 60); } }
    each(9, function () { var p = lump(26 + q() * 22, 9 + q() * 9, 7), dark = q() < 0.55; return function () { curve(c, p); c.fillStyle = dark ? 'rgba(70,32,18,0.17)' : 'rgba(255,214,150,0.15)'; c.fill(); }; });
    each(theme === 'brewery' ? 5 : 9, function () {           // stones
      var r = 4 + q() * 6, p = lump(r * 1.25, r, 7), col = theme === 'garden' ? ['#a29c94', '#b8ada0', '#8b8884'][Math.floor(q() * 3)] : theme === 'cellar' ? ['#b9a48a', '#9a8a7c', '#c9b394'][Math.floor(q() * 3)] : ['#c99a68', '#a87f5c'][Math.floor(q() * 2)];
      return function () { curve(c, p); put(c, col, 1.5); c.fillStyle = 'rgba(255,255,255,0.4)'; oval(c, -r * 0.35, -r * 0.35, r * 0.36, r * 0.2, -0.4); c.fill(); };
    });
    each(13, function () { var a = q() * 6, l = 5 + q() * 8; return function () { c.rotate(a); c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, -3, l, 1); ink(c, 1.3, 'rgba(52,24,14,0.42)'); }; });
    if (theme === 'brewery') { each(60, function () { var a = q() * 6; return function () { c.rotate(a); oval(c, 0, 0, 3.4, 1.7); put(c, '#ffd984', 0.9); }; }); }
    else { each(34, function () { var r = 0.8 + q(); return function () { disc(c, 0, 0, r); c.fillStyle = q() < 0.5 ? 'rgba(60,28,16,0.4)' : 'rgba(255,226,170,0.42)'; c.fill(); }; }); }
    soils[theme] = c.getImageData(0, 0, N, N).data;
    return soils[theme];
  }
  // bark, leaves and stonework, the same way
  var skins = null;
  function skin() {
    if (skins) { return skins; }
    skins = {};
    function make(id, base, paint) { var cv = document.createElement('canvas'), c; cv.width = N; cv.height = N; c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = base; c.fillRect(0, 0, N, N); paint(c, dice(id * 97)); skins[id] = c.getImageData(0, 0, N, N).data; }
    make(2, '#8a5c3c', function (c, q) { for (var i = 0; i < 46; i++) { var x = q() * N, y = q() * N, l = 12 + q() * 24; wrap(c, function () { c.beginPath(); c.moveTo(0, -l); c.quadraticCurveTo(3, 0, 0, l); ink(c, 1.6, i % 3 ? 'rgba(58,30,18,0.7)' : 'rgba(214,160,110,0.65)'); }, x, y, 60); } });
    make(3, '#58a044', function (c, q) {
      for (var i = 0; i < 120; i++) { var x = q() * N, y = q() * N, r = 6 + q() * 5; wrap(c, function () { disc(c, 0, 0, r); c.fillStyle = i % 3 === 0 ? '#74bd52' : i % 3 === 1 ? '#4a8d3e' : '#61ab49'; c.fill(); c.beginPath(); c.arc(0, 0, r, 0.3, 2.6); ink(c, 1.4, 'rgba(24,58,30,0.6)'); }, x, y, 20); }
    });
    make(8, '#4f4a58', function (c, q) { for (var y = 0; y < 16; y++) { for (var x = -1; x < 8; x++) { rr(c, x * 32 + (y % 2) * 16 + 1.2, y * 16 + 1.2, 29.6, 13.6, 3); c.fillStyle = ['#a9a3b4', '#b8b2c0', '#9b95a8', '#aea9b6'][Math.floor(q() * 4)]; c.fill(); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x * 32 + (y % 2) * 16 + 4, y * 16 + 3, 18, 2); } } });
    make(9, '#6e2a26', function (c, q) { for (var y = 0; y < 27; y++) { for (var x = -1; x < 22; x++) { c.beginPath(); c.arc(x * 12 + (y % 2) * 6 + 6, y * 9.5, 7, 0, Math.PI); c.closePath(); put(c, ['#cf5442', '#c04a3a', '#d8634c'][Math.floor(q() * 3)], 1.2); } } });
    return skins;
  }
  /* What is buried in the floor, for the eye only: corks, crown corks, broken bottles, old bricks,
     bones, a boot and runs of pipe. Blasts take it away with the soil round it. */
  function buried(c, theme, W, H, q) {
    var n = Math.round(W * H / 9500), i, k, t, a, r;
    for (i = 0; i < n; i++) {
      c.save(); c.translate(q() * W, q() * H); a = q() * TAU; t = q(); c.rotate(a);
      if (t < 0.17) { r = 6 + q() * 6; curve(c, [-r, -r * 0.5, -r * 0.2, -r * 0.9, r, -r * 0.5, r * 1.1, r * 0.4, 0, r * 0.8, -r * 1.1, r * 0.4]); put(c, theme === 'garden' ? '#aaa39a' : '#b39c84', 1.6); c.fillStyle = 'rgba(255,255,255,0.35)'; oval(c, -r * 0.3, -r * 0.4, r * 0.4, r * 0.18); c.fill(); }
      else if (t < 0.3) { rr(c, -7, -4, 14, 8, 2.4); put(c, '#dcb47c', 1.5); c.fillStyle = 'rgba(120,70,30,0.4)'; c.fillRect(2, -3, 1.6, 6); c.fillRect(-3, -3, 1.2, 6); }
      else if (t < 0.45) { c.scale(1.1, 1.1); cap(c, ['#c0392b', '#d9a441', '#8e9aa6', '#2e6db4'][Math.floor(q() * 4)]); }
      else if (t < 0.57) { poly(c, [-8, 3, -6, -5, -1, -3, 3, -9, 5, -2, 9, 3]); put(c, q() < 0.5 ? '#5aa06a' : '#b8752c', 1.5); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(-4, -2, 6, 1.4); }
      else if (t < 0.7) { for (k = 0; k < 3; k++) { rr(c, -15 + (k % 2) * 16 + (k > 1 ? 8 : 0), k > 1 ? 1 : -9, 15, 9, 1.6); put(c, k ? '#a9503c' : '#b85c44', 1.6); } }
      else if (t < 0.79) { line(c, -8, 0, 8, 0, 6); [[-9, -2.6], [-9, 2.6], [9, -2.6], [9, 2.6]].forEach(function (p) { disc(c, p[0], p[1], 3.2); put(c, '#efe5cd', 1.5); }); line(c, -8, 0, 8, 0, 3.4, '#efe5cd'); }          // the landlord's dog had these
      else if (t < 0.84) { c.scale(1.25, 1.25); poly(c, [-5, -9, 2, -9, 2, 1, 9, 3, 9, 7, -5, 7]); put(c, '#6d4a34', 1.5); c.fillStyle = '#3c2820'; c.fillRect(-5, 5.4, 14, 1.8); line(c, 0, -5, 2, -5, 1.1); line(c, 0, -2, 2, -2, 1.1); }
      else if (t < 0.9 && theme === 'garden') { c.beginPath(); c.moveTo(-18, 0); c.quadraticCurveTo(-6, -9, 4, 0); c.quadraticCurveTo(12, 6, 20, -3); ink(c, 5); ink(c, 2.6, '#8a6242'); }
      else if (t < 0.95) { poly(c, [-6, -8, 6, -8, 4.6, 8, -4.6, 8]); put(c, 'rgba(206,232,234,0.75)', 1.5); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(-3.4, -5, 1.6, 10); }          // a pint glass someone lost
      else { r = 70 + q() * 120; c.rotate(-a + (q() - 0.5) * 0.3); rr(c, -r, -5.5, r * 2, 11, 2); put(c, theme === 'garden' ? '#8f9aa0' : '#c9733c', 1.7); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(-r + 3, -3.4, r * 2 - 6, 2); for (k = -r + 26; k < r - 10; k += 62) { rr(c, k, -7.5, 9, 15, 2); put(c, theme === 'garden' ? '#a9b4ba' : '#e08c50', 1.6); } }
      c.restore();
    }
  }
  function cap(c, col) {                    // a crown cork, face on
    var k, n = 13; c.beginPath(); for (k = 0; k <= n * 2; k++) { var an = k * Math.PI / n, rad = k % 2 ? 5 : 6.2; c.lineTo(Math.cos(an) * rad, Math.sin(an) * rad); } c.closePath(); put(c, mix(col, INK, 0.22), 1.3);
    disc(c, 0, 0, 4.1); put(c, col, 0); c.fillStyle = 'rgba(255,255,255,0.5)'; oval(c, -1.4, -1.8, 1.4, 0.9, -0.5); c.fill();
  }

  // what stands in the cellar: barrels, stacks of them, kegs, crates and big casks laid on their side
  var LABEL = ['#c8432f', '#2f6fb8', '#3c8a4e', '#d9a02e'];
  function prop(c, p) {
    var hw = p.hw, hh = p.hh, k, n = Math.floor(p.x);
    pen = INK; c.save(); c.translate(p.x, p.y); c.rotate((p.a || 0) * Math.PI / 180);
    if (p.k === 'barrel') { caskEnd(c, 0, 0, p.r, n); }
    else if (p.k === 'stack') { var h = p.r * 0.866; caskEnd(c, -p.r, h, p.r, n); caskEnd(c, p.r, h, p.r, n + 1); caskEnd(c, 0, -h, p.r, n + 2); }
    else if (p.k === 'keg') {                 // a steel keg stood up: two rolling rings and a brewer's band
      c.save(); rr(c, -hw, -hh, hw * 2, hh * 2, 5); c.clip();
      c.fillStyle = '#b3c0c6'; c.fillRect(-hw, -hh, hw * 2, hh * 2); c.fillStyle = '#7d8b93'; c.fillRect(hw * 0.42, -hh, hw, hh * 2); c.fillStyle = '#eef4f5'; c.fillRect(-hw * 0.62, -hh, hw * 0.26, hh * 2);
      c.beginPath(); c.rect(-hw - 2, -hh * 0.2, hw * 2 + 4, hh * 0.44); put(c, LABEL[n % 4], 1.3); c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(hw * 0.42, -hh * 0.2, hw, hh * 0.44);
      star(c, 0, hh * 0.02, hh * 0.15, hh * 0.06, 5, -1.57); c.fillStyle = '#fff3d2'; c.fill();
      [-0.58, 0.58].forEach(function (f) { rr(c, -hw - 3, hh * f - 3.4, hw * 2 + 6, 6.8, 3); put(c, '#94a3ab', 1.4); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(-hw * 0.7, hh * f - 2, hw * 0.7, 1.6); });
      rr(c, -hw * 0.5, -hh + 2.4, hw, 4, 1.6); put(c, '#3d484e', 1); c.restore();
    } else if (p.k === 'crate') {             // a beer crate: boards, corner posts, and what is in it on the side
      var bd = hh * 2 / 4; for (k = 0; k < 4; k++) { c.beginPath(); c.rect(-hw, -hh + k * bd, hw * 2, bd); put(c, ['#d09a56', '#c08a48', '#d6a262', '#b9813f'][(k + n) % 4], 1.4); line(c, -hw + 8 + (k * 13) % hw, -hh + (k + 0.5) * bd, -hw + 14 + (k * 13) % hw, -hh + (k + 0.45) * bd, 0.9, 'rgba(80,42,16,0.6)'); }
      c.fillStyle = 'rgba(80,36,12,0.2)'; c.fillRect(hw * 0.35, -hh, hw, hh * 2);
      [-1, 1].forEach(function (s) { c.beginPath(); c.rect(s > 0 ? hw - 6.5 : -hw, -hh, 6.5, hh * 2); put(c, '#a56e36', 1.4); [-0.7, 0.7].forEach(function (f) { disc(c, s * (hw - 3.2), hh * f, 1.1); c.fillStyle = INK; c.fill(); }); });
      if (hw > 16) { c.save(); c.globalAlpha = 0.85; c.fillStyle = '#5b3216'; c.scale(hh / 17, hh / 17); [-5.5, 5.5].forEach(function (d) { poly(c, [d - 3, 8, d - 3, -1, d - 1.2, -4, d - 1.2, -9, d + 1.2, -9, d + 1.2, -4, d + 3, -1, d + 3, 8]); c.fill(); }); c.restore(); }
    } else {                                  // a big cask on its side: staves along it, hoops round it, a chalk mark
      c.beginPath(); c.moveTo(-hw, -hh * 0.8); c.quadraticCurveTo(0, -hh * 1.2, hw, -hh * 0.8); c.lineTo(hw, hh * 0.8); c.quadraticCurveTo(0, hh * 1.2, -hw, hh * 0.8); c.closePath();
      c.save(); c.clip(); c.fillStyle = '#b87a40'; c.fillRect(-hw, -hh * 1.3, hw * 2, hh * 2.6);
      function stave(a, b, col) { c.beginPath(); c.moveTo(-hw, hh * 0.8 * a); c.quadraticCurveTo(0, hh * 1.2 * a, hw, hh * 0.8 * a); c.lineTo(hw, hh * 0.8 * b); c.quadraticCurveTo(0, hh * 1.2 * b, -hw, hh * 0.8 * b); c.closePath(); put(c, col, 1.2); }
      for (k = 0; k < 7; k++) { stave(-1 + k * 2 / 7, -1 + (k + 1) * 2 / 7, ['#d6a05c', '#dcaa68', '#c68c4a', '#bb7f40', '#c28846', '#a66d34', '#8f5a2a'][k]); }
      [-0.86, -0.36, 0.36, 0.86].forEach(function (u) { c.beginPath(); c.rect(hw * u - 3.4, -hh * 1.3, 6.8, hh * 2.6); put(c, '#74808a', 1.4); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(hw * u - 2, -hh * 0.92, 1.8, hh * 0.7); });
      c.fillStyle = '#fff6e0'; c.font = '700 ' + Math.round(hh * 0.62) + 'px "Zilla Slab", Georgia, serif'; c.textAlign = 'center'; c.fillText(['XXX', 'No 7', 'BEST', 'XX', 'OLD'][n % 5], 0, hh * 0.24); c.restore();
    }
    c.restore();
  }
  // a brewhouse copper stood in the malt, and its chimney: k = { x, y (the spring of the dome), r, top }
  function copper(c, k) {
    var x = k.x, y = k.y, r = k.r, j; pen = INK;
    c.beginPath(); c.rect(x - 9.5, k.top - 62, 19, 70); put(c, '#c9713e', 0); c.fillStyle = '#f0a86c'; c.fillRect(x - 6.5, k.top - 62, 3.6, 70); c.fillStyle = '#964a2a'; c.fillRect(x + 3.6, k.top - 62, 6, 70);
    for (j = 0; j < 3; j++) { c.beginPath(); c.rect(x - 11, k.top - 60 + j * 22, 22, 6); put(c, '#e08c50', 1.5); }
    c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.lineTo(x + r, y + 260); c.lineTo(x - r, y + 260); c.closePath(); c.save(); c.clip();
    c.fillStyle = '#d17a44'; c.fillRect(x - r, y - r, r * 2, 700);
    c.fillStyle = '#a8562f'; c.beginPath(); c.moveTo(x + r * 0.3, y - r); c.quadraticCurveTo(x + r * 0.62, y - r * 0.5, x + r * 0.56, y); c.lineTo(x + r * 0.56, y + 700); c.lineTo(x + r, y + 700); c.lineTo(x + r, y - r); c.fill();
    c.fillStyle = '#f2ad72'; oval(c, x - r * 0.48, y - r * 0.42, r * 0.13, r * 0.36, 0.7); c.fill(); c.fillRect(x - r * 0.76, y + 14, r * 0.14, 600); c.fillStyle = '#fbd3a4'; oval(c, x - r * 0.53, y - r * 0.5, r * 0.05, r * 0.17, 0.7); c.fill();
    [0, 46, 92].forEach(function (d) { c.beginPath(); c.rect(x - r - 3, y + d - 5, r * 2 + 6, 11); put(c, '#b8622f', 1.6); for (j = -r + 7; j < r; j += 13) { disc(c, x + j, y + d + 0.5, 1.9); put(c, '#ffcf9a', 0.8); } });
    disc(c, x + r * 0.06, y - r * 0.42, r * 0.2); put(c, '#97a3a9', 1.8); disc(c, x + r * 0.06, y - r * 0.42, r * 0.135); put(c, '#ffb84a', 1.4); c.fillStyle = '#ffe9b0'; disc(c, x + r * 0.02, y - r * 0.46, r * 0.045); c.fill();
    c.restore();
  }
  // things growing or lying on the open top of the ground, all small: they are only paint
  function tuft(c, theme, x, y, q) {
    var t = q(), k, h; pen = INK; c.save(); c.translate(x, y + 1.6);
    if (theme === 'garden') {
      if (t < 0.8) { h = 5 + q() * 5; c.beginPath(); c.moveTo(-5, 1); c.quadraticCurveTo(-5.4, -h * 0.4, -7, -h * 0.7); c.quadraticCurveTo(-3, -h * 0.5, -1.8, -1); c.quadraticCurveTo(-1, -h * 0.7, 0.8, -h); c.quadraticCurveTo(1.6, -h * 0.5, 2, -1); c.quadraticCurveTo(3.4, -h * 0.4, 6.6, -h * 0.6); c.quadraticCurveTo(5, -h * 0.2, 5, 1); put(c, q() < 0.5 ? '#8fd052' : '#74be44', 1.3); }
      else if (t < 0.94) { line(c, 0, 0, 0.6, -6, 1.5, '#3f7a34'); for (k = 0; k < 5; k++) { disc(c, 0.6 + Math.cos(k * 1.257) * 2.1, -7.4 + Math.sin(k * 1.257) * 2.1, 1.5); put(c, '#fff8ea', 0.7); } disc(c, 0.6, -7.4, 1.3); put(c, '#f2c230', 0.5); }
      else { rr(c, -1.5, -5, 3, 6, 1.2); put(c, '#f3e6cc', 1.1); c.beginPath(); c.arc(0, -4.4, 4.6, Math.PI, 0); c.closePath(); put(c, '#d2452f', 1.3); c.fillStyle = '#fff3e0'; disc(c, -1.6, -6.4, 0.9); c.fill(); disc(c, 1.7, -6, 0.7); c.fill(); }
    } else if (theme === 'brewery') {
      if (t < 0.7) { c.beginPath(); c.moveTo(-7, 1); c.quadraticCurveTo(0, -4 - q() * 4, 7, 1); put(c, '#ffd874', 1.3); } else { c.rotate((q() - 0.5) * 0.7); line(c, 0, 1, 0, -6, 1.4, '#c9922e'); for (k = 0; k < 3; k++) { oval(c, -1.6, -5 - k * 2, 1.7, 1); put(c, '#f2c04a', 0.7); oval(c, 1.6, -5 - k * 2, 1.7, 1); put(c, '#f2c04a', 0.7); } }
    } else if (t < 0.55) { c.beginPath(); c.moveTo(-7, 1); c.quadraticCurveTo(-1, -4 - q() * 3, 7, 1); put(c, '#ffe6a8', 1.3); }
    else if (t < 0.8) { c.beginPath(); c.arc(0, -2.4, 2.8, 0.4, 5.2); ink(c, 3.2); ink(c, 1.5, '#f0d298'); }          // a curl of wood shaving
    else { rr(c, -4, -4.6, 8, 5, 1.5); put(c, '#dcb47c', 1.3); c.fillStyle = '#b98c54'; c.fillRect(1.6, -4, 1.4, 4); }
    c.restore();
  }
  // the ropes along a bridge, inked: at(x) is where its deck is
  function rails(c, xa, xb, at) {
    var k, x, L = xb - xa; pen = INK;
    for (x = xa + 3; x < xb; x += 16) { line(c, x, at(x) - 10, x, at(x), 3.4); line(c, x, at(x) - 10, x, at(x), 1.6, '#a87444'); }
    [xa + 1, xb - 1].forEach(function (e) { line(c, e, at(e) - 15, e, at(e) + 2, 5.4); line(c, e, at(e) - 15, e, at(e) + 2, 3, '#b07a42'); });
    c.beginPath(); for (k = 0; k <= 24; k++) { x = xa + L * k / 24; if (k) { c.lineTo(x, at(x) - 9.5); } else { c.moveTo(x, at(x) - 9.5); } } ink(c, 3.2); ink(c, 1.5, '#ecd2a0');
  }
  // a shelf someone has put up: a plank with a peg at each end, L and T its half length and half depth
  function plank(c, L, T) {
    pen = INK; rr(c, -L - T, -T, 2 * (L + T), 2 * T, T); put(c, '#c99450', 1.6);
    c.save(); rr(c, -L - T + 0.8, -T + 0.8, 2 * (L + T) - 1.6, 2 * T - 1.6, T - 0.8); c.clip(); c.fillStyle = '#e8bc78'; c.fillRect(-L - T, -T, 2 * (L + T), T * 0.7); c.fillStyle = '#a06c34'; c.fillRect(-L - T, T * 0.5, 2 * (L + T), T); c.restore();
    line(c, -L * 0.5, 0.3, -L * 0.1, 0.8, 0.9, 'rgba(80,42,16,0.7)'); line(c, L * 0.2, -0.6, L * 0.5, -0.2, 0.9, 'rgba(80,42,16,0.7)');
    [-L, L].forEach(function (x) { disc(c, x, 0, 2); put(c, '#8b969c', 1); });
  }
  // the walls and roof round a closed cellar, as a square that repeats, drawn at double size
  function wall(theme) {
    var b = document.createElement('canvas'), c = b.getContext('2d'), q = dice(9), x, y; b.width = 96; b.height = 48; pen = INK; c.scale(2, 2);
    if (theme === 'garden') { c.fillStyle = '#5a3a24'; c.fillRect(0, 0, 48, 24); for (x = 0; x < 4; x++) { c.beginPath(); c.rect(x * 12 + 0.6, -2, 10.8, 28); put(c, x % 2 ? '#a8754a' : '#b98556', 1.4); line(c, x * 12 + 4, 6 + x * 3, x * 12 + 4.6, 14 + x * 2, 0.8, 'rgba(70,36,16,0.6)'); disc(c, x * 12 + 6, 4, 1); c.fillStyle = INK; c.fill(); } }
    else if (theme === 'brewery') { c.fillStyle = '#75808c'; c.fillRect(0, 0, 48, 24); [0, 24].forEach(function (d) { c.beginPath(); c.rect(d, 0, 24, 24); put(c, d ? '#7d8996' : '#8b97a3', 1.5); c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(d + 2, 2, 19, 2); [[4, 5], [20, 5], [4, 20], [20, 20]].forEach(function (p) { disc(c, d + p[0], p[1], 1.4); put(c, '#c2ccd4', 0.8); }); }); }
    else { c.fillStyle = '#4a261d'; c.fillRect(0, 0, 48, 24); for (y = 0; y < 2; y++) { for (x = -1; x < 3; x++) { rr(c, x * 24 + y * 12 + 0.8, y * 12 + 0.8, 22.4, 10.4, 2); c.fillStyle = ['#b85c44', '#a9503c', '#c46a4e'][Math.floor(q() * 3)]; c.fill(); c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(x * 24 + y * 12 + 3, y * 12 + 2.2, 13, 1.6); } } }
    return b;
  }
  /* The rim of a fresh hole: a ragged scorched band and an ink line, on whatever ground is left. The
     caller has cut the hole and is painting only on what is there. */
  function rim(c, x, y, r) {
    var q = dice(Math.round(x) * 73 + Math.round(y) * 179), n = Math.max(8, Math.round(r / 2.4)), p = [], k, a, d;
    if (r > 7) {
      for (k = 0; k < n; k++) { a = k * TAU / n; d = r + 3.4 + (k % 2 ? 0 : 1) * (2 + q() * Math.min(7, r * 0.16)); p.push(x + Math.cos(a) * d, y + Math.sin(a) * d); }
      curve(c, p); c.fillStyle = 'rgba(52,24,16,0.5)'; c.fill();
      disc(c, x, y, r + 3.2); c.fillStyle = 'rgba(38,18,14,0.45)'; c.fill();
      for (k = 0; k < r / 9; k++) { a = q() * TAU; d = r + 3; line(c, x + Math.cos(a) * d, y + Math.sin(a) * d, x + Math.cos(a + 0.1) * (d + 4 + q() * 6), y + Math.sin(a + 0.1) * (d + 4 + q() * 6), 1.3, 'rgba(38,20,15,0.75)'); }
    }
    disc(c, x, y, r + 0.9); ink(c, r > 7 ? 3 : 2, INK);
  }

  window.CoScene = {
    BEAT: BEAT, INK: INK, THEME: THEME, FLOODS: FLOODS, N: N, dice: dice, mix: mix,
    disc: disc, oval: oval, rr: rr, poly: poly, soft: soft, curve: curve, ink: ink, put: put, line: line, lumps: lumps, stamp: stamp, forget: forget, keeping: keeping, shift: shift, star: star,
    back: back, mid: mid, alive: alive, clouds: clouds, soil: soil, skin: skin, buried: buried, prop: prop, copper: copper, tuft: tuft, rails: rails, plank: plank, wall: wall, rim: rim, cap: cap, caskEnd: caskEnd
  };
})();
