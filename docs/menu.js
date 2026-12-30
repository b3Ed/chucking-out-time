/* The start menu's picture: closing time outside the pub, with the squads at the table stood on the
   grass waiting to be let at each other. Also the wood the menu is made of: the boards on the post,
   the frame round the chalkboard. The same hand as the rest of the game (scene.js): an ink line and
   flat colour, and nothing moves more than a few times a second, so it costs next to nothing.
   Only draws. What the buttons do is in app.js. */
(function () {
  'use strict';
  var K = window.CoScene, Art = window.CoSnacks, E = window.CoEffects, INK = K.INK, put = K.put, line = K.line, rr = K.rr, soft = K.soft, disc = K.disc;
  var TITLE = '"Zilla Slab", Rockwell, Georgia, serif';

  // ---------- wood ----------
  var TONES = { wood: ['#b87a42', '#d79c5e', '#935b2c'], amber: ['#eaa532', '#ffcf6b', '#bd7a17'], green: ['#4d8a5e', '#79b586', '#33633f'], red: ['#c2503a', '#e88468', '#8f3323'] };
  /* A board, w by h: its ends sawn a little rough, an ink line round it, the grain, and a nail at each
     end. tip: the right end cut to a point, for the ones on the signpost. */
  function board(c, w, h, tone, seed, tip) {
    var q = K.dice(seed * 7919 + 13), T = TONES[tone] || TONES.wood, m = 3, i, x, y, p = tip ? Math.min(26, h * 0.5) : 0;
    function edge() { return q() * 2.4; }
    var pts = [m + edge(), m + edge(), w * 0.4, m + edge() * 0.6, w - m - p - edge(), m + edge()];
    if (p) { pts.push(w - m, h / 2 + edge() - 1); }
    pts.push(w - m - p - edge(), h - m - 3 - edge(), w * 0.55, h - m - 3 + edge() * 0.4, m + edge(), h - m - 3 - edge(), m + 2.5 + edge(), h * 0.5);
    c.save(); c.translate(0, 3); soft(c, pts, 5); put(c, INK, 5); c.restore();          // its thickness, underneath
    soft(c, pts, 5); put(c, T[0], 5);
    c.save(); soft(c, pts, 5); c.clip();
    c.fillStyle = T[1]; c.fillRect(0, 0, w, m + h * 0.13);
    c.fillStyle = T[2]; c.fillRect(0, h - m - h * 0.17, w, h);
    c.globalAlpha = 0.5;
    for (i = 0; i < 3 + w / 90; i++) {          // the grain
      x = q() * w; y = h * (0.24 + q() * 0.5); var L = 24 + q() * 70;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + L / 2, y + (q() - 0.5) * 5, x + L, y + (q() - 0.5) * 3); K.ink(c, 1.6, T[2]);
    }
    if (q() < 0.7) { x = w * (0.62 + q() * 0.2); y = h * (0.36 + q() * 0.25); K.oval(c, x, y, 6, 3.4); K.ink(c, 1.5, T[2]); K.oval(c, x, y, 2.4, 1.2); c.fillStyle = T[2]; c.fill(); }          // a knot
    c.restore();
    soft(c, pts, 5); K.ink(c, 2.6);
    [[m + 11, h * 0.5 - 1], [w - m - p - 10, h * 0.5 - 1]].forEach(function (n) { disc(c, n[0], n[1], 3); put(c, '#c7ced0', 1.8); });
  }
  // the chalkboard: slate, wiped but not very well, in a wooden frame
  function slate(c, w, h) {
    var q = K.dice(4177), F = Math.min(18, w * 0.035), i, k;
    rr(c, 3, 3, w - 6, h - 6, 12); put(c, INK, 6);
    rr(c, 4, 4, w - 8, h - 8, 11); c.fillStyle = TONES.wood[0]; c.fill();
    c.save(); rr(c, 4, 4, w - 8, h - 8, 11); c.clip();
    c.fillStyle = TONES.wood[1]; c.fillRect(0, 0, w, 8); c.fillRect(0, 0, 8, h); c.fillStyle = TONES.wood[2]; c.fillRect(0, h - 9, w, 9); c.fillRect(w - 9, 0, 9, h);
    for (i = 0; i < w / 40; i++) { k = q() * w; var at = i % 2 ? 6 + q() * (F - 8) : h - F + q() * (F - 8); line(c, k, at, k + 20 + q() * 40, at + q(), 1.4, TONES.wood[2]); }
    for (i = 0; i < h / 50; i++) { k = q() * h; at = i % 2 ? 6 + q() * (F - 8) : w - F + q() * (F - 8); line(c, at, k, at + q(), k + 20 + q() * 40, 1.4, TONES.wood[2]); }
    c.restore();
    [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]].forEach(function (g) { line(c, g[0] + g[2] * 6, g[1] + g[3] * 6, g[0] + g[2] * F, g[1] + g[3] * F, 2.4); });
    rr(c, F, F, w - F * 2, h - F * 2, 5); put(c, '#263834', 5);
    c.save(); rr(c, F, F, w - F * 2, h - F * 2, 5); c.clip(); c.lineCap = 'round';
    for (i = 0; i < 9; i++) {          // where the cloth went
      var x = q() * w, y = q() * h, L = 90 + q() * 190, a = -0.35 + q() * 0.3; c.strokeStyle = i % 2 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.05)'; c.lineWidth = 26 + q() * 30; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + L / 2, y + a * L - 14, x + L, y + a * L); c.stroke();
    }
    c.restore();
  }

  // ---------- the pub ----------
  function pane(c, x, y, w, h, nx, ny, seed) {          // a lit window
    var q = K.dice(seed), i;
    c.beginPath(); c.rect(x, y, w, h); put(c, '#ffd27a', 3);
    c.fillStyle = '#ffe7ab'; c.fillRect(x + 1.5, y + 1.5, w * 0.36, h - 3);
    if (q() < 0.75) { var hx = x + w * (0.4 + q() * 0.3); c.fillStyle = '#b9782f'; disc(c, hx, y + h * 0.56, w * 0.13); c.fill(); rr(c, hx - w * 0.2, y + h * 0.68, w * 0.4, h * 0.4, 5); c.save(); c.beginPath(); c.rect(x + 1.5, y, w - 3, h - 1.5); c.clip(); rr(c, hx - w * 0.2, y + h * 0.68, w * 0.4, h * 0.4, 5); c.fill(); c.restore(); }          // somebody still in there
    for (i = 1; i < nx; i++) { line(c, x + w * i / nx, y, x + w * i / nx, y + h, 2.6); }
    for (i = 1; i < ny; i++) { line(c, x, y + h * i / ny, x + w, y + h * i / ny, 2.6); }
    c.beginPath(); c.rect(x, y, w, h); K.ink(c, 3);
  }
  function pub(c, x, y) {          // stood on y, its door at x
    var i, k, q = K.dice(90210), beam = '#6a4024';
    c.save(); c.translate(x, y);
    // chimneys
    [[-118, 46], [122, 58]].forEach(function (g) { c.beginPath(); c.rect(g[0] - 15, -352 - g[1] + 40, 30, 60); put(c, '#9c5540', 3); rr(c, g[0] - 19, -354 - g[1] + 40, 38, 9, 2); put(c, '#b96a50', 2.6); [-8, 6].forEach(function (d) { c.beginPath(); c.rect(g[0] + d - 4, -366 - g[1] + 40, 9, 13); put(c, '#d08a5c', 2.4); }); });
    // the roof, in rows of tiles
    soft(c, [-222, -252, -176, -346, 176, -346, 222, -252], 6); put(c, '#6d4460', 4);
    c.save(); soft(c, [-222, -252, -176, -346, 176, -346, 222, -252], 6); c.clip();
    for (k = 0; k < 5; k++) { for (i = -13; i < 14; i++) { disc(c, i * 18 + (k % 2) * 9, -340 + k * 20, 11); put(c, ['#75496a', '#6d4460', '#7f5170', '#62405a'][Math.floor(q() * 4)], 1.7); } }
    c.fillStyle = 'rgba(40,16,44,0.3)'; c.fillRect(-230, -262, 460, 12); c.restore();
    soft(c, [-222, -252, -176, -346, 176, -346, 222, -252], 6); K.ink(c, 4);
    rr(c, -182, -353, 364, 12, 5); put(c, '#8d5a78', 3);
    // upstairs: plaster and beams
    c.beginPath(); c.rect(-204, -252, 408, 98); put(c, '#efdcb0', 3.4);
    c.fillStyle = '#d5bb85'; c.fillRect(-202, -250, 404, 9);
    function timber(x0, y0, x1, y1, w) { line(c, x0, y0, x1, y1, w + 4.5, INK); line(c, x0, y0, x1, y1, w, beam); }
    [-198, -110, -36, 36, 110, 198].forEach(function (g) { timber(g, -247, g, -160, 7); });
    timber(-190, -168, -150, -243, 6); timber(190, -168, 150, -243, 6);
    [[-138, 1], [0, 2], [138, 3]].forEach(function (g) { pane(c, g[0] - 21, -232, 42, 52, 2, 3, g[1] * 31); });
    timber(-202, -248, 202, -248, 8);
    // the sign over the door
    rr(c, -210, -160, 420, 34, 4); put(c, '#2f5f52', 3.6); rr(c, -202, -154, 404, 22, 3); K.ink(c, 1.8, '#e8bb52');
    c.font = '700 21px ' + TITLE; c.textAlign = 'center'; c.lineJoin = 'round'; c.fillStyle = '#ffdf8e'; c.fillText('T H E   L O C A L', 0, -135.5);
    // downstairs: brick
    c.beginPath(); c.rect(-196, -126, 392, 126); put(c, '#a05a40', 3.4);
    c.save(); c.beginPath(); c.rect(-194, -124, 388, 122); c.clip();
    for (k = 0; k < 11; k++) { for (i = -11; i < 12; i++) { if (q() < 0.4) { rr(c, i * 21 + (k % 2) * 10, -124 + k * 12, 18, 9.5, 2); c.fillStyle = ['#b26a4c', '#8f4d37', '#bb7552'][Math.floor(q() * 3)]; c.fill(); } } }
    c.fillStyle = 'rgba(50,16,20,0.34)'; c.fillRect(-196, -126, 392, 10); c.restore();
    c.beginPath(); c.rect(-200, -13, 400, 13); put(c, '#7c7a80', 3);
    // the bay windows, with a box of flowers under each
    [-126, 126].forEach(function (g, s) {
      soft(c, [g - 58, -108, g - 50, -120, g + 50, -120, g + 58, -108], 3); put(c, '#59788a', 3);
      pane(c, g - 52, -108, 104, 66, 4, 2, 7 + s * 3);
      rr(c, g - 58, -42, 116, 12, 3); put(c, beam, 3);
      for (k = 0; k < 9; k++) { disc(c, g - 48 + k * 12, -45 - (k % 2) * 3, 5.4); put(c, k % 3 ? '#5f9a48' : '#7bb457', 1.8); }
      for (k = 0; k < 6; k++) { disc(c, g - 42 + k * 17, -50 - (k % 2) * 3, 3.4); put(c, k % 2 ? '#f28b6c' : '#fff0c4', 1.5); }
    });
    // the door, stood open
    rr(c, -34, -114, 68, 114, 8); put(c, beam, 4); c.beginPath(); c.rect(-25, -104, 50, 104); put(c, '#ffc65c', 3);
    c.fillStyle = '#ffe3a0'; c.fillRect(-23, -102, 22, 102); c.fillStyle = '#c98636'; c.fillRect(-23, -34, 46, 8); rr(c, -9, -56, 7, 14, 2); c.fillStyle = '#e09a2b'; c.fill(); rr(c, 5, -54, 7, 12, 2); c.fill();
    soft(c, [25, -104, 50, -96, 50, 6, 25, 0], 2); put(c, '#3a7362', 3.4); soft(c, [31, -92, 44, -87, 44, -52, 31, -54], 2); put(c, '#ffd27a', 2.4); disc(c, 45, -40, 2.6); put(c, '#e8bb52', 1.4);
    rr(c, -44, -5, 88, 9, 3); put(c, '#a7a39c', 3);
    // lanterns either side of it
    [-52, 66].forEach(function (g) { c.fillStyle = 'rgba(255,214,120,0.16)'; disc(c, g, -92, 30); c.fill(); disc(c, g, -92, 19); c.fill(); soft(c, [g - 8, -100, g + 8, -100, g + 5, -82, g - 5, -82], 2); put(c, '#ffe08a', 2.6); soft(c, [g - 10, -99, g, -109, g + 10, -99], 2); put(c, '#4a4650', 2.4); });
    c.restore();
  }

  // ---------- the ground ----------
  function ground(c, W, H, GY) {
    var T = K.THEME.garden, q = K.dice(551), x, k;
    function rgb(a) { return 'rgb(' + a.join() + ')'; }
    function hang(y, amp, col, w) {
      c.beginPath(); c.moveTo(-10, GY - 4); c.lineTo(W + 10, GY - 4); c.lineTo(W + 10, y);
      for (x = W + 10; x > -20; x -= 26) { c.quadraticCurveTo(x - 13, y + amp * (1.5 + Math.sin(x * 0.7) * 0.6), x - 26, y); }
      c.closePath(); put(c, col, w);
    }
    c.fillStyle = rgb(T.soil); c.fillRect(0, GY, W, H - GY);
    c.fillStyle = rgb(T.mid); c.beginPath(); c.moveTo(0, H); for (x = 0; x <= W + 30; x += 30) { c.lineTo(x, GY + 62 + Math.sin(x / 90) * 9 + Math.sin(x / 31) * 4); } c.lineTo(W, H); c.closePath(); c.fill();
    c.fillStyle = rgb(T.deep); c.beginPath(); c.moveTo(0, H); for (x = 0; x <= W + 30; x += 30) { c.lineTo(x, GY + 150 + Math.sin(x / 110 + 2) * 10); } c.lineTo(W, H); c.closePath(); c.fill();
    for (k = 0; k < W * (H - GY) / 5200; k++) { x = q() * W; var y = GY + 34 + q() * (H - GY - 34), r = 4 + q() * 8; K.oval(c, x, y, r * 1.3, r, q()); put(c, q() < 0.5 ? '#a9825e' : '#7d5844', 1.8); K.oval(c, x - r * 0.3, y - r * 0.35, r * 0.5, r * 0.28, 0); c.fillStyle = 'rgba(255,240,210,0.25)'; c.fill(); }
    hang(GY + 15, 9, rgb(T.lip), 3); hang(GY + 9, 9, rgb(T.top), 0);
    c.fillStyle = rgb(T.hi); c.fillRect(0, GY - 3, W, 6); line(c, -5, GY - 4, W + 5, GY - 4, 3);
    for (x = 6; x < W; x += 9 + q() * 12) { K.tuft(c, 'garden', x, GY - 3, q); }
  }

  // ---------- the whole picture ----------
  var still = { key: '', c: null };
  /* o: { w, h (css pixels), dpr, gy (how far down the ground is), px (the middle of the pub), post: { x, y } or null, u (css pixels to a unit) } */
  function scenery(o) {
    var key = [o.w, o.h, o.dpr, o.gy, o.px, o.u, o.post ? o.post.x + ',' + o.post.y : ''].join('|');
    if (still.key === key) { return still.c; }
    var cv = still.c || document.createElement('canvas'), c, u = o.u, W = o.w / u, H = o.h / u, GY = o.gy / u, bh = Math.max(GY + 40, 540), s = bh / 540;
    cv.width = Math.ceil(o.w * o.dpr); cv.height = Math.ceil(o.h * o.dpr); c = cv.getContext('2d'); c.setTransform(o.dpr * u, 0, 0, o.dpr * u, 0, 0);
    c.save(); c.translate(0, GY + 40 - bh); c.scale(s, s); K.back(c, 'garden', W / s + 1, 540); c.restore();
    pub(c, o.px / u, GY - 2);
    ground(c, W, H, GY);
    c.fillStyle = 'rgba(255,220,130,0.34)'; soft(c, [o.px / u - 27, GY - 3, o.px / u + 25, GY - 3, o.px / u + 62, GY + 14, o.px / u - 72, GY + 14], 3); c.fill();
    var bx = o.px / u + 206; [[0, 0], [33, 1], [16.5, 2]].forEach(function (g, i) { K.caskEnd(c, bx + g[0] + 12, GY - 20 - (i === 2 ? 29 : 0), 16.5, i); });
    if (o.post) { var x = o.post.x / u, y = o.post.y / u; rr(c, x - 9, y, 18, GY - y + 22, 4); put(c, '#8a5a32', 3.4); line(c, x - 3, y + 12, x - 3, GY - 6, 2, '#a8733f'); soft(c, [x - 13, y + 3, x, y - 11, x + 13, y + 3], 3); put(c, '#a8733f', 3.2); ground2(c, x, GY); }
    still = { key: key, c: cv };
    return cv;
  }
  function ground2(c, x, GY) { K.lumps(c, [x - 13, GY - 3, 7, x + 12, GY - 4, 8, x, GY - 1, 7], '#74be42', 2.4); }          // grass grown up round the post
  var words = {};
  /* The name of the game, in fat inked letters that rock a little. The O of OUT is a bottle top, as
     awake as they ever are. lines: how it is broken up; x, y: the left (or the middle) of the first; size: of the lettering. */
  function title(c, lines, x, y, size, mid, n, calm) {
    lines.forEach(function (text, r) {
      var key = text + size, W = words[key], i;
      c.font = '700 ' + size + 'px ' + TITLE;
      if (!W || W.n !== c.measureText('M').width) { W = words[key] = { n: c.measureText('M').width, at: [], w: 0 }; for (i = 0; i < text.length; i++) { W.at.push(W.w); W.w += (text[i] === '@' ? size * 0.86 : c.measureText(text[i]).width) + size * 0.035; } }
      for (i = 0; i < text.length; i++) {
        var ch = text[i], wd = (i + 1 < text.length ? W.at[i + 1] : W.w) - W.at[i], a = calm ? (i % 2 ? 1 : -1) * 0.03 : Math.sin(n * 0.42 + i * 1.3 + r) * 0.035 + (i % 2 ? 0.022 : -0.022), dy = (i % 2 ? 1 : -1) * size * 0.02;
        if (ch === ' ') { continue; }
        c.save(); c.translate(x - (mid ? W.w / 2 : 0) + W.at[i] + wd / 2, y + r * size * 0.92 + dy); c.rotate(a);
        if (ch === '@') { c.translate(0, -size * 0.31); c.scale(size / 19, size / 19); E.mine(c, '#e2574c', n % 40 > 33 ? 'watch' : 'doze', 0, n % 40 > 33 ? 1 : 0); }
        else { K.stamp(c, 'title' + ch + size, 0, 0, [-size * 0.6, -size * 0.95, size * 0.6, size * 0.4], function (g) { letter(g, ch, size); }); }
        c.restore();
      }
    });
  }
  function letter(g, ch, size) {
    g.font = '700 ' + size + 'px ' + TITLE; g.textAlign = 'center'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = size * 0.2; g.strokeText(ch, 0, size * 0.055); g.strokeText(ch, 0, 0);
    g.fillStyle = '#c9741a'; g.fillText(ch, 0, size * 0.035);
    g.fillStyle = '#f5b13c'; g.fillText(ch, 0, 0);
    var cv = document.createElement('canvas'), k = 2, t; cv.width = Math.ceil(size * 1.2 * k); cv.height = Math.ceil(size * 1.4 * k); t = cv.getContext('2d'); t.scale(k, k); t.translate(size * 0.6, size);          // the top half paler, with a wavy edge like the head on a pint
    t.font = g.font; t.textAlign = 'center'; t.fillStyle = '#fff3d2'; t.fillText(ch, 0, 0); t.globalCompositeOperation = 'destination-in';
    t.beginPath(); t.moveTo(-size, -size); t.lineTo(size, -size); for (var x = size; x > -size; x -= size * 0.18) { t.quadraticCurveTo(x - size * 0.045, -size * 0.27, x - size * 0.09, -size * 0.33); t.quadraticCurveTo(x - size * 0.135, -size * 0.39, x - size * 0.18, -size * 0.33); } t.closePath(); t.fill();
    g.drawImage(cv, -size * 0.6, -size, size * 1.2, size * 1.4);
  }
  // writing over the picture, inked so that it reads on anything
  function tag(c, text, x, y, size, col, w) { c.font = (w || 700) + ' ' + size + 'px Figtree, system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = size * 0.32; c.strokeText(text, x, y); c.fillStyle = col; c.fillText(text, x, y); }

  /* One look of the menu. o as for scenery, and: squads [{ id, col, name, who, n }], from and to (where they
     may stand, across), title { lines, x, y, size, mid } or null, n (the beat), calm. */
  function paint(cv, o) {
    var c = cv.getContext('2d'), u = o.u, GY = o.gy / u, i, k;
    var pw = Math.ceil(o.w * o.dpr), ph = Math.ceil(o.h * o.dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(scenery(o), 0, 0);
    c.setTransform(o.dpr * u, 0, 0, o.dpr * u, 0, 0);
    if (GY > 420) { K.alive(c, 'garden', [{ x: o.px / u + 120, y: GY - 388, s: 0.62, col: '#8d82b4', n: 3 }, { x: o.px / u - 120, y: GY - 376, s: 0.5, col: '#8d82b4', n: 20 }], o.n, 0, 0, o.w / u); }
    if (o.squads.length) {
      var x0 = o.from / u, x1 = o.to / u, step = Math.min(170, (x1 - x0) / o.squads.length), big = Math.min(3, step / 42), small = big * 0.72;
      x0 = (x0 + x1 - step * o.squads.length) / 2;
      o.squads.forEach(function (q, s) {
        var mx = x0 + step * (s + 0.5), face = s < o.squads.length / 2 ? 1 : -1;
        for (k = q.n - 1; k >= 0; k--) {          // the rest of the squad behind, its first snack in front
          var z = k ? small : big, dx = k ? [0, -1, 1, 0][k] * step * 0.27 : 0, up = k ? [0, 5, 5, 15][k] : -4;
          c.save(); c.translate(mx + dx, GY - 4 - 9 * z - up); c.scale(z, z);
          Art.draw(c, Art.pick({ n: o.calm ? 0 : o.n + k * 7 + s * 13, i: s * 5 + k, cast: q.id, elev: [1, 0], hurt: -1, fired: -1, flip: -1, land: -1, hp: 100 }), { cast: q.id, col: q.col, face: face, hp: 100 });
          c.restore();
        }
        var ty = GY - 4 - 27 * big - (q.n > 3 ? 16 : 6), sz = Math.max(11 / u, Math.min(15, step / 9));
        tag(c, q.name, mx, ty - sz * 0.95, sz, q.col); tag(c, q.who, mx, ty + sz * 0.25, sz * 0.82, '#fff6dc', 600);
      });
    }
    if (o.title) { title(c, o.title.lines, o.title.x / u, o.title.y / u, o.title.size / u, o.title.mid, o.n, o.calm); }
  }
  // how wide the title comes out at a size, in css pixels
  function measure(lines, size) { var c = document.createElement('canvas').getContext('2d'), w = 0; c.font = '700 ' + size + 'px ' + TITLE; lines.forEach(function (t) { w = Math.max(w, c.measureText(t.replace('@', 'O')).width + t.length * size * 0.035); }); return w; }
  /* Paints a piece of the menu's wood into its own canvas, when it is not that size already. */
  function dress(cv, kind, tone, seed, tip) {
    var r = cv.parentNode.getBoundingClientRect(), w = cv.parentNode.offsetWidth, h = cv.parentNode.offsetHeight, d = Math.min(2, window.devicePixelRatio || 1), key = [w, h, d, kind, tone].join('|');
    if (!r.width || cv.dataset.key === key) { return; }
    cv.dataset.key = key; cv.width = Math.ceil(w * d); cv.height = Math.ceil(h * d);
    var c = cv.getContext('2d'); c.scale(d, d);
    if (kind === 'slate') { slate(c, w, h); } else { board(c, w, h, tone, seed || 1, tip); }
  }
  window.CoMenu = { paint: paint, dress: dress, measure: measure, forget: function () { still.key = ''; words = {}; } };
})();
