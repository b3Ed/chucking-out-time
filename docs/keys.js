/* Which key does what, for someone playing with a keyboard.

   Two layouts to start from. PC is the arrows with the shooting on the other side of the keyboard.
   Laptop puts the lot under the left hand, so the right one stays on the trackpad. Each is then the
   player's own to change, and is kept in their browser: changing one leaves the other alone. Two keys
   can do the same thing. Keys go by where they are on the keyboard (event.code), so Caps Lock and a
   held Shift make no difference.

   Always the same: Esc (shut whatever is open, or pause) and the numbers (a fuse, and so on). */
(function (root) {
  'use strict';
  var STORE = 'co-keys';
  // id, what it is called, what it does
  var ACTIONS = [
    { id: 'left', name: 'Walk left', does: 'Walk left' },
    { id: 'right', name: 'Walk right', does: 'Walk right' },
    { id: 'up', name: 'Aim up', does: 'Aim up' },
    { id: 'down', name: 'Aim down', does: 'Aim down' },
    { id: 'fire', name: 'Fire', does: 'Fire. With a launched or thrown weapon, hold for power and let go to fire: a cone of beer grows out of the snack, longer and wider, then shrinks back, for as long as you hold. Clicking never fires.' },
    { id: 'jump', name: 'Jump', does: 'Jump, and again in the air for a second jump. A right click does the same.' },
    { id: 'flip', name: 'Backflip', does: 'Backflip' },
    { id: 'prev', name: 'Weapon before', does: 'The weapon before' },
    { id: 'next', name: 'Next weapon', does: 'The next weapon' },
    { id: 'panel', name: 'All the weapons', does: 'Open the rack out with every weapon named' },
    { id: 'less', name: 'Less bounce, or turn back', does: 'Less bounce. With a shelf in hand, turn it back a step (15 degrees)' },
    { id: 'more', name: 'More bounce, or turn on', does: 'More bounce. With a shelf in hand, turn it on a step; the mouse wheel does it too' },
    { id: 'drop', name: 'Drop a bottle top', does: 'On a Beer Line, drop a bottle top from under you' },
    { id: 'centre', name: 'Back to your snack', does: 'Back to the snack in play' },
    { id: 'whole', name: 'Whole cellar', does: 'Whole cellar, and back' },
    { id: 'pause', name: 'Pause', does: 'Pause the match for everyone at the table, and carry on. Esc does the same.' }
  ];
  var LAYOUTS = {
    pc: { name: 'PC', note: 'Arrows to move and aim, with the shooting under the other hand.', keys: {
      left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], fire: ['Space', ''], jump: ['Enter', 'ShiftLeft'], flip: ['Backspace', ''],
      prev: ['KeyQ', ''], next: ['KeyE', ''], panel: ['Tab', ''], less: ['Minus', ''], more: ['Equal', ''], drop: ['KeyB', ''], centre: ['Home', 'KeyC'], whole: ['KeyM', ''], pause: ['KeyP', ''] } },
    laptop: { name: 'Laptop', note: 'Everything under the left hand, so the right can stay on the trackpad.', keys: {
      left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], fire: ['Space', ''], jump: ['KeyF', 'Enter'], flip: ['KeyR', 'Backspace'],
      prev: ['KeyQ', ''], next: ['KeyE', ''], panel: ['Tab', ''], less: ['KeyZ', 'Minus'], more: ['KeyX', 'Equal'], drop: ['KeyB', ''], centre: ['KeyC', 'Home'], whole: ['KeyV', 'KeyM'], pause: ['KeyP', ''] } }
  };
  // the same key twice over on a full keyboard, read as one
  var SAME = { ShiftRight: 'ShiftLeft', NumpadEnter: 'Enter', NumpadSubtract: 'Minus', NumpadAdd: 'Equal' };
  // not to be had: taken by the game, the browser or Windows
  var TAKEN = /^(Escape|Digit[0-9]|Numpad[0-9]|F[0-9]+|Control(Left|Right)|Alt(Left|Right)|Meta(Left|Right)|OS(Left|Right)|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|ContextMenu|Power|Sleep|WakeUp|Audio.*|Media.*|Browser.*|Launch.*|Unidentified|)$/;
  var NAMES = { Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ShiftLeft: 'Shift', Minus: '-', Equal: '+', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`',
    Backslash: '#', IntlBackslash: '\\', Comma: ',', Period: '.', Slash: '/', PageUp: 'Page Up', PageDown: 'Page Down', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' };
  var FROM = { ' ': 'Space', Spacebar: 'Space', Shift: 'ShiftLeft', '-': 'Minus', _: 'Minus', '+': 'Equal', '=': 'Equal' };          // for a keyboard that does not say which key it was

  function codeOf(e) {
    var c = e.code || '', k = e.key || '';
    if (!c) { c = FROM[k] || (/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^[0-9]$/.test(k) ? 'Digit' + k : k); }
    return SAME[c] || c;
  }
  function label(code) { return !code ? '' : NAMES[code] || code.replace(/^Key(?=[A-Z]$)/, ''); }
  function can(code) { return typeof code === 'string' && code.length < 24 && /^[A-Za-z0-9]+$/.test(code) && !TAKEN.test(code) && !SAME[code]; }
  function copy(m) { var o = {}; ACTIONS.forEach(function (a) { o[a.id] = m[a.id].slice(); }); return o; }
  // someone's saved keys, or the layout as it comes if there is anything wrong with them
  function clean(d, id) {
    var out = {}, seen = {}, ok = !!d && typeof d === 'object';
    ACTIONS.forEach(function (a) {
      var v = ok && Array.isArray(d[a.id]) ? d[a.id] : null, two;
      if (!v) { ok = false; return; }
      two = [0, 1].map(function (i) { return can(v[i]) && !seen[v[i]] ? (seen[v[i]] = v[i]) : ''; });
      if (!two[0]) { two = [two[1], '']; }
      if (!two[0]) { ok = false; }
      out[a.id] = two;
    });
    return ok ? out : copy(LAYOUTS[id].keys);
  }

  function make(store) {
    var use = 'pc', maps = {}, by = {};
    function index() { by = {}; ACTIONS.forEach(function (a) { maps[use][a.id].forEach(function (c) { if (c) { by[c] = a.id; } }); }); }
    function read() {
      var d = null;
      try { d = JSON.parse(store.getItem(STORE) || 'null'); } catch (e) { d = null; }
      d = d && typeof d === 'object' ? d : {};
      use = LAYOUTS[d.use] ? d.use : 'pc';
      Object.keys(LAYOUTS).forEach(function (id) { maps[id] = clean(d[id], id); });
      index();
    }
    function save() {
      var d = { use: use };
      Object.keys(LAYOUTS).forEach(function (id) { if (changed(id)) { d[id] = maps[id]; } });
      try { store.setItem(STORE, JSON.stringify(d)); } catch (e) { /* kept until the page is shut */ }
      index();
    }
    function changed(id) { return JSON.stringify(maps[id || use]) !== JSON.stringify(copy(LAYOUTS[id || use].keys)); }
    /* A new key for an action, in its first place or its second (i). A key that already does something
       else swaps places with the one it takes over from, so nothing is ever left without a key.
       Gives back what to tell the player, or '' when there is nothing to say. */
    function bind(id, i, code) {
      var m = maps[use], was = m[id][i], from = null, at = 0;
      if (!can(code)) { return label(code) ? label(code) + ' is taken by the game or the browser. Try another key.' : 'That key cannot be used. Try another.'; }
      ACTIONS.forEach(function (a) { m[a.id].forEach(function (c, k) { if (c === code) { from = a; at = k; } }); });
      if (from && from.id === id) { if (at === i) { return ''; } m[id].reverse(); save(); return ''; }
      if (from && !was && !m[from.id][1 - at]) { return label(code) + ' is the only key for ' + low(from.name) + '. Give that another key first.'; }
      m[id][i] = code;
      if (from) { m[from.id][at] = was; if (!m[from.id][0]) { m[from.id].reverse(); } }
      if (!m[id][0]) { m[id].reverse(); }
      save();
      return !from ? '' : was ? label(code) + ' was ' + low(from.name) + '. That is ' + label(was) + ' now.' : label(code) + ' no longer does ' + low(from.name) + '.';
    }
    function clear(id) { if (maps[use][id][1]) { maps[use][id][1] = ''; save(); } }
    read();
    return {
      of: function (e) { return by[codeOf(e)] || ''; },
      two: function (id) { return maps[use][id].slice(); },
      name: function (id) { return label(maps[use][id][0]); },
      names: function (id) { return maps[use][id].filter(Boolean).map(label); },
      layout: function () { return use; },
      pick: function (id) { if (LAYOUTS[id]) { use = id; save(); } },
      bind: bind, clear: clear, changed: function () { return changed(); },
      reset: function () { maps[use] = copy(LAYOUTS[use].keys); save(); },
      // the keys named in a weapon's words, as this player has them
      words: function (t) {
        var f = label(maps[use].fire[0]), j = label(maps[use].jump[0]);
        return t.replace(/\b(Space|Enter)\b/g, function (k) { return k === 'Space' ? f : j; });
      }
    };
  }
  function low(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  var none = { getItem: function () { return null; }, setItem: function () {} }, box = none;
  try { if (root.localStorage) { box = root.localStorage; } } catch (e) { box = none; }
  var api = make(box);
  api.ACTIONS = ACTIONS; api.LAYOUTS = LAYOUTS; api.codeOf = codeOf; api.label = label; api.can = can; api.make = make;
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.CoKeys = api; }
})(typeof window !== 'undefined' ? window : globalThis);
