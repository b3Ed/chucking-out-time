/* Chucking Out Time - the sound effects. Like the music they are made as they are needed, with
   Web Audio, so there are no sound files. Each is built in layers the way a cartoon's would be:
   something struck, something rushing past, something wet or something sprung, put together from
   the few parts below. A pub cellar's echo goes under all of it, sounds come from the side of
   the picture they happen on, and no two plays of the same one are quite alike.
     CoSound.play(name, arg)       one sound, now
     CoSound.spot(pan, near)       where the next ones come from: -1 left to 1 right, near 1 to 0 (none: the middle)
     CoSound.hold(name, level)     one that goes on for as long as it is held (level 0 to 1, or below 0 to stop)
     CoSound.sample(name, arg)     the same sound drawn out to numbers, for checking it without ears
   The page keeps its own on/off switch for these in this browser, apart from the music. */
(function () {
  'use strict';

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pickOf(a) { return a[Math.floor(Math.random() * a.length)]; }

  /* How loud each comes out, set by measuring them all against each other: a big bang on top,
     then blows, then weapons, then the small noises of getting about. */
  var TRIM = {
    twang: 1.58, pop: 2.07, lob: 2.2, whistle: 0.5, spit: 5.5, squirt: 2.34, swing: 1.89, thwip: 1.77, line: 1.3, blaze: 1.33, boom: 2.45, whoomph: 1.69,
    crack: 2.96, sock: 1.98, scorch: 1.88, squeak: 1.99, ko: 0.84, clank: 0.84, clink: 0.76, thunk: 1.66, crunch: 3.64, chip: 1.23, thump: 2.22,
    splash: 1.56, glug: 0.86, pour: 0.56, sizzle: 1.3, fizzle: 0.7, pfft: 0.7, boing: 1.11, boing2: 1.29, flip: 0.74, step: 1.39, brolly: 1.42,
    warp: 0.82, whoosh: 1.27, ding: 0.41, grind: 1.19, no: 0.7, tick: 1.77, handbell: 0.51, knock: 0.69, hum: 0.61, buzz: 0.67, urgh: 0.53,
    jukebox: 0.51, bell: 0.71, win: 0.53, over: 0.88, babble: 0.88
  };

  // ---------- the parts ----------
  function Kit(ctx, dest) {
    var rate = ctx.sampleRate, to = null, tune = 1;

    var bus = ctx.createDynamicsCompressor(), top = ctx.createGain();
    bus.threshold.value = -9; bus.knee.value = 8; bus.ratio.value = 4; bus.attack.value = 0.004; bus.release.value = 0.16;
    top.gain.value = 0.7; bus.connect(top); top.connect(dest);

    var white = ctx.createBuffer(1, rate * 2, rate), d = white.getChannelData(0), i;
    for (i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; }

    // the cellar: a few early knocks off the brick, then a short dull tail
    var room = ctx.createConvolver(), wet = ctx.createGain();
    room.buffer = (function () {
      var n = Math.floor(rate * 0.6), b = ctx.createBuffer(2, n, rate), ch, j, k, a, lp;
      for (ch = 0; ch < 2; ch++) {
        a = b.getChannelData(ch); lp = 0;
        for (j = 0; j < n; j++) { k = j / n; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.45 * k); a[j] = lp * Math.pow(1 - k, 3.2) * 0.5; }
        [0.011, 0.019, 0.031, 0.043].forEach(function (s, m) { a[Math.floor(rate * (s + ch * 0.003))] += (m % 2 ? -0.5 : 0.6) / (1 + m * 0.5); });
      }
      return b;
    })();
    wet.gain.value = 0.5; room.connect(wet); wet.connect(bus);

    var bend = new Float32Array(257);
    for (i = 0; i < 257; i++) { var bx = i / 128 - 1; bend[i] = Math.tanh(bx * 2.6) / Math.tanh(2.6); }

    // where one sound goes: placed left or right, nearer or further, with so much of the room on it
    function begin(pan, near, echo) {
      var g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null, s = ctx.createGain();
      g.gain.value = near; s.gain.value = echo;
      if (p) { p.pan.value = pan; g.connect(p); p.connect(bus); } else { g.connect(bus); }
      g.connect(s); s.connect(room);
      to = g; tune = rnd(0.955, 1.045);
      return g;
    }
    // up in a, down to nothing by dur
    function shape(g, t, a, dur, vol) {
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.005, dur));
    }
    function sweep(param, pts, t, mul) {          // pts: a start, then pairs of when and what
      param.setValueAtTime(Math.max(12, pts[0] * mul), t);
      for (var k = 1; k < pts.length; k += 2) { param.exponentialRampToValueAtTime(Math.max(12, pts[k + 1] * mul), t + pts[k]); }
    }
    function filt(kind, f, q) { var b = ctx.createBiquadFilter(); b.type = kind; b.frequency.value = f; b.Q.value = q || 0.8; return b; }
    /* A note that slides. o: a attack, vib [rate, cents, cents at the end], fm [ratio, depth, depth
       at the end], lp [cut, q], hot 1 to push it till it growls, trem [rate, depth] */
    function osc(type, pts, t, dur, vol, o) {
      o = o || {};
      var s = ctx.createOscillator(), g = ctx.createGain(), out = g, end = t + dur + 0.03, m, mg, x;
      s.type = type; sweep(s.frequency, pts, t, tune);
      if (o.vib) { m = ctx.createOscillator(); mg = ctx.createGain(); m.frequency.value = o.vib[0]; mg.gain.setValueAtTime(o.vib[1], t); mg.gain.linearRampToValueAtTime(o.vib[2], t + dur); m.connect(mg); mg.connect(s.detune); m.start(t); m.stop(end); }
      if (o.fm) { m = ctx.createOscillator(); mg = ctx.createGain(); m.frequency.value = pts[0] * tune * o.fm[0]; mg.gain.setValueAtTime(pts[0] * o.fm[1], t); mg.gain.linearRampToValueAtTime(pts[0] * o.fm[2], t + dur); m.connect(mg); mg.connect(s.frequency); m.start(t); m.stop(end); }
      shape(g, t, o.a || 0.004, dur, vol);
      x = s;
      if (o.lp) { m = filt('lowpass', o.lp[0], o.lp[1]); x.connect(m); x = m; }
      if (o.hot) { m = ctx.createWaveShaper(); m.curve = bend; x.connect(m); x = m; }
      x.connect(g);
      if (o.trem) { out = trem(g, o.trem, t, end); }
      out.connect(o.to || to); s.start(t); s.stop(end);
    }
    function trem(node, tr, t, end) {
      var g = ctx.createGain(), m = ctx.createOscillator(), mg = ctx.createGain();
      g.gain.value = 1 - tr[1] / 2; mg.gain.value = tr[1] / 2; m.type = tr[2] || 'sine'; m.frequency.value = tr[0];
      m.connect(mg); mg.connect(g.gain); node.connect(g); m.start(t); m.stop(end);
      return g;
    }
    // rushing air, spray, grit: noise through a moving filter
    function air(kind, pts, q, t, dur, vol, o) {
      o = o || {};
      var s = ctx.createBufferSource(), f = filt(kind, pts[0], q), g = ctx.createGain(), out = g;
      s.buffer = white; s.loop = true; sweep(f.frequency, pts, t, tune);
      shape(g, t, o.a || 0.006, dur, vol); s.connect(f); f.connect(g);
      if (o.trem) { out = trem(g, o.trem, t, t + dur + 0.03); }
      out.connect(to); s.start(t, Math.random() * 1.9); s.stop(t + dur + 0.03);
    }
    // something struck that rings: parts [pitch, how much, how long]
    function ring(parts, t, vol) {
      parts.forEach(function (p) { osc('sine', [p[0]], t, p[2], vol * p[1], { a: 0.0015 }); });
    }
    function thump(f0, f1, t, dur, vol) { osc('sine', [f0, dur * 0.55, f1, dur, f1 * 0.85], t, dur, vol, { a: 0.003, hot: 1 }); }
    function snap(t, f, vol) { air('bandpass', [f, 0.02, f * 0.6], 0.9, t, 0.028, vol, { a: 0.001 }); }
    function bubble(t, f, vol) { var l = rnd(0.035, 0.075); osc('sine', [f, l, f * rnd(1.5, 2.3)], t, l * 1.5, vol, { a: 0.005 }); }
    function bubbles(t, span, n, lo, hi, vol) { for (var k = 0; k < n; k++) { bubble(t + span * (k + Math.random() * 0.8) / n, rnd(lo, hi), vol * rnd(0.4, 1)); } }
    // bits flying and landing, thick at first and thinning out
    function crackle(t, span, n, lo, hi, vol) { for (var k = 0; k < n; k++) { var at = t + span * Math.pow(Math.random(), 1.6); air('bandpass', [rnd(lo, hi)], 3.5, at, rnd(0.008, 0.032), vol * rnd(0.3, 1), { a: 0.001 }); } }
    /* A voice: a buzz through two moving resonances, the way a mouth makes a vowel. v0 to v1: the
       vowels it goes from and to. */
    var MOUTH = { a: [950, 1500], e: [620, 2300], i: [400, 2800], o: [600, 1100], u: [420, 980], r: [600, 1700] };
    function say(t, f0, f1, dur, vol, v0, v1, rough) {
      var s = ctx.createOscillator(), g = ctx.createGain(), k, b, bg;
      s.type = 'sawtooth'; sweep(s.frequency, [f0, dur * 0.3, f0 * 1.06, dur, f1], t, 1);
      if (rough) { k = ctx.createOscillator(); b = ctx.createGain(); k.frequency.value = rough; b.gain.value = 70; k.connect(b); b.connect(s.detune); k.start(t); k.stop(t + dur + 0.03); }
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.25)); g.gain.setValueAtTime(vol, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      for (k = 0; k < 2; k++) {
        b = filt('bandpass', MOUTH[v0][k], k ? 7 : 5); b.frequency.setValueAtTime(MOUTH[v0][k], t); b.frequency.linearRampToValueAtTime(MOUTH[v1][k], t + dur * 0.8);
        bg = ctx.createGain(); bg.gain.value = k ? 0.8 : 1.5; s.connect(b); b.connect(bg); bg.connect(g);
      }
      b = filt('lowpass', 480, 0.7); bg = ctx.createGain(); bg.gain.value = 0.35; s.connect(b); b.connect(bg); bg.connect(g);
      g.connect(to); s.start(t); s.stop(t + dur + 0.03);
    }

    // ---------- the sounds ----------
    var GLASS = [[2480, 1, 0.3], [3970, 0.6, 0.2], [5630, 0.35, 0.12]], WOOD = [[212, 1, 0.09], [486, 0.7, 0.06], [905, 0.4, 0.035]], KEG = [[196, 0.9, 0.3], [410, 1, 0.42], [703, 0.7, 0.32], [1130, 0.5, 0.22], [1790, 0.3, 0.14]];
    var bank = {
      // --- letting go of things
      pop: function (t) {                    // a cork leaving a bottle
        osc('sine', [260, 0.035, 1050, 0.06, 760], t, 0.075, 0.9, { a: 0.002 }); snap(t, 1900, 0.5);
        osc('sine', [185, 0.12, 150], t + 0.012, 0.16, 0.55, { a: 0.004 }); air('highpass', [5200, 0.3, 7600], 0.6, t + 0.03, 0.34, 0.13, { a: 0.02 });
      },
      lob: function (t) { air('bandpass', [420, 0.1, 1500, 0.24, 620], 1.4, t, 0.25, 0.6, { a: 0.07 }); osc('triangle', [230, 0.12, 390, 0.2, 340], t, 0.2, 0.18, { a: 0.03 }); },
      whistle: function (t) {                // a slide whistle coming down
        osc('sine', [1750, 0.15, 1900, 0.95, 430], t, 1, 0.36, { a: 0.05, vib: [7, 22, 55] }); osc('sine', [3500, 0.15, 3800, 0.95, 860], t, 0.9, 0.06, { a: 0.05 });
        air('bandpass', [1800, 0.95, 460], 6, t, 0.98, 0.22, { a: 0.06 });
      },
      spit: function (t) { snap(t, rnd(1700, 2700), 0.6); osc('triangle', [rnd(700, 950), 0.03, 300], t, 0.04, 0.3, { a: 0.001 }); },
      squirt: function (t) { air('highpass', [5400, 0.24, 2300], 0.8, t, 0.27, 0.5, { a: 0.004, trem: [31, 0.55] }); air('bandpass', [2600, 0.2, 1300], 2.5, t, 0.22, 0.35, { a: 0.004 }); bubbles(t + 0.1, 0.16, 3, 700, 1500, 0.12); },
      swing: function (t) { air('bandpass', [240, 0.1, 1500, 0.2, 480], 1.7, t, 0.22, 0.95, { a: 0.08 }); air('highpass', [2600, 0.1, 5200, 0.2, 3000], 0.7, t + 0.02, 0.17, 0.14, { a: 0.07 }); },
      thwip: function (t) { air('bandpass', [900, 0.05, 3400], 1.6, t, 0.07, 0.55, { a: 0.02 }); ring([[2950, 1, 0.07], [4400, 0.5, 0.04]], t + 0.045, 0.24); osc('sine', [420, 0.05, 190], t + 0.045, 0.07, 0.5, { a: 0.002 }); },
      line: function (t) {                   // the reel running out, then the line pulled tight
        for (var k = 0; k < 6; k++) { snap(t + k * 0.017, 1500 + k * 420, 0.3); }
        air('bandpass', [1100, 0.1, 4200], 1.6, t, 0.12, 0.35, { a: 0.02 }); osc('sawtooth', [176, 0.05, 208, 0.3, 196], t + 0.1, 0.32, 0.34, { a: 0.002, lp: [1500, 2], vib: [24, 45, 4] });
      },
      twang: function (t) { osc('sawtooth', [212, 0.05, 150, 0.3, 128], t, 0.34, 0.5, { a: 0.002, lp: [1500, 3], vib: [31, 160, 8] }); snap(t, 2500, 0.4); air('bandpass', [500, 0.12, 1500, 0.24, 600], 1.6, t + 0.02, 0.26, 0.4, { a: 0.06 }); },
      blaze: function (t) {                  // a ball of hot curry thrown from both hands
        air('lowpass', [240, 0.12, 2400, 0.5, 500], 1.1, t, 0.55, 0.85, { a: 0.05, trem: [23, 0.4] }); osc('sawtooth', [92, 0.16, 235, 0.5, 120], t, 0.5, 0.4, { a: 0.03, lp: [900, 3], hot: 1 });
        crackle(t + 0.06, 0.45, 12, 1800, 5200, 0.3); air('bandpass', [500, 0.14, 1900], 2, t, 0.18, 0.5, { a: 0.06 });
      },
      // --- things going off, and what they hit
      boom: function (t, r) {
        var k = Math.min(1, Math.max(0.12, (r || 30) / 60));
        to.gain.value *= 0.45 + 0.55 * k;
        snap(t, 2400, 0.8 * k + 0.25); air('highpass', [3200, 0.08, 1400], 0.6, t, 0.09, 0.5 * k + 0.15, { a: 0.001 });
        thump(175 - 55 * k, 40, t, 0.26 + 0.34 * k, 1.05); air('lowpass', [2600, 0.12, 700, 0.35 + 0.5 * k, 90], 0.9, t, 0.4 + 0.55 * k, 1.05, { a: 0.003 });
        air('lowpass', [150, 0.7 + 0.5 * k, 55], 1.2, t + 0.04, 0.6 + 0.7 * k, 0.8 * k, { a: 0.03, trem: [11, 0.5] });
        crackle(t + 0.1, 0.35 + 0.6 * k, Math.round(5 + 13 * k), 700, 3600, 0.34);
      },
      whoomph: function (t) { air('lowpass', [140, 0.13, 1900, 0.5, 320], 1, t, 0.55, 1, { a: 0.07 }); thump(70, 120, t, 0.24, 0.6); crackle(t + 0.12, 0.5, 11, 1500, 4800, 0.26); },
      crack: function (t) {                  // wood on snack
        snap(t, 2700, 1); ring([[640, 1, 0.05], [1390, 0.8, 0.034], [2350, 0.5, 0.02]], t, 0.7); thump(190, 62, t, 0.13, 0.8); osc('triangle', [980, 0.16, 470], t + 0.03, 0.2, 0.22, { vib: [26, 90, 10] });
      },
      sock: function (t) { thump(225, 48, t, 0.2, 1.05); air('bandpass', [1500, 0.05, 700], 0.8, t, 0.06, 0.9, { a: 0.001 }); snap(t + 0.004, 3200, 0.35); osc('sine', [120, 0.14, 300], t + 0.05, 0.16, 0.25, { vib: [30, 120, 0] }); },
      scorch: function (t) { thump(170, 50, t, 0.22, 0.95); air('lowpass', [3200, 0.3, 380], 0.9, t, 0.34, 0.8, { a: 0.002 }); air('highpass', [4600, 0.5, 2500], 0.7, t + 0.05, 0.5, 0.3, { a: 0.03, trem: [19, 0.6] }); crackle(t + 0.03, 0.4, 12, 1500, 5000, 0.3); },
      squeak: function (t) {                 // a snack that has been hit: a squashed toy
        osc('triangle', [880, 0.05, 1320, 0.13, 640], t, 0.14, 0.6, { a: 0.004, vib: [38, 60, 10], lp: [3200, 1.5] }); air('bandpass', [2200, 0.1, 1300], 5, t, 0.11, 0.22, { a: 0.004 });
        osc('triangle', [700, 0.05, 960], t + 0.13, 0.065, 0.24, { a: 0.006 });
      },
      ko: function (t) {                     // a muted trombone, let down gently
        [[330, 0], [262, 0.24]].forEach(function (n, k) { osc('sawtooth', k ? [n[0], 0.12, n[0], 0.55, n[0] * 0.72] : [n[0], 0.2, n[0] * 0.96], t + n[1], k ? 0.62 : 0.22, 0.5, { a: 0.025, lp: [k ? 760 : 1050, 4], vib: [5.5, 10, k ? 70 : 20] }); });
      },
      clank: function (t) { snap(t, 3100, 0.4); ring(KEG, t, 0.5); },
      clink: function (t) { ring(GLASS, t, 0.42); ring(GLASS.map(function (p) { return [p[0] * 1.07, p[1] * 0.6, p[2]]; }), t + 0.055, 0.3); },
      thunk: function (t) { thump(185, 74, t, 0.1, 0.75); ring(WOOD, t, 0.22); air('lowpass', [900, 0.04, 300], 0.8, t, 0.045, 0.3, { a: 0.001 }); },
      crunch: function (t) { crackle(t, 0.24, 16, 800, 3400, 0.7); ring([[265, 1, 0.07], [610, 0.8, 0.05], [1180, 0.5, 0.03]], t, 0.5); air('bandpass', [1100, 0.16, 420], 1, t, 0.18, 0.5, { a: 0.002 }); },
      chip: function (t) { for (var k = 0; k < 4; k++) { var f = rnd(1500, 3600); ring([[f, 1, 0.022], [f * 1.63, 0.5, 0.014]], t + k * rnd(0.014, 0.034), 0.34); } air('bandpass', [1900, 0.05, 900], 1.2, t, 0.06, 0.3, { a: 0.001 }); },
      thump: function (t) { thump(92, 38, t, 0.24, 1.05); air('lowpass', [420, 0.14, 90], 0.9, t, 0.17, 0.55, { a: 0.002 }); crackle(t + 0.04, 0.14, 3, 500, 1600, 0.16); },
      // --- wet things
      splash: function (t) {
        thump(150, 62, t, 0.16, 0.6); air('bandpass', [900, 0.08, 1900, 0.42, 420], 0.8, t, 0.46, 1, { a: 0.008 }); air('highpass', [3000, 0.5, 5200], 0.6, t + 0.04, 0.55, 0.28, { a: 0.05 });
        bubbles(t + 0.18, 0.55, 9, 260, 900, 0.4);
      },
      glug: function (t) { [250, 290, 340, 410].forEach(function (f, k) { osc('sine', [f, 0.07, f * 1.75], t + k * 0.115, 0.1, 0.7, { a: 0.012 }); osc('sine', [f * 0.5, 0.06, f * 0.7], t + k * 0.115, 0.08, 0.3, { a: 0.01 }); }); air('bandpass', [900, 0.25, 1500], 1, t + 0.52, 0.32, 0.22, { a: 0.09 }); },
      pour: function (t) { air('lowpass', [240, 1.5, 1100, 2, 500], 0.9, t, 2.1, 0.75, { a: 0.5, trem: [5, 0.3] }); air('bandpass', [1300, 1.6, 2500], 1, t + 0.1, 1.8, 0.2, { a: 0.4 }); osc('sine', [62, 1.6, 96], t, 1.9, 0.5, { a: 0.5 }); bubbles(t + 0.15, 1.6, 18, 180, 760, 0.3); },
      sizzle: function (t) { air('highpass', [5200, 0.5, 3000], 0.7, t, 0.52, 0.42, { a: 0.012, trem: [27, 0.6] }); air('bandpass', [2700, 0.3, 1500], 1.4, t, 0.3, 0.26, { a: 0.006 }); crackle(t, 0.45, 10, 2600, 6200, 0.32); },
      fizzle: function (t) {                 // a bottle top starting to go: fizz, and it rattles faster and faster
        air('highpass', [6200, 0.7, 3600], 0.8, t, 0.75, 0.3, { a: 0.03 }); [0, 0.17, 0.31, 0.42, 0.5, 0.56].forEach(function (s, k) { ring([[3150, 1, 0.05], [4720, 0.6, 0.035], [6900, 0.3, 0.02]], t + s, 0.2 + k * 0.03); });
      },
      pfft: function (t) { osc('sawtooth', [98, 0.2, 82, 0.62, 58], t, 0.66, 0.75, { a: 0.02, lp: [640, 3], hot: 1, trem: [33, 0.75, 'square'] }); air('bandpass', [520, 0.6, 1300], 1, t + 0.05, 0.75, 0.35, { a: 0.08 }); },
      // --- getting about
      boing: function (t) { osc('triangle', [190, 0.07, 480, 0.24, 350], t, 0.27, 0.62, { a: 0.004, vib: [21, 130, 12] }); osc('sine', [95, 0.07, 240], t, 0.11, 0.4, { a: 0.003 }); },
      boing2: function (t) { osc('triangle', [290, 0.06, 690, 0.22, 520], t, 0.24, 0.56, { a: 0.004, vib: [24, 130, 12] }); air('bandpass', [700, 0.1, 1700], 1.4, t, 0.12, 0.3, { a: 0.03 }); },
      flip: function (t) { osc('sine', [230, 0.17, 800, 0.38, 300], t, 0.4, 0.42, { a: 0.01, vib: [9, 40, 40] }); air('bandpass', [380, 0.09, 1300, 0.18, 420, 0.28, 1500, 0.38, 420], 1.8, t, 0.4, 0.5, { a: 0.05 }); },
      step: function (t) { air('lowpass', [rnd(620, 900), 0.03, 260], 0.9, t, 0.036, 0.6, { a: 0.002 }); osc('sine', [rnd(150, 200), 0.03, 92], t, 0.04, 0.5, { a: 0.002 }); },
      brolly: function (t) { snap(t, 2300, 0.35); air('lowpass', [260, 0.08, 1500, 0.2, 420], 1, t + 0.02, 0.22, 0.95, { a: 0.045 }); osc('sine', [130, 0.1, 210], t + 0.03, 0.13, 0.35, { a: 0.02 }); air('bandpass', [1300, 0.25, 800], 1.5, t + 0.16, 0.24, 0.18, { a: 0.02, trem: [19, 0.8] }); },
      warp: function (t) {                   // up a straw
        air('bandpass', [420, 0.3, 2300], 7, t, 0.34, 1.6, { a: 0.03, trem: [34, 0.7] }); bubbles(t, 0.3, 8, 300, 900, 0.34); osc('sine', [240, 0.03, 980], t + 0.35, 0.06, 0.75, { a: 0.002 });
      },
      whoosh: function (t) { air('bandpass', [300, 0.5, 2800], 1.3, t, 0.62, 0.8, { a: 0.12 }); osc('sawtooth', [110, 0.55, 420], t, 0.58, 0.22, { a: 0.1, lp: [1100, 2] }); crackle(t + 0.05, 0.4, 7, 1800, 4600, 0.18); },
      // --- odds and ends of the bar
      ding: function (t) {                   // the till
        ring(WOOD, t, 0.5); snap(t, 1700, 0.4); snap(t + 0.07, 2300, 0.35); ring([[2093, 1, 0.55], [3140, 0.6, 0.4], [4190, 0.4, 0.28], [5650, 0.2, 0.16]], t + 0.1, 0.42); crackle(t + 0.12, 0.16, 4, 3200, 6200, 0.16);
      },
      grind: function (t) { for (var k = 0; k < 8; k++) { snap(t + k * 0.055, 1400 + (k % 2) * 500, 0.5); air('bandpass', [rnd(420, 760), 0.05, 320], 1.2, t + k * 0.055, 0.055, 0.7, { a: 0.006 }); } osc('sawtooth', [78, 0.45, 112], t, 0.47, 0.4, { a: 0.02, lp: [700, 2], hot: 1, trem: [18, 0.6] }); },
      no: function (t) { [0, 0.11].forEach(function (s, k) { osc('triangle', [k ? 138 : 174, 0.07, k ? 118 : 160], t + s, 0.09, 0.75, { a: 0.004, lp: [900, 1] }); ring([[430, 0.6, 0.03]], t + s, 0.3); }); },
      tick: function (t) { ring([[1240, 1, 0.035], [2630, 0.5, 0.02]], t, 0.6); snap(t, 3000, 0.16); },
      handbell: function (t) { for (var k = 0; k < 5; k++) { var v = 0.34 * (k % 2 ? 0.8 : 1); ring([[587, 0.35, 0.7], [1175, 1, 0.75], [1398, 0.45, 0.45], [2350, 0.6, 0.4], [2965, 0.35, 0.28], [3700, 0.25, 0.18]], t + k * 0.165, v); snap(t + k * 0.165, 4200, 0.14); } },
      knock: function (t) { [0, 0.13, 0.25].forEach(function (s, k) { ring(WOOD, t + s, 0.65); ring([[2900 + k * 240, 1, 0.05]], t + s, 0.18); thump(200, 95, t + s, 0.07, 0.45); }); },
      hum: function (t) { osc('sawtooth', [70, 0.2, 112, 0.6, 110], t, 0.68, 0.5, { a: 0.09, lp: [520, 5], trem: [13, 0.55] }); osc('sine', [55, 0.2, 110], t, 0.62, 0.4, { a: 0.08 }); snap(t, 2600, 0.3); ring([[1480, 1, 0.09]], t, 0.18); },
      buzz: function (t) { [0, 7].forEach(function (c) { osc('sawtooth', [186 + c, 0.18, 262 + c, 0.42, 214 + c], t, 0.46, 0.34, { a: 0.05, lp: [2300, 4], vib: [27, 90, 60] }); }); },
      urgh: function (t) { say(t, 215, 128, 0.42, 0.6, 'u', 'r', 17); bubbles(t + 0.36, 0.2, 3, 220, 420, 0.3); },
      jukebox: function (t) {                // the needle drops, and it is the loud one
        air('bandpass', [900, 0.05, 2600, 0.12, 700], 2, t, 0.13, 0.55, { a: 0.01 });
        [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1].forEach(function (s, k) { thump(118, 42, t + 0.16 + s, 0.2, 0.95); if (k % 2) { air('bandpass', [1900, 0.1, 1200], 0.8, t + 0.16 + s, 0.12, 0.5, { a: 0.001 }); } });
        [[55, 0], [55, 0.3], [65.4, 0.6], [55, 0.9], [73.4, 1.2], [73.4, 1.5], [82.4, 1.8], [73.4, 2.1]].forEach(function (n) { osc('square', [n[0] * 2], t + 0.16 + n[1], 0.26, 0.26, { a: 0.006, lp: [620, 4], hot: 1 }); });
      },
      bell: function (t) { ring([[1568, 1, 1], [3136, 0.5, 0.7], [4240, 0.3, 0.42], [6270, 0.14, 0.24]], t, 0.42); snap(t, 4600, 0.12); },          // the bell on the bar: your go
      win: function (t) { [523, 659, 784, 1047].forEach(function (f, k) { osc('triangle', [f], t + k * 0.12, k === 3 ? 0.55 : 0.2, 0.42, { a: 0.008, vib: [6, 6, 14] }); osc('sine', [f * 2], t + k * 0.12, 0.16, 0.12); }); ring(GLASS, t + 0.4, 0.34); ring(GLASS, t + 0.52, 0.28); },
      over: function (t) { [392, 349, 294].forEach(function (f, k) { osc('sawtooth', [f, 0.3, f * (k === 2 ? 0.8 : 0.97)], t + k * 0.25, k === 2 ? 0.62 : 0.26, 0.42, { a: 0.02, lp: [900, 4], vib: [5.5, 10, 50] }); }); },
      /* A snack talking: a string of little vowels with a hint of a consonant between them, going
         down at the end, or up for a question. p: the squad's pitch, n: how many, v: how loud. */
      babble: function (t, o) {
        var vs = 'aeiour', k, at = t, v0 = pickOf(vs.split('')), v1;
        for (k = 0; k < o.n; k++) {
          var end = k === o.n - 1, d = rnd(0.06, 0.105) * (end ? 1.7 : 1), f = o.p * 1.12 * (1.08 - 0.2 * k / o.n) * rnd(0.9, 1.12);
          v1 = pickOf(vs.split(''));
          if (Math.random() < 0.45) { air('bandpass', [rnd(2200, 4200)], 1.6, at, 0.02, o.v * 0.22, { a: 0.002 }); }
          say(at + 0.008, f, f * (end ? (o.q ? 1.45 : 0.74) : rnd(0.9, 1.08)), d, o.v, v0, v1);
          v0 = v1; at += d + rnd(0.012, 0.03) + (Math.random() < 0.16 ? 0.07 : 0);
        }
      }
    };

    /* Sounds held on: beer going into a glass as the gauge fills (the note rises with it, as it
       does), and the wind past a snack swinging fast on a line. */
    var HELD = {
      charge: function (out) {
        var s = ctx.createBufferSource(), f = filt('bandpass', 500, 7), f2 = filt('highpass', 5200, 0.7), g2 = ctx.createGain(), o = ctx.createOscillator(), og = ctx.createGain();
        s.buffer = white; s.loop = true; o.type = 'triangle'; og.gain.value = 0.1; g2.gain.value = 0.05;
        s.connect(f); f.connect(out); s.connect(f2); f2.connect(g2); g2.connect(out); o.connect(og); og.connect(out); s.start(); o.start();
        return { set: function (v, t) { f.frequency.setTargetAtTime(420 + 1500 * v * v + 500 * v, t, 0.03); o.frequency.setTargetAtTime(170 + 430 * v, t, 0.03); out.gain.setTargetAtTime(0.15 + 0.17 * v, t, 0.03); }, stop: function (t) { s.stop(t); o.stop(t); } };
      },
      wind: function (out) {
        var s = ctx.createBufferSource(), f = filt('bandpass', 400, 1.6); s.buffer = white; s.loop = true; s.connect(f); f.connect(out); s.start();
        return { set: function (v, t) { f.frequency.setTargetAtTime(260 + 1300 * v, t, 0.05); out.gain.setTargetAtTime(0.34 * v * v, t, 0.05); }, stop: function (t) { s.stop(t); } };
      }
    };
    function held(name) { var g = ctx.createGain(), h; g.gain.value = 0; g.connect(bus); h = HELD[name](g); h.out = g; return h; }

    var ECHO = { boom: 0.5, handbell: 0.5, bell: 0.35, whistle: 0.3, jukebox: 0.35, thump: 0.4, splash: 0.35, pour: 0.3, clank: 0.4, crack: 0.35, sock: 0.3, tick: 0.1, no: 0.08, babble: 0.14, step: 0.08 };
    return {
      names: Object.keys(bank), holds: Object.keys(HELD), held: held,
      strike: function (name, arg, pan, near) {
        begin(pan, near * (TRIM[name] || 1), ECHO[name] == null ? 0.2 : ECHO[name]);
        bank[name](ctx.currentTime + 0.004, arg);
      }
    };
  }

  // ---------- the switch, and playing them ----------
  var ctx = null, kit = null, muted = false, pan = 0, near = 1, last = {}, on = {};
  try { muted = localStorage.getItem('co-mute') === '1'; } catch (e) { muted = false; }
  function ready() {
    if (muted) { return null; }
    if (!ctx) {
      try { var A = window.AudioContext || window.webkitAudioContext; ctx = new A(); kit = Kit(ctx, ctx.destination); }
      catch (e) { ctx = null; kit = null; }
    }
    if (ctx && ctx.state === 'suspended') { ctx.resume().catch(function () {}); }
    return ctx && kit && ctx.state === 'running' ? ctx : null;
  }
  /* The same sound twice in a breath is one sound; a few close together each come out softer, so a
     handful of bangs at once does not turn to mud. */
  var GAP = { boom: 0.03, squeak: 0.07, thunk: 0.05, step: 0.09, chip: 0.05, spit: 0.03, crunch: 0.06, ko: 0.25, clink: 0.06, sizzle: 0.09, splash: 0.05 };
  function hush(name, vol) {
    var t = ctx.currentTime, l = last[name] || (last[name] = { at: -9, n: 0 }), since = t - l.at;
    if (since < (GAP[name] || 0.035)) { return 0; }
    l.n = since < 0.16 ? l.n + 1 : 0; l.at = t;
    return vol * Math.max(0.35, Math.pow(0.8, l.n));
  }
  function drop(name) {
    var h = on[name], t;
    if (!h) { return; }
    on[name] = null; t = ctx.currentTime; h.out.gain.cancelScheduledValues(t); h.out.gain.setTargetAtTime(0, t, 0.025); h.stop(t + 0.2);
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) { Object.keys(on).forEach(drop); } });
  window.CoSound = {
    play: function (name, arg) {
      if (!ready()) { return; }
      try { var v = hush(name, near); if (v) { kit.strike(name, arg, pan, v); } } catch (e) { /* no sound this time */ }
    },
    spot: function (p, n) { pan = Math.max(-1, Math.min(1, p || 0)) * 0.7; near = n == null ? 1 : n; },
    hold: function (name, level) {
      if (!(level >= 0) || muted) { if (on[name]) { drop(name); } return; }
      if (!on[name] && !ready()) { return; }
      try { if (!on[name]) { on[name] = kit.held(name); } on[name].set(Math.min(1, level), ctx.currentTime); } catch (e) { on[name] = null; }
    },
    unlock: ready, trim: TRIM,
    muted: function () { return muted; },
    toggle: function () {
      muted = !muted;
      try { localStorage.setItem('co-mute', muted ? '1' : '0'); } catch (e) { /* not kept */ }
      if (muted) { Object.keys(on).forEach(drop); } else { ready(); }
    },
    names: function () { var c = new OfflineAudioContext(1, 8, 44100); return Kit(c, c.destination).names; },
    sample: function (name, arg, secs, raw) {
      var c = new OfflineAudioContext(2, Math.round(44100 * (secs || 3)), 44100), keep = TRIM[name];
      if (raw) { TRIM[name] = 1; }
      try {
        var kt = Kit(c, c.destination), h, t;
        if (kt.holds.indexOf(name) < 0) { kt.strike(name, arg, 0, 1); }
        else { h = kt.held(name); for (t = 0; t < 1; t += 0.02) { h.set(t, t); } h.out.gain.setTargetAtTime(0, 1, 0.025); h.stop(1.2); }          // one that is held: from nothing to full in a second, then let go
      } finally { if (raw) { if (keep == null) { delete TRIM[name]; } else { TRIM[name] = keep; } } }
      return c.startRendering();
    }
  };
})();
