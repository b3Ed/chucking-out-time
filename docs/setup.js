/* What a match is set up with besides its rules: the cellar that has been dealt, and what each squad
   is called, looks like and wears. Nothing here is asked by the rules once a match is going. */
(function (root) {
  'use strict';
  var G = root.Game || require('./game.js');

  // ---------- squads ----------
  // hats, boots and health lines. The first four are what the squads wear if nobody picks, in seat order
  var COLS = [
    { name: 'Gold', hex: '#f2c14e' }, { name: 'Mint', hex: '#7fd1ae' }, { name: 'Coral', hex: '#f28b6c' }, { name: 'Sky', hex: '#9db7f5' },
    { name: 'Pink', hex: '#ee8fc6' }, { name: 'Lime', hex: '#c3dd55' }, { name: 'Violet', hex: '#b890f2' }, { name: 'Cream', hex: '#f3ead2' }, { name: 'Red', hex: '#e2574c' }, { name: 'Teal', hex: '#3fb6b8' }
  ];
  var NAME_MAX = 18, SNACK_MAX = 10, KINDS = G.CASTS.length;
  // a name someone has typed: no line breaks or hidden characters, and no longer than there is room for
  function cleanText(s, max) {
    return typeof s !== 'string' ? '' : Array.from(s.slice(0, 200).replace(/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u2028-\u202f\u205f-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/g, ' ').replace(/ +/g, ' ').trim()).slice(0, max).join('').trim();
  }
  function whole(v, n) { return v === Math.floor(v) && v >= 0 && v < n ? v : -1; }
  /* One squad's look as someone has set it: { name, names (one for each snack), cast (which snack),
     col (which colour) }. Empty or -1 is "not picked". null when nothing at all has been. */
  function cleanLook(d) {
    if (!d || typeof d !== 'object') { return null; }
    var o = { name: cleanText(d.name, NAME_MAX), names: [0, 1, 2, 3].map(function (i) { return cleanText(Array.isArray(d.names) ? d.names[i] : '', SNACK_MAX); }), cast: whole(d.cast, KINDS), col: whole(d.col, COLS.length) };
    return o.name || o.names.join('') || o.cast >= 0 || o.col >= 0 ? o : null;
  }
  // everyone's, by who it belongs to: a player's id, or cpu:1 to cpu:3
  function cleanLooks(d, ids) {
    var out = {};
    if (d && typeof d === 'object') { ids.concat(['cpu:1', 'cpu:2', 'cpu:3']).forEach(function (id) { var l = Object.prototype.hasOwnProperty.call(d, id) ? cleanLook(d[id]) : null; if (l) { out[id] = l; } }); }
    return out;
  }
  /* The squads dressed, in seat order. No two are the same snack or the same colour, or nobody could
     tell them apart: whoever sits first keeps their pick, the next gets the nearest free one, and
     those who have not picked take what is left, their usual one if they can. */
  function dress(looks) {
    function share(key, n) {
      var took = [], out = [];
      looks.forEach(function (l, i) { if (l && l[key] >= 0 && took.indexOf(l[key]) < 0) { took.push(l[key]); out[i] = l[key]; } });
      looks.forEach(function (l, i) {
        if (out[i] != null) { return; }
        var v = l && l[key] >= 0 ? l[key] : i % n, k;
        for (k = 0; k < n && took.indexOf(v) >= 0; k++) { v = (v + 1) % n; }
        took.push(v); out[i] = v;
      });
      return out;
    }
    var casts = share('cast', KINDS), cols = share('col', COLS.length);
    return looks.map(function (l, i) {
      var C = G.CASTS[casts[i]];
      return { id: C.id, cast: casts[i], ci: cols[i], col: COLS[cols[i]].hex, name: l && l.name || C.name, own: !!(l && l.name), names: C.names.map(function (n, k) { return l && l.names[k] || n; }) };
    });
  }
  // the same squads written down for the match, so that what they wear is settled when it starts
  function pack(dressed) { return dressed.map(function (q) { return { name: q.own ? q.name : '', names: q.names.map(function (n, k) { return n === G.CASTS[q.cast].names[k] ? '' : n; }), cast: q.cast, col: q.ci }; }); }
  function open(d, n) { var l = []; for (var i = 0; i < n; i++) { l.push(cleanLook(Array.isArray(d) ? d[i] : null)); } return dress(l); }
  // in a sentence: "the Olives", but "Dave's Army"
  function called(q) { return (q.own ? '' : 'the ') + q.name; }

  // ---------- the cellar dealt ----------
  function mixed(n) { n = Math.imul(n ^ n >>> 16, 0x45d9f3b); n = Math.imul(n ^ n >>> 16, 0x45d9f3b); return (n ^ n >>> 16) >>> 0; }
  // the number the table's next cellar comes from: the one on the table, or one of its own for each match
  function dealNo(t) { return t.deal >= 0 ? t.deal : mixed((t.n || 0) + 1); }
  /* Everything about the cellar a deal gives with the table's settings: { seed, map, walls }. The draws
     are always made in this order, so a deal keeps its layout when the size or the look is changed. */
  function cellar(t, snacks, td) {
    var d = dealNo(t), k = 0;
    function draw() { k++; return mixed((d ^ Math.imul(k, 0x9E3779B9)) + k) / 4294967296; }
    var look = draw(), lay = draw(), any = draw(), wall = draw();
    return {
      seed: d,
      map: t.map === -2 ? G.levelCode(t.lvSize, t.lvTheme < 0 ? Math.floor(look * G.THEME_IDS.length) : t.lvTheme, Math.floor(lay * G.LAYOUTS.length), td ? 1 : 0) : t.map < 0 ? G.pickMap(snacks, function () { return any; }) : t.map,
      walls: t.walls < 0 ? (wall < 0.4 ? 1 : 0) : t.walls
    };
  }

  var api = { COLS: COLS, NAME_MAX: NAME_MAX, SNACK_MAX: SNACK_MAX, cleanText: cleanText, cleanLook: cleanLook, cleanLooks: cleanLooks, dress: dress, pack: pack, open: open, called: called, dealNo: dealNo, cellar: cellar };
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.CoSetup = api; }
})(typeof window !== 'undefined' ? window : globalThis);
