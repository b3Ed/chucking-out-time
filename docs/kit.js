/* Data Team Games - shared kit. The parts every game page needs, lifted from Wordsmith's Arms
   where they were first built and tested: connecting to Claude's shared data, a stand-in
   store for the local preview, player names, the short lock around a shared document,
   the word list, the confirm box and the host's work time control.
   Each game publishes its own copy of this file, so changing the kit never touches a game
   that is already live.

   Element ids the kit expects on the page when the matching part is used:
     confirm box   confirmDlg, confirmText, confirmOk, confirmCancel
     licence box   creditsDlg, creditsText, creditsClose
     work time     workBanner, workText, workClock, workBox */
(function (root) {
  'use strict';

  var K = {};

  // ---------- small helpers ----------
  K.$ = function (id) { return document.getElementById(id); };
  K.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    return e;
  };
  K.btn = function (cls, text, onClick) {
    var b = K.el('button', cls, text);
    b.type = 'button';
    if (onClick) { b.addEventListener('click', onClick); }
    return b;
  };
  K.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  K.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  K.rnd = function () { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
  K.nowIso = function () { return new Date().toISOString(); };
  K.newId = function () { return Date.now().toString(36) + Math.floor(K.rnd() * 1679616).toString(36); };
  K.userError = function (msg) { var e = new Error(msg); e.user = true; return e; };
  // A countdown: time left, rounded up to the second.
  K.clockText = function (ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return h ? h + ':' + two(m) + ':' + two(sec) : two(m) + ':' + two(sec);
  };
  K.timeOfDay = function (ms) { return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
  K.dayText = function (iso) {
    var t = Date.parse(iso);
    return isNaN(t) ? '' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  // ---------- demo store: this browser only, for trying a page outside Claude ----------
  // Speaks enough of the shared data interface for the games: documents (get, set, delete,
  // acquire, onSnapshot) and collections (add, doc, onSnapshot). Tabs see each other's writes.
  K.demoDb = function (prefix) {
    var PRE = prefix + ':', LEASE = prefix + '-lease:', docL = {}, colL = {};
    function read(p) { try { var v = localStorage.getItem(PRE + p); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
    function docSnap(p) {
      var d = read(p);
      return { id: p.split('/').pop(), exists: !!d, data: function () { return d || undefined; }, metadata: { fromCache: false, hasPendingWrites: false } };
    }
    function colSnap(col) {
      var ids = [], head = PRE + col + '/';
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf(head) === 0 && k.slice(head.length).indexOf('/') < 0) { ids.push(k.slice(head.length)); }
      }
      var docs = ids.sort().map(function (id) { return docSnap(col + '/' + id); });
      return { docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
    }
    function fire(p) {
      (docL[p] || []).forEach(function (fn) { fn(docSnap(p)); });
      var col = p.slice(0, p.lastIndexOf('/'));
      (colL[col] || []).forEach(function (fn) { fn(colSnap(col)); });
    }
    window.addEventListener('storage', function (e) { if (e.key && e.key.indexOf(PRE) === 0) { fire(e.key.slice(PRE.length)); } });
    function docRef(p) {
      return {
        id: p.split('/').pop(), path: p,
        get: function () { return Promise.resolve(docSnap(p)); },
        set: function (d) { localStorage.setItem(PRE + p, JSON.stringify(d)); fire(p); return Promise.resolve(); },
        delete: function () { localStorage.removeItem(PRE + p); fire(p); return Promise.resolve(); },
        acquire: function (o) {
          var key = LEASE + p, now = Date.now(), cur = null;
          try { cur = JSON.parse(localStorage.getItem(key)); } catch (e) { cur = null; }
          if (cur && cur.exp > now && cur.holder !== o.holder) { return Promise.resolve({ acquired: false, expiresAt: new Date(cur.exp).toISOString() }); }
          var exp = now + Math.max(1000, o.ttlMs || 30000);
          localStorage.setItem(key, JSON.stringify({ holder: o.holder, exp: exp }));
          return Promise.resolve({ acquired: true, expiresAt: new Date(exp).toISOString(), holder: o.holder });
        },
        onSnapshot: function (next) { (docL[p] = docL[p] || []).push(next); setTimeout(function () { next(docSnap(p)); }, 0); return function () {}; }
      };
    }
    return {
      doc: docRef,
      collection: function (col) {
        return {
          doc: function (id) { return docRef(col + '/' + id); },
          add: function (d) { var ref = docRef(col + '/' + K.newId()); return ref.set(d).then(function () { return ref; }); },
          onSnapshot: function (next) { (colL[col] = colL[col] || []).push(next); setTimeout(function () { next(colSnap(col)); }, 0); return function () {}; }
        };
      }
    };
  };

  // ---------- connecting ----------
  function waitForClaude() {
    return new Promise(function (resolve) {
      var tries = 0;
      (function poll() {
        if (window.claude && typeof window.claude.use === 'function') { resolve(window.claude); return; }
        if (++tries > 40) { resolve(null); return; }
        setTimeout(poll, 250);
      })();
    });
  }

  /* Resolves to { db, user, me: { id, isOwner, canWrite }, demo }. db is null when the page
     cannot reach shared data. On this PC's preview (localhost) it uses the demo store:
     open #p1 (the owner) and #p2 in two tabs. */
  K.connect = async function (demoPrefix) {
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
    if (local && !window.claude) {
      var n = (location.hash.match(/p(\d)/) || [0, '1'])[1];
      return { db: K.demoDb(demoPrefix), user: null, demo: true, me: { id: 'demo-p' + n, isOwner: n === '1', canWrite: true } };
    }
    var c = await waitForClaude();
    var got = c ? await Promise.all([c.use('db'), c.use('user')]) : [null, null];
    var out = { db: got[0], user: got[1], demo: false, me: { id: null, isOwner: false, canWrite: false } };
    if (out.db && out.user) {
      var me = await out.user.me();
      var can = await out.user.can('data.write');
      out.me = { id: me.id, isOwner: !!me.isOwner, canWrite: can !== false };
    }
    return out;
  };

  // ---------- one database, several games ----------
  /* All the games live in one artifact and share its database, so each game keeps to its own
     corner of it: 'rounds/current' becomes 'lo-rounds/current' for the game named 'lo', and a
     player's private 'data/users/<id>/play' becomes 'data/users/<id>/lo-play'. The game's own
     code keeps its short paths. The access rules are declared with the long ones. */
  K.scopeDb = function (db, name) {
    if (!db) { return db; }
    function map(p) {
      var s = String(p).split('/');
      if (s[0] === 'data' && s[1] === 'users' && s.length >= 4) { s[3] = name + '-' + s[3]; }
      else { s[0] = name + '-' + s[0]; }
      return s.join('/');
    }
    return {
      doc: function (p) { return db.doc(map(p)); },
      collection: function (p) { return db.collection(map(p)); }
    };
  };

  // ---------- names ----------
  // Only ids are ever stored. Names are looked up again whenever the page asks for them.
  K.names = function (ctx, onChange) {
    var known = {};
    return {
      of: function (id) { return known[id] || 'Someone'; },
      want: function (ids) {
        var list = ids.filter(function (id, i) { return id && ids.indexOf(id) === i; });
        if (!list.length) { return; }
        if (ctx.demo) {
          var grew = false;
          list.forEach(function (id) { var n = 'Player ' + id.replace(/\D/g, ''); if (known[id] !== n) { known[id] = n; grew = true; } });
          if (grew) { onChange(); }
          return;
        }
        if (!ctx.user) { return; }
        ctx.user.profiles(list).then(function (ps) {
          var changed = false;
          list.forEach(function (id) {
            var n = ps && ps[id] && ps[id].name ? ps[id].name : '';
            if (n && known[id] !== n) { known[id] = n; changed = true; }
          });
          if (changed) { onChange(); }
        });
      }
    };
  };

  // ---------- lobby ----------
  /* House rule for every game (2026-12-09): 1 to 4 players. One player just plays;
     more than one sit down at the same table in the lobby and play together.
     These helpers work on a plain list of user ids, which each game keeps in its own shared
     document and changes inside K.withLock(). */
  K.MAX_SEATS = 4;
  K.cleanSeats = function (list, max) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) { if (typeof id === 'string' && id && out.indexOf(id) < 0) { out.push(id); } });
    return out.slice(0, max || K.MAX_SEATS);
  };
  K.sit = function (seats, id, max) {
    if (seats.indexOf(id) >= 0) { return seats; }
    if (seats.length >= (max || K.MAX_SEATS)) { throw K.userError('The table is full.'); }
    return seats.concat([id]);
  };
  K.stand = function (seats, id) { return seats.filter(function (s) { return s !== id; }); };
  /* The lobby host is whoever sat down first. If they leave, the next seat takes over. */
  K.lobbyHost = function (seats) { return seats.length ? seats[0] : ''; };
  /* The seats as a list for the side column. opts: seats, max, nameOf(id), meId,
     hostId (gets a Host tag), canRemove, onRemove(id), busy. */
  K.seatList = function (opts) {
    var max = opts.max || K.MAX_SEATS, list = K.el('div', 'seats');
    for (var i = 0; i < max; i++) {
      var id = opts.seats[i], row = K.el('div', 'seat');
      if (!id) { row.appendChild(K.el('span', 'seat-name seat-empty', 'Empty seat')); list.appendChild(row); continue; }
      var name = K.el('span', 'seat-name', opts.nameOf(id));
      if (opts.hostId && id === opts.hostId) { name.appendChild(K.el('span', 'seat-tag', 'Host')); }
      row.appendChild(name);
      if (opts.canRemove && id !== opts.meId) {
        (function (who) {
          var b = K.btn('btn small', 'Remove', function () { opts.onRemove(who); });
          b.setAttribute('aria-label', 'Remove ' + opts.nameOf(who) + ' from the table');
          b.disabled = !!opts.busy;
          row.appendChild(b);
        })(id);
      }
      list.appendChild(row);
    }
    return list;
  };

  // ---------- lock ----------
  /* Run fn against the latest copy of a shared document while holding a short lease, then
     save what it returns. fn gets the snapshot and returns the new document, or null to
     change nothing, or throws K.userError(). The checks inside fn are page code: they keep
     honest pages in step, they are not an access rule. */
  var noLease = false, TAB = Math.random().toString(36).slice(2, 10);
  K.withLock = async function (ref, who, fn) {
    var holder = who + ':' + TAB;
    async function run() {
      var next = await fn(await ref.get());
      if (next) { await ref.set(next); }
      return next;
    }
    for (var attempt = 0; attempt < 14; attempt++) {
      var res;
      if (noLease) { await K.sleep(Math.random() * 300); return run(); }
      try { res = await ref.acquire({ holder: holder, ttlMs: 5000 }); }
      catch (e) {
        if (e && e.code === 'unavailable') { await K.sleep(400 + Math.random() * 400); continue; }
        noLease = true; continue;      // no lease on this host: read, check, write
      }
      if (res && res.acquired) {
        try { return await run(); }
        finally {
          try { ref.acquire({ holder: holder, ttlMs: 1000 }).catch(function () {}); } catch (e2) { /* ignore */ }
        }
      }
      var wait = res && res.expiresAt ? Date.parse(res.expiresAt) - Date.now() : 600;
      await K.sleep(Math.min(Math.max(wait, 200), 5000) + Math.random() * 250);
    }
    throw K.userError('The table is busy. Try again in a moment.');
  };

  // ---------- word list ----------
  K.loadWords = function (url, minLen, maxLen) {
    var re = new RegExp('^[A-Z]{' + minLen + ',' + maxLen + '}$');
    return fetch(url).then(function (r) {
      if (!r.ok) { throw new Error('none'); }
      return r.text();
    }).then(function (text) {
      var set = new Set();
      text.split(/\r?\n/).forEach(function (w) {
        w = w.trim().toUpperCase();
        if (re.test(w)) { set.add(w); }
      });
      if (set.size < 1000) { throw new Error('none'); }
      return set;
    });
  };

  K.showCredits = function () {
    var dlg = K.$('creditsDlg'), pre = K.$('creditsText');
    K.$('creditsClose').onclick = function () { dlg.close(); };
    dlg.showModal();
    if (pre.dataset.loaded) { return; }
    fetch('words-licence.txt').then(function (r) {
      if (!r.ok) { throw new Error('none'); }
      return r.text();
    }).then(function (t) { pre.textContent = t; pre.dataset.loaded = '1'; })
      .catch(function () { pre.textContent = 'The licence text could not be loaded. It ships with this page as words-licence.txt.'; });
  };

  // ---------- confirm box ----------
  K.confirm = function (text, okLabel) {
    return new Promise(function (resolve) {
      var dlg = K.$('confirmDlg'), done = false;
      function close(v) { if (done) { return; } done = true; if (dlg.open) { dlg.close(); } resolve(v); }
      K.$('confirmText').textContent = text;
      K.$('confirmOk').textContent = okLabel || 'OK';
      K.$('confirmOk').onclick = function () { close(true); };
      K.$('confirmCancel').onclick = function () { close(false); };
      dlg.oncancel = function (ev) { ev.preventDefault(); close(false); };
      dlg.showModal();
    });
  };

  // ---------- work time ----------
  /* The host's limit on play. Only the page owner can change it: the page's access rules
     must make the `control` path owner-write. The freeze itself is page code, so each game
     calls frozen() (or guard(), which reads the setting fresh) before it lets a move through.
     opts: db, me, onChange(), setFlash(text), upText, hint, path, step, max. */
  K.workTime = function (opts) {
    var PATH = opts.path || 'control/worktime', STEP = opts.step || 15, MAX = opts.max || 240;
    var upText = opts.upText || 'Play time is up. Play is frozen until the host reopens the table.';
    var w = { on: false, endsAt: 0, frozenMs: 0 }, pick = 30, busy = false, wasFrozen = false, loaded = false;
    var ref = opts.db.doc(PATH);

    function read(snap) {
      var d = snap && snap.exists ? snap.data() : null;
      var ends = d && d.on && d.endsAt ? Date.parse(d.endsAt) : 0;
      // frozenMs: every past freeze added up, so a game clock can leave frozen time out
      return { on: !!ends, endsAt: ends || 0, frozenMs: d && d.frozenMs > 0 ? Number(d.frozenMs) : 0 };
    }
    function frozen() { return w.on && w.endsAt <= Date.now(); }
    function frozenTotal(at) { return w.frozenMs + (w.on && w.endsAt < at ? at - w.endsAt : 0); }
    async function guard() {
      try { w = read(await ref.get()); } catch (e) { /* fall back to what this page last saw */ }
      if (frozen()) { throw K.userError(upText); }
    }
    function save(body) {
      if (!opts.me.isOwner || busy) { return; }
      busy = true; render();
      body.by = opts.me.id; body.setAt = K.nowIso();
      ref.set(body).then(function () { opts.setFlash(''); }, function () {
        opts.setFlash('Work time did not save. Check your connection and try again.');
      }).then(function () { busy = false; opts.onChange(); });
    }
    function start(mins) { save({ on: true, endsAt: new Date(Date.now() + mins * 60000).toISOString(), frozenMs: frozenTotal(Date.now()) }); }
    function add(mins) {
      var now = Date.now(), base = Math.max(w.on ? w.endsAt : 0, now);
      save({ on: true, endsAt: new Date(base + mins * 60000).toISOString(), frozenMs: frozenTotal(now) });
    }
    function stopNow() { var now = Date.now(); save({ on: true, endsAt: new Date(now).toISOString(), frozenMs: frozenTotal(now) }); }
    function end() { save({ on: false, frozenMs: frozenTotal(Date.now()) }); }

    function renderClock() {
      var left = w.endsAt - Date.now();
      K.$('workClock').textContent = K.clockText(left);
      K.$('workBanner').classList.toggle('is-low', left <= 120000);
    }
    function render() {
      var bar = K.$('workBanner'), up = frozen();
      bar.hidden = !w.on;
      if (w.on) {
        bar.className = 'work' + (up ? ' is-up' : '');
        K.$('workClock').hidden = up;
        var text = up ? upText : 'Play closes at ' + K.timeOfDay(w.endsAt) + '. Time left:';
        if (K.$('workText').textContent !== text) { K.$('workText').textContent = text; }
        if (!up) { renderClock(); }
      }
      var box = K.$('workBox');
      box.hidden = !(opts.me.isOwner && loaded);
      if (box.hidden) { return; }
      // keep keyboard focus on the same control across the rebuild
      var held = box.contains(document.activeElement) ? document.activeElement.textContent : null;
      if (held) { setTimeout(function () { var bs = box.querySelectorAll('button'); for (var i = 0; i < bs.length; i++) { if (bs[i].textContent === held && !bs[i].disabled) { bs[i].focus(); return; } } }, 0); }
      box.textContent = '';
      box.appendChild(K.el('h2', null, 'Work time'));
      var row = K.el('div', 'row');
      if (!w.on) {
        var step = K.el('div', 'stepper');
        var less = K.btn('btn', '−' + STEP, function () { pick = Math.max(STEP, pick - STEP); render(); });
        less.setAttribute('aria-label', STEP + ' minutes less'); less.disabled = busy || pick <= STEP;
        var more = K.btn('btn', '+' + STEP, function () { pick = Math.min(MAX, pick + STEP); render(); });
        more.setAttribute('aria-label', STEP + ' minutes more'); more.disabled = busy || pick >= MAX;
        var val = K.el('span', 'stepper-val', pick + ' min');
        val.setAttribute('role', 'status');
        step.appendChild(less); step.appendChild(val); step.appendChild(more);
        box.appendChild(step);
        row.appendChild(K.btn('btn primary', 'Start work time', function () { start(pick); })).disabled = busy;
        box.appendChild(row);
        box.appendChild(K.el('p', 'hint', opts.hint || 'Only you see this. Everyone gets a countdown at the top. When it runs out, play is frozen until you add time or end work time.'));
        return;
      }
      box.appendChild(K.el('p', null, up ? 'Play is frozen.' : 'Play closes at ' + K.timeOfDay(w.endsAt) + '.'));
      row.appendChild(K.btn('btn primary', 'Add ' + STEP + ' min', function () { add(STEP); })).disabled = busy;
      if (!up) {
        row.appendChild(K.btn('btn', 'Stop play now', function () {
          K.confirm('Stop play now? Play is frozen until you add time or end work time.', 'Stop play').then(function (ok) { if (ok) { stopNow(); } });
        })).disabled = busy;
      }
      row.appendChild(K.btn('btn', 'End work time', function () {
        K.confirm('End work time? The countdown goes and play is open again.', 'End work time').then(function (ok) { if (ok) { end(); } });
      })).disabled = busy;
      box.appendChild(row);
      box.appendChild(K.el('p', 'hint', up ? 'Add ' + STEP + ' min reopens the table for ' + STEP + ' minutes from now.' : 'Only you see these controls.'));
    }
    // Call once a second: moves the clock on and tells the page the moment play closes.
    function tick() {
      var now = frozen();
      if (now !== wasFrozen) { wasFrozen = now; opts.onChange(); }
      else if (w.on && !now) { renderClock(); }
    }
    ref.onSnapshot(function (snap) { w = read(snap); loaded = true; wasFrozen = frozen(); opts.onChange(); }, function () {});

    return { frozen: frozen, frozenTotal: frozenTotal, guard: guard, render: render, tick: tick, upText: upText };
  };

  root.Kit = K;
})(window);
