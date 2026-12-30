/* Chucking Out Time - the music. It is played, not recorded: a little pub band made with Web
   Audio, so there are no sound files. The band changes what it plays with the match:
     menu    a gentle tune on the start menu
     calm    a jaunty oom-pah while the match is on
     tense   faster and in a minor key once the flood is up, or when it comes down to one
             snack against one
     pause   a music box while the match is paused
     win     a flourish at the end (lose: a sorry little one), then back to the menu tune
   A change waits for the next bar line (the pause for the next beat), so it never jumps. The
   page tells it the mood with CoMusic.set(name); it keeps its own on/off switch, apart from the
   sound effects, remembered in this browser.
   The tunes are written out below as notes: MIDI numbers (60 is middle C) at 16th-note steps. */
(function () {
  'use strict';

  var ctx = null, bus = null, echo = null, noiseBuf = null, timer = null;
  var on = true, want = 'off', song = null, songId = 'off', bar = 0, step = 0, next = 0, pass = 0, stingDone = '';
  try { on = localStorage.getItem('co-music') !== '0'; } catch (e) { on = true; }
  var LEVEL = 0.2;          // the band's volume under the sound effects

  // ---------- the instruments ----------
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function voice(type, m, t, dur, vol, dest, a) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = hz(m);
    a = a || 0.004;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, dur));
    o.connect(g); g.connect(dest || bus); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function freq(type, f, t, dur, vol, dest, a) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f; a = a || 0.004;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, dur));
    o.connect(g); g.connect(dest || bus); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function lowpass(f, q) { var b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q || 0.7; b.connect(bus); return b; }
  function hiss(kind, f, q, t, dur, vol, a) {
    var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; b.type = kind; b.frequency.value = f; b.Q.value = q;
    a = a || 0.002;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(b); b.connect(g); g.connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  var INST = {
    // the tuba: a round low note that dies away
    bass: function (m, t, len) { var f = lowpass(620); voice('triangle', m, t, len * 0.92, 0.32, f, 0.008); voice('sine', m, t, len * 0.92, 0.22, f, 0.008); },
    // a plucked upright bass, softer, for the menu
    upright: function (m, t, len) { var f = lowpass(480); voice('triangle', m, t, Math.min(len, 0.7), 0.26, f, 0.01); },
    // the "pah": a short squeezebox chord on the off beat
    pah: function (ch, t) { var f = lowpass(1500); ch.forEach(function (m) { var o = voice('square', m, t, 0.13, 0.034, f, 0.006); o.detune.value = (Math.random() - 0.5) * 8; }); },
    // a soft held chord, for the menu
    pad: function (ch, t, len) { var f = lowpass(1100); ch.forEach(function (m) { voice('triangle', m, t, len, 0.045, f, 0.12); voice('sine', m + 12, t, len * 0.8, 0.018, f, 0.2); }); },
    // wooden bars, short and bright
    marimba: function (m, t) { voice('sine', m, t, 0.42, 0.2, null, 0.002); voice('sine', m + 24, t, 0.09, 0.05, null, 0.001); },
    // a penny whistle, with a wobble, through the echo
    whistle: function (m, t, len) {
      var o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(), end = t + Math.max(0.12, len * 0.95);
      o.type = 'sine'; o.frequency.setValueAtTime(hz(m) * 0.985, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.04);
      lfo.frequency.value = 5.6; lg.gain.value = hz(m) * 0.006; lfo.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.03); g.gain.setValueAtTime(0.11, end - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g); g.connect(bus); g.connect(echo);
      o.start(t); lfo.start(t); o.stop(end + 0.05); lfo.stop(end + 0.05);
    },
    // a brassy lead for the tense tune: a buzzy note through a filter that opens and closes
    brass: function (m, t, len) {
      var o = ctx.createOscillator(), b = ctx.createBiquadFilter(), g = ctx.createGain(), end = t + Math.max(0.1, len * 0.9);
      o.type = 'sawtooth'; o.frequency.value = hz(m);
      b.type = 'lowpass'; b.Q.value = 2; b.frequency.setValueAtTime(700, t); b.frequency.exponentialRampToValueAtTime(2600, t + 0.05); b.frequency.exponentialRampToValueAtTime(1300, end);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.02); g.gain.setValueAtTime(0.07, end - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(b); b.connect(g); g.connect(bus); o.start(t); o.stop(end + 0.05);
    },
    // a glockenspiel, with the echo
    glock: function (m, t) {
      var g = ctx.createGain(); g.gain.value = 1; g.connect(bus); g.connect(echo);
      voice('sine', m, t, 1.1, 0.13, g, 0.001); freq('sine', hz(m) * 2.76, t, 0.35, 0.035, g, 0.001); freq('sine', hz(m) * 5.4, t, 0.12, 0.012, g, 0.001);
    },
    // a music box, for the pause
    box: function (m, t) {
      var g = ctx.createGain(); g.gain.value = 1; g.connect(bus); g.connect(echo);
      voice('sine', m, t, 1.6, 0.11, g, 0.001); voice('sine', m + 19, t, 0.4, 0.02, g, 0.001);
    },
    kick: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.3);
    },
    snare: function (t, v) { hiss('bandpass', 1900, 0.8, t, 0.14, 0.22 * (v || 1)); freq('triangle', 185, t, 0.08, 0.1 * (v || 1)); },
    hat: function (t, v) { hiss('highpass', 7600, 0.7, t, 0.035, 0.07 * (v || 1)); },
    brush: function (t) { hiss('bandpass', 5200, 0.5, t, 0.16, 0.045, 0.03); },
    crash: function (t) { hiss('highpass', 4200, 0.5, t, 1.3, 0.09); },
    block: function (t) { freq('sine', 950, t, 0.05, 0.12); freq('sine', 1450, t, 0.03, 0.05); }
  };

  // ---------- the tunes ----------
  // chords near middle C, and their bass notes
  var CH = {
    F: [[53, 57, 60], 41], Bb: [[53, 58, 62], 46], C7: [[52, 58, 60], 36], C: [[52, 55, 60], 36], Dm: [[53, 57, 62], 38], Gm: [[55, 58, 62], 43],
    A: [[52, 57, 61], 45], Am: [[52, 57, 60], 45], Fmaj7: [[53, 57, 64], 41], Bbmaj7: [[53, 57, 62], 46], Gm7: [[53, 58, 62], 43]
  };
  var SONGS = {
    // the start menu: easy going, a glockenspiel over soft chords and brushes
    menu: {
      bpm: 94, chords: [['F'], ['Am'], ['Bb'], ['C'], ['F'], ['Am'], ['Bb', 'C'], ['F']],
      mel: [
        [[0, 72, 6], [6, 69, 2], [8, 72, 4], [12, 77, 4]], [[0, 76, 6], [6, 72, 2], [8, 69, 8]],
        [[0, 74, 4], [4, 70, 4], [8, 74, 4], [12, 77, 4]], [[0, 79, 6], [6, 76, 2], [8, 72, 8]],
        [[0, 77, 4], [4, 76, 4], [8, 72, 4], [12, 69, 4]], [[0, 72, 6], [6, 69, 2], [8, 64, 8]],
        [[0, 65, 4], [4, 70, 4], [8, 72, 4], [12, 67, 4]], [[0, 65, 12]]
      ],
      play: function (b, s, t, d, ch, half, p) {
        if (s === 0 || s === 8) { INST.upright(ch[1] + 12, t, d * 8); }
        if (s === 0 || (s === 8 && half)) { INST.pad(ch[0], t, d * (half ? 8 : 16)); }
        if (s === 4 || s === 12) { INST.brush(t); }
        if (p % 2 === 1 && (s === 6 || s === 14)) { INST.glock(ch[0][2] + 12, t); }          // the second time round, a little answer
        return 'glock';
      }
    },
    // in play: an oom-pah with a tune on top, marimba one time round and penny whistle the next
    calm: {
      bpm: 116, chords: [['F'], ['F'], ['Bb'], ['C7'], ['F'], ['Dm'], ['Gm', 'C7'], ['F']],
      mel: [
        [[0, 72, 2], [2, 69, 2], [4, 65, 2], [6, 69, 2], [8, 72, 4], [12, 74, 2], [14, 72, 2]],
        [[0, 69, 4], [4, 65, 4], [8, 67, 2], [10, 69, 2], [12, 67, 4]],
        [[0, 70, 2], [2, 74, 2], [4, 77, 4], [8, 74, 2], [10, 70, 2], [12, 74, 4]],
        [[0, 72, 3], [3, 70, 1], [4, 69, 2], [6, 67, 2], [8, 64, 4], [12, 67, 4]],
        [[0, 65, 2], [2, 69, 2], [4, 72, 2], [6, 77, 2], [8, 76, 2], [10, 77, 2], [12, 72, 4]],
        [[0, 74, 4], [4, 69, 2], [6, 65, 2], [8, 62, 4], [12, 65, 4]],
        [[0, 67, 2], [2, 70, 2], [4, 74, 4], [8, 72, 2], [10, 70, 2], [12, 67, 2], [14, 64, 2]],
        [[0, 65, 6], [8, 60, 2], [10, 62, 2], [12, 64, 2], [14, 65, 2]]
      ],
      play: function (b, s, t, d, ch, half, p) {
        if (s === 0) { INST.bass(ch[1], t, d * 4); }
        if (s === 8) { INST.bass(ch[1] + 7, t, d * 4); }
        if (b === 7 && s === 12) { INST.bass(ch[1] + 4, t, d * 2); }
        if (b === 7 && s === 14) { INST.bass(ch[1] + 5, t, d * 2); }
        if (s === 4 || s === 12) { INST.pah(ch[0], t); }
        if (s % 4 === 2) { INST.hat(t, 0.8); }
        if (s === 0 && b % 4 === 0) { INST.kick(t); }
        return p % 2 ? 'whistle' : 'marimba';
      }
    },
    // the flood is up, or it is one against one: quicker, darker, drums driving it on
    tense: {
      bpm: 138, chords: [['Dm'], ['Dm'], ['Bb'], ['A'], ['Dm'], ['Gm'], ['Bb', 'A'], ['Dm']],
      mel: [
        [[0, 74, 2], [2, 74, 1], [3, 76, 1], [4, 77, 2], [6, 76, 2], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
        [[0, 70, 2], [2, 69, 2], [4, 67, 2], [6, 65, 2], [8, 64, 4], [12, 62, 4]],
        [[0, 65, 2], [2, 70, 2], [4, 74, 2], [6, 77, 2], [8, 74, 2], [10, 70, 2], [12, 74, 4]],
        [[0, 73, 4], [4, 76, 2], [6, 73, 2], [8, 69, 4], [12, 64, 2], [14, 67, 2]],
        [[0, 74, 2], [2, 77, 2], [4, 81, 4], [8, 79, 2], [10, 77, 2], [12, 76, 2], [14, 74, 2]],
        [[0, 79, 4], [4, 74, 2], [6, 70, 2], [8, 67, 4], [12, 70, 4]],
        [[0, 70, 2], [2, 74, 2], [4, 77, 2], [6, 74, 2], [8, 73, 2], [10, 76, 2], [12, 79, 2], [14, 76, 2]],
        [[0, 74, 8], [8, 69, 2], [10, 72, 2], [12, 73, 2], [14, 76, 2]]
      ],
      play: function (b, s, t, d, ch, half, p) {
        if (s % 2 === 0) { INST.bass(ch[1] + (s % 4 === 2 ? 12 : 0), t, d * 1.8); }
        if (s % 4 === 0) { INST.kick(t); }
        if (s === 4 || s === 12) { INST.snare(t); }
        if (b === 7 && s >= 12) { INST.snare(t, 0.6); }            // a roll into the top of the tune
        if (s % 4 === 2) { INST.pah(ch[0], t); }
        INST.hat(t, s % 2 ? 0.5 : 0.9);
        return 'brass';
      }
    },
    // paused: a music box turning slowly
    pause: {
      bpm: 76, chords: [['Fmaj7'], ['Bbmaj7'], ['Gm7'], ['C7']],
      arp: [[77, 81, 84, 88, 84, 81, 77, 72], [70, 74, 77, 81, 77, 74, 70, 65], [67, 70, 74, 77, 74, 70, 67, 62], [72, 76, 79, 82, 79, 76, 72, 67]],
      play: function (b, s, t, d, ch) {
        if (s % 2 === 0) { INST.box(this.arp[b % 4][s / 2], t); }
        if (s === 0) { INST.upright(ch[1] + 12, t, d * 16); }
        return '';
      }
    },
    // the end of a match: a flourish, then the menu tune
    win: {
      bpm: 116, chords: [['F'], ['F']], once: true,
      mel: [[[0, 65, 2], [2, 69, 2], [4, 72, 2], [6, 77, 2], [8, 76, 2], [10, 77, 6]], [[0, 81, 12]]],
      play: function (b, s, t, d, ch) {
        if (b === 0 && s === 0) { INST.crash(t); INST.kick(t); }
        if (s === 0 || s === 8) { INST.bass(ch[1], t, d * 4); INST.pah(ch[0], t); }
        if (b === 1 && s === 0) { INST.pad([65, 69, 72, 77], t, d * 14); }
        return 'whistle';
      }
    },
    lose: {
      bpm: 92, chords: [['Dm'], ['A']], once: true,
      mel: [[[0, 74, 4], [4, 72, 4], [8, 70, 4], [12, 69, 4]], [[0, 61, 4], [4, 62, 12]]],
      play: function (b, s, t, d, ch) {
        if (s === 0 || s === 8) { INST.bass(ch[1], t, d * 6); }
        if (b === 1 && s === 4) { INST.pad([57, 62, 65], t, d * 10); }
        return 'marimba';
      }
    }
  };

  // ---------- playing it ----------
  function stepLen() { return 60 / song.bpm / 4; }
  function playStep(t) {
    var names = song.chords[bar % song.chords.length], half = names.length > 1, ch = CH[names[half && step >= 8 ? 1 : 0]], d = stepLen();
    var lead = song.play(bar % song.chords.length, step, t, d, ch, half, pass);
    if (lead && song.mel) {
      var notes = song.mel[bar % song.mel.length];
      for (var i = 0; i < notes.length; i++) {
        if (notes[i][0] === step && notes[i][1] > 0) { INST[lead](notes[i][1], t, notes[i][2] * d); }
      }
    }
  }
  // move on one 16th; at a bar line (or a beat, for the pause) the band takes up the tune it is asked for
  function advance() {
    next += stepLen();
    step++;
    var beat = step % 4 === 0, line = step === 16;
    if (line) { step = 0; bar++; if (bar % song.chords.length === 0) { pass++; } }
    if (song.once && line && bar >= song.chords.length) { stingDone = songId; if (want === songId) { want = 'menu'; } switchTo(want); return; }
    var quick = want === 'pause' || songId === 'pause' || want === 'win' || want === 'lose';
    var go = want !== songId && (line || (beat && quick));
    if (go) { switchTo(want); }
  }
  function switchTo(id) {
    songId = id; song = SONGS[id] || null; bar = 0; step = 0; pass = 0;
    if (id === 'tense' && ctx) { INST.crash(next); }
  }
  function pump() {
    if (!ctx || ctx.state !== 'running') { return; }
    var now = ctx.currentTime;
    if (next < now) { next = now + 0.05; }                // fell behind (a busy page): pick up from now
    var guard = 0;
    while (song && next < now + 0.15 && guard++ < 64) { playStep(next); advance(); }
    if (!song) {
      if (want !== 'off' && SONGS[want]) { switchTo(want); next = now + 0.08; }
      return;
    }
  }
  function build() {
    if (ctx) { return true; }
    try {
      var A = window.AudioContext || window.webkitAudioContext;
      ctx = new A();
      bus = ctx.createGain(); bus.gain.value = LEVEL; bus.connect(ctx.destination);
      // a little echo for the glockenspiel, the whistle and the music box
      echo = ctx.createDelay(1); echo.delayTime.value = 0.24;
      var fb = ctx.createGain(), wet = ctx.createGain(), lp = ctx.createBiquadFilter();
      fb.gain.value = 0.28; wet.gain.value = 0.3; lp.type = 'lowpass'; lp.frequency.value = 2400;
      echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(wet); wet.connect(bus);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0); for (var i = 0; i < data.length; i++) { data[i] = Math.random() * 2 - 1; }
      timer = setInterval(pump, 30);
      document.addEventListener('visibilitychange', function () {
        if (!ctx) { return; }
        if (document.hidden) { ctx.suspend().catch(function () {}); } else if (on) { ctx.resume().catch(function () {}); }
      });
      return true;
    } catch (e) { ctx = null; return false; }
  }

  window.CoMusic = {
    // call from a click or a key press: browsers only let sound start from one
    unlock: function () {
      if (!on || !build()) { return; }
      if (ctx.state === 'suspended' && !document.hidden) { ctx.resume().catch(function () {}); }
    },
    // which tune the match wants: off, menu, calm, tense, pause, win or lose
    set: function (id) {
      if (id === 'calm' || id === 'tense') { stingDone = ''; }
      if (id === stingDone) { id = 'menu'; }              // the flourish plays once at the end of a match
      if (id === want) { return; }
      want = id;
      if (id === 'off' && ctx) { song = null; songId = 'off'; }
    },
    on: function () { return on; },
    toggle: function () {
      on = !on;
      try { localStorage.setItem('co-music', on ? '1' : '0'); } catch (e) { /* not kept */ }
      if (!ctx) { if (on) { window.CoMusic.unlock(); } return; }
      if (on) { bus.gain.setTargetAtTime(LEVEL, ctx.currentTime, 0.1); ctx.resume().catch(function () {}); }
      else { bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08); setTimeout(function () { if (!on && ctx) { ctx.suspend().catch(function () {}); } }, 400); }
    },
    // for checking it on this PC: what is playing now
    now: function () { return { want: want, playing: songId, bar: bar, running: !!ctx && ctx.state === 'running' }; },
    _songs: SONGS, _inst: INST, _ch: CH
  };
})();
