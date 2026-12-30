/* Chucking Out Time - page logic: the table (lobby, seats and settings), the match everyone
   watches together, the turn player's controls, the drawing and the noises.
   It runs inside the Data Team Games page (one artifact for every game). Its data paths below
   are the short ones: on the shared database each one starts 'co-' (K.scopeDb).
   1 to 4 players, each with a squad. On your own you play computer squads.

   Shared data:
     match/current     the table: who is seated and the settings; while a match is on, its id,
                       the squads in seat order and who has left.
     state/current     the position at the start of the turn in hand (game.js G.pack), written
                       by whoever played the turn before.
     feed/current      the turn in hand as it happens: the turn player's inputs, each with its
                       tick, and how far the turn has got. Rewritten a couple of times a second.
                       While a match is paused it also says so: pause { on, by, at }.
     history/<id>      the result of a finished match.
     replays/<id>      a saved replay of one turn: the position it started at, its inputs, and
                       the stretch of it to show (from, to), with who saved it.
     control/worktime  the host's work time setting, owner only (access rule).
     control/tally     when the wins count was last restarted, owner only.

   How a turn travels: the turn player's page (for a computer squad, the first player still in
   the match) runs the turn with game.js and writes the inputs to the feed. Every other page
   replays those inputs through the same game.js a moment behind, so it sees the same turn.
   When the turn has played out, the turn player's page writes the next position, and every
   page starts the next turn from that. Whose page runs a turn, the clock and the seats are
   page code. They keep honest pages in step; they are not access rules. */
(function () {
  'use strict';

  var G = window.Game, K = window.Kit, $ = K.$, el = K.el, btn = K.btn, C = G.CODES;
  function noop() {}
  var Keys = window.CoKeys;          // which key does what: keys.js
  var Setup = window.CoSetup;        // the cellar dealt, and what the squads are called and wear: setup.js
  var Music = window.CoMusic || { set: noop, unlock: noop, toggle: noop, on: function () { return false; } };
  var TABLE = 'match/current', STATE = 'state/current', FEED = 'feed/current', TALLY = 'control/tally';
  var MAX_SEATS = K.MAX_SEATS, TICK_MS = 1000 / G.TPS;
  var LEAD_MS = 2600;         // "so-and-so is up" before each turn starts
  var PUB_MS = 600;           // the feed is rewritten this often while something is moving
  var IDLE_MS = 2000;         // and this often while the turn player is thinking
  var LIVE_MS = 5000;         // a feed newer than this from another tab of mine: that tab has the turn
  var STALE_MS = 25000;       // no word from the turn player for this long: the next player moves the table on
  var STALE_STEP = 8000;      // each player further down the table waits this much longer
  var MISSES = 2;             // turns missed in a row before a squad leaves
  var HOLD_MS = 8000;         // the result stays up at least this long
  var CLEAR_MS = 120000;      // how long before someone who is not playing can clear a finished table
  var TAB = K.newId();
  var SIDE_NAMES = ['A', 'B'];

  var S = {
    db: null, user: null, demo: false, conn: 'connecting',
    me: { id: null, isOwner: false, canWrite: false },
    table: { status: 'lobby', seats: [], n: 0, cpus: -1, size: G.SIZE, secs: G.TURN_SECS, teams: false, sides: [0, 1, 0, 1],
      skill: G.SKILL, map: -2, lvSize: 1, lvTheme: -1, td: 0, walls: 0, caps: G.CAPS_DEF, casks: G.CASKS_DEF, flood: G.FLOOD_AFTER, late: G.LATE_AFTER, arms: G.ARM_DEF.slice(), deal: -1, keep: false, looks: {}, match: null },
    got: { table: false, state: false, feed: false },
    stateRaw: null, feedRaw: null,
    w: null, wKey: '', wMatch: '',           // the turn in hand on this page
    mode: 'watch', mine: false, started: false, finishing: false,
    turnStart: 0, firstSeen: 0, lastFeedAt: 0,
    evLog: [], evIdx: 0, horizon: 0, pending: [], acc: 0, lastLoop: 0, framed: 0, late: 0,
    pub: { busy: false, at: 0, len: -1, upTo: -1, done: false },
    drawn: 0, quiet: false, overAt: {}, lastAim: 0, cursor: null, scr: null, drag: null, panel: false, down: false, keys: {},
    history: [], tallySince: '', busy: false, flash: '', names: null, work: null,
    lastPhase: '', sig: {},
    screen: '', edit: null, armAt: 0, myLook: null, lookSent: false, deals: [], dealWant: -1, dealTimer: 0, bind: null, keyFocus: '', keysOpen: false,
    pauseWant: null, pausedAt: 0, menu: false, workNote: '', replays: [], film: null, lastTurn: null, saved: {}, saving: false, focusAt: 0, mouseFire: false, btns: 0, tipWp: '', tipUntil: 0, hudNote: '', pop: false, play: false
  };

  // ---------- where things are ----------
  function tableRef() { return S.db.doc(TABLE); }
  function stateRef() { return S.db.doc(STATE); }
  function feedRef() { return S.db.doc(FEED); }

  function nameOf(id, cap) {
    if (!S.local && id && id === S.me.id) { return cap === false ? 'you' : 'You'; }
    return S.names ? S.names.of(id) : 'Someone';
  }
  function isCpu(id) { return String(id).indexOf('cpu:') === 0; }
  function ownerText(q) { return q.cpu ? 'Computer' : nameOf(q.id); }
  /* The squads as they look on this page just now: those in the replay being watched, in the match on
     the table, or at the table waiting for one. castOf(i): squad i's snack (id), name and snack names. */
  var worn = { key: null, list: [] };
  function squadsNow() {
    var m = S.table.match, key = S.film ? S.film.rec : m || S.table;
    if (worn.key !== key || worn.me !== S.myLook) { worn = { key: key, me: S.myLook, list: S.film ? S.film.rec.dressed : m ? m.dressed : Setup.dress(lineup(S.table).map(function (q) { return lookOf(q.id); })) }; }
    return worn.list;
  }
  function castOf(i) { var l = squadsNow(); return l[i] || l[i % l.length] || Setup.dress([null, null, null, null])[i % 4]; }
  function colOf(i) { return castOf(i).col; }
  // what someone has picked for their squad: mine from this browser until the table has it
  function lookOf(id) { return own(id) && S.lookSent ? S.myLook : S.table.looks[id] || null; }
  // my own squad, kept in this browser as well as on the table. Not when one phone plays for every seat (S.local): the table has them all
  function own(id) { return !S.local && id === S.me.id; }
  /* One phone for everyone (the stand-alone app, ctx.local): it plays for every seat, so "me" is whoever it
     is in the hands of. In a match that is the player whose turn it is, or on a computer's turn the first
     player still in (the one driverOf picks); at the table it is the lobby host. */
  function localMe() {
    return { isOwner: true, canWrite: true, get id() {
      var t = S.table, m = t.match, w = S.w, i;
      if (m && w && S.wMatch === m.matchId && !w.over) {
        if (!w.squads[w.cur.sq].cpu) { return w.squads[w.cur.sq].id; }
        for (i = 0; i < w.squads.length; i++) { if (!w.squads[i].cpu && !w.squads[i].out) { return w.squads[i].id; } }
      }
      if (m) { for (i = 0; i < m.squads.length; i++) { if (!m.squads[i].cpu) { return m.squads[i].id; } } }
      return t.seats[0] || 'local-1';
    } };
  }
  // did the person holding this page win? On a shared phone: did any of its players
  function iWon(w) { var win = G.winners(w); return S.local ? w.squads.some(function (q, i) { return !q.cpu && win.indexOf(i) >= 0; }) : win.indexOf(mySquad()) >= 0; }

  // The shared document as this page understands it. Anything odd reads as an empty lobby.
  function cleanTable(d) {
    d = d || {};
    var t = {
      status: 'lobby', seats: K.cleanSeats(d.seats, MAX_SEATS), n: d.n > 0 ? Math.floor(d.n) : 0,
      cpus: [0, 1, 2, 3].indexOf(d.cpus) >= 0 ? d.cpus : -1,
      size: G.SIZES.indexOf(d.size) >= 0 ? d.size : G.SIZE,
      secs: G.TIMES.indexOf(d.secs) >= 0 ? d.secs : G.TURN_SECS,
      teams: d.teams === true,
      sides: [0, 1, 0, 1].map(function (v, i) { return Array.isArray(d.sides) && (d.sides[i] === 0 || d.sides[i] === 1) ? d.sides[i] : v; }),
      skill: [0, 1, 2, 3].indexOf(d.skill) >= 0 ? d.skill : G.SKILL,
      map: d.map === Math.floor(d.map) && d.map >= -2 && d.map < G.MAPS.length ? d.map : -2,          // -2: built to order, -1: a different named cellar each match
      lvSize: [0, 1, 2, 3].indexOf(d.lvSize) >= 0 ? d.lvSize : 1,                                  // built to order: small to XL
      lvTheme: [-1, 0, 1, 2].indexOf(d.lvTheme) >= 0 ? d.lvTheme : -1,                             // -1: any look
      td: d.td === 1 ? 1 : 0,                                                                      // tower defence
      walls: d.walls === 1 || d.walls === -1 ? d.walls : 0,                                        // -1: sometimes
      caps: G.CAPS.indexOf(d.caps) >= 0 ? d.caps : G.CAPS_DEF,                                     // bottle tops on the floor at the start
      casks: G.CASKS.indexOf(d.casks) >= 0 ? d.casks : G.CASKS_DEF,                                // spirit casks stood about: none, a few, plenty
      flood: G.FLOODS.indexOf(d.flood) >= 0 ? d.flood : G.FLOOD_AFTER,
      late: G.LATES.indexOf(d.late) >= 0 ? d.late : G.LATE_AFTER,
      arms: G.ARM_DEF.map(function (v, i) { return i === 0 ? 1 : Array.isArray(d.arms) && [0, 1, 2].indexOf(d.arms[i]) >= 0 ? d.arms[i] : v; }),
      deal: d.deal === Math.floor(d.deal) && d.deal >= 0 && d.deal < 4294967296 ? d.deal : -1,          // the cellar dealt: setup.js
      keep: d.keep === true,                                                                       // the same one every match, not a new one
      match: null
    };
    t.looks = Setup.cleanLooks(d.looks, t.seats);
    var ids = d.squadIds, teams = d.squadTeams;
    if (d.status === 'playing' && typeof d.matchId === 'string' && d.matchId && Array.isArray(ids) && ids.length >= 2 && ids.length <= G.MAX_SQUADS &&
        Array.isArray(teams) && teams.length === ids.length && ids.every(function (x) { return typeof x === 'string' && x; }) &&
        teams.every(function (x) { return x === Math.floor(x) && x >= 0 && x < 4; }) && typeof d.startedAt === 'string' && !isNaN(Date.parse(d.startedAt))) {
      t.status = 'playing';
      t.match = {
        matchId: d.matchId, n: t.n || 1, startedAt: d.startedAt, startedBy: typeof d.startedBy === 'string' ? d.startedBy : '',
        squads: ids.map(function (id, i) { return { id: id, cpu: isCpu(id), team: teams[i] }; }),
        gone: (Array.isArray(d.gone) ? d.gone : []).filter(function (x, i, a) { return x === Math.floor(x) && x >= 0 && x < ids.length && a.indexOf(x) === i; }),
        pause: d.pause && d.pause.on === true && typeof d.pause.by === 'string' ? { on: true, by: d.pause.by, at: String(d.pause.at || '') } : null,
        dressed: Setup.open(d.squadLooks, ids.length)
      };
    }
    return t;
  }
  function lobbyDoc(t) {
    return { v: 1, status: 'lobby', n: t.n, seats: t.seats, cpus: t.cpus, size: t.size, secs: t.secs, teams: t.teams, sides: t.sides,
      skill: t.skill, map: t.map, lvSize: t.lvSize, lvTheme: t.lvTheme, td: t.td, walls: t.walls, caps: t.caps, casks: t.casks, flood: t.flood, late: t.late, arms: t.arms, deal: t.deal, keep: t.keep, looks: Setup.cleanLooks(t.looks, t.seats) };
  }
  function cpusFor(t) { return Math.max(0, Math.min(t.cpus < 0 ? (t.seats.length === 1 ? 1 : 0) : t.cpus, G.MAX_SQUADS - t.seats.length)); }
  // the squads a match would start with: the seated players, then the computer's
  function lineup(t) {
    var out = t.seats.map(function (id) { return { id: id, cpu: false }; }), n = cpusFor(t), i;
    for (i = 1; i <= n; i++) { out.push({ id: 'cpu:' + i, cpu: true }); }
    out.forEach(function (q, k) { q.team = t.teams ? t.sides[k] : k; });
    return out;
  }
  // the cellar the table's next match is in: { seed, map, walls }
  function cellarNext(t) { return Setup.cellar(t, lineup(t).length * t.size, t.td && tdOK(t)); }
  function newDeal() { return Math.floor(K.rnd() * 4294967296) >>> 0; }
  // tower defence needs two sides: teams, or just two squads
  function tdOK(t) { return t.teams || lineup(t).length === 2; }
  function lineupFault(t) {
    var sq = lineup(t);
    if (sq.length < 2) { return S.local ? 'It takes two squads. Add a computer squad or another player.' : 'It takes two squads. Add a computer squad, or wait for someone to sit down.'; }
    if (t.teams && sq.every(function (q) { return q.team === sq[0].team; })) { return 'Both sides need a squad. Move one across.'; }
    return '';
  }
  function playingDoc(t, sq, matchId) {
    var d = lobbyDoc(t);
    d.status = 'playing'; d.n = t.n + 1; d.matchId = matchId; d.startedAt = K.nowIso(); d.startedBy = S.me.id; d.gone = [];
    d.squadIds = sq.map(function (q) { return q.id; }); d.squadTeams = sq.map(function (q) { return q.team; });
    d.squadLooks = Setup.pack(Setup.dress(sq.map(function (q) { return t.looks[q.id] || null; })));          // settled for this match, whatever anyone changes later
    d.deal = t.keep ? Setup.dealNo(t) : newDeal();          // what the table gets next
    return d;
  }
  function lobbyHost() { return K.lobbyHost(S.table.seats); }
  function amLobbyHost() { return !!S.me.id && lobbyHost() === S.me.id; }
  function seated() { return !!S.me.id && S.table.seats.indexOf(S.me.id) >= 0; }
  function mySquad() {
    var m = S.table.match;
    if (!m || !S.me.id) { return -1; }
    for (var i = 0; i < m.squads.length; i++) { if (m.squads[i].id === S.me.id) { return i; } }
    return -1;
  }
  function stillIn() { var i = mySquad(); return i >= 0 && S.w && !S.w.squads[i].out && S.table.match.gone.indexOf(i) < 0; }
  // whose page runs the turn in hand: the squad's own player, or for a computer squad the first player still in
  function driverOf(w) {
    if (w.over) { return ''; }
    var q = w.squads[w.cur.sq], i;
    if (!q.cpu) { return q.id; }
    for (i = 0; i < w.squads.length; i++) { if (!w.squads[i].cpu && !w.squads[i].out) { return w.squads[i].id; } }
    return '';
  }
  function humansIn(w) { return w.squads.filter(function (q) { return !q.cpu && !q.out; }); }
  function myTurn() { return !!S.w && S.mode === 'drive' && S.started && !S.w.over && S.w.squads[S.w.cur.sq].id === S.me.id; }

  /* off, loading, lobby, playing, over */
  function phase() {
    if (S.conn === 'none') { return 'off'; }
    if (!S.got.table || !S.got.state) { return 'loading'; }
    if (S.table.status !== 'playing') { return 'lobby'; }
    if (!S.w) { return 'loading'; }
    return S.w.over ? 'over' : 'playing';
  }
  // a match left on the table by an older version of the game, which this one cannot read
  function leftOver() {
    var m = S.table.match, st = S.stateRaw;
    return !!(S.table.status === 'playing' && m && !S.w && st && st.matchId === m.matchId && !G.validState(st.snap, m.squads.length));
  }
  function blocked() {
    if (!S.me.id) { return 'Open this page signed in to Claude to play.'; }
    if (!S.me.canWrite) { return 'You have view-only access. Ask the page owner for Contributor access to play.'; }
    if (S.work && S.work.frozen()) { return S.work.upText; }
    return '';
  }

  // ---------- the table ----------
  function act(run, failText) {
    if (S.busy) { return; }
    S.busy = true; S.flash = ''; renderAll();
    Promise.resolve().then(run).then(function () { S.flash = ''; }, function (e) {
      S.flash = e && e.user ? e.message : failText;
      if (!(e && e.user) && window.console) { console.error(e); }
    }).then(function () { S.busy = false; renderAll(); });
  }
  var SAVE_FAIL = 'That did not save. Check your connection and try again.';

  function changeLobby(change) {
    act(function () {
      return K.withLock(tableRef(), S.me.id, function (snap) {
        var t = cleanTable(snap.exists ? snap.data() : null);
        if (t.status !== 'lobby') { throw K.userError('A match has just started.'); }
        return change(t) ? lobbyDoc(t) : null;
      });
    }, SAVE_FAIL);
  }
  function hostChange(change) {
    if (!amLobbyHost()) { return; }
    changeLobby(function (t) {
      if (K.lobbyHost(t.seats) !== S.me.id) { throw K.userError('Only the lobby host can change the settings.'); }
      return change(t);
    });
  }
  function takeSeat() {
    if (!S.me.id || !S.me.canWrite) { return; }
    changeLobby(function (t) {
      var s = K.sit(t.seats, S.me.id, MAX_SEATS);
      if (s === t.seats) { return false; }
      t.seats = s;
      if (S.myLook) { t.looks[S.me.id] = S.myLook; }          // my squad comes with me
      if (t.deal < 0) { t.deal = newDeal(); }
      return true;
    });
  }
  /* What someone's squad is called and wears. Everyone sets their own, kept in their browser for next
     time as well as on the table, and the lobby host sets the computer's. */
  var LOOK_STORE = 'co-look';
  function readLook() { try { return Setup.cleanLook(JSON.parse(localStorage.getItem(LOOK_STORE) || 'null')); } catch (e) { return null; } }
  function setLook(id, look) {
    look = Setup.cleanLook(look);
    if (own(id)) {
      S.myLook = look;
      try { if (look) { localStorage.setItem(LOOK_STORE, JSON.stringify(look)); } else { localStorage.removeItem(LOOK_STORE); } } catch (e) { /* kept until the page is shut */ }
      if (!seated() || S.table.status !== 'lobby') { renderAll(); return; }
    } else if (!(isCpu(id) || S.local) || !amLobbyHost() || S.table.status !== 'lobby') { return; }
    if (S.busy) { setTimeout(function () { if (!own(id) || S.myLook === look) { setLook(id, look); } }, 300); return; }          // something else is on its way to the table
    if (own(id)) { S.lookSent = true; }
    changeLobby(function (t) {
      if (own(id) ? t.seats.indexOf(id) < 0 : K.lobbyHost(t.seats) !== S.me.id || !isCpu(id) && t.seats.indexOf(id) < 0) { return false; }
      if (JSON.stringify(t.looks[id] || null) === JSON.stringify(look)) { return false; }
      if (look) { t.looks[id] = look; } else { delete t.looks[id]; }
      return true;
    });
  }
  /* Going through the cellars: on to a new one, or back through those already seen. The page shows it
     at once and tells the table when the host has stopped on one. */
  function dealAt() { return S.dealWant >= 0 ? S.dealWant : Setup.dealNo(S.table); }
  function goDeal(step) {
    if (!amLobbyHost()) { return; }
    var now = dealAt(), at = S.deals.indexOf(now);
    if (at < 0) { S.deals.push(now); at = S.deals.length - 1; }
    if (at + step < 0) { return; }
    if (at + step >= S.deals.length) { S.deals.push(newDeal()); }
    if (S.deals.length > 60) { S.deals.shift(); at--; }
    S.dealWant = S.deals[at + step];
    clearTimeout(S.dealTimer); S.dealTimer = setTimeout(sendDeal, 700);
    renderAll();
  }
  function sendDeal() {
    var d = S.dealWant;
    if (d < 0) { return; }
    if (S.busy) { S.dealTimer = setTimeout(sendDeal, 400); return; }
    if (!amLobbyHost() || S.table.status !== 'lobby') { S.dealWant = -1; return; }
    hostChange(function (t) { if (t.deal === d) { return false; } t.deal = d; return true; });
  }
  function leaveSeat() { changeLobby(function (t) { if (t.seats.indexOf(S.me.id) < 0) { return false; } t.seats = K.stand(t.seats, S.me.id); return true; }); }
  function removeSeat(id) {
    if (!S.me.isOwner && !amLobbyHost()) { return; }
    (S.local ? Promise.resolve(true) : K.confirm('Remove ' + nameOf(id, false) + ' from the table? They can sit down again.', 'Remove')).then(function (ok) {
      if (ok) { changeLobby(function (t) { if (t.seats.indexOf(id) < 0) { return false; } t.seats = K.stand(t.seats, id); return true; }); }
    });
  }
  // one phone for everyone: another player for it to be passed to. Players are local-1 to local-4
  function addPlayer() {
    if (!S.local) { return; }
    changeLobby(function (t) {
      var n = 1;
      while (n <= MAX_SEATS && t.seats.indexOf('local-' + n) >= 0) { n++; }
      if (n > MAX_SEATS || t.seats.length >= MAX_SEATS) { return false; }
      t.seats = K.sit(t.seats, 'local-' + n, MAX_SEATS);
      if (t.deal < 0) { t.deal = newDeal(); }
      return true;
    });
  }
  // the first time the app is opened nobody is sat down: the phone's first player is
  function seatFirst() {
    if (!S.local || S.table.status !== 'lobby' || S.table.seats.length) { return; }
    if (S.busy) { setTimeout(seatFirst, 300); } else { takeSeat(); }
  }
  function setCpus(n) { hostChange(function (t) { n = Math.max(0, Math.min(n, G.MAX_SQUADS - t.seats.length)); if (cpusFor(t) === n && t.cpus >= 0) { return false; } t.cpus = n; return true; }); }
  function setSize(n) { hostChange(function (t) { if (G.SIZES.indexOf(n) < 0 || t.size === n) { return false; } t.size = n; return true; }); }
  function setSecs(n) { hostChange(function (t) { if (G.TIMES.indexOf(n) < 0 || t.secs === n) { return false; } t.secs = n; return true; }); }
  function setTeams(on) { hostChange(function (t) { if (t.teams === on) { return false; } t.teams = on; return true; }); }
  function flipSide(i) { hostChange(function (t) { t.sides = t.sides.slice(); t.sides[i] = t.sides[i] ? 0 : 1; return true; }); }
  // one of the plain settings on the start menu: its name on the table, the new value, what it may be
  function setOpt(key, v, allowed) { hostChange(function (t) { if (allowed.indexOf(v) < 0 || t[key] === v) { return false; } t[key] = v; return true; }); }
  function setArm(i, mode) { hostChange(function (t) { if (i < 1 || i >= G.WEAPONS.length || [0, 1, 2].indexOf(mode) < 0 || t.arms[i] === mode) { return false; } t.arms = t.arms.slice(); t.arms[i] = mode; return true; }); }
  function resetArms() { hostChange(function (t) { if (t.arms.join() === G.ARM_DEF.join() && t.late === G.LATE_AFTER) { return false; } t.arms = G.ARM_DEF.slice(); t.late = G.LATE_AFTER; return true; }); }

  // deal a new cellar and open the match; runs inside the lock on the table
  async function openMatch(t) {
    if (t.seats.indexOf(S.me.id) < 0) { throw K.userError('Take a seat first.'); }
    var fault = lineupFault(t);
    if (fault) { throw K.userError(fault); }
    var sq = lineup(t), matchId = K.newId();
    if (S.dealWant >= 0 && K.lobbyHost(t.seats) === S.me.id) { t.deal = S.dealWant; }          // picked just now, and not on the table yet
    if (!S.local) { if (S.myLook) { t.looks[S.me.id] = S.myLook; } else { delete t.looks[S.me.id]; } }
    var cel = cellarNext(t);
    var w = G.newMatch({
      seed: cel.seed, luck: newDeal() || 1, squads: sq, size: t.size, secs: t.secs, skill: t.skill, flood: t.flood,
      map: cel.map, walls: cel.walls, arms: G.armTimes(t.arms, t.late), caps: t.caps, casks: t.casks
    });
    await stateRef().set({ matchId: matchId, at: K.nowIso(), by: S.me.id, snap: G.pack(w) });
    return playingDoc(t, sq, matchId);
  }
  function startMatch() {
    if (phase() !== 'lobby' || !seated() || blocked()) { return; }
    Snd.unlock();
    act(async function () {
      await S.work.guard();
      await K.withLock(tableRef(), S.me.id, function (snap) {
        var t = cleanTable(snap.exists ? snap.data() : null);
        if (t.status !== 'lobby') { throw K.userError('A match has already started.'); }
        return openMatch(t);
      });
    }, 'The match did not start. Check your connection and try again.');
  }
  function historyDoc(t, w) {
    var m = t.match, win = G.winners(w), humans = m.squads.filter(function (q) { return !q.cpu; });
    return {
      n: t.n, startedAt: m.startedAt, closedAt: K.nowIso(), turns: w.t, humans: humans.length, side: w.over.team,
      ids: humans.map(function (q) { return q.id; }),
      won: m.squads.filter(function (q, i) { return !q.cpu && win.indexOf(i) >= 0; }).map(function (q) { return q.id; }),
      squadIds: m.squads.map(function (q) { return q.id; }), winners: win,
      dmg: w.squads.map(function (q) { return q.dmg; }), kos: w.squads.map(function (q) { return q.kos; })
    };
  }
  /* Move a table that has a match on it: again starts a new match with the same seats and
     settings, otherwise it goes back to the lobby. A finished match goes in the history first. */
  function moveOn(again) {
    var m = S.table.match, w = S.w;
    if (!m || S.busy) { return; }
    act(async function () {
      if (again) { await S.work.guard(); }
      await K.withLock(tableRef(), S.me.id, async function (snap) {
        var t = cleanTable(snap.exists ? snap.data() : null);
        if (t.status !== 'playing' || t.match.matchId !== m.matchId) {
          if (again) { throw K.userError('The table has already moved on.'); }
          return null;
        }
        if (w && w.over && S.wMatch === m.matchId) { await S.db.doc('history/' + m.matchId).set(historyDoc(t, w)); }
        return again ? openMatch(t) : lobbyDoc(t);
      });
    }, again ? 'The match did not start. Check your connection and try again.' : SAVE_FAIL);
  }
  function endMatch() {
    K.confirm('End this match now for everyone? Nothing is scored.', 'End the match').then(function (ok) { if (ok) { moveOn(false); } });
  }
  function leaveMatch() {
    var i = mySquad(), m = S.table.match;
    if (i < 0 || !m) { return; }
    K.confirm(S.local ? nameOf(S.me.id) + ' gives up? That squad walks out and the others play on.' : 'Leave the match? Your squad walks out and the others play on.', S.local ? 'Give up' : 'Leave').then(function (ok) {
      if (!ok) { return; }
      if (myTurn()) { queue(C.SKIP, 0, 0); }
      act(function () {
        return K.withLock(tableRef(), S.me.id, function (snap) {
          var d = snap.exists ? snap.data() : null, t = cleanTable(d);
          if (t.status !== 'playing' || t.match.matchId !== m.matchId || t.match.gone.indexOf(i) >= 0) { return null; }
          var next = K.clone(d);
          next.gone = t.match.gone.concat([i]);
          return next;
        });
      }, SAVE_FAIL);
    });
  }
  function newCount() {
    K.confirm('Start the wins count again from now? Earlier matches stay in the list but stop counting.', 'Start again').then(function (ok) {
      if (ok) { act(function () { return S.db.doc(TALLY).set({ since: K.nowIso(), by: S.me.id }); }, SAVE_FAIL); }
    });
  }

  /* ---------- pausing ----------
     Anyone in the match can pause it. The table says so (pause: { on, by, at }) and every page
     stops moving the turn on: the page running the turn stops stepping, the others stop
     replaying. When the match carries on, each page moves its clocks on by as long as it stood
     still, so nobody loses turn time and nobody moves a silent table on while it is paused. The
     page that asked shows the pause at once, before the table has answered. */
  function pausedNow() {
    var m = S.table.match, live = !!(m && m.pause && m.pause.on);
    if (S.pauseWant) { if (S.pauseWant.on === live || Date.now() - S.pauseWant.at > 4000) { S.pauseWant = null; } else { live = S.pauseWant.on; } }
    return live && S.table.status === 'playing' && !!S.w && !S.w.over;
  }
  function pauser() { var m = S.table.match; return m && m.pause ? m.pause.by : S.pauseWant ? S.me.id : ''; }
  function canPause() { return mySquad() >= 0 && !!S.me.canWrite && S.table.status === 'playing' && !!S.w && !S.w.over; }
  function setPause(on) {
    var m = S.table.match;
    if (!m || !canPause() || S.busy) { return; }
    S.pauseWant = { on: on, at: Date.now() };
    renderAll();
    act(function () {
      return K.withLock(tableRef(), S.me.id, function (snap) {
        var d = snap.exists ? snap.data() : null, t = cleanTable(d);
        if (t.status !== 'playing' || t.match.matchId !== m.matchId || !!(t.match.pause && t.match.pause.on) === on) { return null; }
        var next = K.clone(d);
        next.pause = { on: on, by: S.me.id, at: K.nowIso() };
        return next;
      });
    }, SAVE_FAIL);
  }
  // the button top right: players pause the match for everyone; someone watching gets the menu, and the match carries on
  function togglePause() {
    if (canPause()) { S.menu = false; setPause(!pausedNow()); }
    else if (phase() === 'playing') { S.menu = !S.menu; renderAll(); }
  }

  // ---------- the turn in hand ----------
  function feedNow() {
    var f = S.feedRaw, m = S.table.match;
    return f && m && S.w && f.matchId === m.matchId && f.t === S.w.t ? f : null;
  }
  /* Take in what the shared data says. A new position starts the next turn on this page. */
  function sync() {
    var m = S.table.match, st = S.stateRaw;
    if (!m) { S.w = null; S.wKey = ''; S.wMatch = ''; return; }
    if (!st || st.matchId !== m.matchId || !G.validState(st.snap, m.squads.length)) {
      if (S.w && S.wMatch !== m.matchId) { S.w = null; S.wKey = ''; }
      return;
    }
    var key = m.matchId + ':' + st.snap.t;
    takeFeed();
    if (key === S.wKey) { return; }
    // showing a replay of the last turn: finish it first (endReplay looks again)
    if (S.replay && S.replay.key === S.wKey && Date.now() - S.replay.began < REPLAY_MAX_MS) { return; }
    // still watching the end of the last turn: let it play out before the next one opens
    if (S.w && S.wMatch === m.matchId && !S.w.over && S.mode === 'watch' && S.feedDone && S.w.tick < S.horizon && S.w.ph !== 'done') {
      S.deferAt = S.deferAt || Date.now();
      if (Date.now() - S.deferAt < 4000) { return; }
    }
    adopt(m, st, key);
    takeFeed();
  }
  function takeFeed() {
    var f = feedNow();
    if (f && S.mode === 'watch') { S.evLog = f.ev; S.horizon = f.upTo; S.feedDone = f.done; }
  }
  function adopt(m, st, key) {
    var prev = S.w && S.wMatch === m.matchId ? S.w : null, now = Date.now(), at = Date.parse(st.at);
    var w = G.unpack(st.snap, m.squads, prev);
    if (S.demo && prev && S.mode === 'watch' && prev.ph === 'done' && window.console) {
      // on this PC's preview: did the turn this page watched end where the turn player's did?
      var mine = G.pack(prev), same = mine.craters.join() === st.snap.craters.join() && mine.ch.every(function (v, i) { return i % 4 > 1 || v === st.snap.ch[i]; });
      console[same ? 'log' : 'warn']('Chucking Out Time: turn ' + prev.t + ' as watched ' + (same ? 'matches' : 'DIFFERS FROM') + ' the turn as played');
    }
    if (prev && S.start && S.start.key === S.wKey && prev.ph === 'done') { S.lastTurn = turnRecord(prev, S.evLog.slice(), null); }          // the turn just played, for saving
    else if (!prev) { S.lastTurn = null; }
    S.w = w; S.wKey = key; S.wMatch = m.matchId;
    S.firstSeen = now; S.lastFeedAt = now;
    S.turnStart = Math.min(Math.max((isNaN(at) ? now : at) + LEAD_MS, now + 400), now + LEAD_MS);
    S.evLog = []; S.evIdx = 0; S.horizon = 0; S.pending = []; S.acc = 0; S.started = false; S.finishing = false; S.quiet = false;
    S.start = { key: key, snap: st.snap, squads: m.squads }; S.replayed = false;
    if (S.replay) { S.replay = null; Draw.replay(null); }
    S.pub = { busy: false, at: 0, len: -1, upTo: -1, done: false };
    S.keys = {}; S.down = false; S.cursor = null; S.lastAim = -9; S.feedDone = false; S.deferAt = 0; S.panel = false;
    Draw.centre();
    S.mine =!!S.me.id && driverOf(w) === S.me.id;
    S.mode = S.mine ? 'drive' : 'watch';
    if (S.local && S.handMatch !== m.matchId) { S.handMatch = m.matchId; S.lastHand = ''; }          // a new match always starts by saying whose phone it is
    S.hand = S.local && !w.over && !w.squads[w.cur.sq].cpu && humansIn(w).length > 1 && w.squads[w.cur.sq].id !== S.lastHand ? w.squads[w.cur.sq].id : '';          // a shared phone changes hands: the turn waits (handReady)
    if (w.redo === 2 || !prev) { Draw.cellar(w); } else if (w.redo === 1) { Draw.holes(w, w.redoFrom); }
    S.drawn = w.craters.length;
    if (w.over) { if (!S.overAt[key]) { S.overAt[key] = now; Snd.play(iWon(w) ? 'win' : 'over'); } }
    else if (S.mine && w.squads[w.cur.sq].id === S.me.id) { Snd.play('bell'); }
  }

  /* ---------- replays ----------
     A turn with a knock-out worth seeing again (G.highlight: more than one at once, a shot that
     bounced its way there, one the draught turned round, a long one, or the one that settles the
     match) is shown again at half speed before the next turn. It is run again from the position
     the turn started at with the same inputs, so it plays out exactly as it did. Every page at
     the table shows it; a click or the fire key skips it. */
  var REPLAY_RATE = 0.5, REPLAY_MAX_MS = 30000;
  function replayStep(R, show) {
    var w = R.w, L = R.log, ev = null, i;
    while (R.idx < L.length && L[R.idx] <= w.tick) {
      if (L[R.idx] === w.tick) { (ev = ev || []).push(L[R.idx + 1], L[R.idx + 2], L[R.idx + 3]); }
      R.idx += 4;
    }
    G.step(w, ev);
    if (show) {
      for (i = 0; i < w.fx.length; i++) { Draw.fx(w.fx[i], w); }
      if (w.craters.length > R.drawn) { Draw.holes(w, R.drawn); R.drawn = w.craters.length; }
    }
    w.fx.length = 0;
  }
  function startReplay(w) {
    var h = G.highlight(w), st = S.start;
    if (!h || !st || st.key !== S.wKey) { return false; }
    var q = w.squads[w.cur.sq], rw = G.unpack(st.snap, st.squads, null), R = { w: rw, h: h, idx: 0, acc: 0, log: S.evLog.slice(), key: S.wKey, began: Date.now(), drawn: 0 };
    while (rw.tick < h.from && rw.ph !== 'done') { replayStep(R, false); }
    R.drawn = rw.craters.length;
    R.rec = turnRecord(w, R.log, h);          // kept with the replay, for saving while it plays
    S.replay = R;
    Draw.replay(rw, { why: h.why, who: castOf(q.cast).name + ', ' + ownerText(q) });
    return true;
  }
  function runReplay(dt) {
    var R = S.replay, w = R.w, n;
    R.acc += dt / TICK_MS * REPLAY_RATE;
    n = Math.min(Math.floor(R.acc), 30); R.acc -= n;
    while (n-- > 0 && w.tick < R.h.to && w.ph !== 'done') { replayStep(R, true); }
    lateBy(w, R.acc);
    if (R.skip || w.tick >= R.h.to || w.ph === 'done' || Date.now() - R.began > REPLAY_MAX_MS || S.wKey !== R.key) { endReplay(); }
  }
  function endReplay() {
    var R = S.replay;
    S.replay = null;
    if (S.wKey !== R.key) { Draw.replay(null, null, null); Draw.cellar(S.w); return; }      // the match moved on: the kept picture is out of date
    var d0 = Math.min(S.drawn || 0, S.w.craters.length);           // the kept picture may be a crater or two behind
    Draw.replay(null, null, S.w); if (S.w.craters.length > d0) { Draw.holes(S.w, d0); } S.drawn = S.w.craters.length;
    if (S.mode === 'drive') { finishTurn(); } else { sync(); renderAll(); }
  }
  function skipReplay() { if (S.replay) { S.replay.skip = true; } }

  /* ---------- saved replays ----------
     Anyone at the table can save a replay: the one showing at half speed, or the last turn
     (from the pause menu or the end of a match). It is saved as the position the turn started
     at, the turn's inputs and the stretch to show, so it plays back exactly as it happened. The
     saved replays are listed on the start menu for everyone; the person who saved one, or the
     host of the games, can remove it. The list keeps the newest MAX_REPLAYS. */
  var MAX_REPLAYS = 40, REPLAYS = 'replays';
  // a turn as played on world pw (its last tick), with the inputs it ran on: the highlight if it has one, else from just before the first shot
  function turnRecord(pw, log, h) {
    var st = S.start, q = pw.squads[pw.cur.sq], i, first = -1;
    h = h || G.highlight(pw);
    if (!h) {
      for (i = 0; i < log.length; i += 4) { if (log[i + 1] === C.PRESS || log[i + 1] === C.FIRE || log[i + 1] === C.POINT) { first = log[i]; break; } }
      var to = pw.tick, from = first >= 0 ? Math.max(0, first - 60) : Math.max(0, to - 600);
      h = { why: [], from: Math.max(from, to - 900), to: to };
    }
    return { id: S.wMatch + '-' + st.snap.t, matchId: S.wMatch, t: st.snap.t, snap: st.snap, squads: st.squads, log: log, h: h, who: castOf(q.cast).name + ', ' + ownerText(q), map: (G.mapDef(pw.map) || {}).name || '' };
  }
  function liveRecord() { return S.replay && S.replay.rec || null; }
  function canSave() { return !!S.me.id && !!S.me.canWrite && !!S.db; }
  function saveReplay(rec) {
    if (!rec || !canSave() || S.saved[rec.id] || S.saving) { return; }
    S.saving = true; renderAll();
    var doc = {
      v: 1, matchId: rec.matchId, t: rec.t, at: K.nowIso(), by: S.me.id, why: rec.h.why.slice(0, 4), who: rec.who, map: rec.map,
      squads: rec.squads.map(function (q) { return { id: q.id, cpu: !!q.cpu, team: q.team }; }), looks: Setup.pack(squadsNow()), snap: rec.snap, log: rec.log, from: rec.h.from, to: rec.h.to
    };
    S.db.collection(REPLAYS).doc(rec.id).set(doc).then(function () {
      S.saved[rec.id] = true; S.flash = 'Saved. It is in the replays on the start menu.';
      var old = S.replays.slice(MAX_REPLAYS - 1);          // the newest MAX_REPLAYS are kept
      old.forEach(function (r) { if (r.id !== rec.id) { S.db.collection(REPLAYS).doc(r.id).delete().catch(function () {}); } });
    }).catch(function () { S.flash = 'That replay could not be saved. Try again in a moment.'; }).then(function () { S.saving = false; renderAll(); });
  }
  function replayTitle(r) { return r.why.length ? r.why.join(' ') : 'Turn ' + r.t; }
  function cleanReplay(d, id) {
    if (!d || typeof d !== 'object') { return null; }
    var sq = Array.isArray(d.squads) ? d.squads.filter(function (q) { return q && typeof q.id === 'string'; }).map(function (q) {
      return { id: q.id, cpu: !!q.cpu, team: q.team === Math.floor(q.team) && q.team >= 0 && q.team < G.MAX_SQUADS ? q.team : 0 };
    }) : [];
    var log = Array.isArray(d.log) ? d.log : [];
    var ok = sq.length >= 2 && sq.length <= G.MAX_SQUADS && log.length % 4 === 0 && log.length <= 80000 && log.every(function (v) { return typeof v === 'number' && isFinite(v); }) &&
      typeof d.from === 'number' && typeof d.to === 'number' && d.from >= 0 && d.to > d.from && d.to - d.from <= 3600 && G.validState(d.snap, sq.length);
    return {
      id: id, ok: ok, at: typeof d.at === 'string' ? d.at : '', by: typeof d.by === 'string' ? d.by : '', t: d.t === Math.floor(d.t) ? d.t : 0,
      why: Array.isArray(d.why) ? d.why.filter(function (x) { return typeof x === 'string'; }).slice(0, 4).map(function (x) { return x.slice(0, 40); }) : [],
      who: typeof d.who === 'string' ? d.who.slice(0, 80) : '', map: typeof d.map === 'string' ? d.map.slice(0, 40) : '',
      squads: sq, dressed: Setup.open(d.looks, sq.length), snap: d.snap, log: log, from: Math.floor(d.from || 0), to: Math.floor(d.to || 0)
    };
  }
  function onReplays(snap) {
    var list = [];
    snap.docs.forEach(function (d) { var r = cleanReplay(d.data(), d.id); if (r) { list.push(r); } });
    list.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    S.replays = list;
    renderAll();
  }
  function removeReplay(r) {
    K.confirm('Remove the replay "' + replayTitle(r) + '" for everyone?', 'Remove').then(function (ok) {
      if (ok) { act(function () { return S.db.collection(REPLAYS).doc(r.id).delete(); }, SAVE_FAIL); }
    });
  }
  /* Watching a saved replay: the cellar fills the window and the turn plays from just before the
     moment at half speed, the same as at the table. A click or the fire key skips to the end; at the end
     it can be watched again. Esc or the cross stops it. Only from the start menu. */
  function openFilm(rec) {
    if (!rec || !rec.ok) { return; }
    var rw = G.unpack(rec.snap, rec.squads, null), R = { w: rw, h: { from: rec.from, to: rec.to }, idx: 0, acc: 0, log: rec.log.slice(), drawn: 0 };
    while (rw.tick < R.h.from && rw.ph !== 'done') { replayStep(R, false); }
    R.drawn = rw.craters.length;
    S.film = { rec: rec, R: R, done: false };
    Draw.replay(rw, { why: rec.why.length ? rec.why : ['Turn ' + rec.t], who: rec.who + (rec.map ? ' · ' + rec.map : ''), hint: 'Click or press ' + Keys.name('fire') + ' to skip to the end · Esc to stop' });
    renderAll();
  }
  function runFilm(dt) {
    var F = S.film, R = F.R, w = R.w, n;
    if (F.done) { return; }
    R.acc += dt / TICK_MS * REPLAY_RATE;
    n = Math.min(Math.floor(R.acc), 30); R.acc -= n;
    while (n-- > 0 && w.tick < R.h.to && w.ph !== 'done') { replayStep(R, true); }
    lateBy(w, R.acc);
    if (R.skip) { while (w.tick < R.h.to && w.ph !== 'done') { replayStep(R, false); } Draw.cellar(w); R.drawn = w.craters.length; }
    if (R.skip || w.tick >= R.h.to || w.ph === 'done') { F.done = true; renderAll(); }
  }
  function closeFilm() {
    if (!S.film) { return; }
    S.film = null;
    Draw.replay(null, null, null);
    if (S.w) { Draw.cellar(S.w); S.drawn = S.w.craters.length; }
    renderAll();
  }
  function filmAgain() { var rec = S.film && S.film.rec; S.film = null; Draw.replay(null, null, null); openFilm(rec); }
  function renderReplays(p) {
    var box = $('replaysBox');
    box.hidden = p !== 'lobby' || !S.db || !!S.film;
    if (box.hidden) { return; }
    var sig = JSON.stringify([S.replays.map(function (r) { return [r.id, r.ok, nameOf(r.by)]; }), S.busy, S.me.isOwner, S.me.id]);
    if (S.sig.replays === sig) { return; }
    S.sig.replays = sig;
    box.textContent = '';
    box.appendChild(el('h2', null, 'Replays'));
    if (!S.replays.length) {
      box.appendChild(el('p', 'hint', 'Nothing saved yet. Save a replay while it plays at half speed, or the last turn from the pause menu or the end of a match.'));
      return;
    }
    var list = el('ul', 'replays');
    S.replays.slice(0, MAX_REPLAYS).forEach(function (r) {
      var li = el('li'), what = el('div', 'what');
      what.appendChild(el('strong', null, replayTitle(r)));
      what.appendChild(el('span', null, [r.who, r.map, r.at ? K.dayText(r.at) : '', 'saved by ' + nameOf(r.by)].filter(Boolean).join(' · ') + (r.ok ? '' : ' · from an older version of the game, so it cannot play')));
      li.appendChild(what);
      li.appendChild(btn('btn primary', 'Watch', function () { openFilm(r); })).disabled = !r.ok;
      if (r.by === S.me.id || S.me.isOwner) { li.appendChild(btn('btn', 'Remove', function () { removeReplay(r); })).disabled = S.busy; }
      list.appendChild(li);
    });
    box.appendChild(list);
  }
  // the button over a replay as it plays at the table
  function renderSaveBtn(p) {
    var b = $('saveReplay'), rec = S.replay && p === 'playing' || S.replay && p === 'over' ? liveRecord() : null;
    b.hidden = !rec || !canSave() || pausedNow();
    if (b.hidden) { return; }
    var done = !!S.saved[rec.id], text = done ? 'Saved to the replays' : S.saving ? 'Saving…' : 'Save this replay';
    if (b.textContent !== text) { b.textContent = text; }
    b.disabled = done || S.saving;
  }

  function clock(secs) { var m = Math.floor(secs / 60), s = secs % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function queue(code, a, b) {
    if (!myTurn()) { return; }
    S.pending.push(code, a || 0, b || 0);
    // walking, aiming, jumping and firing bring the picture back to the snack in play, wherever the mouse had taken it
    if (((code === C.L || code === C.R || code === C.U || code === C.D) && a) || code === C.JUMP || code === C.FLIP || code === C.PRESS) { Draw.centre(); }
  }
  /* Smooth movement. The match moves in steps, sixty a second; a screen has its own beat, and a busy
     laptop drops some. Drawing every snack where the last step left it makes it jerk along, so the last
     few places of everything that moves are kept here, and the picture shows it where it was on the way
     between two steps, one step behind (S.late: how many steps back, up to 1). show() puts them there
     and back() must follow: the rules only ever see the real places. */
  var Motion = (function () {
    var at = new WeakMap(), step = 0, moved = [], N = 8;
    function each(w, f) { [w.chars, w.proj, w.crates, w.mines, w.casks, w.fires, w.turrets, w.graves].forEach(function (l) { if (l) { l.forEach(f); } }); }
    return {
      note: function (w) {
        step++; var i = step % N;
        each(w, function (o) { var t = at.get(o); if (!t) { t = { s: [], x: [], y: [] }; at.set(o, t); } t.s[i] = step; t.x[i] = o.x; t.y[i] = o.y; });
      },
      show: function (w, late) {
        this.back();
        if (!(late > 0)) { return; }
        var s = step - Math.min(2, late), a = Math.floor(s), f = s - a, i = a % N, j = (a + 1) % N;
        // the middle of four places, up to and including n: the rules walk a snack in whole dots, some steps one and some none
        function mid(t, n) { var k, x = 0, y = 0, p = n % N, q; for (k = 0; k < 4; k++) { q = (n - k + N) % N; if (t.s[q] === n - k && Math.abs(t.x[q] - t.x[p]) + Math.abs(t.y[q] - t.y[p]) < 90) { p = q; } x += t.x[p]; y += t.y[p]; } return [x / 4, y / 4]; }
        each(w, function (o) {
          var t = at.get(o); if (!t || t.s[i] !== a || t.s[j] !== a + 1 || t.s[step % N] !== step) { return; }
          var dx = t.x[j] - t.x[i], dy = t.y[j] - t.y[i];
          if (dx * dx + dy * dy > 3600) { return; }          // it did not travel there: a Bottle Opener, or a new place altogether
          moved.push(o, o.x, o.y);
          if (o.sq !== undefined) { var p = mid(t, a), q = mid(t, a + 1); o.x = p[0] + (q[0] - p[0]) * f; o.y = p[1] + (q[1] - p[1]) * f; }
          else { o.x = t.x[i] + dx * f; o.y = t.y[i] + dy * f; }
        });
      },
      back: function () { for (var i = 0; i < moved.length; i += 3) { moved[i].x = moved[i + 1]; moved[i].y = moved[i + 2]; } moved.length = 0; }
    };
  })();
  // how far the clock is past the last step taken, as steps to hang back by
  function lateBy(w, ahead) { S.late = w.ph === 'done' || w.over ? 0 : 1 - Math.max(0, Math.min(1, ahead)); }
  function stepOnce(w) {
    var L = S.evLog, ev = null;
    while (S.evIdx < L.length && L[S.evIdx] <= w.tick) {
      if (L[S.evIdx] === w.tick) { (ev = ev || []).push(L[S.evIdx + 1], L[S.evIdx + 2], L[S.evIdx + 3]); }
      S.evIdx += 4;
    }
    G.step(w, ev); Motion.note(w);
    Talk.step(w, ev);
    for (var i = 0; i < w.fx.length; i++) { Draw.fx(w.fx[i], w); }
    w.fx.length = 0;
    if (w.craters.length > S.drawn) { Draw.holes(w, S.drawn); S.drawn = w.craters.length; }
  }
  // pick up a turn of mine that another tab, or this page before a reload, had begun
  function resume(f) {
    var w = S.w;
    S.evLog = f.ev.slice(); S.evIdx = 0; S.quiet = true;
    while (w.tick < f.upTo && w.ph !== 'done') { stepOnce(w); }
    S.quiet = false;
    S.turnStart = Math.min(S.turnStart, Date.now() - w.tick * TICK_MS);
    S.mode = 'drive'; S.started = true;
  }
  function pushFeed() {
    var w = S.w, body = { matchId: S.wMatch, t: w.t, tab: TAB, ts: K.nowIso(), ev: S.evLog.slice(), upTo: w.tick, done: w.ph === 'done' };
    S.pub.busy = true; S.pub.at = Date.now();
    S.pub.going = feedRef().set(body).then(function () {
      S.pub.busy = false; S.pub.len = body.ev.length; S.pub.upTo = body.upTo; S.pub.done = body.done;
    }, function (e) { S.pub.busy = false; throw e; });
    return S.pub.going;
  }
  function lively(w) {
    if (w.proj.length || w.charging || w.hose || (w.drops && w.drops.length) || w.ph !== 'aim' || w.held.l || w.held.r) { return true; }
    for (var i = 0; i < w.chars.length; i++) { if (w.chars[i].alive && !w.chars[i].ground) { return true; } }
    return false;
  }
  // ticks: how long the turn ran, for the match clock (nw is a fresh copy and has lost count)
  function closeTurn(nw, ticks) {
    var m = S.table.match;
    G.endTurn(nw, m ? m.gone.concat(nw.squads.map(function (q, i) { return q.miss >= MISSES ? i : -1; }).filter(function (i) { return i >= 0; })) : [], ticks);
    // nobody left to run the computer's turns: call it a draw
    if (!nw.over && !humansIn(nw).length) { nw.over = { team: -1, t: nw.t }; }
    return { matchId: S.wMatch, at: K.nowIso(), by: S.me.id, snap: G.pack(nw) };
  }
  /* My page ran this turn to the end: write its last inputs, then the position the next turn
     starts from. */
  function finishTurn() {
    if (S.finishing) { return; }
    S.finishing = true;
    var key = S.wKey, w = S.w, m = S.table.match;
    Promise.resolve(S.pub.going).catch(function () {}).then(pushFeed).then(function () {
      return K.withLock(stateRef(), S.me.id, function (snap) {
        var cur = snap.exists ? snap.data() : null;
        if (S.wKey !== key || !cur || cur.matchId !== m.matchId || !cur.snap || cur.snap.t !== w.t) { return null; }   // the table moved on without this page
        var nw = G.unpack(G.pack(w), m.squads, w), mine = mySquad();
        if (mine >= 0) { nw.squads[mine].miss = 0; }
        return closeTurn(nw, w.tick);
      });
    }).catch(function (e) {
      if (window.console) { console.error(e); }
      setTimeout(function () { if (S.wKey === key) { S.finishing = false; } }, 1500);
    });
  }
  /* The turn player has gone quiet: move the table on. Their squad is marked as having missed
     a turn, and after MISSES in a row it leaves. */
  function takeOver() {
    if (S.finishing) { return; }
    S.finishing = true;
    var key = S.wKey, w = S.w, m = S.table.match, who = driverOf(w);
    K.withLock(stateRef(), S.me.id, function (snap) {
      var cur = snap.exists ? snap.data() : null;
      if (S.wKey !== key || !cur || cur.matchId !== m.matchId || !G.validState(cur.snap, m.squads.length) || cur.snap.t !== w.t) { return null; }
      var nw = G.unpack(cur.snap, m.squads, w);
      nw.squads.forEach(function (q) { if (q.id === who) { q.miss++; } });
      return closeTurn(nw, w.secs * G.TPS);            // a missed turn counts as a whole one
    }).catch(function (e) { if (window.console) { console.error(e); } }).then(function () {
      setTimeout(function () { if (S.wKey === key) { S.finishing = false; S.lastFeedAt = Date.now(); } }, 3000);
    });
  }
  // how long this page waits before it moves a silent table on: the players in seat order, then nobody
  function patience() {
    var w = S.w, who = driverOf(w), rank = -1, n = 0;
    w.squads.forEach(function (q) { if (!q.cpu && !q.out && q.id !== who) { if (q.id === S.me.id) { rank = n; } n++; } });
    return rank < 0 ? Infinity : STALE_MS + rank * STALE_STEP;
  }

  /* A computer squad's turn is worked out beside the page (brain.js), so the picture never stops for
     it; the turn's clock waits. think() is asked every loop and answers with the inputs once they
     are in. If the browser will not run it there, or it goes quiet, the page works it out itself. */
  var HERE = document.currentScript && document.currentScript.src || '', BRAIN_MS = 15000;
  var Brain = { w: '', n: 0, at: 0, ev: null, wk: null, no: false };
  function brain() {
    if (Brain.wk || Brain.no) { return Brain.wk; }
    try {
      var wk = new Worker(new URL('brain.js', HERE || location.href));
      wk.onmessage = function (e) { if (e.data.id !== Brain.n) { return; } if (e.data.ev) { Brain.ev = e.data.ev; } else { noBrain(); } };
      wk.onerror = noBrain; wk.onmessageerror = noBrain;
      Brain.wk = wk;
    } catch (e) { Brain.no = true; }
    return Brain.wk;
  }
  function noBrain() { Brain.no = true; if (Brain.wk) { try { Brain.wk.terminate(); } catch (e) { /* gone already */ } } Brain.wk = null; }
  // early: only get it going, while the picture says who is up
  function think(w, now, early) {
    var turn = S.wKey + ':' + w.t;
    if (Brain.w !== turn) {
      Brain.w = turn; Brain.ev = null; Brain.at = now; Brain.n++;
      var wk = brain();
      if (wk) {
        try { wk.postMessage({ id: Brain.n, snap: G.pack(w), squads: w.squads.map(function (q) { return { id: q.id, cpu: q.cpu, team: q.team }; }) }); }
        catch (e) { noBrain(); }
      }
    }
    if (early) { return null; }
    if (!Brain.ev && now - Brain.at > BRAIN_MS) { noBrain(); }
    if (!Brain.ev && !Brain.wk) { Brain.ev = G.cpuPlan(w, K.rnd); }
    var ev = Brain.ev;
    if (ev) { Brain.w = ''; Brain.ev = null; }
    return ev;
  }

  /* Moves the turn on by as many steps as the clock says. The picture calls it just before each drawing
     (at: the time that drawing is for), so what is drawn is never out of step with what has happened. A
     timer calls it too, about 60 times a second, for when nothing is being drawn. */
  function loop(at) {
    if (!at && Date.now() - S.framed < 250) { return; }
    var now = at || Date.now(), dt = Math.max(0, Math.min(1000, now - (S.lastLoop || now))), w = S.w, n, f;
    S.lastLoop = now;
    if (S.film) { runFilm(dt); }
    if (S.touch) { steer(now, dt); }
    if (pausedNow()) { if (!S.pausedAt) { S.pausedAt = now; } return; }
    if (S.pausedAt) {                // carrying on: the clocks move on by as long as the match stood still
      var still = now - S.pausedAt;
      S.pausedAt = 0; S.turnStart += still; S.lastFeedAt += still; S.firstSeen += still; dt = 0;
      if (S.replay) { S.replay.began += still; }
    }
    if (S.replay) { runReplay(dt); return; }
    if (!w || w.over || S.table.status !== 'playing') { return; }
    if (S.hand) { S.turnStart = now + 400; S.firstSeen = S.lastFeedAt = now; return; }          // waiting for the next player to say they have the phone
    if (now < S.turnStart) {
      if (S.mode === 'drive' && !S.started && S.got.feed && w.squads[w.cur.sq].cpu && w.tick === 0) { think(w, now, true); }
      return;
    }
    if (S.mode === 'drive' && !S.started) {
      if (!S.got.feed) { return; }
      f = feedNow();
      if (f && f.tab !== TAB) {
        if (f.done || now - Date.parse(f.ts) > LIVE_MS) { resume(f); }
        else { S.mode = 'watch'; S.evLog = f.ev; S.horizon = f.upTo; S.lastFeedAt = now; return; }   // another tab of mine has it
      } else {
        if (w.squads[w.cur.sq].cpu) {
          var plan = think(w, now);
          if (!plan) { return; }
          S.evLog = plan; S.turnStart = now;          // its turn starts when it has made its mind up
        }
        S.started = true; S.turnStart = Math.min(S.turnStart, now);
      }
    }
    if (S.mode === 'drive') {
      n = Math.min(Math.floor((now - S.turnStart) / TICK_MS) - w.tick, 240);
      S.quiet = n > 30;
      while (n-- > 0 && w.ph !== 'done') {
        if (S.pending.length) {
          for (var i = 0; i < S.pending.length; i += 3) { S.evLog.push(w.tick, S.pending[i], S.pending[i + 1], S.pending[i + 2]); }
          S.pending = [];
        }
        stepOnce(w);
      }
      S.quiet = false; lateBy(w, (now - S.turnStart) / TICK_MS - w.tick);
      if (w.ph === 'done') {
        if (!S.replayed && !S.finishing) {
          S.replayed = true;
          if (G.highlight(w)) {              // let the others reach the end too, then show it again
            Promise.resolve(S.pub.going).catch(function () {}).then(pushFeed).catch(function () {});
            if (startReplay(w)) { return; }
          }
        }
        finishTurn(); return;
      }
      if (!S.pub.busy && (S.evLog.length !== S.pub.len || w.tick !== S.pub.upTo) && now - S.pub.at >= (lively(w) || S.evLog.length !== S.pub.len ? PUB_MS : IDLE_MS)) {
        pushFeed().catch(function () {});
      }
      return;
    }
    // watching: replay as far as the feed has got, a little faster when behind
    var behind = S.horizon - w.tick;
    S.acc += dt / TICK_MS * (behind > 600 ? 10 : behind > 240 ? 5 : behind > 60 ? 2 : 1);
    n = Math.min(Math.floor(S.acc), 400); S.acc -= n;
    S.quiet = behind > 240;
    while (n-- > 0 && w.tick < S.horizon && w.ph !== 'done') { stepOnce(w); }
    S.quiet = false;
    if (w.tick >= S.horizon) { S.acc = 0; }
    lateBy(w, S.acc);
    if (w.ph === 'done' && !S.replayed) { S.replayed = true; if (startReplay(w)) { return; } }
    if (S.deferAt) { sync(); if (S.w !== w) { renderAll(); return; } }
    if (S.mine &&now - S.lastFeedAt > LIVE_MS + 1500) {            // my other tab has stopped: this one carries on
      f = feedNow();
      if (f) { S.evLog = []; S.evIdx = 0; S.w = w = G.unpack(S.stateRaw.snap, S.table.match.squads, w); Draw.cellar(w); S.drawn = w.craters.length; resume(f); }
      else { S.mode = 'drive'; }
      return;
    }
    if (!S.mine && S.me.canWrite && now - S.lastFeedAt > patience()) { takeOver(); }
  }

  // ---------- shared data arriving ----------
  function onTable(snap) {
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) { return; }
    var was = S.table.status;
    S.table = cleanTable(snap.exists ? snap.data() : null);
    if (S.table.deal === S.dealWant || S.table.status !== 'lobby') { S.dealWant = -1; }
    if (JSON.stringify(S.table.looks[S.me.id] || null) === JSON.stringify(S.myLook) || S.table.status !== 'lobby') { S.lookSent = false; }
    S.got.table = true;
    if (S.local) { if (S.table.status !== 'playing') { S.hand = ''; S.lastHand = ''; } setTimeout(seatFirst, 0); }
    if (was !== S.table.status) { S.flash = ''; }
    sync(); settled(); wantNames(); renderAll();
  }
  function onState(snap) {
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) { return; }
    var d = snap.exists ? snap.data() : null;
    S.stateRaw = d && typeof d.matchId === 'string' && d.snap && typeof d.snap === 'object' ? { matchId: d.matchId, at: String(d.at || ''), by: String(d.by || ''), snap: d.snap } : null;
    S.got.state = true;
    sync(); settled(); renderAll();
  }
  function onFeed(snap) {
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) { return; }
    var d = snap.exists ? snap.data() : null, ok = d && typeof d.matchId === 'string' && typeof d.t === 'number' && Array.isArray(d.ev) && d.ev.length % 4 === 0 && d.ev.length < 40000 &&
      d.ev.every(function (x) { return typeof x === 'number' && isFinite(x); }) && typeof d.upTo === 'number' && d.upTo >= 0;
    S.feedRaw = ok ? { matchId: d.matchId, t: d.t, tab: String(d.tab || ''), ts: String(d.ts || ''), ev: d.ev, upTo: Math.floor(d.upTo), done: d.done === true } : null;
    S.got.feed = true;
    if (feedNow() && S.feedRaw.tab !== TAB) { S.lastFeedAt = Date.now(); }
    sync();
  }
  function onHistory(snap) {
    var list = [];
    snap.docs.forEach(function (d) {
      var h = d.data() || {};
      if (!Array.isArray(h.ids) || !Array.isArray(h.won) || typeof h.closedAt !== 'string') { return; }
      list.push({
        id: d.id, n: h.n > 0 ? Math.floor(h.n) : 0, closedAt: h.closedAt, humans: h.humans > 0 ? Math.floor(h.humans) : 0, turns: h.turns > 0 ? Math.floor(h.turns) : 0,
        ids: h.ids.filter(function (x) { return typeof x === 'string'; }), won: h.won.filter(function (x) { return typeof x === 'string'; }),
        cpuWon: Array.isArray(h.winners) && Array.isArray(h.squadIds) && h.winners.some(function (i) { return isCpu(h.squadIds[i]); })
      });
    });
    list.sort(function (a, b) { return a.closedAt < b.closedAt ? 1 : -1; });
    S.history = list;
    wantNames(); renderAll();
  }
  function onTally(snap) {
    var d = snap.exists ? snap.data() : null;
    S.tallySince = d && typeof d.since === 'string' ? d.since : '';
    renderAll();
  }
  function wantNames() {
    var ids = S.table.seats.slice();
    if (S.table.match) { S.table.match.squads.forEach(function (q) { if (!q.cpu) { ids.push(q.id); } }); }
    S.history.slice(0, 40).forEach(function (h) { ids = ids.concat(h.ids); });
    if (S.names) { S.names.want(ids); }
  }
  var loadTimer = null;
  function settled() {
    if (S.got.table && S.got.state) { clearTimeout(loadTimer); if (S.conn !== 'none') { S.conn = S.demo ? 'demo' : 'live'; } }
  }
  function lost() { clearTimeout(loadTimer); S.conn = 'none'; renderAll(); }

  // ---------- noises ----------
  /* The sounds themselves are in sounds.js. Here: none while the page is catching up on a turn. */
  var Snd = (function () {
    var C = window.CoSound || { play: noop, spot: noop, hold: noop, unlock: noop, toggle: noop, muted: function () { return true; } };
    return {
      play: function (name, a) { if (!S.quiet) { C.play(name, a); } },
      spot: C.spot, hold: C.hold, unlock: C.unlock, muted: C.muted, toggle: C.toggle
    };
  })();

  /* ---------- the snacks talk ----------
     Snacks pipe up at the moments that matter: the start of a turn, a dawdle, the clock running
     down, a hit, a miss, a knock from their own side, a knock-out, a crate, the win. Each line
     shows in a bubble over the snack, said in a blip voice pitched for its squad. Which line,
     and whether anyone speaks at all, comes from the tick and the snack, so every page at the
     table shows the same thing. Voices can be turned off in the menu or the corner. */
  var LINES = {
    start: ["Right, my round.", "Hold my pint.", "Mind your backs!", "Shift up, coming through.", "Let's have it, then.", "Who's first for a slap?", "One more before closing.", "Pint down, gloves off."],
    idle: ["Any time tonight...", "Is the barman asleep?", "Still here, you know.", "Last orders were ages ago.", "I'm going flat here.", "Shall I just go home?"],
    hurry: ["Clock's ticking!", "Get a shift on!", "Drink up, it's late!", "Come on, come on..."],
    rush: ["Bell's going!", "Now! Now! Now!", "Quick, before time!", "Do something!"],
    charge: ["Here it comes...", "This one's for you.", "Say cheese.", "Steady... steady...", "Special delivery."],
    brolly: ["Wheee!", "Gently does it.", "Floating like a crisp.", "Nobody look down."],
    crate: ["Ooh, freebies.", "Mine now.", "Don't mind if I do.", "Put it on my tab.", "Christmas came early."],
    strike: ["Send it in!", "From above, lads!", "Rain on 'em!", "Look up, you lot!"],
    laugh: ["Heh heh heh.", "Off you go, then.", "Go get 'em.", "Hee hee hee."],
    incoming: ["Heads up!", "Under the table!", "Duck!", "What's that up there?"],
    hurt: ["Oi!", "That's my good side!", "You'll pay for that.", "Watch the coating!", "Right, that's it.", "Not the face!", "I bruise, you know.", "Ow! My crust!"],
    traitor: ["Whose side are you on?", "Oi, I'm on your team!", "Thanks a lot, mate.", "Turncoat!", "We're meant to be mates!", "Aim the other way!"],
    self: ["Meant to do that.", "Nobody saw that.", "Ah. Hm.", "My own worst enemy.", "That went well."],
    mock: ["Ha! Nice one.", "Did you mean that?", "Do it again!", "Classic.", "Smooth."],
    fall: ["Ooft.", "Mind the step...", "Who moved the floor?", "My glaze!"],
    missed: ["Not even close.", "Need glasses?", "Was that it?", "Have another go.", "Too much to drink?"],
    nearly: ["Bah.", "Close enough.", "Draught got it.", "Nearly..."],
    skip: ["I'll sit this one out.", "Not my round.", "Just resting my eyes.", "Pass."],
    chicken: ["Chicken!", "Scared, are we?", "Bottled it!", "Lost your nerve?"],
    snooze: ["Snooze.", "Wake me at closing.", "Thrilling stuff.", "Did I miss something?"],
    ko: ["Tell my jar I love it.", "Save me a seat...", "Not like this...", "Goodnight, all!", "Crumbs...", "Put me back in the jar..."],
    drown: ["Glub!", "I can't swim!", "Into the drip tray!", "Blub blub...", "Not the slops!"],
    fatal: ["Time, please!", "Off you pop.", "Taxi for that one.", "And stay out!", "That's last orders for you.", "Cheers, then."],
    great: ["Get in!", "Lovely stuff.", "What a shot!", "Have some of that!", "Pure class."],
    revenge: ["That's for last time!", "Payback!", "Told you I'd be back.", "We're square now."],
    win: ["The cellar's ours!", "Drinks are on them!", "Who's buying now?", "Champions of the cellar!"],
    flawless: ["Not a scratch!", "Didn't spill a drop!", "Clean sweep!"]
  };
  var Talk = (function () {
    var on = true, live = [], wait = [], last = {}, T = null, hits = [], wounder = {}, overSaid = '';
    var CATS = Object.keys(LINES), PITCH = { eggs: 250, olives: 360, scotch: 170, cheese: 300 };
    var PRI = { start: 1, idle: 1, hurry: 1, rush: 1, charge: 1, brolly: 1, ko: 3, drown: 3, fatal: 3, great: 3, revenge: 3, win: 4, flawless: 4 };
    var ATTACK = { launch: 1, 'throw': 1, close: 1, sky: 1, all: 1 }, LAUGH = { pie: 1, cap: 1, turret: 1, wasp: 1 }, SWING = { ray: 1, prod: 1, hose: 1, rumble: 1, bat: 1, punch: 1, ball: 1 };
    try { on = localStorage.getItem('co-voices') !== '0'; } catch (e) { on = true; }
    function hash(a, b, c) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }
    function say(w, i, cat, pct, delay) {
      if (!on || S.quiet || i == null || i < 0 || i >= w.chars.length) { return false; }
      var o = w.chars[i], dead = cat === 'ko' || cat === 'drown', ci = CATS.indexOf(cat);
      if (!o.alive && !dead) { return false; }
      if (hash(w.tick, i + 7, ci + 101) % 100 >= pct) { return false; }
      var L = LINES[cat], k = hash(w.tick + 3, i + 11, ci + 57) % L.length;
      if (L.length > 1 && last[cat] === k) { k = (k + 1) % L.length; }
      last[cat] = k;
      wait.push({ at: Date.now() + (delay || 0), i: i, sq: o.sq, text: L[k], pri: PRI[cat] || 2, x: o.x, y: o.y, dead: dead });
      return true;
    }
    function voice(b) {
      var w = S.w, q = w && w.squads[b.sq];
      if (!q) { return; }
      var p = (PITCH[castOf(q.cast).id] || 260) * (0.9 + (b.i % 4) * 0.07);
      Draw.hear(b.x, b.y);
      Snd.play('babble', { p: p, n: Math.max(2, Math.min(9, Math.round(b.text.length / 4.5))), q: /\?$/.test(b.text), v: b.pri >= 3 ? 0.62 : 0.5 });
      Snd.spot(0);
    }
    // lines whose moment has come go up; at most two at once, the more important first
    function show(now) {
      var k, j, b;
      for (k = 0; k < wait.length;) {
        b = wait[k];
        if (b.at > now) { k++; continue; }
        wait.splice(k, 1);
        if (now - b.at > 1500 && b.pri < 4) { continue; }    // the page was away: too late to say it (the win waits out a replay)
        var same = -1, low = -1;
        for (j = 0; j < live.length; j++) { if (live[j].i === b.i) { same = j; } if (low < 0 || live[j].pri < live[low].pri) { low = j; } }
        if (same >= 0) { if (live[same].pri > b.pri) { continue; } live.splice(same, 1); }
        else if (live.length >= 2) { if (live[low].pri >= b.pri) { continue; } live.splice(low, 1); }
        b.t0 = now; b.dur = Math.min(3400, 1300 + b.text.length * 55);
        live.push(b); voice(b);
      }
      for (k = live.length - 1; k >= 0; k--) { if (now - live[k].t0 > live[k].dur) { live.splice(k, 1); } }
      return live;
    }
    function foesOf(w, sq) { var out = []; w.chars.forEach(function (o, i) { if (o.alive && w.squads[o.sq].team !== w.squads[sq].team) { out.push(i); } }); return out; }
    function anyOf(w, list, salt) { return list.length ? list[hash(w.tick, salt, 5) % list.length] : -1; }
    function nearest(w, x, y, list) {
      var best = -1, bd = 1e9;
      (list || w.chars.map(function (o, i) { return i; })).forEach(function (i) { var o = w.chars[i], d = Math.abs(o.x - x) + Math.abs(o.y - y); if (o.alive && d < bd) { bd = d; best = i; } });
      return { i: best, d: bd };
    }
    // a run of hits has finished: the one hit hardest complains, the shooter crows, a teammate grumbles
    function resolve(w) {
      var by = {}, list = hits, atk = T.sq, shooter = T.ch, sh = w.chars[shooter], ok = sh && sh.alive;
      hits = [];
      list.forEach(function (h) {
        var v = by[h.i] || (by[h.i] = { i: h.i, took: 0, own: -1, ko: false });
        v.took += h.took; if (h.own >= 0) { v.own = h.own; } if (h.ko) { v.ko = true; }
      });
      var foeHit = [], mates = [], selfHit = null, falls = [], dmg = 0, ko = -1, pay = false;
      Object.keys(by).forEach(function (key) {
        var v = by[key], o = w.chars[v.i];
        if (!o) { return; }
        if (v.own < 0) { if (o.alive && v.took >= 4) { falls.push(v); } return; }
        if (w.squads[v.own].team === w.squads[o.sq].team) {
          if (v.i === shooter && v.own === atk) { selfHit = v; } else { mates.push(v); }
          return;
        }
        foeHit.push(v);
        if (v.own === atk) { dmg += v.took; if (v.ko) { ko = v.i; } if (wounder[shooter] === o.sq) { pay = true; } }
      });
      T.foeDmg += dmg; if (selfHit || mates.some(function (v) { return v.own === atk; })) { T.ownGoal = true; }
      var big = false;
      if (ok && ko >= 0) { big = say(w, shooter, 'fatal', 80, 1100); }
      if (ok && !big && pay) { big = say(w, shooter, 'revenge', 75, 700); if (big) { delete wounder[shooter]; } }
      if (ok && !big && dmg >= 45) { say(w, shooter, 'great', 75, 700); }
      var top = null, mate = null;
      foeHit.forEach(function (v) { if (!v.ko && w.chars[v.i].alive && (!top || v.took > top.took)) { top = v; } });
      mates.forEach(function (v) { if (!v.ko && w.chars[v.i].alive && (!mate || v.took > mate.took)) { mate = v; } });
      if (top) { say(w, top.i, 'hurt', 70, 250); }
      if (mate) { say(w, mate.i, 'traitor', 90, 450); }
      if (selfHit && ok) { say(w, shooter, 'self', 70, 300); say(w, anyOf(w, foesOf(w, atk), 3), 'mock', 60, 1000); }
      falls.forEach(function (v) { say(w, v.i, 'fall', 55, 200); });
      foeHit.forEach(function (v) { if (w.chars[v.i].alive) { wounder[v.i] = v.own; } });
    }
    // the turn just gone: a miss gets a jeer, a turn that ran out doing nothing gets a yawn
    function endOfTurn(w) {
      if (!T.tk) { return false; }
      if (hits.length) { resolve(w); }
      var foes = foesOf(w, T.sq);
      if (T.atk && T.foeDmg === 0 && !T.skip && !T.ownGoal) { return say(w, anyOf(w, foes, 9), 'missed', 50, 0) || say(w, T.ch, 'nearly', 40, 0); }
      if (!T.fired && !T.skip && T.low <= 60) { return say(w, anyOf(w, foes, 13), 'snooze', 55, 0); }
      return false;
    }
    function step(w, ev) {
      var i, f, c = w.chars[w.cur.ch], tk = w.cur.sq + '|' + w.cur.ch;
      if (!T || T.match !== S.wMatch) { T = { match: S.wMatch, turn: '', tk: '', timer: 0, ph: '' }; hits = []; wounder = {}; overSaid = ''; wait = []; live = []; }
      // a new turn: each turn is a fresh position on this page, and its clock starts full
      if (w.ph === 'aim' && !w.over && (S.wKey !== T.turn || tk !== T.tk || w.timer > T.timer + 30)) {
        var said = endOfTurn(w);
        T.turn = S.wKey; T.tk = tk; T.sq = w.cur.sq; T.ch = w.cur.ch; T.fired = false; T.atk = false; T.foeDmg = 0; T.ownGoal = false; T.skip = false; T.lastIn = w.tick; T.full = w.timer; T.low = w.timer;
        T.idle = false; T.h15 = false; T.h5 = false; T.charged = false; T.brolly = false;
        say(w, w.cur.ch, 'start', 40, said ? 1500 : 350);
      }
      T.timer = w.timer;
      if (w.ph === 'aim') { T.low = Math.min(T.low, w.timer); }
      if (ev) {
        T.lastIn = w.tick;
        for (i = 0; i < ev.length; i += 3) {
          if (ev[i] === C.SKIP && T.ph === 'aim' && !T.fired) {
            T.skip = true;
            if (!say(w, T.ch, 'skip', 50, 150)) { say(w, anyOf(w, foesOf(w, T.sq), 21), 'chicken', 60, 500); }
          } else if (ev[i] === C.PRESS && !T.charged) { T.charged = true; say(w, w.cur.ch, 'charge', 30, 0); }
        }
      }
      if (w.ph === 'aim' && !w.over && c && c.alive) {
        if (!T.idle && w.tick - T.lastIn > 9 * 60) { T.idle = true; say(w, w.cur.ch, 'idle', 80, 0); }
        if (!T.h15 && T.full > 20 * 60 && w.timer <= 15 * 60) { T.h15 = true; say(w, w.cur.ch, 'hurry', 45, 0); }
        if (!T.h5 && w.timer <= 5 * 60) { T.h5 = true; say(w, w.cur.ch, 'rush', 65, 0); }
      }
      for (i = 0; i < w.fx.length; i++) {
        f = w.fx[i];
        if (f.k === 'hit') { if (f.e !== -2) { hits.push({ i: f.d, took: f.c, own: f.e == null ? -1 : f.e, t: w.tick }); } }
        else if (f.k === 'ko') { hits.push({ i: f.c, took: 0, own: f.e == null ? -1 : f.e, ko: true, t: w.tick }); say(w, f.c, f.d === 0 ? 'drown' : 'ko', 85, 150); }
        else if (f.k === 'fire' && G.WEAPONS[f.c]) {
          var wp = G.WEAPONS[f.c];
          T.fired = true; if (ATTACK[wp.sec]) { T.atk = true; }
          if (wp.sec === 'sky' && f.b === 0) {
            say(w, w.cur.ch, 'strike', 65, 0);
            var n = nearest(w, f.a, w.top || 0, foesOf(w, w.cur.sq));
            if (n.i >= 0 && Math.abs(w.chars[n.i].x - f.a) < 220) { say(w, n.i, 'incoming', 75, 700); }
          } else if (LAUGH[wp.id]) { say(w, w.cur.ch, 'laugh', 50, 200); }
        }
        else if (SWING[f.k]) { T.fired = true; T.atk = true; }
        else if (f.k === 'pick') { var p = nearest(w, f.a, f.b); if (p.d < 60) { say(w, p.i, 'crate', 60, 100); } }
        else if (f.k === 'brolly' && !T.brolly) { T.brolly = true; say(w, w.cur.ch, 'brolly', 50, 0); }
      }
      if (hits.length && w.tick - hits[hits.length - 1].t > 24) { resolve(w); }
      won(w);
      T.ph = w.ph;
    }
    // the match is over (the last position may never be stepped, so the picture asks too)
    function won(w) {
      if (!w || !w.over || !T || overSaid === S.wMatch) { return; }
      overSaid = S.wMatch;
      if (hits.length) { resolve(w); }
      var team = w.over.team, list = [], lost = false;
      if (team < 0) { return; }
      w.chars.forEach(function (o, j) { if (w.squads[o.sq].team === team) { if (o.alive) { list.push(j); } else { lost = true; } } });
      say(w, anyOf(w, list, 17), lost ? 'win' : 'flawless', 100, 1600);
    }
    return {
      step: step,
      live: function (w) { won(w); return show(Date.now()); },
      saying: function (i) { var now = Date.now(); return live.some(function (b) { return b.i === i && now - b.t0 < b.dur * 0.7; }); },
      on: function () { return on; },
      toggle: function () { on = !on; live = []; wait = []; try { localStorage.setItem('co-voices', on ? '1' : '0'); } catch (e) { /* not kept */ } }
    };
  })();

  // ---------- the picture ----------
  var Draw = (function () {
    /* VW by VH: the screen in screen units. VH is always 540; VW follows the shape of the picture
       on the page, from 960 (16:9) up to 1296 (2.4:1), so a wide window shows more cellar across.
       inset: screen units at the top right that the pause and controls buttons take. */
    var VW = G.W, VH = G.H, R = G.R, pxu = 1, hs = 1, gut = 0, cov = 0, near = 1, hudLow = 64, cv, cx, land = document.createElement('canvas'), lx = land.getContext('2d'), back = document.createElement('canvas'), inset = 60;
    var Art = window.CoSnacks;          // the snacks themselves: snacks.js
    var K = window.CoScene, E = window.CoEffects;          // the cellars and what stands in them: scene.js; bangs, fire, beer and the charge: effects.js
    var bits = [], shake = 0, last = 0, hurtAt = {}, brick = {}, thumbs = {};
    /* The picture's own clock: the real time, except in a replay, where it runs at the replay's
       speed so that everything drawn slows down with the snacks. */
    var rate = 1, vt = 0, replayWhy = null, keep = null;
    function clk() { return rate === 1 ? Date.now() : vt; }
    /* What is on screen: the cellar point at the top left corner, and how big the cellar is
       drawn (1 is full size). The small cellar fills the screen; the bigger ones scroll to
       follow whatever is happening, or shrink to show the whole cellar. */
    var view = { x: 0, y: 0, z: 1, whole: false, snap: true, hold: null, free: null, armed: true, edgeAt: 0 };
    window.coDraw = function () { return S.demo ? { land: land, view: view, w: S.film ? S.film.R.w : S.replay ? S.replay.w : S.w } : null; };      // for poking at on this PC's preview only
    var EDGE_WAIT = 450;         // ms the pointer rests at an edge before the picture slides that way
    /* pad: screen units at the bottom of the picture that the weapon rack covers. The picture is
       drawn a little smaller (zoom) so that the part above the rack still shows as much of the
       cellar as the whole picture did without a rack: 960 by 540 of it. What the rack covers is
       extra, below that. */
    var pad = 0;
    /* FAR: how far back the picture sits while it follows the play, against showing the cellar at
       full size. 0.75 shows a third more each way, so a big cellar needs the whole view less often.
       A cellar that fits is still shown whole and as big as fits (fill()). */
    var FAR = 0.75;
    function fill() { return (VH - pad) / VH; }
    /* How much of the picture's height is clear to play in. Held upright, the touch buttons lie right across
       the bottom of it (cov): the cellar carries on behind them, but nothing to be watched is put there. */
    function clear() { return VH - pad - (replayWhy ? 0 : cov); }
    /* On a small touch screen the picture starts closer in, so a snack is never too small to make
       out (near), and pinching takes it from there (view.pinch). */
    function zoom() { return fill() * FAR * near * (view.pinch || 1); }
    // is the cellar bigger than what shows of it from close up
    function bigger(w) { var z = zoom(); return w.W > VW / z + 1 || w.H > clear() / z + 1; }
    var THEME = K.THEME, FLOODS = K.FLOODS;
    function themeOf(w) { var t = (G.mapDef(w.map) || G.MAPS[0]).theme; return THEME[t] ? t : 'cellar'; }
    var rr = K.rr;
    function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 6.2832); }
    function oval(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.2832); }

    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function beat(now) { return calm ? 0 : Math.floor(now / K.BEAT); }
    /* The far wall, still, and the scenery in front of it, which slides past slower than the floor and
       gives the picture some depth. Both are painted once for a cellar, as fine as this screen can show
       and no finer (FINE), since they are the biggest things the graphics chip has to hold; the smoke in
       the scenery goes on top each frame. */
    var backTheme = '', FINE = 1.5;
    function fineness() { return cv ? Math.max(1, Math.min(2, Math.ceil(cv.width / VW * 4 - 0.02) / 4)) : FINE; }
    function paintBack(theme) {
      theme = theme || 'cellar';
      if (backTheme === theme) { return; }
      backTheme = theme;
      back.width = Math.ceil(VW * FINE); back.height = Math.ceil(VH * FINE);
      var c = back.getContext('2d'); c.scale(FINE, FINE); K.back(c, theme, VW, VH);
    }
    var SCENERY = { hills: 'long', islands: 'isles', tiers: 'racks', caverns: 'deep', towers: 'isles' };          // a cellar built to order gets the scenery of the named one most like it
    var PAR = 0.35, mid = { key: '', c: null, W: 0, H: 0, live: [], theme: '' };
    function paintMid(w) {
      var key = w.map + '|' + w.seed;
      if (mid.key === key) { return; }
      var c = document.createElement('canvas'), x = c.getContext('2d'), Wd = VW + Math.ceil(Math.max(0, w.W - VW) * PAR) + 40, Hd = VH + 80, id = (G.mapDef(w.map) || G.MAPS[0]).id, theme = themeOf(w);
      id = SCENERY[id] || id;
      c.width = Math.ceil(Wd * FINE); c.height = Math.ceil(Hd * FINE); x.scale(FINE, FINE); guard(c);
      mid = { key: key, c: c, W: Wd, H: Hd, theme: theme, live: K.mid(x, theme, id, Wd, Hd, K.dice(w.seed ^ 0x7A3B9C11)) };
    }
    function drawMid(w, now) {
      if (!mid.c) { return; }
      var ox = Math.max(-(mid.W - VW), Math.min(0, -Math.max(0, view.x) * PAR)), oy = Math.max(-(mid.H - VH), Math.min(0, -(view.y + 120) * PAR * 0.5));
      if (mid.theme === 'garden') { K.clouds(cx, VW, calm ? 0 : now); }
      cx.drawImage(mid.c, ox, oy, mid.W, mid.H);
      K.alive(cx, mid.theme, mid.live, beat(now), ox, oy, VW);
    }
    // a shelf someone has put up
    function plankArt(c, x, y, tilt) { c.save(); c.translate(x, y); c.rotate(G.PLANK.TILTS[tilt] * Math.PI / 180); K.plank(c, G.PLANK.L, G.PLANK.T); c.restore(); }
    /* The cellar the next match is in, the whole of it, as it will be when it starts. The ground is
       painted for real and kept (ground), so the match opens on it without painting it again. */
    function preview(pic, cel) {
      var M = G.mapDef(cel.map) || G.MAPS[0], key = [cel.seed, cel.map, cel.walls, M.W, M.H].join('|'), pw = { seed: cel.seed, map: cel.map, walls: cel.walls, W: M.W, H: M.H, haz: M.H - 40, craters: [], squads: [], wind: 0 }, c = pic.getContext('2d'), W = pic.width, H = pic.height, theme = themeOf(pw), FL = FLOODS[THEME[theme].flood], s, top, k, x;
      if (ground.key !== key) { pw.mask = G.makeMask(cel.seed, cel.map, cel.walls); ground = { key: key, c: guard(paintGround(pw, pw.mask)) }; }
      s = Math.min(W / M.W, H / (M.H - 14)); top = H - (M.H - 14) * s;
      c.setTransform(1, 0, 0, 1, 0, 0); k = Math.max(W / 960, H / 540);
      c.save(); c.scale(k, k); K.back(c, theme, W / k, H / k); if (theme === 'garden') { K.clouds(c, W / k, 0); } c.restore();
      var id = (G.mapDef(cel.map) || G.MAPS[0]).id, far = document.createElement('canvas'), fx2 = far.getContext('2d'); far.width = W; far.height = H; fx2.scale(k, k); K.mid(fx2, theme, SCENERY[id] || id, W / k, H / k, K.dice(cel.seed ^ 0x7A3B9C11)); c.drawImage(far, 0, 0);
      c.setTransform(s, 0, 0, s, (W - M.W * s) / 2, top);
      c.drawImage(ground.c, 0, 0);
      if (cel.walls) { walls(c, pw); }
      c.setTransform(1, 0, 0, 1, 0, 0);
      var y = top + pw.haz * s; c.fillStyle = K.INK; c.beginPath(); c.moveTo(0, H); for (x = 0; x <= W; x += 8) { c.lineTo(x, y - 2.4 + Math.sin(x / 26) * 1.6); } c.lineTo(W, H); c.fill();
      c.fillStyle = FL.line; c.beginPath(); c.moveTo(0, H); for (x = 0; x <= W; x += 8) { c.lineTo(x, y + Math.sin(x / 26) * 1.6); } c.lineTo(W, H); c.fill();
      c.fillStyle = FL.top; c.beginPath(); c.moveTo(0, H); for (x = 0; x <= W; x += 8) { c.lineTo(x, y + 4 + Math.sin(x / 26) * 1.6); } c.lineTo(W, H); c.fill();
    }
    // a drawing as big as the cellar, as its pixels
    function layer(w, paint) { var c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = w.W; c.height = w.H; paint(x); return x.getImageData(0, 0, w.W, w.H).data; }
    /* The cellar itself. The ground as it was before anyone touched it is painted once from the
       solid/empty map and kept (ground), then every hole and shelf since is put on it in order
       (holes), so a cellar looks the same to someone who has just come in as to those who were there. */
    var ground = { key: '', c: null };
    /* A browser short of graphics memory, or whose graphics chip has had to start again, throws away what
       has been painted: the wall, the scenery and the ground would be gone for the rest of the match.
       guard() listens for that on each of the big pictures, and once things have settled it is all
       painted again (mend). */
    var lostAt = 0;
    function guard(c) { ['contextlost', 'contextrestored'].forEach(function (k) { c.addEventListener(k, function () { lostAt = Date.now(); }); }); return c; }
    guard(land); guard(back);
    function repaint() { var t = backTheme, w = showing(); backTheme = ''; mid.key = ''; paintBack(t || 'cellar'); if (w) { paintMid(w); } }
    function mend() {
      lostAt = 0; K.forget(); CoMenu.forget(); tide.key = ''; INKED = {}; ghosts = {}; brick = {}; keep = null; ground.key = '';
      var x = view.x, y = view.y, z = view.z, w = showing(); repaint();
      if (w) { cellar(w); view.x = x; view.y = y; view.z = z; view.snap = false; }
    }
    function showing() { return S.film ? S.film.R.w : S.replay ? S.replay.w : S.w; }
    if (document.fonts && document.fonts.addEventListener) { document.fonts.addEventListener('loadingdone', function () { K.forget(); CoMenu.forget(); }); }          // lettering kept from before the typeface arrived
    function cellar(w) {
      var key = [w.seed, w.map, w.walls, w.W, w.H].join('|');
      if (ground.key !== key) { ground = { key: key, c: guard(paintGround(w, w.craters.length ? G.makeMask(w.seed, w.map, w.walls) : w.mask)) }; }
      land.width = w.W; land.height = w.H;
      lx.drawImage(ground.c, 0, 0);
      holes(w, 0);
      paintBack(themeOf(w)); paintMid(w);
      view.snap = true;
    }
    /* Painting the ground, a pixel at a time, from what is solid (m) and what it is made of (m.prop):
       an ink line round everything; a bright layer on top that hangs down in scallops, with its shadow
       under it; then soil in three flat tones with stones and odds and ends in it, darker along the
       underside of a ledge. Barrels, kegs, crates and coppers come from drawings of them (art). */
    function paintGround(w, m) {
      var W = w.W, H = w.H, out = document.createElement('canvas'), gx = out.getContext('2d'), P = m.prop, theme = themeOf(w), T = THEME[theme], tws = m.towers || [], x, y, i, j, v, a, k, r, g, b, depth, tl, run;
      out.width = W; out.height = H;
      var img = gx.createImageData(W, H), d = img.data, S1 = K.soil(theme), SK = K.skin(), q = K.dice(w.seed ^ 0x51ED270B), dn = new Uint8Array(W * H);
      var art = layer(w, function (c) { (m.props || []).forEach(function (p) { K.prop(c, p); }); (m.kits || []).forEach(function (o) { K.copper(c, o); }); }), junk = layer(w, function (c) { K.buried(c, theme, W, H, q); });
      for (x = 0; x < W; x++) { dn[(H - 1) * W + x] = m[(H - 1) * W + x] ? 255 : 0; }
      for (i = (H - 1) * W - 1; i >= 0; i--) { dn[i] = m[i] ? Math.min(255, dn[i + W] + 1) : 0; }           // how far down to the next gap
      var air = new Uint16Array(W * H);          // how far to the open air in any direction, in fifths of a pixel: two sweeps, there and back
      for (y = 0; y < H; y++) {
        for (x = 0; x < W; x++) {
          i = y * W + x; if (!m[i]) { continue; }
          a = x ? air[i - 1] + 5 : 2000; if (y) { a = Math.min(a, air[i - W] + 5); if (x) { a = Math.min(a, air[i - W - 1] + 7); } if (x < W - 1) { a = Math.min(a, air[i - W + 1] + 7); } }
          air[i] = Math.min(a, 2000);
        }
      }
      for (y = H - 1; y >= 0; y--) {
        for (x = W - 1; x >= 0; x--) {
          i = y * W + x; a = air[i]; if (!a) { continue; }
          if (x < W - 1) { a = Math.min(a, air[i + 1] + 5); }
          if (y < H - 1) { a = Math.min(a, air[i + W] + 5); if (x) { a = Math.min(a, air[i + W - 1] + 7); } if (x < W - 1) { a = Math.min(a, air[i + W + 1] + 7); } }
          air[i] = a;
        }
      }
      function dot(at, R, G2, B, A) { d[at] = R; d[at + 1] = G2; d[at + 2] = B; d[at + 3] = A; }
      function open(at, px, py, n) { return px >= n && !m[at - n] || px < W - n && !m[at + n] || py >= n && !m[at - n * W] || py < H - n && !m[at + n * W]; }
      for (x = 0; x < W; x++) {
        depth = 0; run = 0;
        tl = T.topN + Math.round((theme === 'garden' ? 4.4 : 2.8) * Math.abs(Math.sin(x * 0.13 + Math.sin(x * 0.031) * 2)) + 1.5 * Math.sin(x * 0.043));
        var wave = Math.sin(x / 31) * 7 + Math.sin(x / 12) * 3, wob = Math.sin(x / 9) * 2;
        for (y = 0; y < H; y++) {
          i = y * W + x; j = i * 4;
          if (m[i] !== 1) {
            depth = m[i] === 2 ? 40 : 0; run = 0;
            if (m[i]) { continue; }
            a = (x > 0 && m[i - 1] === 1) + (x < W - 1 && m[i + 1] === 1) + (y > 0 && m[i - W] === 1) + (y < H - 1 && m[i + W] === 1);
            if (inTower(tws, x, y)) { k = ((y & 255) * K.N + (x & 255)) * 4; r = a ? 0.2 : 0.42; dot(j, SK[8][k] * r, SK[8][k + 1] * r, SK[8][k + 2] * r + 6, 250); continue; }   // inside a tower: its back wall
            if (a) { dot(j, 38, 20, 15, Math.min(255, a * 95)); }
            continue;
          }
          v = P ? P[i] : 0;
          if (v) {
            run = y > 0 && P[i - W] === v ? run + 1 : 1; k = ((y & 255) * K.N + (x & 255)) * 4;
            depth = v === 1 || v === 5 ? 40 : 0;
            if (v === 4 || v === 6 || v === 7 ? P[i - 1] !== v || P[i + 1] !== v || P[i - W] !== v || P[i + W] !== v : rimOf(P, i, W, v)) { dot(j, 38, 20, 15, 255); continue; }
            if ((v === 1 || v === 5 || v === 6) && art[j + 3] > 20) { a = art[j + 3] / 255; dot(j, art[j] * a + 120 * (1 - a), art[j + 1] * a + 74 * (1 - a), art[j + 2] * a + 44 * (1 - a), 255); continue; }
            r = 1;
            if (v === 2 || v === 3 || v === 8 || v === 9) {
              if (v === 3) { r = run < 11 + wob * 1.6 ? 1.2 : P[i + W * 9] !== 3 ? 0.72 : 1; }
              else if (v === 2) { r = P[i + 5] !== 2 ? 0.72 : P[i - 5] !== 2 ? 1.16 : 1; }
              else if (v === 8) { r = x > 6 && !m[i - 6] ? 1.1 : x < W - 6 && !m[i + 6] ? 0.74 : 1; }
              dot(j, Math.min(255, SK[v][k] * r), Math.min(255, SK[v][k + 1] * r), Math.min(255, SK[v][k + 2] * r), 255);
            }
            else if (v === 4) { if (run < 4) { dot(j, 232, 178, 112, 255); } else { dot(j, 190, 130, 74, 255); } }          // a bench
            else if (v === 6) {                // a pipe overhead, with a collar every so often
              a = x % 46; if (a === 0 || a === 8) { dot(j, 38, 20, 15, 255); } else if (run < 4) { dot(j, 248, 186, 128, 255); } else if (run < 8) { if (a < 8) { dot(j, 226, 146, 86, 255); } else { dot(j, 209, 122, 68, 255); } } else { dot(j, 158, 82, 46, 255); }
            }
            else if (v === 7) { if (x % 10 === 0) { dot(j, 38, 20, 15, 255); } else if (run < 4) { dot(j, 236, 186, 120, 255); } else { dot(j, 186, 128, 74, 255); } }          // the planks of a bridge
            else { dot(j, 190, 130, 80, 255); }
            continue;
          }
          depth++; run = 0;
          if (open(i, x, y, 1) || open(i, x, y, 2)) { dot(j, 38, 20, 15, 255); continue; }
          if (depth <= tl) { a = depth <= 5 ? T.hi : T.top; r = a[0]; g = a[1]; b = a[2]; }
          else if (depth <= tl + 2) { r = T.lip[0]; g = T.lip[1]; b = T.lip[2]; }
          else {
            a = air[i] / 5 + wave + Math.sin(y / 23 + x / 57) * 5; a = a < 44 ? T.soil : a < 108 ? T.mid : T.deep; r = a[0]; g = a[1]; b = a[2];
            k = ((y & 255) * K.N + (x & 255)) * 4; a = S1[k + 3] / 255; r += (S1[k] - r) * a; g += (S1[k + 1] - g) * a; b += (S1[k + 2] - b) * a;
            if (depth > tl + 5 && dn[i] > 4 && junk[j + 3]) { a = junk[j + 3] / 255; r += (junk[j] - r) * a; g += (junk[j + 1] - g) * a; b += (junk[j + 2] - b) * a; }
            if (depth < tl + 6) { r *= 0.8; g *= 0.8; b *= 0.8; }                    // in the shade of what hangs over it
          }
          if (dn[i] < 9 + wob) { r *= 0.72; g *= 0.72; b *= 0.72; }                  // the underside of a ledge
          if (P && (P[i - 3] === 1 || P[i - 5] === 1 || P[i - 3] === 5 || P[i - 5] === 5 || P[i - 4 * W] === 1 || P[i - 4 * W] === 5)) { r *= 0.7; g *= 0.7; b *= 0.7; }     // in the shadow of something stood there
          dot(j, r, g, b, 255);
        }
      }
      gx.putImageData(img, 0, 0);
      for (x = 8; x < W - 8; x += theme === 'garden' ? 7 + Math.floor(q() * 7) : 16 + Math.floor(q() * 26)) {          // grass, shavings and barley along every open top
        for (y = 12; y < H - 40; y++) {
          i = y * W + x;
          if (m[i] === 1 && !m[i - W] && !m[i - 9 * W] && !(P && P[i]) && m[i - 5 + 5 * W] && m[i + 5 + 5 * W] && !inTower(tws, x, y - 2)) { K.tuft(gx, theme, x, y, q); }
        }
      }
      (m.bridges || []).forEach(function (bg) {            // rope rails along each bridge
        K.rails(gx, bg.xa, bg.xb, function (px) { var t2 = (px - bg.xa) / (bg.xb - bg.xa); return bg.ya + (bg.yb - bg.ya) * t2 + bg.sag * 4 * t2 * (1 - t2); });
      });
      return out;
    }
    // on the rim of the thing marked v: a neighbour within two pixels is not part of it
    function rimOf(P, i, W, v) { return P[i - 1] !== v || P[i + 1] !== v || P[i - W] !== v || P[i + W] !== v || P[i - 2] !== v || P[i + 2] !== v || P[i - 2 * W] !== v || P[i + 2 * W] !== v; }
    function inTower(tws, x, y) {
      for (var k = 0; k < tws.length; k++) { var t = tws[k]; if (x > t.x - t.hw && x < t.x + t.hw && y > t.gy - t.th && y < t.gy) { return true; } }
      return false;
    }
    /* A pennant on top of each tower in its side's colour, blowing with the draught, for as long
       as the roof under it stands. */
    function flags(c, w, now) {
      var tws = w.mask.towers || [], tl = [];
      if (!tws.length) { return; }
      w.squads.forEach(function (q) { if (tl.indexOf(q.team) < 0) { tl.push(q.team); } });
      tl.sort(function (a, b) { return a - b; });
      tws.forEach(function (t) {
        var tip = t.gy - t.th - t.rh, team = tl[Math.min(t.side, tl.length - 1)], qi = -1;
        if (!G.solid(w, t.x, tip + 4)) { return; }
        w.squads.forEach(function (q, i) { if (qi < 0 && q.team === team) { qi = i; } });
        var dir = w.wind < 0 ? -1 : 1, flap = Math.sin(beat(now) * 0.9 + t.x) * 2.5, L = 16 + Math.min(10, Math.abs(w.wind) / 10);
        K.line(c, t.x, tip + 2, t.x, tip - 26, 4, K.INK); K.line(c, t.x, tip + 2, t.x, tip - 26, 1.8, '#d7dde0');
        c.fillStyle = colOf(qi < 0 ? t.side : qi); c.strokeStyle = K.INK; c.lineWidth = 1.7; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(t.x, tip - 26); c.quadraticCurveTo(t.x + dir * L * 0.5, tip - 24 + flap, t.x + dir * L, tip - 21 + flap * 0.6); c.quadraticCurveTo(t.x + dir * L * 0.5, tip - 17 - flap * 0.4, t.x, tip - 15); c.closePath(); c.fill(); c.stroke();
      });
    }
    /* Spilt beer, from the engine's grid of it: each cell as full as it is, a pale line of head
       along the top of every puddle; then the drops still in the air. Only the part on screen. */
    /* Spilt beer, drawn the way the flood is: the same colours for the cellar's theme, darker the
       deeper it gets, a creamy head line along the top with bubbles of head on it, fizz rising in
       the deeper pools and a gentle wave on the wider ones. Beer falling from a ledge is a stream. */
    function beer(c, w, now) {
      var q = w.lq, L = G.LQ, F = G.LQ_FULL, i, k, FL = FLOODS[THEME[themeOf(w)].flood], t = now / 700;
      if (q && w.lqBox && w.lqBox[2] >= 0) {
        var GW = w.lqGW, GH = w.lqGH, b = w.lqBox, col, row, a, runs = [], falls = [], tops = {};
        var c0 = Math.max(b[0], Math.floor(view.x / L) - 1), c1 = Math.min(b[2], Math.ceil((view.x + VW / view.z) / L) + 1);
        var r0 = Math.max(b[1], Math.floor(view.y / L) - 1), r1 = Math.min(b[3], Math.ceil((view.y + VH / view.z) / L) + 1);
        for (col = c0; col <= c1; col++) {
          for (row = r0; row <= r1; row++) {
            i = row * GW + col; a = q[i];
            if (!a) { continue; }
            var above = row > 0 ? q[i - GW] : 0, below = row + 1 < GH ? q[i + GW] : 1;
            if (!below && !above && !G.solid(w, col * L + 2, row * L + L + 2)) { falls.push(col * L, row * L); continue; }
            var y0 = above ? row * L : row * L + L - a * L / F, r2 = row;
            while (r2 + 1 < GH && r2 + 1 <= r1 + 1 && q[(r2 + 1) * GW + col]) { r2++; }
            runs.push(col * L, y0, (r2 + 1) * L, above ? 0 : 1);
            if (!above && (r2 + 1) * L - y0 >= 3) { tops[col + ',' + row] = y0; }      // a thin film on a slope gets no head
            row = r2;
          }
        }
        function wave(x, y, deep) { return deep < 6 ? y : y + Math.sin(x / 38 + t) * 0.9 + Math.sin(x / 17 - t * 1.4) * 0.5; }
        function surfY(k2) { var x = runs[k2], y = runs[k2 + 1]; return runs[k2 + 3] ? wave(x + L / 2, y, runs[k2 + 2] - y) : y; }
        /* An ink line round all of it, and a trickle joining each column to the next, so that beer
           running down a slope is one stream and not a stair of separate bits. */
        var cols = {}, segs = [];
        for (k = 0; k < runs.length; k += 4) { segs.push([runs[k] / L, runs[k + 1], runs[k + 2]]); }
        for (k = 0; k < falls.length; k += 2) { segs.push([falls[k] / L, falls[k + 1], falls[k + 1] + L * 2.2]); }
        segs.forEach(function (g) { (cols[g[0]] = cols[g[0]] || []).push(g); });
        c.beginPath();
        segs.forEach(function (g) {
          var gx = g[0] * L + L / 2, top = Math.min(g[1] + 1.6, g[2]), low = Math.max(top, g[2] - 1.6); c.moveTo(gx, top); c.lineTo(gx, low + 0.01);
          (cols[g[0] + 1] || []).forEach(function (h) { if (h[1] <= g[2] + L * 2.5 && h[2] >= g[1] - L * 2.5) { var a1 = Math.max(top, Math.min(low, h[1] + 1.6)), a2 = Math.max(Math.min(h[1] + 1.6, h[2]), Math.min(Math.max(h[1], h[2] - 1.6), a1)); c.moveTo(gx, a1); c.lineTo(gx + L, a2); } });
        });
        c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = K.INK; c.lineWidth = L + 2.8; c.stroke(); c.strokeStyle = FL.top; c.lineWidth = L; c.stroke();
        c.beginPath();                                 // the body, in the flood's top colour
        for (k = 0; k < runs.length; k += 4) { var sy = surfY(k); c.rect(runs[k] - 0.25, sy, L + 0.5, runs[k + 2] - sy + 0.3); }
        c.fillStyle = FL.top; c.fill();
        c.beginPath();                                 // darker lower down, as the flood is
        for (k = 0; k < runs.length; k += 4) { if (runs[k + 2] - runs[k + 1] > 9) { c.rect(runs[k] - 0.25, runs[k + 1] + 7, L + 0.5, runs[k + 2] - runs[k + 1] - 7); } }
        c.fillStyle = FL.low; c.globalAlpha = 0.45; c.fill();
        c.beginPath();
        for (k = 0; k < runs.length; k += 4) { if (runs[k + 2] - runs[k + 1] > 26) { c.rect(runs[k] - 0.25, runs[k + 1] + 22, L + 0.5, runs[k + 2] - runs[k + 1] - 22); } }
        c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1;
        c.beginPath();                                 // streams off the ledges
        for (k = 0; k < falls.length; k += 2) { c.rect(falls[k] + L * 0.3, falls[k + 1], L * 0.18, L * 2.2); }
        c.fillStyle = FL.fizz; c.fill();
        // the head: a cream line along each top, inked, joined across neighbouring columns of the same pool
        c.strokeStyle = FL.line; c.lineWidth = 2.6; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
        var heads = [];
        for (k = 0; k < runs.length; k += 4) {
          if (!runs[k + 3] || runs[k + 2] - runs[k + 1] < 3) { continue; }
          var x0 = runs[k], y1 = surfY(k), cl = x0 / L, rw = Math.floor((runs[k + 1] + 0.01) / L);
          var lft = tops[(cl - 1) + ',' + rw] != null || tops[(cl - 1) + ',' + (rw - 1)] != null || tops[(cl - 1) + ',' + (rw + 1)] != null;
          var rgt = tops[(cl + 1) + ',' + rw] != null || tops[(cl + 1) + ',' + (rw - 1)] != null || tops[(cl + 1) + ',' + (rw + 1)] != null;
          if (!lft && !rgt) { continue; }          // one column on its own is a trickle, not a pool
          if (lft) { c.lineTo(x0 + L / 2, y1); } else { c.moveTo(x0 - 0.2, y1); c.lineTo(x0 + L / 2, y1); }
          if (!rgt) { c.lineTo(x0 + L + 0.2, y1); }
          if (cl % 3 === 0 && runs[k + 2] - runs[k + 1] >= 5) { heads.push(x0 + L / 2 + Math.sin(cl) * 1.5, y1); }
        }
        c.strokeStyle = K.INK; c.lineWidth = 5.4; c.stroke(); c.strokeStyle = FL.line; c.lineWidth = 2.8; c.stroke();
        c.fillStyle = FL.head; c.beginPath();
        for (k = 0; k < heads.length; k += 2) { var hr = 1.1 + 0.8 * (0.5 + 0.5 * Math.sin(heads[k] * 0.37 + t * 2)); c.moveTo(heads[k] + hr, heads[k + 1] + 0.3); c.arc(heads[k], heads[k + 1] + 0.3, hr, 0, 6.2832); }
        c.fill();
        c.fillStyle = FL.fizz; c.beginPath();          // fizz rising through the deeper beer
        for (k = 0; k < runs.length; k += 4) {
          var dp = runs[k + 2] - runs[k + 1], cl2 = runs[k] / L;
          if (dp < 14 || cl2 % 2) { continue; }
          var by = runs[k + 2] - 2 - ((now / 30 + cl2 * 53) % (dp - 4)), bx = runs[k] + L / 2 + Math.sin(now / 500 + cl2) * 1.2, brd = 0.8 + (cl2 % 3) * 0.35;
          c.moveTo(bx + brd, by); c.arc(bx, by, brd, 0, 6.2832);
        }
        c.fill();
      }
      var dr = w.drops || [];
      if (dr.length) {
        c.beginPath();
        for (k = 0; k < dr.length; k++) {
          var o = dr[k], rd = 1.3 + Math.min(1.5, o.n * 0.2), sp = Math.sqrt(o.vx * o.vx + o.vy * o.vy) || 1, tl = Math.min(5, sp / 90);
          c.moveTo(o.x + rd, o.y); c.arc(o.x, o.y, rd, 0, 6.2832);
          c.moveTo(o.x - o.vx / sp * tl + rd * 0.6, o.y - o.vy / sp * tl); c.arc(o.x - o.vx / sp * tl, o.y - o.vy / sp * tl, rd * 0.6, 0, 6.2832);
        }
        c.strokeStyle = K.INK; c.lineWidth = 1.8; c.stroke(); c.fillStyle = FL.top; c.fill();
        c.beginPath();
        for (k = 0; k < dr.length; k++) { var o2 = dr[k]; c.moveTo(o2.x - 0.4 + 0.6, o2.y - 0.6); c.arc(o2.x - 0.4, o2.y - 0.6, 0.6, 0, 6.2832); }
        c.fillStyle = FL.head; c.fill();
      }
    }
    // changes since the last look: cut each new hole out and darken the rim that is left; put up each new shelf
    function holes(w, from) {
      for (var i = from; i < w.craters.length; i += 3) {
        var x = w.craters[i], y = w.craters[i + 1], r = w.craters[i + 2];
        if (r < 0) { lx.globalCompositeOperation = 'source-over'; plankArt(lx, x, y, -r - 1); continue; }
        lx.globalCompositeOperation = 'destination-out';
        lx.fillStyle = '#000'; disc(lx, x, y, r + 0.5); lx.fill();
        lx.globalCompositeOperation = 'source-atop';
        K.rim(lx, x, y, r);
      }
      lx.globalCompositeOperation = 'source-over';
    }
    function walls(c, w) {
      var theme = themeOf(w);
      if (!brick[theme]) { brick[theme] = c.createPattern(K.wall(theme), 'repeat'); brick[theme].setTransform(new DOMMatrix([0.5, 0, 0, 0.5, 0, 0])); }
      var T = G.WALL;
      c.fillStyle = brick[theme];
      c.fillRect(0, 0, w.W, T); c.fillRect(0, 0, T, w.H); c.fillRect(w.W - T, 0, T, w.H);
      c.fillStyle = K.INK; c.fillRect(T - 1, T - 1, w.W - 2 * T + 2, 2.4); c.fillRect(T - 1, T, 2.4, w.H); c.fillRect(w.W - T - 1.4, T, 2.4, w.H);
    }

    function bit(o) { if (bits.length < 500) { bits.push(o); } }
    // n small things flying out of x, y. s: their shape (see drawDot in effects.js), a ball if left out
    function puff(x, y, n, speed, col, r, life, grav, s) {
      for (var i = 0; i < n; i++) {
        var a = Math.random() * 6.2832, v = speed * (0.3 + Math.random() * 0.7);
        bit({ k: 'dot', s: s || 'ball', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.2, r: r * (0.6 + Math.random() * 0.8), col: col, life: 0, max: life * (0.6 + Math.random() * 0.6), grav: grav || 0 });
      }
    }
    /* Lumps thrown up by a bang: a few for a small one, a shower for the Bell. They tumble, bounce
       off the ground and shrink away. cols: what they are made of. Only for looks. */
    var WOOD = ['#dba55e', '#c08a48', '#a56e36', '#ecc68a'];
    function css(a) { return 'rgb(' + a.join(',') + ')'; }
    function debris(x, y, r, cols, long) {
      var n = Math.round(r / 3) + 2, i, j;
      for (i = 0; i < n; i++) {
        var a = -Math.PI * (0.06 + Math.random() * 0.88), v = (110 + r * 4.5) * (0.4 + Math.random() * 0.8), size = 1.9 + Math.random() * (1.6 + r / 22), m = long ? 4 : 4 + Math.floor(Math.random() * 3), pts = [];
        for (j = 0; j < m; j++) { var q = j / m * 6.2832 + Math.random() * 0.6, rr2 = size * (0.75 + Math.random() * 0.45); pts.push(Math.cos(q) * rr2 * (long ? 2 : 1), Math.sin(q) * rr2 * (long ? 0.7 : 1)); }
        bit({ k: 'chunk', x: x + (Math.random() - 0.5) * r * 0.6, y: y + (Math.random() - 0.5) * r * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, pts: pts, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 20, col: cols[Math.floor(Math.random() * cols.length)], life: 0, max: 1.6 + Math.random() * 1.2, grav: 640 });
      }
    }
    // burning scraps that arc out of a big bang with smoke behind them
    function embers(x, y, n, speed) { for (var i = 0; i < n; i++) { var a = -Math.PI * (0.12 + 0.76 * (i + Math.random()) / n), v = speed * (0.7 + Math.random() * 0.5); bit({ k: 'ember', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2.6 + Math.random() * 1.6, life: 0, max: 0.8 + Math.random() * 0.5, grav: 420, next: 0 }); } }
    /* What sort of bang it is: a spirit cask, or the weapon in play (a snack going pop puts its own
       colours on it, see 'pop'). The rules only say where a bang was and how big, so a cask that has
       just been said to go off there names it (blow). */
    var blow = null, BANGS = { cork: 'foam', fizz: 'foam', pints: 'foam', slops: 'foam', bell: 'gold', stink: 'gas', nuts: 'dust', darts: 'dust', spit: 'dust' };
    function bangKind(f, w) {
      var b = blow; blow = null;
      if (b && Math.abs(b.x - f.a) + Math.abs(b.y - f.b) < 26) { return b.kind; }
      return BANGS[G.WEAPONS[w.wp].id] || 'fire';
    }
    // the snack in play has just let something go: the drawing of it swings, kicks or points
    function acted(w, wi) { var a = animOf(w, w.cur.ch); a.fired = clk(); a.wp = wi; a.kind = G.WEAPONS[wi].kind; }
    function word(x, y, text, col) { bit({ k: 'text', x: x, y: y, vx: 0, vy: -26, text: text, col: col, life: 0, max: 1.3, grav: 0 }); }
    /* Sounds come from where they happen on the picture: left or right, and quieter from off the side of it. */
    function hear(x, y) {
      var u = (x - view.x) * view.z / VW, v = (y - view.y) * view.z / VH, off = Math.max(0, -u, u - 1) + Math.max(0, -v, v - 1);
      Snd.spot(u * 2 - 1, Math.max(0.35, 1 / (1 + off * 1.4)));
    }
    function fx(f, w) {
      var k = f.k;
      if (k === 'flood' || k === 'rumble' || (k === 'fire' && !f.b)) { Snd.spot(0); } else if (k === 'rope') { hear(f.c, f.d); } else { hear(f.a, f.b); }
      if (k === 'boom') {
        Snd.play('boom', f.c); shake = Math.max(shake, f.c / 5);
        view.hold = { x: f.a, y: f.b, until: clk() + 900 };
        var bk = bangKind(f, w), T = THEME[themeOf(w)];
        bits.unshift(E.bang(f.a, f.b, f.c, bk));
        puff(f.a, f.b, 5 + f.c / 7, 130 + f.c * 2.4, E.PAL[bk][1], 1.9, 0.6, 260, bk === 'foam' ? 'drop' : 'spark');
        if (f.c >= 34 && bk !== 'foam' && bk !== 'gas') { embers(f.a, f.b, Math.min(6, Math.round(f.c / 13)), 170 + f.c * 2.2); }
        debris(f.a, f.b, f.c, [css(T.top), css(T.soil), css(T.soil), css(T.mid), css(T.deep)]);
      }
      else if (k === 'hit') { hurtAt[f.d] = clk(); var ha = animOf(w, f.d); ha.hurt = clk(); ha.hurtAmt = f.c; word(f.a, f.b - 22, '-' + f.c, '#ff8f7a'); bit({ k: 'pow', x: f.a + (Math.random() - 0.5) * 8, y: f.b - 7, r: 9 + Math.min(9, f.c / 6), a: Math.random(), life: 0, max: 0.3 }); Snd.play('squeak'); }
      else if (k === 'ko') {
        var ka = animOf(w, f.c), now0 = clk();
        ka.ko = now0; ka.kx = f.a; ka.ky = f.b; ka.wet = !f.d; ka.popped = false; ka.popAt = 0;
        // on dry land it swells until the engine sets it off (the 'pop'): quickly after a big hit, slowly and close up after a small one
        ka.sw = f.d * TICK_MS; ka.slow = ka.wet || f.d >= G.POP.slow;
        if (ka.slow && w.ph !== 'aim' && !w.over && !(view.ko && view.ko.until > now0)) { view.ko = { x: f.a, y: ka.wet ? w.haz - 10 : f.b - 8, c: f.c, until: now0 + (ka.wet ? KO_WET : ka.sw + KO_HALO) }; view.free = null; }
        word(f.a, f.b - 34, 'Out!', '#ffffff'); Snd.play('ko');
      }
      else if (k === 'pop') {
        var pa = animOf(w, f.c); pa.popAt = clk();
        for (var bi = 0; bi < bits.length; bi++) { if (bits[bi].k === 'bang' && !bits[bi].life && Math.abs(bits[bi].x - f.a) + Math.abs(bits[bi].y - f.b) < 26) { bits[bi].pal = E.PAL[castOf(w.squads[w.chars[f.c].sq].cast).id] || E.PAL.fire; break; } }          // the bang it went with (just before this) in the colour of its crumbs
        if (view.ko && view.ko.c === f.c) { view.ko.until = pa.popAt + KO_HALO; }
      }
      else if (k === 'splash') { var FS = FLOODS[THEME[themeOf(w)].flood]; bits.unshift({ k: 'crown', x: f.a, y: f.b - 6, s2: 29, cols: FS, life: 0, max: 0.5 }); puff(f.a, f.b - 12, 10, 210, FS.top, 2.8, 0.9, 560, 'drop'); puff(f.a, f.b - 4, 6, 110, FS.head, 2.6, 0.7, 500); Snd.play('splash'); }
      else if (k === 'jump') { Snd.play('boing'); }
      else if (k === 'jump2') { Snd.play('boing2'); puff(f.a, f.b + R, 4, 55, '#ffffff', 2.8, 0.36, 0, 'cloud'); }
      else if (k === 'flip') { Snd.play('flip'); animOf(w, w.cur.ch).flip = clk(); }
      else if (k === 'flood') { Snd.play('pour'); }
      else if (k === 'fire') {
        var kind = G.WEAPONS[f.c].kind; view.free = null; view.armed = false;
        if (kind !== 'hose' && kind !== 'burst') { acted(w, f.c); }          // those two go on for a while: it holds on through it
        if (kind === 'quake') { Snd.play('jukebox'); word(f.a, f.b - 28, 'Turn it up!', '#ffd27a'); }
        else { Snd.play(kind === 'lob' ? 'lob' : kind === 'strike' ? 'whistle' : 'pop'); }
        if (kind === 'shot' || kind === 'homing' || kind === 'burst') { var fo = w.chars[w.cur.ch], fx1 = G.cosDeg(w.elev) * fo.face, fy1 = -G.sinDeg(w.elev); bit({ k: 'flash', x: f.a + fx1 * 17, y: f.b + fy1 * 17, dir: Math.atan2(fy1, fx1), life: 0, max: 0.27 }); }
        else if (kind === 'lob') { puff(f.a, f.b + R, 3, 40, '#efe6d6', 2.4, 0.35, 0, 'cloud'); }
      }
      else if (k === 'lock') { Snd.play('buzz'); word(f.a, f.b - 14, f.c >= 0 ? 'Locked on' : f.d ? 'Off it goes' : 'Nobody to chase', f.c >= 0 || f.d ? '#ffd27a' : '#ff8f7a'); }
      else if (k === 'mark') { Snd.play('tick'); }
      else if (k === 'rumble') {
        Snd.play('thump'); shake = Math.max(shake, 8);
        w.chars.forEach(function (o) { if (o.alive) { puff(o.x, o.y + R, 3, 50, '#e4d2ae', 2.4, 0.42, 0, 'cloud'); } });
      }
      else if (k === 'bounce' || k === 'thud' || k === 'crate') { Snd.play('thunk'); }
      else if (k === 'skid') { Snd.play('step'); puff(f.a, f.b + R, 3, 50, '#e4d2ae', 2.4, 0.42, 0, 'cloud'); }
      else if (k === 'smash') { Snd.play('crunch'); debris(f.a, f.b, 22, WOOD, true); puff(f.a, f.b, 4, 60, '#efe0bf', 3.4, 0.5, 0, 'cloud'); }
      else if (k === 'pick') { Snd.play('ding'); puff(f.a, f.b - 4, 7, 110, f.c === 1 ? '#ffd24a' : '#9be3b4', 2, 0.6, 60, 'spark'); word(f.a, f.b - 16, f.c === 1 ? '+1 ' + G.WEAPONS[f.d].name : '+' + G.CRATE_HP, f.c === 1 ? '#ffd27a' : '#9be3b4'); }
      else if (k === 'ray') { acted(w, 2); Snd.play('squirt'); bit({ k: 'beam', x: f.a, y: f.b, x2: f.c, y2: f.d, w: 3.4, life: 0, max: 0.2 }); puff(f.c, f.d, 8, 120, '#bfe8fb', 2.2, 0.45, 340, 'drop'); }
      else if (k === 'chip') { Snd.play('chip'); }
      else if (k === 'prod') { acted(w, 3); Snd.play('thwip'); bit({ k: 'beam', x: f.a - f.c * 14, y: f.b, x2: f.a + f.c * 12, y2: f.b, w: 1.8, cols: ['#f4e3b0', '#ffffff'], life: 0, max: 0.13 }); bit({ k: 'pow', x: f.a + f.c * 15, y: f.b, r: 8, a: 0, life: 0, max: 0.26 }); }
      else if (k === 'bat') {
        acted(w, G.BAT_W); Snd.play('swing');
        if (f.e) { var bx = f.a + G.cosDeg(f.c) * f.d * 27, by = f.b - G.sinDeg(f.c) * 27; Snd.play('crack'); shake = Math.max(shake, 5); puff(bx, by, 5, 150, '#fff3d6', 2, 0.35, 0, 'spark'); }
      }
      else if (k === 'punch') { acted(w, G.PUNCH_W); Snd.play('swing'); puff(f.a, f.b + R, 6, 70, '#e4d2ae', 3, 0.45, 0, 'cloud'); [-6, 0, 7].forEach(function (q, j) { bit({ k: 'beam', x: f.a + q, y: f.b + 4, x2: f.a + q + f.c * 3, y2: f.b - 26 - 14 * (j % 2), w: 1.7, cols: ['#f4e3b0', '#ffffff'], life: 0, max: 0.17 }); }); }
      else if (k === 'ball') {           // off both hands
        acted(w, G.BALL_W); Snd.play('blaze'); var bcx = G.cosDeg(f.c) * f.d, bsy = -G.sinDeg(f.c);
        bit({ k: 'flash', x: f.a + bcx * 17, y: f.b + bsy * 17, dir: Math.atan2(bsy, bcx), life: 0, max: 0.27 }); puff(f.a - bcx * 6, f.b + R, 5, 70, '#e4d2ae', 2.8, 0.42, 0, 'cloud');
      }
      else if (k === 'ballhit') {
        Snd.play('scorch'); bits.unshift(E.bang(f.a, f.b, f.c ? 17 : 12, 'fire')); embers(f.a, f.b, 3, f.c ? 190 : 140); puff(f.a, f.b, f.c ? 8 : 5, 150, '#ffb23a', 2.1, 0.45, 60, 'spark');
        if (f.c) { shake = Math.max(shake, 5); }
      }
      else if (k === 'ballout') { Snd.play('sizzle'); puff(f.a, f.b, 5, 50, '#8d8078', 3, 0.6, -60, 'cloud'); puff(f.a, f.b, 4, 80, '#ffb23a', 1.8, 0.35, 0, 'spark'); }
      else if (k === 'capdrop') { Snd.play('clink'); puff(f.a, f.b, 3, 40, '#ffe08a', 1.6, 0.3, 200, 'spark'); }
      else if (k === 'sock') { Snd.play('sock'); shake = Math.max(shake, 5); }
      else if (k === 'dig') { acted(w, 7); Snd.play('grind'); var TD = THEME[themeOf(w)]; debris((f.a + f.c) / 2, (f.b + f.d) / 2, 20, [css(TD.soil), css(TD.mid), css(TD.top)]); puff((f.a + f.c) / 2, (f.b + f.d) / 2, 4, 50, '#e4d2ae', 3.2, 0.5, 0, 'cloud'); }
      else if (k === 'hop') { Snd.play('warp'); [[f.a, f.b], [f.c, f.d]].forEach(function (p) { bit({ k: 'swirl', x: p[0], y: p[1], life: 0, max: 0.5 }); puff(p[0], p[1], 6, 90, '#cfe6ff', 1.8, 0.5, 0, 'spark'); }); }
      else if (k === 'no') { Snd.play('no'); }
      else if (k === 'step') { Snd.play('step'); }
      else if (k === 'ring') { Snd.play('handbell'); word(f.a, f.b - 26, 'Last orders!', '#ffd27a'); }
      else if (k === 'heal') { acted(w, 9); Snd.play('glug'); hurtAt[f.d] = 0; animOf(w, f.d).hurt = 0; word(f.a, f.b - 22, '+' + f.c, '#9be3b4'); puff(f.a, f.b, 6, 60, '#7fd59c', 2.5, 0.8, -90, 'plus'); }
      else if (k === 'build') { acted(w, 10); Snd.play('knock'); debris(f.a, f.b, 9, WOOD, true); puff(f.a, f.b, 4, 60, '#efe0bf', 2.8, 0.45, 0, 'cloud'); }
      else if (k === 'clink') { Snd.play('clink'); }
      else if (k === 'ignite') { Snd.play('whoomph'); bit({ k: 'pow', x: f.a, y: f.b - 4, r: 13, a: 0.3, life: 0, max: 0.26 }); puff(f.a, f.b, 6, 110, '#ffb23a', 2.2, 0.5, -60, 'spark'); puff(f.a, f.b - 4, 3, 40, '#8d8078', 3, 0.7, -70, 'cloud'); }
      else if (k === 'burnt') { Snd.play('sizzle'); Snd.play('crunch'); bit({ k: 'char', x: f.a, y: f.b, kind: f.c, life: 0, max: 0.85 }); puff(f.a, f.b - 4, 8, 90, '#ffb23a', 1.9, 0.6, -70, 'spark'); puff(f.a, f.b - 8, 4, 40, '#7d716a', 3.6, 1.1, -70, 'cloud'); }          // a crate gone up in flames
      else if (k === 'sunk') { Snd.play('splash'); bits.unshift({ k: 'crown', x: f.a, y: f.b - 4, s2: 17, cols: FLOODS.beer, life: 0, max: 0.5 }); puff(f.a, f.b - 8, 8, 130, '#f0a92e', 2.3, 0.7, 500, 'drop'); puff(f.a, f.b - 6, 4, 60, '#fff3d6', 2.2, 0.8, 260); }          // or under the beer
      else if (k === 'burn') { Snd.play('sizzle'); puff(f.a, f.b, 5, 70, '#ffb23a', 1.8, 0.5, -80, 'spark'); puff(f.a, f.b - 6, 3, 34, '#7d716a', 2.8, 0.9, -60, 'cloud'); }
      else if (k === 'cap') { if (f.c !== 0) { Snd.play('fizzle'); word(f.a, f.b - 20, 'Fizz!', '#ff8f7a'); } }
      else if (k === 'chute') { Snd.play('whistle'); }
      else if (k === 'drop') { acted(w, 13); Snd.play('clink'); }
      else if (k === 'hiss') { Snd.play('sizzle'); puff(f.a, f.b, 6, 44, '#f0f4f2', 3.6, 1.1, -70, 'cloud'); }
      else if (k === 'slosh') { Snd.play('splash'); bits.unshift({ k: 'crown', x: f.a, y: f.b, s2: 13 + Math.min(12, f.c / 60), cols: FLOODS.beer, life: 0, max: 0.5 }); puff(f.a, f.b, 6 + Math.min(12, f.c / 40), 170, '#f0a92e', 2.4, 0.6, 500, 'drop'); puff(f.a, f.b, 5, 110, '#fff3d6', 2.4, 0.5, 300); if (f.c < 200) { Snd.play('crunch'); } }
      else if (k === 'hose') { Snd.play('squirt'); }
      else if (k === 'spit') {            // a peanut shell: a quick streak, and a puff of husk where it stops
        Snd.play('spit'); bit({ k: 'beam', x: f.a, y: f.b, x2: f.c, y2: f.d, w: 1.5, cols: ['#e6c58a', '#fff0cc'], life: 0, max: 0.09 });
        bit({ k: 'pow', x: f.c, y: f.d, r: 6, a: 0.2, life: 0, max: 0.2 }); puff(f.c, f.d, 2, 70, '#d8b06a', 1.7, 0.35, 240);
      }
      else if (k === 'brolly') { Snd.play('brolly'); }
      else if (k === 'brollyshut') { Snd.play('thunk'); }
      else if (k === 'caskfizz') { Snd.play('sizzle'); puff(f.a, f.b - 18, 6, 80, '#ffb23a', 1.9, 0.5, -40, 'spark'); }
      else if (k === 'cask') { Snd.play('whoomph'); blow = { x: f.a, y: f.b, kind: 'fire' }; debris(f.a, f.b, 24, ['#d23a2c', '#9c2620', '#8d989f', '#c08a48'], true); embers(f.a, f.b, 5, 240); puff(f.a, f.b - 8, 5, 60, '#6b5d57', 5, 1.3, -80, 'cloud'); }
      else if (k === 'rope') { Snd.play('line'); puff(f.c, f.d, 3, 46, '#e4d2ae', 2.2, 0.4, 0, 'cloud'); }
      else if (k === 'ropemiss') { Snd.play('no'); puff(f.a, f.b, 4, 60, '#f0a92e', 1.7, 0.4, 300, 'drop'); }
      else if (k === 'unrope') { Snd.play('twang'); }
      else if (k === 'snap') { Snd.play('crunch'); word(f.a, f.b - 10, 'Snap!', '#ffd27a'); }
      else if (k === 'clank') { Snd.play('clank'); }
      else if (k === 'magoff') { puff(f.a, f.b, 7, 110, '#ffe08a', 2, 0.5, 200, 'spark'); word(f.a, f.b - 16, 'Knocked off!', '#ffd27a'); }
      else if (k === 'tapoff') { word(f.a, f.b - 26, 'Tap off!', '#ff8f7a'); }
      else if (k === 'tapspot') { Snd.play('tick'); word(f.a, f.b - 32, '!', '#ff8f7a'); }
      else if (k === 'tap') { Snd.play('squirt'); bit({ k: 'beam', x: f.a, y: f.b, x2: f.c, y2: f.d, w: 3.2, cols: ['#f0a92e', '#fff3d2'], life: 0, max: 0.2 }); puff(f.c, f.d, 6, 110, '#f0a92e', 2.1, 0.42, 340, 'drop'); }
      else if (k === 'gas') { Snd.play('pfft'); }
      else if (k === 'sick') { Snd.play('urgh'); word(f.a, f.b - 30, 'Feeling rough', '#a6d86a'); }
      else if (k === 'magnet') { acted(w, 19); Snd.play('hum'); bit({ k: 'ring', x: f.a, y: f.b, r: 14, col: f.c ? '#8ab8ff' : '#ff9a8a', life: 0, max: 0.3 }); puff(f.a, f.b, 6, 80, f.c ? '#8ab8ff' : '#ff9a8a', 1.9, 0.5, 0, 'spark'); }
      else if (k === 'piehop') { Snd.play('boing'); }
      else if (k === 'pieup') { Snd.play('whoosh'); word(f.a, f.b - 18, 'Up it goes!', '#ffd27a'); }
      Snd.spot(0);
    }

    /* What the snacks say, in bubbles over their heads. Drawn at the size of the screen, not the
       cellar, so they read the same however far out the picture is. */
    function bubbles(c, w) {
      var list = Talk.live(w);
      if (!list.length) { return; }
      var now = Date.now(), z = view.z / hs, placed = [], vw = VW / hs, vh = VH / hs;
      c.save(); c.scale(hs, hs); c.font = '600 13px Figtree, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      list.forEach(function (b) {
        var o = w.chars[b.i];
        if (w.charging && b.i === w.cur.ch) { return; }          // not over the charge
        if (o && o.alive && !b.dead) { b.x = o.x; b.y = o.brolly ? o.y - 36 : o.y; }
        var sx = (b.x - view.x) * z, sy = (b.y - view.y) * z - Math.max(49 * z, 23 * z + 30);
        if (sx < -40 || sx > vw + 40 || sy < -40 || sy > vh + 60) { return; }
        var age = now - b.t0, pop = Math.min(1, age / 130), fade = Math.max(0, Math.min(1, (b.dur - age) / 260));
        var bw = Math.ceil(c.measureText(b.text).width) + 18, bh = 24, bx = Math.max(6, Math.min(vw - bw - 6, sx - bw / 2)), by = Math.max(50, sy - bh - 8);
        placed.forEach(function (r) { if (bx < r[0] + r[2] && bx + bw > r[0] && by < r[1] + r[3] + 4 && by + bh + 4 > r[1]) { by = r[1] - bh - 6; } });
        placed.push([bx, by, bw, bh]);
        var tx = Math.max(bx + 12, Math.min(bx + bw - 12, sx)), ty = by + bh, r = 9;
        // painted once with the tip of its tail at 0, 0; off: how far along the bubble the tail comes, to the nearest 4
        var off = Math.max(12, Math.min(bw - 12, Math.round((tx - bx) / 4) * 4)), ink = colOf(b.sq), text = b.text;
        c.save(); c.globalAlpha = fade;
        c.translate(tx, ty); c.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
        K.stamp(c, 'B' + ink + bw + '|' + off + '|' + text, 0, 0, [-off - 10, -bh - 10, bw - off + 10, 14], function (g) {
          var x0 = -off, x1 = bw - off;
          g.beginPath();
          g.moveTo(x0 + r, -bh); g.lineTo(x1 - r, -bh); g.quadraticCurveTo(x1, -bh, x1, -bh + r);
          g.lineTo(x1, -r); g.quadraticCurveTo(x1, 0, x1 - r, 0);
          g.lineTo(6, 0); g.lineTo(0, 9); g.lineTo(-6, 0);
          g.lineTo(x0 + r, 0); g.quadraticCurveTo(x0, 0, x0, -r);
          g.lineTo(x0, -bh + r); g.quadraticCurveTo(x0, -bh, x0 + r, -bh); g.closePath();
          g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 6; g.fillStyle = '#fff6df'; g.fill();
          g.shadowBlur = 0; g.shadowColor = 'transparent'; g.lineWidth = 2; g.strokeStyle = ink; g.stroke();
          g.font = '600 13px Figtree, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillStyle = '#1e2624'; g.fillText(text, (x0 + x1) / 2, -bh / 2 + 0.5);
        }, pop === 1);
        c.restore();
      });
      c.restore();
    }
    // lettering with a dark edge, lined up the way the picture's textAlign says. crisp: the picture is not on its way in or out
    var crisp = true;
    function label(c, text, x, y, col, size, weight) {
      var al = c.textAlign, wt = weight || 700, sz = Math.max(4, Math.round(size * 2) / 2), font = wt + ' ' + sz + 'px Figtree, system-ui, sans-serif';
      K.stamp(c, 'T' + al + wt + '|' + sz + col + '|' + text, x, y, function () {
        c.save(); c.font = font; var w = c.measureText(text).width; c.restore();
        var x0 = al === 'center' ? -w / 2 : al === 'right' ? -w : 0; return [x0 - 4, -sz - 4, x0 + w + 4, sz * 0.4 + 4];
      }, function (g) {
        g.font = font; g.textAlign = al; g.lineWidth = 3; g.strokeStyle = 'rgba(14,22,20,0.85)'; g.lineJoin = 'round';
        g.strokeText(text, 0, 0); g.fillStyle = col; g.fillText(text, 0, 0);
      }, crisp);
    }
    /* What each snack has been up to, for the drawing only: how far it has walked, when it last
       landed, fired, was hurt or was knocked out. snacks.js turns that into a drawing. The page
       keeps this; the rules never see it. */
    var anim = {};
    function animOf(w, i) {
      var a = anim[i], o = w.chars[i];
      if (!a || a.seed !== w.seed) { a = anim[i] = { seed: w.seed, px: o ? o.x : 0, py: o ? o.y : 0, t: 0, wph: 0, air: false, vy: 0, land: 0, landAmt: 0, spin: 0, flip: 0, hurt: 0, hurtAmt: 0, ko: 0, kx: 0, ky: 0, wet: false, popped: false, dust: 0, bub: 0, dist: 0, walk: 0, fired: 0, kind: '', wp: 0 }; }
      return a;
    }
    // what each lot pops into: [crumbs, bits]
    var CRUMB = { eggs: ['#f6ecd0', '#e8b84a'], olives: ['#7fa33a', '#d63a2a'], scotch: ['#c98a3c', '#f5b833'], cheese: ['#ffae3a', '#ffe08a'] };
    function sparkle(c, x, y, r, col) {
      c.fillStyle = col; c.beginPath();
      c.moveTo(x, y - r); c.lineTo(x + r * 0.3, y - r * 0.3); c.lineTo(x + r, y); c.lineTo(x + r * 0.3, y + r * 0.3);
      c.lineTo(x, y + r); c.lineTo(x - r * 0.3, y + r * 0.3); c.lineTo(x - r, y); c.lineTo(x - r * 0.3, y - r * 0.3); c.closePath(); c.fill();
    }
    /* Knocked out: on land it swells up, its hat lifting, and pops into crumbs: the hat and boots fly
       off and its ghost floats away. In the beer it sinks, one arm up, with a few bubbles. */
    var FLUNG = 110, CHASE_Z = 1.35;     // how far a snack has to be knocked before the picture goes with it, and how close
    var KO_SWELL = 950, KO_HALO = 1350, KO_WET = 1500;
    function dying(c, w, o, a, cast, col, now) {
      if (!a.ko) { return; }
      var t = now - a.ko, n = Math.floor(now / Art.BEAT), sw0 = a.sw || KO_SWELL, halo = a.slow ? KO_HALO : 1120, k, p;
      if (a.wet) {
        if (t > (a.slow ? KO_WET : 900)) { return; }
        c.save(); c.translate(a.kx, a.ky + t * (a.slow ? 0.022 : 0.035));
        Art.draw(c, Art.pose(Art.SINK[n % 4]), { cast: cast, col: col, face: o.face, hp: 100, still: true }); c.restore();
        if (now - a.bub > 90) { a.bub = now; bit({ k: 'dot', x: a.kx + (Math.random() - 0.5) * 12, y: w.haz - 2, vx: 0, vy: -30 - Math.random() * 30, r: 1.6 + Math.random() * 1.6, col: '#fff6dc', life: 0, max: 0.6, grav: 0 }); }
        return;
      }
      if (!a.popAt && t > sw0 + 900) { a.popAt = now; }          // the bang never came this way (an old turn): let it go anyway
      if (!a.popAt) {
        p = Art.pose(Art.swell(Math.min(1, t / sw0), n));
        c.save(); c.translate(a.kx, a.ky); Art.draw(c, p, { cast: cast, col: col, face: o.face, hp: 100, still: true }); c.restore();
        return;
      }
      if (!a.popped) {
        a.popped = true;
        var cc = CRUMB[cast] || CRUMB.eggs;
        puff(a.kx, a.ky - 4, 14, 170, cc[0], 3.2, 0.9, 520); puff(a.kx, a.ky - 4, 10, 140, cc[1], 2.6, 0.9, 520);
        puff(a.kx, a.ky - 4, 5, 90, '#ffffff', 3.6, 0.45, 0, 'cloud');
        bit({ k: 'ring', x: a.kx, y: a.ky - 4, r: 16, life: 0, max: 0.25 });
        [['hat', 0, -14, 0, -300], ['boot', -4, 6, -95, -210], ['boot', 4, 6, 110, -190]].forEach(function (q) {
          bit({ k: 'loose', what: q[0], cast: cast, col: col, x: a.kx + q[1], y: a.ky + q[2], vx: q[3] + (Math.random() - 0.5) * 70, vy: q[4] - Math.random() * 60, rot: 0, spin: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 7), life: 0, max: 2.4, grav: 560 });
        });
        Snd.play('pop');
      }
      var tp = now - a.popAt;
      if (tp < halo) {                 // off it goes, under its halo
        k = tp / halo;
        var gx = a.kx + Math.sin(n / 3) * 3, gy = a.ky - 6 - k * 38, g = ghost(cast, col);
        c.save(); c.globalAlpha = Math.min(1, (1 - k) * 1.5) * 0.72; c.translate(gx, gy); c.scale(o.face, 1); c.drawImage(g, -g.width / 12, -g.height / 12, g.width / 6, g.height / 6);
        c.strokeStyle = '#ffd76a'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, -23, 6.5, 2.2, 0, 0, 6.2832); c.stroke();
        c.restore();
      }
    }
    // a snack's ghost, made once: the snack asleep, drained of colour
    var ghosts = {};
    function ghost(cast, col) {
      var id = cast + col, g = ghosts[id], x;
      if (g) { return g; }
      g = ghosts[id] = document.createElement('canvas'); g.width = 240; g.height = 280; x = g.getContext('2d');
      x.translate(120, 140); x.scale(6, 6); Art.draw(x, Art.pose(Art.GHOST), { cast: cast, col: col, face: 1, hp: 100, trim: false, still: true });
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(226,240,250,0.62)'; x.fillRect(0, 0, 240, 280);
      return g;
    }
    /* What a snack would be looking at: the nearest thing in the air, as [x, y, near], x the way it
       faces. And whether to duck: something live coming down close by, not its own shot leaving. */
    function lookout(w, o, i) {
      var k, p, dx, dy, d, best = null, bd = 520, scared = false;
      for (k = 0; k < w.proj.length; k++) {
        p = w.proj[k];
        if (p.delay > 0) { continue; }
        dx = p.x - o.x; dy = p.y - o.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d < bd) { bd = d; best = [dx / d * o.face * 1.3, dy / d * 1.3, d < 260]; }
        if (d < 84 && !(p.from === i && p.age < 45)) { scared = true; }
      }
      for (k = 0; k < (w.casks || []).length && !scared; k++) { p = w.casks[k]; scared = p.fuse > 0 && Math.abs(p.x - o.x) + Math.abs(p.y - o.y) < 110; }
      for (k = 0; k < (w.mines || []).length && !scared; k++) { p = w.mines[k]; scared = p.fuse > 0 && Math.abs(p.x - o.x) + Math.abs(p.y - o.y) < 60; }
      return { watch: best, scared: scared };
    }
    var SPR = [-34, -38, 34, 24];          // what the little picture of a snack covers, about its middle
    function snack(c, w, i, now) {
      var o = w.chars[i], a = animOf(w, i), q = w.squads[o.sq], cast = castOf(q.cast).id, col = colOf(o.sq), up = i === w.cur.ch && !w.over, k;
      var went = Math.max(0, now - (a.t || now)) / 1000, dt = Math.min(0.05, went), dx = o.x - a.px, f = o.face, n = Math.floor((now + i * 31) / Art.BEAT);          // not all on the same beat
      a.t = now; a.px = o.x; a.py = o.y;
      if (!o.alive) { dying(c, w, o, a, cast, col, now); return; }
      a.ko = 0; a.popped = false; a.popAt = 0;
      var air = !o.ground, skid = !air && !!o.vx, wp = G.WEAPONS[w.wp];
      if (a.air && !air) {                     // just landed, and a puff of dust if it came down hard
        a.land = now; a.landAmt = Math.min(0.42, Math.max(0.12, a.vy / 900)); a.spin = 0; a.flip = 0;
        if (a.vy > 260) { puff(o.x - 5, o.y + R, 2, 34 + a.vy / 14, '#e4d2ae', 2.5, 0.42, 0, 'cloud'); puff(o.x + 5, o.y + R, 2, 34 + a.vy / 14, '#e4d2ae', 2.5, 0.42, 0, 'cloud'); }
      }
      a.air = air;
      if (air) { a.vy = o.vy; if (o.blast) { a.spin += o.vx * dt * 0.02; } a.walk = 0; }
      else if (skid) { if (now - a.dust > 70) { a.dust = now; puff(o.x - (o.vx > 0 ? 6 : -6), o.y + R, 1, 30, '#e4d2ae', 2.3, 0.4, 0, 'cloud'); } }
      else if (Math.abs(dx) > 0.02 && Math.abs(dx) < Math.max(6, went * 200)) {          // walking, however long since the last drawing
        k = a.dist; a.dist += dx * f; a.walk = now;
        if (Math.floor(k / 10.8) !== Math.floor(a.dist / 10.8)) { puff(o.x - f * 5, o.y + R - 1, 1, 14, cast === 'olives' || cast === 'eggs' ? '#f3e6b8' : '#e4d2ae', 1.5, 0.35, 0, 'cloud'); }          // a little dust at each step
      }
      var pouring = up && (w.hose > 0 || w.burst > 0), lo = lookout(w, o, i), th = now - a.hurt;
      var s = {
        n: n, i: i, cast: cast, air: air, blast: !!o.blast, vx: o.vx * f, vy: o.vy, skid: skid, walking: now - a.walk < 110, dist: a.dist, spin: a.spin * f,
        flip: a.flip ? now - a.flip : -1, land: now - a.land, landAmt: a.landAmt, hurt: a.hurt ? th : -1, fired: a.fired && i === w.cur.ch ? now - a.fired : -1, kind: a.kind,
        rope: o.rope ? [(o.rope.ax - o.x) * f, o.rope.ay - o.y + 2] : null, brolly: !!o.brolly,
        aiming: pouring || up && w.ph === 'aim' && !w.steer, elev: [G.cosDeg(w.elev), G.sinDeg(w.elev)], charge: w.charging ? Math.max(0.05, w.charge / G.CHARGE) : pouring ? 0.6 : 0, up: up,
        talk: !replayWhy && w === S.w && Talk.saying(i), cheer: !!w.over && w.over.team === q.team, scared: lo.scared && !up, watch: up ? null : lo.watch, hp: o.hp, sick: !!o.sick
      };
      if (s.aiming && s.fired < 0 || pouring) { s.kind = wp.kind; }
      var held = s.fired >= 0 && !pouring ? G.WEAPONS[a.wp] : wp, p = Art.pick(s);
      if (o.x < view.x - 70 || o.x > view.x + VW / view.z + 70 || o.y < view.y - 90 || o.y > view.y + VH / view.z + 90) { return; }          // off the picture
      /* Each drawing is held for a beat and comes round again and again, so it is kept as a small
         picture (K.stamp), and any snack of the squad in that pose shares it. The turn of the whole
         figure in a leap or a tumble is left to the picture, so that it is smooth. */
      var rot = p.rot || 0, tx = f * p.x, ty = p.y + p.pv; p.rot = 0;
      if (rot) { c.save(); c.translate(o.x + tx, o.y + ty); c.rotate(rot * f); c.translate(-tx, -ty); }
      K.stamp(c, [cast, col, f, o.hp <= 30 ? 1 : 0, o.sick ? 1 : 0, p.item ? held.id : '', JSON.stringify(p)].join(), rot ? 0 : o.x, rot ? 0 : o.y, SPR, function (g) {
        Art.draw(g, p, { cast: cast, col: col, face: f, hp: o.hp, sick: !!o.sick, item: function (q2) { inHand(q2, held.id, !!p.after, col); } });
      });
      if (rot) { c.restore(); }
      if (o.sick && Math.random() < 0.035) { bit({ k: 'dot', x: o.x + (Math.random() - 0.5) * 8, y: o.y - 14, vx: (Math.random() - 0.5) * 8, vy: -20, r: 1.8, col: '#a6d86a', life: 0, max: 0.9, grav: 0 }); }
      if (a.hurtAmt >= 25 && th < 1200) {        // a hard knock: seeing stars
        c.globalAlpha = Math.min(1, (1200 - th) / 300);
        for (k = 0; k < 3; k++) { var ang = n * 0.55 + k * 2.094; sparkle(c, o.x + Math.cos(ang) * 12, o.y - 19 + Math.sin(ang) * 3.4, 3.7, Art.INK); sparkle(c, o.x + Math.cos(ang) * 12, o.y - 19 + Math.sin(ang) * 3.4, 2.6, '#ffe27a'); }
        c.globalAlpha = 1;
      }
      // names and numbers stay readable when the whole cellar is on screen
      var z = Math.min(1.7, 1 / Math.max(view.z, 0.01)), oy = o.brolly ? o.y - 38 : o.y - 7;          // over its hat; under a brolly, above the canopy
      c.textAlign = 'center';
      var big1 = S.touch ? Math.max(1, Math.min(1.5, 0.95 / (pxu * view.z))) : 1;          // readable on a small screen
      if (z < 1.25) { label(c, castOf(q.cast).names[o.n], o.x, oy - 15 - 11 * big1, col, 9.5 * big1, 600); }
      label(c, String(o.hp), o.x, oy - 6 - 9 * z, z < 1.25 ? '#ffffff' : col, 11 * z * big1);
      if (up) {
        var bob = Math.sin(now / 160) * 2.5, ay = oy - (z < 1.25 ? 38 : 16 + 14 * z) + bob;
        c.fillStyle = col; c.strokeStyle = 'rgba(14,22,20,0.85)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(o.x - 6 * z, ay - 8 * z); c.lineTo(o.x + 6 * z, ay - 8 * z); c.lineTo(o.x, ay); c.closePath(); c.fill(); c.stroke();
      }
    }
    /* A drawing with an ink line round the outside of it, like the snacks have, made once and kept.
       id: what to file it under; hw, hh: half its size; line: how thick. The line goes round what is
       solid in the drawing, so a glass is not filled in. */
    var INKED = {}, IS = 5;
    function inked(c, id, paint, hw, hh, line) {
      var m = INKED[id];
      if (!m) {
        var W = Math.ceil((hw + 3) * 2 * IS), H = Math.ceil((hh + 3) * 2 * IS), pic = document.createElement('canvas'), solid = document.createElement('canvas'), x, d, j, r = (line || 1.3) * IS;
        m = INKED[id] = document.createElement('canvas'); m.width = pic.width = solid.width = W; m.height = pic.height = solid.height = H;
        x = pic.getContext('2d'); x.translate(W / 2, H / 2); x.scale(IS, IS); paint(x);
        d = x.getImageData(0, 0, W, H);
        for (j = 0; j < d.data.length; j += 4) { d.data[j + 3] = Math.max(0, Math.min(255, (d.data[j + 3] - 84) * 3)); d.data[j] = 38; d.data[j + 1] = 20; d.data[j + 2] = 15; }
        solid.getContext('2d').putImageData(d, 0, 0);
        x = m.getContext('2d');
        for (j = 0; j < 20; j++) { x.drawImage(solid, Math.cos(j * Math.PI / 10) * r, Math.sin(j * Math.PI / 10) * r); }
        x.globalCompositeOperation = 'destination-out'; x.drawImage(solid, 0, 0);
        x.globalCompositeOperation = 'source-over'; x.drawImage(pic, 0, 0);
      }
      c.drawImage(m, -m.width / IS / 2, -m.height / IS / 2, m.width / IS, m.height / IS);
    }
    function inkArt(c, id, line) { inked(c, id + '|' + (line || '') + (id === 'wasp' && flap < 0 ? 'v' : ''), function (x) { art(x, id); }, 16, 18, line); }
    /* A weapon in the hand, its grip at 0, 0 and pointing right. Some are held in something: the cork
       goes off in a bottle, the nuts come out of their bag and the wasp is kept in a jar.
       spent: it has just gone off. */
    function inHand(c, id, spent, col) {
      if (id === 'cork') {
        inked(c, 'h-cork' + (spent ? 0 : 1), function (x) {
          x.fillStyle = '#2f6d46'; x.beginPath(); x.moveTo(-9, -3.4); x.lineTo(0, -3.4); x.quadraticCurveTo(3, -3, 4, -1.6); x.lineTo(8.5, -1.6); x.lineTo(8.5, 1.6); x.lineTo(4, 1.6); x.quadraticCurveTo(3, 3, 0, 3.4); x.lineTo(-9, 3.4); x.closePath(); x.fill();
          x.fillStyle = '#f3e6c4'; x.fillRect(-6.6, -3.4, 5, 6.8); x.fillStyle = '#c0392b'; x.fillRect(-6.6, -0.8, 5, 1.6);
          x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(-9, -2.5, 12, 1.1);
          x.fillStyle = '#d9b450'; x.fillRect(6.2, -2, 2.4, 4);
          if (!spent) { x.fillStyle = '#d9b47a'; rr(x, 8.6, -1.5, 3, 3, 1); x.fill(); }
        }, 13, 6, 1.2);
      } else if (id === 'bat') {
        c.save(); c.translate(8.4, 0);
        inked(c, 'h-bat', function (x) { batArt(x); }, 13, 5, 1.3); c.restore();
      } else if (id === 'nuts') {
        inked(c, 'h-nuts' + (spent ? 0 : 1), function (x) {
          if (!spent) { x.fillStyle = '#d8b06a'; [[6.6, -2.2], [8.2, 0.2], [6.6, 2.2]].forEach(function (p) { disc(x, p[0], p[1], 1.9); x.fill(); }); }
          x.fillStyle = '#c0392b'; K.soft(x, [-7, -3.2, 6.4, -4.8, 5, -2.3, 6.6, -0.4, 5, 1.6, 6.4, 4.8, -7, 3.2], [1.4, 1, 0.8, 0.9, 0.8, 1, 1.4]); x.fill();
          x.fillStyle = '#ffd27a'; oval(x, -0.8, 0, 2.8, 2.1); x.fill(); x.fillStyle = '#8a2418'; rr(x, -7, -3, 1.6, 6, 0.7); x.fill();
        }, 12, 6, 1.2);
      } else if (id === 'wasp') {
        if (!spent) { c.save(); c.scale(0.4, 0.4); c.translate(4, 0); inkArt(c, 'wasp', 1.8); c.restore(); }
        c.fillStyle = 'rgba(214,236,240,0.32)'; rr(c, -5.5, -4.4, 12, 8.8, 2.2); c.fill(); c.strokeStyle = Art.INK; c.lineWidth = 1.2; c.stroke();
        c.fillStyle = '#d9b450'; rr(c, spent ? -8.6 : 6, -4.8, 2.6, 9.6, 1); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.75)'; rr(c, -3.6, -3, 6, 1.2, 0.6); c.fill();
      } else if (id === 'hose') {
        c.strokeStyle = Art.INK; c.lineWidth = 4.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-2, 0); c.quadraticCurveTo(-8, 1, -9, 9); c.stroke(); c.strokeStyle = '#3f8a4a'; c.lineWidth = 2.6; c.stroke();
        inked(c, 'h-hose', function (x) { x.fillStyle = '#d9b450'; K.soft(x, [-3.4, -2.5, 3, -2.5, 7.5, -1.4, 7.5, 1.4, 3, 2.5, -3.4, 2.5], 1); x.fill(); x.fillStyle = '#a8862e'; x.fillRect(-1.4, -2.4, 1.6, 4.8); x.fillStyle = '#fff0b8'; x.fillRect(1, -1.6, 4, 0.9); }, 9, 5, 1.2);
      } else if (id === 'shelf') { c.save(); c.scale(0.85, 0.85); c.rotate(-0.16); inkArt(c, id, 1.5); c.restore(); }
      else if (id === 'stick') { c.save(); c.translate(3, 0); c.rotate(0.69); c.scale(0.85, 0.85); inkArt(c, id, 1.4); c.restore(); }
      else if (id === 'opener') { c.save(); c.translate(1, 0); c.rotate(0.785); c.scale(0.7, 0.7); inkArt(c, id, 1.7); c.restore(); }
      else if (id === 'spit') { c.save(); c.translate(2, 0); c.rotate(0.12); c.scale(0.72, 0.72); inkArt(c, id, 1.6); c.restore(); }
      else if (id === 'turret') { inked(c, 'h-tap' + col, function (x) { x.scale(0.55, 0.55); x.translate(0, 6); tapArt(x, col, 1); }, 9, 11, 1.2); }
      else if (id === 'cap') { inked(c, 'h-cap' + col, function (x) { capArt(x, col); }, 8, 8, 1.2); }
      else if (id === 'keg') { c.save(); c.translate(-1, -1.6); inkArt(c, id, 1.3); c.restore(); }
      else { c.save(); c.scale(0.66, 0.66); inkArt(c, id, 1.8); c.restore(); }
    }
    /* Each weapon as a small drawing round the point 0, 0, about 20 across. In the air it is
       turned to suit; on the rack and the start menu it sits in a little square of its own. */
    function art(c, id) {
      if (id === 'cork') { c.fillStyle = '#d9b47a'; rr(c, -6, -3.5, 12, 7, 3); c.fill(); c.fillStyle = '#b98f55'; rr(c, 2, -3.5, 4, 7, 2); c.fill(); }
      else if (id === 'nuts') { c.fillStyle = '#d8b06a'; disc(c, -3, 0, 3.8); c.fill(); disc(c, 3, 0, 3.8); c.fill(); c.fillStyle = 'rgba(120,80,30,0.45)'; disc(c, -3.4, 0.4, 1); c.fill(); disc(c, 3.2, -0.5, 1); c.fill(); }
      else if (id === 'fizz' || id === 'bank') {
        c.fillStyle = id === 'bank' ? '#c98a3a' : '#7fb8d8'; rr(c, -4, -3, 8, 10, 3.5); c.fill(); rr(c, -1.6, -9, 3.2, 7, 1.5); c.fill();
        if (id === 'bank') {
          c.fillStyle = '#ff9a2e'; K.soft(c, [-3.7, -8.6, -3.4, -13, -1.3, -16.6, 1.3, -16.6, 3.4, -13, 3.7, -8.6], [0.5, 2.6, 1.4, 1.4, 2.6, 0.5]); c.fill();
          c.fillStyle = '#fff1b0'; K.soft(c, [-1.8, -8.8, -0.9, -13, 0.9, -13, 1.8, -8.8], [0.4, 0.9, 0.9, 0.4]); c.fill();
          c.fillStyle = 'rgba(255,240,200,0.35)'; rr(c, -2.6, -1.5, 1.4, 6.5, 0.7); c.fill();
        } else { c.fillStyle = '#f4e3b0'; rr(c, -2.2, -10.5, 4.4, 2.6, 1.2); c.fill(); }
      } else if (id === 'keg') {
        c.fillStyle = '#8a5a2b'; disc(c, 0, 0, 8); c.fill();
        c.strokeStyle = '#d7dde0'; c.lineWidth = 1.8; disc(c, 0, 0, 7); c.stroke(); disc(c, 0, 0, 3.4); c.stroke();
        c.strokeStyle = '#5c3a18'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-7, 0); c.lineTo(7, 0); c.stroke();
      } else if (id === 'bell') {
        c.fillStyle = '#6b4a1c'; rr(c, -1.6, -12, 3.2, 5.5, 1.5); c.fill(); disc(c, 0, 9.6, 2.1); c.fill();
        c.fillStyle = '#e2b93b'; c.beginPath(); c.moveTo(-8, 6); c.quadraticCurveTo(-7, -7.5, 0, -8); c.quadraticCurveTo(7, -7.5, 8, 6); c.closePath(); c.fill();
        c.fillStyle = '#b8901f'; rr(c, -9.5, 5, 19, 3.2, 1.6); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.45)'; oval(c, -3.2, -1.5, 1.5, 4); c.fill();
      } else if (id === 'darts') {
        c.strokeStyle = '#cfd6d9'; c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(-2, 0); c.lineTo(9.5, 0); c.stroke();
        c.fillStyle = '#3b4a52'; rr(c, -5, -1.9, 7, 3.8, 1.7); c.fill();
        c.fillStyle = '#d2452f'; K.soft(c, [-4, -1.6, -8.6, -5.3, -11.4, -4.6, -9, 0, -11.4, 4.6, -8.6, 5.3, -4, 1.6], [0.6, 1.5, 1.5, 0.9, 1.5, 1.5, 0.6]); c.fill();
      } else if (id === 'syphon') {
        c.fillStyle = '#cfd8dc'; rr(c, -4.5, -3, 9, 12.5, 3.5); c.fill();
        c.fillStyle = '#8e9ba1'; rr(c, -3, -8.5, 6, 6, 1.5); c.fill();
        c.strokeStyle = '#8e9ba1'; c.lineWidth = 2; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(2, -6.5); c.lineTo(8.5, -6.5); c.lineTo(8.5, -3.5); c.stroke();
        c.beginPath(); c.moveTo(-2, -8); c.lineTo(-7.5, -10.5); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, -3, -0.5, 2, 7, 1); c.fill();
      } else if (id === 'stick') {
        c.strokeStyle = '#e7d3a1'; c.lineWidth = 1.7; c.lineCap = 'round'; c.beginPath(); c.moveTo(-9, 7.5); c.lineTo(9.5, -8); c.stroke();
        c.fillStyle = '#7d9b34'; disc(c, 2.2, -1.9, 4.2); c.fill(); c.fillStyle = '#d2452f'; disc(c, 3.6, -3, 1.6); c.fill();
      } else if (id === 'opener') {
        c.strokeStyle = '#c9ced1'; c.lineWidth = 2.6; disc(c, 4, -4, 4.4); c.stroke();
        c.lineCap = 'round'; c.lineWidth = 4.2; c.beginPath(); c.moveTo(0.4, -0.4); c.lineTo(-7, 7); c.stroke();
      } else if (id === 'hop') {
        c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 4.2;
        c.strokeStyle = '#f3efe2'; c.beginPath(); c.moveTo(-5, 9); c.lineTo(1, -4.5); c.lineTo(8.5, -7.5); c.stroke();
        c.strokeStyle = '#d2452f'; c.lineCap = 'butt'; c.setLineDash([2.6, 3.4]); c.beginPath(); c.moveTo(-5, 9); c.lineTo(1, -4.5); c.lineTo(8.5, -7.5); c.stroke(); c.setLineDash([]);
      } else if (id === 'dog') {
        c.fillStyle = '#e0a030'; K.soft(c, [-5.6, -0.5, -4.7, 7.8, 4.7, 7.8, 5.6, -0.5], [0.4, 2.2, 2.2, 0.4]); c.fill();
        c.fillStyle = 'rgba(214,236,240,0.3)'; c.strokeStyle = 'rgba(236,248,250,0.92)'; c.lineWidth = 1.3; c.lineJoin = 'round';
        K.soft(c, [-6.5, -7.7, -4.9, 8.6, 4.9, 8.6, 6.5, -7.7], [1.4, 2.8, 2.8, 1.4]); c.fill(); c.stroke();
        c.fillStyle = '#ffffff'; rr(c, -1.1, 0.8, 2.2, 5.6, 0.6); c.fill(); rr(c, -2.8, 2.5, 5.6, 2.2, 0.6); c.fill();
      } else if (id === 'cap') {
        c.save(); c.scale(1.45, 1.45); capArt(c, '#d9a441'); c.restore();
      } else if (id === 'pints') {          // a full pint, head on it
        c.fillStyle = '#e8a634'; K.soft(c, [-5.4, -4, -4.3, 9.2, 4.3, 9.2, 5.4, -4], [0.4, 2.2, 2.2, 0.4]); c.fill();
        c.fillStyle = '#fff3d6'; rr(c, -5.9, -9, 11.8, 5.4, 2.4); c.fill();
        c.strokeStyle = 'rgba(236,248,250,0.92)'; c.lineWidth = 1.2; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); c.moveTo(-6, -8); c.lineTo(-4.9, 7.2); c.quadraticCurveTo(-4.7, 9.7, -2.4, 9.7); c.lineTo(2.4, 9.7); c.quadraticCurveTo(4.7, 9.7, 4.9, 7.2); c.lineTo(6, -8); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.42)'; rr(c, -3.5, -2.5, 1.3, 9.5, 0.6); c.fill();
      } else if (id === 'hose') {           // a coil of hose and a brass nozzle, dripping
        c.strokeStyle = '#3f8a4a'; c.lineWidth = 2.8; disc(c, -2.5, 2.5, 6.2); c.stroke(); disc(c, -2.5, 2.5, 2.6); c.stroke();
        c.lineCap = 'round'; c.beginPath(); c.moveTo(3.7, 1); c.quadraticCurveTo(7.5, -2.5, 6.8, -6.5); c.stroke();
        c.fillStyle = '#d9b450'; rr(c, 4.4, -11.7, 4.8, 6, 2); c.fill(); c.fillStyle = '#a8862e'; c.fillRect(4.6, -8.2, 4.4, 1.1);
        c.fillStyle = '#f0b440'; disc(c, 7.6, -13.4, 1.4); c.fill();
      } else if (id === 'slops') {          // a tin bucket, brim full
        c.strokeStyle = '#8e9ba1'; c.lineWidth = 1.4; c.beginPath(); c.arc(0, -3, 7, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
        c.fillStyle = '#aab6bb'; K.soft(c, [-7.6, -3.4, -5.7, 9.2, 5.7, 9.2, 7.6, -3.4], [0.5, 2.8, 2.8, 0.5]); c.fill();
        c.fillStyle = '#7d898e'; rr(c, -8.2, -4.8, 16.4, 3, 1.5); c.fill(); c.fillRect(-6.4, 3, 12.8, 1.4);
        c.fillStyle = '#e8a634'; oval(c, 0, -4.8, 6.3, 1.5); c.fill();
        c.fillStyle = '#fff3d6'; disc(c, -3, -5.5, 1.6); c.fill(); disc(c, 2.6, -5.3, 1.3); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.4)'; rr(c, -4.6, -1.5, 1.3, 8.5, 0.6); c.fill();
      } else if (id === 'line') {           // a coil of beer line and a hook
        c.strokeStyle = '#e8a634'; c.lineWidth = 2.2; disc(c, -2.5, 2.5, 6.2); c.stroke(); disc(c, -2.5, 2.5, 3); c.stroke();
        c.strokeStyle = 'rgba(255,243,214,0.7)'; c.lineWidth = 0.8; disc(c, -2.5, 2.5, 6.2); c.stroke();
        c.strokeStyle = '#cfd6d9'; c.lineWidth = 1.9; c.lineCap = 'round'; c.beginPath(); c.moveTo(3.2, -2.5); c.lineTo(6.5, -8.5); c.stroke();
        c.beginPath(); c.arc(4.6, -9.6, 2.2, 0, Math.PI * 1.25, true); c.stroke();
      } else if (id === 'turret') {
        c.save(); c.scale(0.72, 0.72); c.translate(0, 6); tapArt(c, '#d2452f', 1); c.restore();
      } else if (id === 'magnet') {
        c.save(); c.scale(1.15, 1.15); magArt(c, 0); c.restore();
      } else if (id === 'pie') {
        c.save(); c.scale(1.2, 1.2); pieArt(c); c.restore();
      } else if (id === 'bat') {
        c.save(); c.rotate(-0.785); batArt(c); c.restore();
      } else if (id === 'punch') {
        fistArt(c);
      } else if (id === 'curry') {
        curryArt(c);
      } else if (id === 'bin') {
        binArt(c);
      } else if (id === 'wasp') {          // a wasp facing right, sting to the left, wings up (flap: how far open they are)
        c.fillStyle = 'rgba(222,238,246,0.8)'; oval(c, -1.5, -5.6 - 1.4 * flap, 4.6, 2.2 + 1.4 * flap); c.fill(); oval(c, 2.6, -5.2 - 1.1 * flap, 3.6, 1.8 + 1.1 * flap); c.fill();
        c.fillStyle = '#2a1c12'; K.soft(c, [-8, -1.7, -12.4, -0.5, -12.4, 1.1, -8, 2.3], [0.4, 0.8, 0.8, 0.4]); c.fill();
        c.save(); oval(c, -2.2, 0.4, 7, 4.4); c.clip();
        c.fillStyle = '#f2c230'; c.fillRect(-10, -5, 15, 11);
        c.fillStyle = '#2a1c12'; c.fillRect(-6.6, -5, 1.9, 11); c.fillRect(-3, -5, 1.9, 11); c.fillRect(0.6, -5, 1.6, 11);
        c.restore();
        c.fillStyle = '#2a1c12'; disc(c, 6.8, -0.2, 3.3); c.fill();
        c.fillStyle = '#d2452f'; disc(c, 7.9, -1.1, 1.1); c.fill();
        c.strokeStyle = '#2a1c12'; c.lineWidth = 0.9; c.lineCap = 'round'; c.beginPath(); c.moveTo(7.8, -3.2); c.lineTo(10.4, -6.2); c.stroke();
      } else if (id === 'brolly') {        // a beer garden brolly, up: a striped canopy on a pole
        c.strokeStyle = '#d8dde0'; c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -7); c.lineTo(0, 10); c.stroke();
        brollyTop(c, 0, -5, 11, '#2f8f6a');
      } else if (id === 'spit') {          // a short wooden peashooter, shells coming out of the end
        c.save(); c.rotate(-0.25);
        c.fillStyle = '#9a6a38'; rr(c, -9, -2.2, 13, 4.4, 2); c.fill();
        c.fillStyle = '#c99a5e'; rr(c, -9, -2.2, 13, 1.6, 0.8); c.fill();
        c.fillStyle = '#5a3a1a'; rr(c, 3, -2.8, 2.2, 5.6, 1); c.fill();
        c.restore();
        c.fillStyle = '#e6c58a'; [[8, -4.5, 1.9], [11.5, -6.8, 1.6], [10.5, -2.2, 1.4]].forEach(function (p) { c.beginPath(); c.ellipse(p[0], p[1], p[2] * 1.4, p[2], 0.6, 0, Math.PI * 2); c.fill(); });
        c.strokeStyle = 'rgba(120,80,30,0.6)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(7, -4.5); c.lineTo(9, -4.5); c.stroke();
      } else if (id === 'rumble') {        // a jukebox, lit up, a note coming off it
        c.fillStyle = '#7a4a26'; K.soft(c, [-7.6, 9.8, -7.6, -10.6, 7.6, -10.6, 7.6, 9.8], [2.4, 7.4, 7.4, 2.4]); c.fill();
        c.strokeStyle = '#ff9a2e'; c.lineWidth = 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-5.4, 7.8); c.lineTo(-5.4, -2.5); c.quadraticCurveTo(-5.4, -8.4, 0, -8.4); c.quadraticCurveTo(5.4, -8.4, 5.4, -2.5); c.lineTo(5.4, 7.8); c.stroke();
        c.fillStyle = '#8ad0ff'; rr(c, -3.3, -5.4, 6.6, 4.2, 1.6); c.fill();
        c.fillStyle = '#2a1c12'; rr(c, -3.5, 0.6, 7, 7, 1.2); c.fill();
        c.strokeStyle = '#a07040'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-3, 2.6); c.lineTo(3, 2.6); c.moveTo(-3, 4.4); c.lineTo(3, 4.4); c.moveTo(-3, 6.2); c.lineTo(3, 6.2); c.stroke();
        c.fillStyle = '#ffd27a'; disc(c, 9.4, -5.2, 1.8); c.fill(); rr(c, 10.2, -11.7, 1.1, 6.8, 0.5); c.fill(); rr(c, 10.2, -11.7, 3, 1.6, 0.8); c.fill();
      } else if (id === 'stink') {
        c.fillStyle = '#6f8f2e'; rr(c, -4.2, -3, 8.4, 11, 3.5); c.fill(); rr(c, -1.7, -9, 3.4, 7, 1.4); c.fill();
        c.fillStyle = '#4a3a22'; rr(c, -2.2, -11, 4.4, 2.8, 1); c.fill();
        c.fillStyle = '#c8d98a'; rr(c, -3.2, 0.5, 6.4, 3.6, 1); c.fill();
        c.fillStyle = '#4c6420'; rr(c, -1.8, 1.6, 3.6, 1.3, 0.6); c.fill();
        c.strokeStyle = '#9fd36a'; c.lineWidth = 1.2; c.lineCap = 'round'; c.beginPath();
        c.moveTo(5.5, -5); c.quadraticCurveTo(7.8, -8, 5.5, -11.5); c.moveTo(8.5, -1.5); c.quadraticCurveTo(10.6, -4.5, 8.5, -8); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.3)'; rr(c, -2.9, -1.5, 1.3, 7.5, 0.6); c.fill();
      } else if (id === 'shelf') {
        c.fillStyle = '#b8894e'; rr(c, -10.5, -3.2, 21, 6.4, 3.2); c.fill();
        c.fillStyle = 'rgba(255,232,186,0.45)'; rr(c, -8.5, -2.8, 17, 2.2, 1.1); c.fill();
        c.fillStyle = 'rgba(60,36,14,0.6)'; disc(c, -7.5, 0.4, 1.3); c.fill(); disc(c, 7.5, 0.4, 1.3); c.fill();
      }
    }
    // a beer tap on its base plate: a steel column and spout, the handle in a squad's colour
    function tapArt(c, col, face) {
      c.fillStyle = '#4c5256'; rr(c, -8.5, 2, 17, 6, 2); c.fill();
      c.fillStyle = '#c9d1d5'; rr(c, -3, -10, 6, 13, 2); c.fill();
      c.fillStyle = '#eef3f5'; rr(c, -2, -9, 1.6, 11, 0.8); c.fill();
      c.fillStyle = '#b4bec3'; rr(c, face > 0 ? 1 : -9, -8.5, 8, 3.4, 1.5); c.fill();
      rr(c, face > 0 ? 6.2 : -8.2, -8.2, 2, 6.2, 1); c.fill();
      c.fillStyle = col; rr(c, -2.3, -21, 4.6, 11.5, 2.2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.4)'; rr(c, -1.4, -20, 1.2, 8, 0.6); c.fill();
      c.fillStyle = '#2a1c12'; rr(c, -2.6, -11, 5.2, 2.4, 1); c.fill();
    }
    // a horseshoe fridge magnet: red to pull, blue to push, with steel tips
    function magArt(c, push) {
      c.lineWidth = 4.6; c.strokeStyle = push ? '#3f7fd6' : '#d2452f'; c.lineCap = 'butt';
      c.beginPath(); c.moveTo(-6, 5); c.lineTo(-6, -1); c.arc(0, -1, 6, Math.PI, 0, false); c.lineTo(6, 5); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, -1, 6.6, Math.PI * 1.15, Math.PI * 1.6, false); c.stroke();
      c.fillStyle = '#d7dde0'; K.soft(c, [-8.3, 4.5, -3.7, 4.5, -3.7, 8.4, -8.3, 8.4], [0.2, 0.2, 1.6, 1.6]); c.fill(); K.soft(c, [3.7, 4.5, 8.3, 4.5, 8.3, 8.4, 3.7, 8.4], [0.2, 0.2, 1.6, 1.6]); c.fill();
    }
    // the bat from under the bar, lying along: a taped grip at the left, a brass band, a fat dark barrel
    function batArt(c) {
      c.fillStyle = '#7a4520'; c.beginPath(); c.moveTo(-10, -1.3); c.lineTo(-3, -1.4); c.quadraticCurveTo(3, -3.4, 8.6, -3.5); c.quadraticCurveTo(12, -3.4, 12, 0); c.quadraticCurveTo(12, 3.4, 8.6, 3.5); c.quadraticCurveTo(3, 3.4, -3, 1.4); c.lineTo(-10, 1.3); c.closePath(); c.fill();
      c.fillStyle = '#a5672f'; c.beginPath(); c.moveTo(-3, -1); c.quadraticCurveTo(3, -2.8, 8.6, -2.8); c.quadraticCurveTo(10.6, -2.6, 11, -1.2); c.quadraticCurveTo(4, -1.2, -3, -0.3); c.closePath(); c.fill();
      c.fillStyle = '#d9b450'; c.fillRect(3.6, -3.1, 1.9, 6.2);
      c.fillStyle = '#ece2c8'; rr(c, -11, -1.7, 6.6, 3.4, 1); c.fill(); c.fillStyle = '#b9a988'; c.fillRect(-9.2, -1.7, 0.8, 3.4); c.fillRect(-7, -1.7, 0.8, 3.4);
      c.fillStyle = '#7a4520'; rr(c, -12.4, -2.4, 2.2, 4.8, 1); c.fill();
    }
    // a knuckle sandwich: a fist, held up, between two slices
    function fistArt(c) {
      c.fillStyle = '#c98a3c'; rr(c, -9.6, 4.4, 19.2, 4.6, 2.2); c.fill(); c.fillStyle = '#f3deb0'; rr(c, -9, 3.6, 18, 3, 1.4); c.fill();
      c.fillStyle = '#fff6e2'; rr(c, -7, -7.6, 14, 12, 4.4); c.fill();
      c.fillStyle = '#2a1c12'; [-3.6, 0, 3.6].forEach(function (x) { c.fillRect(x - 0.5, -7, 1, 4.6); }); c.fillRect(-5.8, -2, 9, 1);
      c.fillStyle = '#fff6e2'; rr(c, 0.8, -3, 7.2, 4.2, 2); c.fill(); c.strokeStyle = '#2a1c12'; c.lineWidth = 1; rr(c, 0.8, -3, 7.2, 4.2, 2); c.stroke();
      c.fillStyle = '#c98a3c'; K.soft(c, [-9.8, -7.4, -9.4, -13.2, 9.4, -13.2, 9.8, -7.4], [1.2, 4.6, 4.6, 1.2]); c.fill(); c.fillStyle = '#f3deb0'; rr(c, -9.6, -9, 19.2, 2.4, 1.2); c.fill();
    }
    // a vindaloo blast: a ball of fire coming off two open hands
    function curryArt(c) {
      c.fillStyle = '#e2452a'; K.soft(c, [12.6, -8.8, 2, -8.8, -5.4, -12.6, -7.4, -10.6, -4.2, -7.2, -10.6, -8.4, -11.8, -6, -4.6, -1.4, -4.4, 7.4, 12.6, 7.4], [7.8, 5, 1.5, 1.5, 1.2, 1.5, 1.5, 3, 7.4, 7.8]); c.fill();
      c.fillStyle = '#ff9a2c'; disc(c, 4.4, -0.8, 5.7); c.fill(); c.fillStyle = '#ffe88a'; disc(c, 5.4, -0.8, 3); c.fill();
      c.fillStyle = '#fff6e2'; [[-7.6, 1.6, -0.5], [-3.6, 9.2, 0.35]].forEach(function (h) { c.save(); c.translate(h[0], h[1]); c.rotate(h[2]); rr(c, -4.4, -2.6, 8.4, 5.2, 2.5); c.fill(); rr(c, 1.6, -4.6, 2.5, 5, 1.2); c.fill(); c.restore(); });
    }
    // a pork pie: golden crust, a crimped lid with a steam hole
    function pieArt(c) {
      c.fillStyle = '#c98a3c'; rr(c, -7, -4, 14, 10.5, 3); c.fill();
      c.fillStyle = '#a86e2c'; c.fillRect(-7, 4, 14, 1.4);
      c.fillStyle = '#e4ad5e'; oval(c, 0, -4, 7.5, 2.7); c.fill();
      c.fillStyle = '#b5782f'; for (var k = -6; k <= 6; k += 2.4) { disc(c, k, -4 + Math.abs(k) * 0.04, 1); c.fill(); }
      c.fillStyle = '#7a4c1c'; oval(c, 0, -4.4, 1.3, 0.7); c.fill();
      c.fillStyle = 'rgba(255,240,200,0.35)'; rr(c, -5.2, -1.2, 1.8, 5.6, 0.9); c.fill();
    }
    // a wheelie bin, lid shut
    function binArt(c) {
      c.fillStyle = '#2f6b3a'; K.soft(c, [-7.4, -6.4, -6.1, 8.9, 6.1, 8.9, 7.4, -6.4], [0.6, 2.4, 2.4, 0.6]); c.fill();
      c.fillStyle = '#25552e'; rr(c, -8.6, -9.2, 17.2, 3.8, 1.6); c.fill();
      c.fillStyle = '#1b2a20'; rr(c, 4.6, -11, 4.4, 2.6, 1); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.16)'; rr(c, -4.6, -4, 1.6, 11, 0.8); c.fill();
      c.fillStyle = '#e9e4d0'; rr(c, -2.3, -1.1, 4.6, 2.7, 0.9); c.fill();
      c.fillStyle = '#161616'; disc(c, -4.6, 9.2, 2.5); c.fill(); disc(c, 4.6, 9.2, 2.5); c.fill();
      c.fillStyle = '#777'; disc(c, -4.6, 9.2, 0.9); c.fill(); disc(c, 4.6, 9.2, 0.9); c.fill();
    }
    // a tap turret where it stands: the tap in its squad's colour, what it has left over it
    function turretThing(c, w, t, now) {
      var col = colOf(t.own), shake = t.salvo > 0 ? Math.sin(now / 25) * 0.8 : 0;
      c.save(); c.translate(t.x + shake, t.y - 8 + 3); inked(c, 'tap' + col + t.face, function (x) { tapArt(x, col, t.face); }, 12, 23, 1.4); c.restore();
      if (t.hp < G.TU.hp) { c.textAlign = 'center'; label(c, String(t.hp), t.x, t.y - 30, '#ffffff', 9); }
    }
    // a fridge magnet stuck in the air, its pull shown as rings drawing in (or pushing out)
    function magnetThing(c, w, m, now) {
      var k, R0 = G.MAG_R, col = m.push ? '120,170,255' : '255,130,110';
      c.lineWidth = 1.4;
      for (k = 0; k < 3; k++) {
        var f = ((now / 1600) + k / 3) % 1, rad = R0 * (m.push ? f : 1 - f);
        c.strokeStyle = 'rgba(' + col + ',' + (0.22 * Math.sin(f * Math.PI)).toFixed(3) + ')'; disc(c, m.x, m.y, Math.max(2, rad)); c.stroke();
      }
      c.setLineDash([3, 7]); c.strokeStyle = 'rgba(' + col + ',0.16)'; disc(c, m.x, m.y, R0); c.stroke(); c.setLineDash([]);
      c.save(); c.translate(m.x, m.y + Math.sin(now / 400 + m.x) * 1.2); c.scale(1.35, 1.35); inked(c, 'mag' + (m.push ? 1 : 0), function (x) { magArt(x, m.push); }, 10, 10, 1.1); c.restore();
    }
    // a stink bomb's cloud: its puffs run together into one, painted solid on a sheet of its own and laid over thin
    var fug = null;
    function gasCloud(c, w, now) {
      var list = w.gas || [], P = [], i, g, age, z = view.z;
      if (!list.length) { return; }
      for (i = 0; i < list.length; i++) { g = list[i]; age = 1 - g.t / G.GAS.t; P.push(g.x + Math.sin(i * 1.7 + g.t / 23) * 2, g.y + Math.sin(i * 2.3 + beat(now) * 0.4) * 1.4, G.GAS.r * (0.62 + 0.4 * age) * Math.min(1, g.t / 45)); }
      fug = fug || document.createElement('canvas');
      if (fug.width !== VW || fug.height !== VH) { fug.width = VW; fug.height = VH; }
      var x = fug.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, VW, VH); x.setTransform(z, 0, 0, z, -view.x * z, -view.y * z); E.gas(x, P, beat(now));
      c.save(); c.globalAlpha = 0.74; c.drawImage(fug, view.x, view.y, VW / z, VH / z); c.restore();
    }
    /* A brolly canopy: scalloped, in alternate panels of the squad colour and cream, with a finial.
       cx, cy: the middle of its bottom edge; hw: half its width. */
    function brollyTop(c, cx, cy, hw, col) {
      var k, n = 6, h = hw * 0.62;
      c.save(); c.translate(cx, cy);
      for (k = 0; k < n; k++) {
        var x0 = -hw + (2 * hw) * k / n, x1 = -hw + (2 * hw) * (k + 1) / n;
        c.fillStyle = k % 2 ? '#f3ead2' : col;
        c.beginPath(); c.moveTo(0, -h);
        if (k) { c.lineTo(x0, 0); } else { c.lineTo(x0 + hw * 0.1, -hw * 0.09); c.quadraticCurveTo(x0 - hw * 0.05, 0, x0 + hw * 0.08, hw * 0.03); }          // the two outside corners rounded off
        if (k < n - 1) { c.quadraticCurveTo((x0 + x1) / 2, hw * 0.16, x1, 0); } else { c.quadraticCurveTo((x0 + x1) / 2, hw * 0.13, x1 - hw * 0.08, hw * 0.03); c.quadraticCurveTo(x1 + hw * 0.05, 0, x1 - hw * 0.1, -hw * 0.09); }
        c.closePath(); c.fill();
      }
      c.strokeStyle = hw > 15 ? Art.INK : 'rgba(40,28,14,0.45)'; c.lineWidth = hw > 15 ? 1.4 : 0.8; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-hw, 0);
      if (hw > 15) { for (k = 0; k < n; k++) { c.quadraticCurveTo(-hw + (2 * hw) * (k + 0.5) / n, hw * 0.16, -hw + (2 * hw) * (k + 1) / n, 0); } c.moveTo(-hw, 0); }
      c.quadraticCurveTo(-hw * 0.4, -h * 1.05, 0, -h); c.quadraticCurveTo(hw * 0.4, -h * 1.05, hw, 0); c.stroke();
      c.fillStyle = '#d8dde0'; disc(c, 0, -h - 1.2, 1.5); c.fill();
      c.restore();
    }
    // a snack under its brolly: the pole from its hand, the canopy leaning the way it drifts
    function brollyOver(c, w, o, now) {
      var lean = Math.max(-0.45, Math.min(0.45, (o.ground ? 0 : o.vx) / 220)), sway = o.ground ? 0 : Math.sin(now / 260 + o.x * 0.01) * 0.05;
      c.save(); c.translate(o.x + o.face * 8.6, o.y - 3.4); c.rotate(lean + sway - o.face * 0.2);
      c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 5); c.lineTo(0, -29); c.strokeStyle = Art.INK; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = '#d8dde0'; c.lineWidth = 1.6; c.stroke();
      brollyTop(c, 0, -27, 21, colOf(o.sq));
      c.restore();
    }
    // is this spot on the picture, or near it?
    function seen(x, y, m) { return x > view.x - m && x < view.x + VW / view.z + m && y > view.y - m && y < view.y + VH / view.z + m; }
    // a spirit cask stood on end. Lit, it swells, smokes and flashes.
    function caskThing(c, w, k, now) {
      if (!seen(k.x, k.y, 60)) { return; }
      var lit = k.fuse > 0, n = beat(now);
      if (lit && n % 2) { c.fillStyle = 'rgba(255,150,60,0.3)'; disc(c, k.x, k.y - G.CASK.H / 2, G.CASK.H * 1.15); c.fill(); }
      if (!lit) { K.stamp(c, 'cask', k.x, k.y, [-G.CASK.W - 6, -G.CASK.H - 6, G.CASK.W + 6, 5], function (g) { E.cask(g, G.CASK.W, G.CASK.H, false, 0); }); return; }
      c.save(); c.translate(k.x, k.y); c.rotate([0.07, -0.07, 0.04][n % 3]); E.cask(c, G.CASK.W, G.CASK.H, true, n); c.restore();
      if (lit && Math.random() < 0.3) { bit({ k: 'dot', s: 'spark', x: k.x, y: k.y - G.CASK.H - 4, vx: (Math.random() - 0.5) * 90, vy: -60 - Math.random() * 60, r: 1.5, col: '#ffd24a', life: 0, max: 0.4, grav: 260 }); }
    }
    // the beer line from the snack on it, round any corners, up to where it caught
    function ropeLine(c, w) {
      for (var i = 0; i < w.chars.length; i++) {
        var o = w.chars[i], r = o.rope;
        if (!r || !o.alive) { continue; }
        c.lineCap = 'round'; c.lineJoin = 'round';
        var P = r.pts.concat([[r.ax, r.ay]]), j, k;          // from where it caught, round every corner it bends at, down to the snack
        for (k = 0; k < 3; k++) {
          c.beginPath(); c.moveTo(P[0][0], P[0][1]);
          for (j = 1; j < P.length; j++) { c.lineTo(P[j][0], P[j][1]); }
          c.lineTo(o.x, o.y - 2); c.lineWidth = [4.4, 2.2, 0.7][k]; c.strokeStyle = [K.INK, '#f0a92e', '#ffe7a8'][k];
          if (k === 2) { c.save(); c.translate(-0.5, -0.5); c.stroke(); c.restore(); } else { c.stroke(); }
        }
        disc(c, P[0][0], P[0][1], 3); K.put(c, '#cfd6d9', 1.4);
      }
    }
    // the runaway pork pie: trotting on little legs, or flying nose first with a trail of steam
    function pieThing(c, w, p, now) {
      c.save(); c.translate(p.x, p.y);
      if (p.mode === 0) {
        var ph = Math.sin(now / 55), dir = p.dir;
        c.strokeStyle = '#5a3a1a'; c.lineWidth = 1.6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-3, 5); c.lineTo(-3 + ph * 2.2, 8.5); c.moveTo(3, 5); c.lineTo(3 - ph * 2.2, 8.5); c.stroke();
        c.translate(0, p.air ? 0 : Math.abs(ph) * -1.2);
        inked(c, 'pie', pieArt, 9, 9, 1.4);
        c.fillStyle = '#ffffff'; disc(c, dir * 3, 0.6, 1.5); c.fill(); disc(c, dir * 5.8, 0.6, 1.3); c.fill();
        c.fillStyle = '#1d1208'; disc(c, dir * 3.5, 0.8, 0.7); c.fill(); disc(c, dir * 6.2, 0.8, 0.6); c.fill();
      } else {
        c.rotate(Math.atan2(p.vy, p.vx) + Math.PI / 2);
        inked(c, 'pie', pieArt, 9, 9, 1.4);
        if (Math.random() < 0.7) { bit({ k: 'dot', x: p.x - p.vx * 0.03, y: p.y - p.vy * 0.03, vx: -p.vx * 0.2 + (Math.random() - 0.5) * 30, vy: -p.vy * 0.2 + (Math.random() - 0.5) * 30, r: 2.2, col: Math.random() < 0.5 ? '#fff3d6' : '#ffb23a', life: 0, max: 0.4, grav: 0 }); }
      }
      c.restore();
      c.textAlign = 'center'; label(c, String(Math.max(0, Math.ceil((G.PIE_T - p.t) / G.TPS))), p.x, p.y - 16, '#ffd27a', 11);
    }
    // a bottle top in the hand or on the rack, wide awake
    function capArt(c, col) { c.save(); c.scale(0.76, 0.76); E.mine(c, col, 'watch', 1, 3); c.restore(); }
    /* A bottle top on the floor, stood on its edge so it can be seen, in its squad's colour (gold if it
       is nobody's). It dozes until it has set itself, then watches whoever is nearest; fizzing, it
       froths, flashes and hops about. */
    // the drawing of one, kept: it only has a few (blinking, breathing, or the two it flashes between)
    function capPic(c, col, mood, look, n) {
      var m = mood === 'watch' ? (n % 29 ? 1 : 0) : mood === 'doze' ? (n % 12 > 5 ? 6 : 0) : n % 2;
      K.stamp(c, 'cap' + col + mood + look + m, 0, 0, [-11, -11, 11, 11], function (g) { E.mine(g, col, mood, look, m); });
    }
    function bottleTop(c, w, m, now) {
      if (!seen(m.x, m.y, 40)) { return; }
      var col = m.own >= 0 ? colOf(m.own) : '#d9a441', fizz = m.fuse > 0, n = beat(now) + Math.round(m.x), y = m.y - 7.2, look = 0, bd = 260, k, o;
      if (!m.rest) { c.save(); c.translate(m.x, m.y - 5.5); c.rotate((m.a || 0) * Math.PI / 180); capPic(c, col, fizz ? 'panic' : 'doze', 0, n); c.restore(); return; }      // tumbling: turned as the game has it
      for (k = 0; k < w.chars.length; k++) { o = w.chars[k]; if (o.alive && Math.abs(o.x - m.x) < bd && Math.abs(o.y - m.y) < 200) { bd = Math.abs(o.x - m.x); look = bd < 8 ? 0 : o.x > m.x ? 1 : -1; } }
      if (fizz) { y -= [0, 3.4, 1.4, 2.6][n % 4]; if (n % 2) { c.fillStyle = 'rgba(255,90,50,0.32)'; disc(c, m.x, y, 14); c.fill(); } }          // hopping (the same whatever is left on it)
      c.save(); c.translate(m.x, y); if (fizz) { c.rotate([0.2, -0.16, 0.1, -0.22][n % 4]); } capPic(c, col, fizz ? 'panic' : m.arm > 0 ? 'doze' : 'watch', look, n); if (fizz) { E.froth(c, n); } c.restore();
      if (fizz && Math.random() < 0.3) { bit({ k: 'dot', x: m.x + (Math.random() - 0.5) * 8, y: y - 9, vx: (Math.random() - 0.5) * 60, vy: -70 - Math.random() * 50, r: 1.6, col: '#fffaf0', life: 0, max: 0.4, grav: 220 }); }
    }
    var flap = 1;            // how far open a wasp's wings are drawn: wide open on the rack, beating in the air
    var POSE = { cork: -0.5, fizz: 0.3, bank: 0.3, darts: 0.95, shelf: -0.25, bell: 0.18, pints: 0.12, slops: -0.12, stink: 0.25, bin: -0.1 };
    /* It is painted once, big, to see how much room it takes, then set in the middle of its square as
       large as fits (but a small thing stays a bit smaller than a big one). px: how many pixels across. */
    var FIT = {};
    function icon(id, px) {
      var c = document.createElement('canvas'), x = c.getContext('2d'), n = px || 96, f = FIT[id], i, d, s;
      function pose(g) { g.rotate(POSE[id] || 0); inkArt(g, id, id === 'cap' ? 0.4 : 1.5); }
      if (!f) {
        var t = document.createElement('canvas'), g = t.getContext('2d', { willReadFrequently: true }), x0 = 160, x1 = 0, y0 = 160, y1 = 0; t.width = 160; t.height = 160;
        g.translate(80, 80); g.scale(3, 3); pose(g); d = g.getImageData(0, 0, 160, 160).data;
        for (i = 0; i < 25600; i++) { if (d[i * 4 + 3] > 40) { x0 = Math.min(x0, i % 160); x1 = Math.max(x1, i % 160); y0 = Math.min(y0, i / 160 | 0); y1 = Math.max(y1, i / 160 | 0); } }
        f = FIT[id] = x1 > x0 ? { x: ((x0 + x1 + 1) / 2 - 80) / 3, y: ((y0 + y1 + 1) / 2 - 80) / 3, s: Math.min(1.12, 23 / (Math.max(x1 - x0, y1 - y0) / 3 + 0.4)) } : { x: 0, y: 0, s: 0.86 };
      }
      c.width = n; c.height = n; c.setAttribute('aria-hidden', 'true');
      x.imageSmoothingQuality = 'high'; s = n / 24 * f.s; x.translate(n / 2, n / 2); x.scale(s, s); x.translate(-f.x, -f.y);
      pose(x);
      return c;
    }
    // a small picture of one of the cellars for the start menu: an example, since each match lays it out afresh
    function thumb(map) {
      if (thumbs[map]) { return thumbs[map]; }
      var c = document.createElement('canvas'), x = c.getContext('2d'), TW = 300, TH = 112, px, py;
      c.width = TW; c.height = TH; c.setAttribute('aria-hidden', 'true');
      var Md = map >= 0 ? G.mapDef(map) : null, theme = Md && THEME[Md.theme] ? Md.theme : 'cellar', Tm = THEME[theme], FL = FLOODS[Tm.flood], sm = TW / G.W;
      x.save(); x.translate(0, TH - G.H * sm); x.scale(sm, sm); K.back(x, theme, G.W, G.H); if (theme === 'garden') { K.clouds(x, G.W, 0); }
      if (Md) { K.mid(x, theme, SCENERY[Md.id] || Md.id, G.W, G.H, K.dice(map * 977 + 5)); }
      x.restore();
      if (!Md) {
        x.fillStyle = K.INK; x.fillRect(0, TH - 19, TW, 19); x.fillStyle = FL.line; x.fillRect(0, TH - 17, TW, 4); x.fillStyle = FL.top; x.fillRect(0, TH - 13, TW, 13);
        x.font = '700 64px "Zilla Slab", Georgia, serif'; x.textAlign = 'center'; x.lineJoin = 'round'; x.lineWidth = 7; x.strokeStyle = K.INK; x.strokeText('?', TW / 2, 76); x.fillStyle = '#fff6dc'; x.fillText('?', TW / 2, 76);
      } else {
        var m = G.makeMask(20261215 + map * 977, map, 0), sc = Md.W / TW, top = TH - Md.H / sc, img = x.getImageData(0, 0, TW, TH), d = img.data, PC = { 1: [196, 132, 72], 2: [122, 82, 54], 3: [92, 158, 62], 4: [214, 158, 92], 5: [226, 138, 78], 6: [209, 122, 68], 7: [214, 158, 92], 8: [168, 160, 172], 9: [206, 84, 62] };
        var at = function (tx, ty) { var wy = Math.floor((ty - top) * sc), wx = Math.floor(tx * sc); return wy < 0 || wx < 0 || wx >= Md.W ? 0 : wy >= Md.H ? 1 : m[wy * Md.W + wx]; };
        for (py = Math.max(0, Math.floor(top)); py < TH; py++) {
          for (px = 0; px < TW; px++) {
            if (!at(px, py)) { continue; }
            var i = (py * TW + px) * 4, v = m.prop ? m.prop[Math.floor((py - top) * sc) * Md.W + Math.floor(px * sc)] : 0, col = v ? PC[v] || PC[1] : !at(px, py - 3) ? Tm.top : !at(px, py - 12) ? Tm.soil : Tm.mid;
            if (!at(px - 1, py) && px || !at(px + 1, py) && px < TW - 1 || !at(px, py - 1) || !at(px, py + 1)) { col = [38, 20, 15]; }
            d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
          }
        }
        x.putImageData(img, 0, 0);
        py = TH - 40 / sc; x.fillStyle = K.INK; x.fillRect(0, py - 3, TW, TH); x.fillStyle = FL.line; x.fillRect(0, py - 1.6, TW, 3); x.fillStyle = FL.top; x.fillRect(0, py + 1.2, TW, TH);
      }
      thumbs[map] = c;
      return c;
    }
    function thing(c, w, p, now) {
      if (p.delay > 0) { return; }
      if (p.pie) { pieThing(c, w, p, now); return; }
      if (p.ball) {
        c.save(); c.translate(p.x, p.y); E.curry(c, p.vx, p.vy, Math.min(1, (p.age + 3) / 7), beat(now)); c.restore();
        if (Math.random() < 0.55) { bit({ k: 'dot', s: 'spark', x: p.x - p.vx * 0.03, y: p.y + (Math.random() - 0.5) * 9, vx: -p.vx * 0.12, vy: (Math.random() - 0.5) * 50, r: 1.5, col: '#ffcf6a', life: 0, max: 0.35, grav: 0 }); }
        return;
      }
      var id = p.bit ? 'bit' : G.WEAPONS[p.k].id, spin = (p.x + p.y) / 12;
      c.save(); c.translate(p.x, p.y);
      if (id === 'bit') { inked(c, 'bit', function (x) { x.fillStyle = '#d8b06a'; disc(x, 0, 0, 3); x.fill(); }, 4, 4, 1.2); }
      else {
        if (id === 'cork' || id === 'nuts' || id === 'darts') { c.rotate(Math.atan2(p.vy, p.vx)); }
        else if (id === 'bank') { c.rotate(3.1416 + Math.atan2(p.vx, p.vy) * -1); }
        else if (id === 'bell') { c.rotate(p.rest ? Math.sin(now / 60) * (p.fuse < 80 ? 0.5 : 0.12) : spin); }
        else if (id === 'pints') { c.rotate(Math.max(-0.7, Math.min(0.7, p.vx / 260)) + Math.sin(now / 90 + p.x) * 0.12); }
        else if (id === 'slops') { c.rotate(Math.sin(spin * 0.7) * 0.6); }
        else if (id === 'bin') { c.rotate(Math.sin(spin * 0.4) * 0.35 + (p.sm ? Math.sin(now / 50) * 0.2 : 0)); c.scale(1.5, 1.5); }
        else if (id === 'wasp') { c.rotate(Math.atan2(p.vy, p.vx)); if (p.vx < 0) { c.scale(1, -1); } c.scale(1.15, 1.15); flap = Math.sin(now / 14); }
        else { c.rotate(spin); }
        inkArt(c, id, 1.4); flap = 1;
      }
      c.restore();
      if (id === 'wasp') {
        if (Math.random() < 0.6) { bit({ k: 'dot', x: p.x - p.vx * 0.02, y: p.y - p.vy * 0.02, vx: 0, vy: 0, r: 1.3, col: '#ffe9a8', life: 0, max: 0.35, grav: 0 }); }
        var tg = p.ti >= 0 && w.chars[p.ti] && w.chars[p.ti].alive ? w.chars[p.ti] : null;
        if (tg && p.age >= G.HOME_WAIT) {          // the one it is after
          var pr = 15 + Math.sin(now / 90) * 2;
          c.strokeStyle = 'rgba(255,143,122,0.85)'; c.lineWidth = 1.6 / Math.max(view.z, 0.5); disc(c, tg.x, tg.y - 2, pr); c.stroke();
        }
      }
      if (p.fuse > 0) {
        c.textAlign = 'center'; label(c, String(Math.ceil(p.fuse / G.TPS)), p.x, p.y - 16, id === 'bell' && p.fuse < 80 ? '#ff8f7a' : '#ffd27a', 11);
        if (id === 'fizz' && Math.random() < 0.5) { bit({ k: 'dot', x: p.x, y: p.y - 8, vx: (Math.random() - 0.5) * 30, vy: -40, r: 1.6, col: '#ffffff', life: 0, max: 0.4, grav: 0 }); }
      }
    }
    function crate(c, o, now) {
      var sw = beat(now) % 4;
      if (!o.rest) { K.stamp(c, 'umbrella' + (sw === 3 ? 1 : sw), o.x, o.y, [-26, -50, 26, 2], function (g) { E.umbrella(g, sw); }); }            // it comes down gently
      K.stamp(c, 'crate' + (o.kind === 1), o.x, o.y, [-13, -15, 13, 12], function (g) { E.crate(g, o.kind === 1); });
    }
    /* A flame on the ground: a glow and three tongues, leaning with the draught, smaller as it burns
       down. In the air it is a ball with a tail. The flicker is only for looks: where it burns is the
       engine's business. */
    function flame(c, w, f, now) {
      if (!seen(f.x, f.y, 70)) { return; }
      var r = G.fireR(f), lean = Math.max(-1, Math.min(1, w.wind / 100)) * r * 0.55, j, n = beat(now), T = [], span = r * 1.8;
      c.fillStyle = 'rgba(255,150,50,0.09)'; disc(c, f.x, f.y - r * 0.4, r * (n % 2 ? 1.9 : 2.05)); c.fill(); disc(c, f.x, f.y - r * 0.4, r * 1.3); c.fill();
      /* Each tongue stands on the ground under it: its foot follows the surface at both sides and
         in the middle, and where there is no ground under one side (the flame is on a peak or a
         ledge) that side is drawn in until there is, or the tongue is left out. */
      [0, 2, 1].forEach(function (j2) {
        var x0 = f.x + (j2 - 1) * r * 0.6, h = r * (j2 === 1 ? 2.2 : 1.45), bw = r * (j2 === 1 ? 0.66 : 0.5), gc = groundAt(w, x0, f.y, span);
        if (gc === null) { return; }
        var xl = x0 - bw, xr = x0 + bw, gl = null, gr = null;
        for (j = 0; j < 4 && gl === null; j++) { gl = groundAt(w, xl, gc, span * 0.6); if (gl === null) { xl += bw * 0.25; } }
        for (j = 0; j < 4 && gr === null; j++) { gr = groundAt(w, xr, gc, span * 0.6); if (gr === null) { xr -= bw * 0.25; } }
        if (gl === null || gr === null || xr - xl < 2) { return; }
        T.push({ l: xl, gl: gl, r: xr, gr: gr, x: x0, gc: gc, h: h * Math.min(1, (xr - xl) / (bw * 2) + 0.25), lean: lean });
      });
      if (T.length) { E.flames(c, T, n, Math.round(f.x)); } else { c.save(); c.translate(f.x, f.y - 2); E.fireball(c, f.vx || 0, f.vy || 60, r * 0.42, n); c.restore(); }
      if (Math.random() < 0.07) { bit({ k: 'dot', s: 'spark', x: f.x + (Math.random() - 0.5) * r, y: f.y - r, vx: lean * 0.6 + (Math.random() - 0.5) * 12, vy: -40 - Math.random() * 30, r: 1.3, col: '#ffcf6a', life: 0, max: 0.8, grav: 0 }); }
      if (Math.random() < 0.016) { bit({ k: 'dot', s: 'cloud', x: f.x + lean, y: f.y - r * 2.1, vx: lean * 0.8, vy: -34, r: 2.6, col: '#7d716a', life: 0, max: 1, grav: 0 }); }
    }
    // the top of the ground at x, looking within span of y (up if y is in the ground, down if not): null if there is none
    function groundAt(w, x, y, span) {
      var k, ix = Math.round(x), iy = Math.round(y);
      if (G.solid(w, ix, iy)) { for (k = 0; k < span && G.solid(w, ix, iy - 1); k++) { iy--; } return k < span ? iy : null; }
      for (k = 0; k < span; k++) { if (G.solid(w, ix, iy + 1)) { return iy + 1; } iy++; }
      return null;
    }
    // what a knocked-out snack leaves: its empty glass, upside down, with a band in the squad's colour
    function empty(c, w, g) {
      var o = w.chars[g.ci], lean = g.rest ? 0 : Math.max(-0.7, Math.min(0.7, g.vx / 160));
      var band = colOf(o ? o.sq : 0), g0 = c;
      c.save(); c.translate(g.x, g.y); c.rotate(lean);
      K.stamp(c, 'glass' + band, 0, 0, [-9, -9, 9, 9], function (c) {
      c.fillStyle = 'rgba(214,236,240,0.5)'; c.strokeStyle = K.INK; c.lineWidth = 3.2; c.lineJoin = 'round';
      K.soft(c, [-4.3, -6, 4.3, -6, 6, 6.2, -6, 6.2], [2.8, 2.8, 2, 2]); c.stroke(); c.fill(); c.strokeStyle = '#e6f3f5'; c.lineWidth = 1; c.stroke();
      c.fillStyle = band; rr(c, -4.9, -1.6, 9.8, 3, 1.5); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, -2.8, -3.8, 1.5, 7.6, 0.75); c.fill();
      });
      g0.restore();
    }
    /* The flood. The top of it, with its waves and its head, is painted on a strip of its own once a beat,
       a little wider than the picture, and laid in place each frame; below that it is one flat colour. */
    var tide = { cv: null, key: '', x0: 0, x1: 0, q: 1 }, TIDE_UP = 22, TIDE_DOWN = 74, TIDE_OVER = 48;
    function flood(c, w, now) {
      var y = w.haz, x, x0 = view.x - 4, x1 = view.x + VW / view.z + 4, bot = Math.max(w.H, view.y + VH / view.z) + 20, FL = FLOODS[THEME[themeOf(w)].flood], n = beat(now), low = view.y + VH / view.z;
      if (w.walls) { x0 = Math.max(0, x0); x1 = Math.min(w.W, x1); }
      if (y - TIDE_UP < low && x1 > x0) {
        var q = Math.max(0.5, Math.ceil(view.z * cv.width / VW * 4 - 0.02) / 4), key = [w.seed, w.walls, THEME[themeOf(w)].flood, n, q].join();
        if (tide.key !== key || x0 < tide.x0 || x1 > tide.x1) {
          if (!tide.cv) { tide.cv = guard(document.createElement('canvas')); }
          tide.key = key; tide.q = q; tide.x0 = Math.floor(x0 / 12) * 12 - TIDE_OVER; tide.x1 = x1 + TIDE_OVER;
          if (w.walls) { tide.x0 = Math.max(0, tide.x0); tide.x1 = Math.min(w.W, tide.x1); }
          var tw = Math.ceil((tide.x1 - tide.x0) * q), th = Math.ceil((TIDE_UP + TIDE_DOWN) * q), g = tide.cv.getContext('2d');
          // the same sheet for as long as it is big enough
          if (tide.cv.width < tw || tide.cv.width > tw * 1.6 || tide.cv.height !== th) { tide.cv.width = tw + 40; tide.cv.height = th; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, tide.cv.width, th); }
          g.setTransform(q, 0, 0, q, -tide.x0 * q, TIDE_UP * q);
          E.flood(g, FL, 0, tide.x0 - 24, tide.x1 + 12, TIDE_DOWN + 4, calm ? 0 : now / 700, n);
        }
        c.save(); c.beginPath(); c.rect(x0, y - TIDE_UP, x1 - x0, TIDE_UP + bot); c.clip();
        c.drawImage(tide.cv, tide.x0, y - TIDE_UP, tide.cv.width / tide.q, tide.cv.height / tide.q);
        if (low > y + TIDE_DOWN - 1) { c.fillStyle = FL.low; c.fillRect(x0, y + TIDE_DOWN - 1, x1 - x0, bot - y); }
        c.restore();
      }
      c.beginPath();
      for (x = 0; x < Math.round(14 * w.W / 960); x++) {          // bubbles coming up
        var bx = (x * 71 + 30) % w.W + Math.sin(now / 500 + x) * 3, by = w.H - ((now / 28 + x * 53) % Math.max(20, w.H - y - 10)), br = 1.8 + (x % 3);
        if (by < y + 14 || by > low + 6 || bx < x0 - 6 || bx > x1 + 6) { continue; }
        c.moveTo(bx + br, by); c.arc(bx, by, br, 0, 6.2832);
      }
      c.strokeStyle = FL.fizz; c.lineWidth = 1.4; c.stroke();
    }
    function aim(c, w, now) {
      var o = w.chars[w.cur.ch], wp = G.WEAPONS[w.wp], i, cur = S.cursor;
      if (!o.alive || w.ph !== 'aim' || w.over || wp.kind === 'heal' || wp.kind === 'quake' || wp.kind === 'brolly' || w.steer || o.rope) { return; }
      if (wp.kind === 'homing') {          // the snack picked out (anyone can see it), and where a click would pick; the aim line follows as usual
        if (w.mark) {
          var mr = 13 + Math.sin(clk() / 120) * 2, mz = Math.max(view.z, 0.5);
          c.strokeStyle = '#ff8f7a'; c.lineWidth = 2 / mz; disc(c, w.mark[0], w.mark[1], mr); c.stroke();
          c.beginPath();
          [0, 1, 2, 3].forEach(function (q) { var ax = [1, 0, -1, 0][q], ay = [0, 1, 0, -1][q]; c.moveTo(w.mark[0] + ax * (mr - 4), w.mark[1] + ay * (mr - 4)); c.lineTo(w.mark[0] + ax * (mr + 6), w.mark[1] + ay * (mr + 6)); });
          c.stroke();
        }
        if (myTurn() && cur && !w.charging) {
          c.strokeStyle = 'rgba(255,210,122,0.55)'; c.lineWidth = 1.3 / view.z; disc(c, cur.x, cur.y, 8 / view.z); c.stroke();
        }
      }
      if (wp.kind === 'turret' || wp.kind === 'pie') {         // where it will go down
        if (myTurn()) {
          c.save(); c.globalAlpha = 0.45;
          if (wp.kind === 'turret') { c.translate(o.x + o.face * (R + 9), o.y - 5); tapArt(c, colOf(w.cur.sq), o.face); }
          else { c.translate(o.x + o.face * (R + 6), o.y); pieArt(c); }
          c.restore();
        }
        return;
      }
      if (wp.kind === 'punch') {           // straight up
        c.save(); c.translate(o.x + o.face * 9, o.y - 24 - 2 * (beat(now) % 6 < 3 ? 0 : 1));
        c.beginPath(); c.moveTo(-5.5, 1); c.lineTo(0, -5.5); c.lineTo(5.5, 1); c.moveTo(-5.5, 7); c.lineTo(0, 0.5); c.lineTo(5.5, 7);
        c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = K.INK; c.lineWidth = 4.6; c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.stroke(); c.restore();
        return;
      }
      if (wp.kind === 'mine') {            // where it will go down
        if (myTurn()) { c.save(); c.globalAlpha = 0.45; c.translate(o.x + o.face * (R + 9), o.y + R - 7.2); E.mine(c, colOf(w.cur.sq), 'doze', 0, 1); c.restore(); }
        return;
      }
      if (wp.kind === 'strike' || wp.kind === 'hop' || wp.kind === 'build' || wp.kind === 'magnet') {
        if (!myTurn() || !cur) { return; }
        if (wp.kind === 'magnet') {
          var far2 = (cur.x - o.x) * (cur.x - o.x) + (cur.y - o.y) * (cur.y - o.y) > wp.reach * wp.reach;
          c.strokeStyle = 'rgba(255,210,122,0.28)'; c.lineWidth = 1.2; c.setLineDash([4, 6]); disc(c, o.x, o.y, wp.reach); c.stroke(); c.setLineDash([]);
          c.globalAlpha = far2 ? 0.3 : 0.75; c.save(); c.translate(cur.x, cur.y); c.scale(1.35, 1.35); magArt(c, w.poleI); c.restore();
          c.strokeStyle = w.poleI ? 'rgba(120,170,255,0.3)' : 'rgba(255,130,110,0.3)'; disc(c, cur.x, cur.y, G.MAG_R); c.stroke(); c.globalAlpha = 1;
          return;
        }
        if (wp.kind === 'build') {
          var far = (cur.x - o.x) * (cur.x - o.x) + (cur.y - o.y) * (cur.y - o.y) > wp.reach * wp.reach;
          c.strokeStyle = 'rgba(255,210,122,0.28)'; c.lineWidth = 1.2; c.setLineDash([4, 6]); disc(c, o.x, o.y, wp.reach); c.stroke(); c.setLineDash([]);
          c.globalAlpha = far ? 0.3 : 0.7; plankArt(c, cur.x, cur.y, w.turnI); c.globalAlpha = 1;
          return;
        }
        c.strokeStyle = '#ffd27a'; c.lineWidth = 1.6 / view.z;
        disc(c, cur.x, cur.y, 9 / view.z); c.stroke();
        c.beginPath(); c.moveTo(cur.x - 14 / view.z, cur.y); c.lineTo(cur.x + 14 / view.z, cur.y); c.moveTo(cur.x, cur.y - 14 / view.z); c.lineTo(cur.x, cur.y + 14 / view.z); c.stroke();
        if (wp.kind === 'strike') {           // the way they come in, all the way from the top of the cellar (the draught is for the player to judge)
          var svx = (w.slantI - 1) * 150, sdrop = Math.max(10, cur.y - w.top), stf = (Math.sqrt(160 * 160 + 2 * G.GRAV * sdrop) - 160) / G.GRAV, st, sx0 = cur.x - svx * stf;
          c.setLineDash([5 / view.z, 6 / view.z]); c.globalAlpha = 0.7; c.beginPath(); c.moveTo(sx0, w.top);
          for (st = 1; st <= 16; st++) { var tt = stf * st / 16; c.lineTo(sx0 + svx * tt, w.top + 160 * tt + 0.5 * G.GRAV * tt * tt - (st === 16 ? 18 : 0)); }
          c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        }
        return;
      }
      var dx = G.cosDeg(w.elev) * o.face, dy = -G.sinDeg(w.elev);
      if (wp.kind === 'rope' && myTurn()) {          // where the line would catch, if it can
        var s2, rx = o.x, ry = o.y, hit2 = false;
        for (s2 = 0; s2 < G.ROPE.reach; s2 += 3) { rx += dx * 3; ry += dy * 3; if (G.solid(w, Math.round(rx), Math.round(ry))) { hit2 = s2 >= R; break; } }
        c.strokeStyle = hit2 ? 'rgba(240,180,64,0.85)' : 'rgba(240,180,64,0.25)'; c.lineWidth = 1.4; c.setLineDash([3, 5]);
        c.beginPath(); c.moveTo(o.x + dx * 12, o.y + dy * 12); c.lineTo(rx, ry); c.stroke(); c.setLineDash([]);
        if (hit2) { c.fillStyle = '#f0b440'; disc(c, rx, ry, 3); c.fill(); }
      }
      /* The way it is pointing: dots out to a sight. For a weapon that is charged up they go as far as the
         charge can: holding fire builds a cone out from the snack, longer and wider the longer it is held,
         until it is full; then it draws back in, and out again. The mark is where its last shot was let go. */
      var held = wp.kind === 'shot' || wp.kind === 'lob' || wp.kind === 'homing', far3 = held ? E.CONE.at + E.CONE.len + 17 : 54, lastPow = held && o.am && o.am[5] >= 0 ? o.am[5] / G.CHARGE : -1;
      if (!w.charging) { for (i = 20; i < far3 - 10; i += 9) { disc(c, o.x + dx * i, o.y + dy * i, 1.9); c.fillStyle = K.INK; c.fill(); disc(c, o.x + dx * i, o.y + dy * i, 1.2); c.fillStyle = '#ffffff'; c.fill(); } }
      c.save(); c.translate(o.x, o.y); c.rotate(Math.atan2(dy, dx));
      if (w.charging) { E.cone(c, Math.max(0, Math.min(1, w.charge / G.CHARGE)), beat(now)); }
      if (lastPow >= 0) { E.coneMark(c, lastPow); }
      c.restore();
      E.sight(c, o.x + dx * far3, o.y + dy * far3);
    }
    var hpShown = [];
    // one line of health for each squad, along the top: as long as the health it has left
    function healthLines(c, w, left, right, top) {
      var avail = right - left, bw = Math.max(70, Math.min(170, avail - 170)), hx = left + avail / 2, full = w.size * G.HP, i, k, row = 0;
      var tot = w.squads.map(function (q, n) { var t = 0; for (k = 0; k < w.size; k++) { var ch = w.chars[n * w.size + k]; if (ch.alive) { t += ch.hp; } } return t; });
      tot.forEach(function (t) { if (t > full) { full = t; } });
      var order = w.squads.map(function (q, n) { return n; });
      if (w.squads.some(function (q, n) { return q.team !== n; })) { order.sort(function (a, b) { return w.squads[a].team - w.squads[b].team || a - b; }); }
      for (i = 0; i < order.length; i++) {
        var n = order[i], q = w.squads[n], t = tot[n], y = (top || 15) + row * 14, up = !w.over && w.cur.sq === n;
        row++;
        hpShown[n] = hpShown[n] == null || hpShown[n] < t ? t : hpShown[n] + (t - hpShown[n]) * 0.08;
        if (hpShown[n] - t < 0.5) { hpShown[n] = t; }
        c.globalAlpha = t > 0 ? 1 : 0.45;
        c.textAlign = 'right'; label(c, (up ? '▸ ' : '') + castOf(q.cast).name, hx - bw / 2 - 8, y + 4, up ? '#ffffff' : '#cfdcd7', 11, up ? 700 : 600);
        c.fillStyle = 'rgba(14,22,20,0.6)'; rr(c, hx - bw / 2 - 2, y - 3.5, bw + 4, 9, 4.5); c.fill();
        var lw = bw * Math.max(0, hpShown[n]) / full, nw = bw * t / full;
        if (lw > nw + 0.5) { c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, hx - bw / 2, y - 1.5, lw, 5, 2.5); c.fill(); }      // the bit just lost, going
        if (nw > 0.5) { c.fillStyle = colOf(n); rr(c, hx - bw / 2, y - 1.5, nw, 5, 2.5); c.fill(); }
        c.textAlign = 'left'; label(c, t > 0 ? String(t) : 'out', hx + bw / 2 + 8, y + 4, '#e4ebe8', 11, 700);
        c.globalAlpha = 1;
      }
    }
    /* The writing over the picture, in its own units (hs of the screen's), so it stays readable on a
       small screen. Where there is little room across (thin), the health lines go under the clock. */
    function hud(c, w, now) {
      var vw = VW / hs, ins = inset / hs, thin = vw < 700;
      c.save(); c.scale(hs, hs); hudAt(c, w, now, vw, ins, thin); c.restore();
    }
    function hudAt(c, w, now, vw, ins, thin) {
      var lx1 = thin ? 12 : 16, q = w.squads[w.cur.sq], col = colOf(w.cur.sq), secs, text, i;
      // top left: the turn clock, the flood, and whose turn it is when it is not yours
      c.textAlign = 'left';
      if (w.ph === 'aim') { secs = Math.ceil(w.timer / G.TPS); label(c, String(secs), lx1, thin ? 36 : 44, secs <= 5 ? '#ff8f7a' : '#ffffff', 34); }
      else if (w.ph === 'retreat') { label(c, 'Get clear! ' + Math.ceil(w.retreat / G.TPS), lx1, thin ? 32 : 38, '#ffd27a', thin ? 19 : 22); }
      var fin = G.floodIn(w), soon = w.sd || fin <= 60;
      text = w.ph === 'flood' ? 'The beer is rising' : w.sd ? (G.riseDue(w) ? 'The beer rises when this turn ends' : 'The cellar is flooding') : fin <= 0 ? 'The flood starts when this turn ends' : 'Flood in ' + clock(fin);
      var ty1 = thin ? 57 : 66, notes = 0;
      label(c, text, lx1, ty1, w.sd || fin <= 0 ? '#ff8f7a' : soon ? '#ffd27a' : '#cfdcd7', soon ? 13 : 12, soon ? 700 : 600);
      if (S.hudNote && !w.over) { notes++; label(c, S.hudNote, lx1, ty1 + 2 + 16 * notes, '#cfdcd7', 11, 600); }
      if (S.workNote) { notes++; label(c, S.workNote, lx1, ty1 + 2 + 16 * notes, '#ffd27a', 11, 700); }
      /* top right, left of the buttons: the draught, which way and how hard. A bar that fills from
         the middle towards the side it blows to, arrowheads along it, and the number. */
      var half = thin ? 44 : 88, mid = vw - ins - half - 12, len = Math.abs(w.wind) / 100 * half, dir = w.wind > 0 ? 1 : -1;
      c.textAlign = 'center';
      label(c, 'Draught' + (w.wind ? (dir > 0 ? '  ' + Math.abs(w.wind) + ' →' : '  ← ' + Math.abs(w.wind)) : '  still'), mid, 20, '#e4ebe8', 12.5, 700);
      c.fillStyle = 'rgba(14,22,20,0.6)'; rr(c, mid - half - 4, 26, half * 2 + 8, 16, 8); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(mid - 0.75, 28, 1.5, 12);
      if (len > 1) {
        c.fillStyle = Math.abs(w.wind) > 66 ? '#ff9f7a' : '#9be3d0'; rr(c, dir > 0 ? mid : mid - len, 29, len, 10, 4); c.fill();
        c.strokeStyle = 'rgba(14,22,20,0.75)'; c.lineWidth = 1.8; c.lineCap = 'round'; c.lineJoin = 'round';
        for (i = 10; i < len - 2; i += 12) { c.beginPath(); c.moveTo(mid + dir * (i - 3), 31); c.lineTo(mid + dir * (i + 1.5), 34); c.lineTo(mid + dir * (i - 3), 37); c.stroke(); }
      }
      if (w.ph === 'aim' && !w.over && S.turnStart <= now) {
        var wp = G.WEAPONS[w.wp];
        text = wp.wind ? 'It will carry the ' + wp.name : wp.kind === 'lob' ? 'The ' + wp.name + ' ignores it' : '';
        if (text && !thin) { c.textAlign = 'right'; label(c, text, Math.min(vw - 12, mid + half + 4), 58, wp.wind ? '#ffd27a' : '#95a6a2', 11, 600); }
      }
      hudLow = thin ? 72 + 16 * notes + 14 * w.squads.length : 64;
      if (thin) { healthLines(c, w, 0, vw, 72 + 16 * notes); } else { healthLines(c, w, 250, mid - half - 18); }
      // who is up, while the turn waits to start
      var wait = S.turnStart - now, cx2 = vw / 2, dn = thin ? 40 : 0;
      if (wait > 0 && !w.over) {
        var o = w.chars[w.cur.ch], a = Math.min(1, wait / 400);
        c.globalAlpha = a; c.textAlign = 'center';
        c.font = '700 ' + Math.min(40, Math.round(vw / 13)) + 'px "Zilla Slab", Georgia, serif';
        c.lineWidth = 6; c.strokeStyle = 'rgba(14,22,20,0.85)'; c.lineJoin = 'round';
        text = castOf(q.cast).names[o.n] + ' is up';
        c.strokeText(text, cx2, 150 + dn); c.fillStyle = col; c.fillText(text, cx2, 150 + dn);
        label(c, castOf(q.cast).name + ' · ' + ownerText(q), cx2, 176 + dn, '#ffffff', 15, 600);
        c.globalAlpha = 1;
      }
    }
    function replayHud(c, w, real) {
      c.save(); c.scale(hs, hs); replayAt(c, w, real, VW / hs, VH / hs); c.restore();
    }
    function replayAt(c, w, real, vw, vh) {
      hudLow = 110;
      var mid = vw / 2, bar = 30, in1 = Math.min(1, (real - replayWhy.at) / 350), low = vh - pad / hs;
      c.fillStyle = 'rgba(8,12,11,' + (0.78 * in1) + ')'; c.fillRect(0, 0, vw, bar * in1); c.fillRect(0, low - bar * in1, vw, bar * in1);
      c.globalAlpha = in1; c.textAlign = 'left';
      c.fillStyle = (real / 450) % 2 < 1.3 ? '#ff5a4a' : 'rgba(255,90,74,0.3)'; disc(c, 20, 15, 5); c.fill();
      label(c, 'Replay, half speed', 32, 20, '#ffffff', 13, 700);
      c.textAlign = 'center';          // in the middle: the sound buttons are in the corner
      label(c, S.touch ? (S.film ? 'Tap to skip to the end' : 'Tap to skip') : replayWhy.hint || 'Click or press ' + Keys.name('fire') + ' to skip', mid, low - 11, '#cfdcd7', 12, 600);
      var text = replayWhy.why.join('  ');
      c.font = '700 34px "Zilla Slab", Georgia, serif'; c.lineWidth = 6; c.strokeStyle = 'rgba(14,22,20,0.85)'; c.lineJoin = 'round';
      var room = Math.min(1, (vw - 30) / Math.max(1, c.measureText(text).width)); if (room < 1) { c.font = '700 ' + Math.floor(34 * room) + 'px "Zilla Slab", Georgia, serif'; }
      var pulse = 1 + 0.04 * Math.sin(real / 180);
      c.save(); c.translate(mid, 72); c.scale(pulse, pulse); c.strokeText(text, 0, 0); c.fillStyle = '#ffd27a'; c.fillText(text, 0, 0); c.restore();
      label(c, replayWhy.who, mid, 98, '#ffffff', 14, 600);
      c.globalAlpha = 1;
    }
    function clampTo(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    // how far the picture may travel over this cellar
    function reach(w) {
      var vw = VW / zoom(), vh = clear() / zoom(), side = (w.W - vw) / 2;          // a cellar narrower than the view sits in the middle of it
      // with the touch buttons lying over the picture it can go past the edges, so a snack in a corner is never under a thumb
      var gx = gut / zoom(), gy = gx * 0.8;
      return { x0: side < 0 ? side : -gx, x1: side < 0 ? side : w.W - vw + gx, y0: w.H > vh && !w.walls ? -120 : 0, y1: Math.max(0, w.H - vh) + gy };
    }
    // the whole cellar is on screen when asked for, at the end, and while the flood comes up
    function wantWhole(w) { return view.whole || !!w.over || w.ph === 'flood'; }
    /* Looking around with the mouse: with the pointer resting near an edge of the picture, the
       picture slides that way. It has to rest there a moment first, so moving across an edge on
       the way to the weapons, the clock or the side column leaves the picture where it is. After
       the picture has gone back to the snack in play, the pointer has to leave the edge before it
       slides again, so a pointer left lying there does not fight it. */
    function edgePan(w, dt, b) {
      var p = S.scr, m = 70, mb = 40, now = Date.now();
      if (!p || S.drag) { view.edgeAt = 0; return; }
      var dx = p.x < m ? (p.x - m) / m : p.x > VW - m ? (p.x - (VW - m)) / m : 0, low = VH - pad - mb, dy = p.y < m ? (p.y - m) / m : p.y > low ? Math.min(1, (p.y - low) / mb) : 0;
      if (!dx && !dy) { view.armed = true; view.edgeAt = 0; return; }
      if (!view.armed) { return; }
      if (!view.edgeAt) { view.edgeAt = now; }
      if (now - view.edgeAt < EDGE_WAIT) { return; }
      var at = view.free || { x: view.x, y: view.y };
      view.free = { x: clampTo(at.x + dx * 780 * dt, b.x0, b.x1), y: clampTo(at.y + dy * 560 * dt, b.y0, b.y1) };
    }
    /* A snack knocked a good way, or out over the edge of the cellar: the one to watch. Each
       flight is measured from where it was knocked from. */
    function flung(w) {
      var best = null, bd = 0, i, c, a, d;
      for (i = 0; i < w.chars.length; i++) {
        c = w.chars[i]; a = animOf(w, i);
        if (!c.alive || !c.blast || c.ground) { a.fl = null; continue; }
        if (!a.fl) { a.fl = { x: c.x, y: c.y }; }
        d = Math.abs(c.x - a.fl.x) + Math.abs(c.y - a.fl.y);
        if ((d > FLUNG || c.x < 0 || c.x > w.W) && d > bd) { best = c; bd = d; }
      }
      return best;
    }
    // part of the way to where it is going, and all of it once it is as good as there
    function ease(v, to, k, near2) { return Math.abs(to - v) < near2 ? to : v + (to - v) * k; }
    function follow(w, dt) {
      var tz = zoom(), tx, ty, f = null, i, o = w.chars[w.cur.ch], big = w.W > VW / tz || w.H > clear() / tz, b = reach(w);
      if (view.ko && view.ko.until > clk() && !w.over && w.ph !== 'flood') {          // in close while a snack goes
        var kz = Math.min(2.1, VW / 260), kk = view.snap ? 1 : Math.min(1, dt * 6);
        tx = clampTo(view.ko.x - VW / kz / 2, Math.min(0, w.W - VW / kz), Math.max(0, w.W - VW / kz));
        ty = clampTo(view.ko.y - clear() / kz / 2, w.walls ? 0 : -120, Math.max(0, w.H - clear() / kz));
        view.x += (tx - view.x) * kk; view.y += (ty - view.y) * kk; view.z += (kz - view.z) * kk; view.snap = false;
        return;
      }
      var fl = w.over || w.ph === 'flood' || view.whole || view.free ? null : flung(w);
      if (fl) {                        // after a snack knocked flying, closer in than usual, and out past the walls if it goes
        var fz = Math.max(tz, Math.min(CHASE_Z, VW / 400)), fk = view.snap ? 1 : Math.min(1, dt * 4.5), vh = clear() / fz;          // no closer than 400 of the cellar across, on a narrow picture
        tx = clampTo(fl.x - VW / fz / 2, -VW / fz / 2, w.W - VW / fz / 2);
        ty = clampTo(fl.y - vh / 2, w.walls ? 0 : -200, Math.max(0, w.H - vh));
        view.x += (tx - view.x) * fk; view.y += (ty - view.y) * fk; view.z += (fz - view.z) * fk; view.snap = false;
        return;
      }
      if (!big || wantWhole(w)) {
        // the whole cellar, sat above the weapon rack (a cellar the size of the picture is always shown this way)
        tz = Math.min(fill(), VW / w.W, clear() / w.H); tx = -(VW / tz - w.W) / 2; ty = w.H - clear() / tz; ty += Math.min(gut / tz * 0.95, -Math.min(0, ty)); view.free = null;
      } else {
        if (big && !replayWhy) { edgePan(w, dt, b); } else { view.free = null; }
        if (view.free) { tx = view.free.x; ty = view.free.y; }
        else {
          for (i = 0; i < w.proj.length && !f; i++) { if (!(w.proj[i].delay > 0)) { f = w.proj[i]; } }
          if (w.ph === 'drop') { for (i = 0; i < w.crates.length && !f; i++) { if (!w.crates[i].rest) { f = w.crates[i]; } } }
          if (!f) { f = o.alive ? o : { x: w.W / 2, y: w.H / 2 }; }
          // stay on a bang for a moment, unless it is the turn player's own and near enough to see anyway
          var h = view.hold;
          if (h && h.until > clk() && f === o && !(myTurn() && Math.abs(h.x - o.x) < 400 && Math.abs(h.y - o.y) < 220)) { f = h; }
          tx = clampTo(f.x - VW / tz / 2, b.x0, b.x1); ty = clampTo(f.y - clear() / tz / 2, b.y0, b.y1);
        }
      }
      var k = view.snap ? 1 : Math.min(1, dt * (view.free ? 16 : 5));
      view.x = ease(view.x, tx, k, 0.02); view.y = ease(view.y, ty, k, 0.02); view.z = ease(view.z, tz, k, 0.0006);
      view.snap = false;
    }

    /* One of each squad for the start menu, standing by its player's name and passing the time.
       Drawn again only when the drawing changes. */
    var pics = [], picBeat = -1;
    function portraits(now) {
      var n = calm ? 0 : Math.floor(now / Art.BEAT);
      if (n === picBeat) { return; }
      picBeat = n; pics = pics.filter(function (e) { return e.cv.isConnected; });
      pics.forEach(function (e) {
        var x = e.cv.getContext('2d'), who = e.who(), z = e.cv.width / 31, s;
        x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, e.cv.width, e.cv.height);
        if (!who) { return; }
        s = { n: n, i: e.i * 5, cast: who.id, elev: [1, 0], hurt: -1, fired: -1, flip: -1, land: -1, hp: 100 };
        x.translate(e.cv.width / 2, e.cv.height - 9.9 * z); x.scale(z, z);
        Art.draw(x, Art.pick(s), { cast: who.id, col: who.col, face: 1, hp: 100 });
      });
    }
    // who(): the look to draw it in, { id, col }; i keeps two of them from moving together
    function portrait(i, px, who) {
      var c = document.createElement('canvas'); c.width = c.height = px; c.setAttribute('aria-hidden', 'true');
      pics.push({ cv: c, i: i, who: who }); picBeat = -1;
      return c;
    }

    // the sounds that go on for as long as something does: the cone filling, and a snack swinging fast on a line
    function held(w) {
      var go = w && !w.over && !pausedNow() && !document.hidden, o = go && w.chars[w.cur.ch], v = o && o.rope ? Math.sqrt(o.vx * o.vx + o.vy * o.vy) : 0;
      Snd.hold('charge', go && w.charging ? w.charge / G.CHARGE : -1);
      Snd.hold('wind', v > 170 ? (v - 170) / 560 : -1);
    }
    /* The time a drawing is for: the screen's own beat, which is even, set to the clock. When the browser
       gets round to asking for the drawing is not even, and going by that would make everything shiver. */
    var ahead = null, told = 0;
    function beatAt(ts) {
      var d = Date.now() - ts;
      if (ahead === null || Math.abs(d - ahead) > 60) { ahead = d; } else { ahead += (d - ahead) * 0.04; }
      told = ts + ahead < told && told - ts - ahead < 1000 ? told : ts + ahead;
      return told;
    }
    function frame(ts) {
      var real = beatAt(ts || performance.now()), gap, w;
      requestAnimationFrame(frame);
      if (!cx || document.hidden) { return; }
      S.framed = Date.now(); loop(real);
      gap = real - (last || real); w = showing();
      if (gap > 400) { bits.length = 0; shake = 0; }        // the page was out of sight for a while: drop the stale sparks
      last = real; held(w);
      vt = rate === 1 ? real : vt + Math.min(gap, 400) * rate;
      if (pics.length) { portraits(real); }
      if (!S.play) { Menu.frame(real); bits.length = 0; view.snap = true; return; }
      if (lostAt && Date.now() - lostAt > 300) { mend(); }
      var fine = fineness(); if (fine !== FINE) { FINE = fine; repaint(); }
      if (w) { Motion.show(w, S.late); }
      try { paint(w, real, vt, Math.min(0.05, gap / 1000) * rate); } finally { Motion.back(); }
    }
    function paint(w, real, now, dt) {
      var i, b, base = cv.width / VW, was = view.z;
      cx.setTransform(base, 0, 0, base, 0, 0);
      if (lostAt) { cx.fillStyle = '#17211f'; cx.fillRect(0, 0, VW, VH); }
      cx.drawImage(back, 0, 0, VW, VH);
      if (!w) { bits.length = 0; view.snap = true; return; }
      follow(w, dt); crisp = view.z === was;
      if (w.quake > 0) { shake = Math.max(shake, 4 + 3 * Math.sin(now / 40)); }        // the cellar shakes while the jukebox plays
      drawMid(w, now);
      if (S.scr) { S.cursor = { x: S.scr.x / view.z + view.x, y: S.scr.y / view.z + view.y }; }
      cx.save();
      cx.setTransform(base * view.z, 0, 0, base * view.z, -view.x * base * view.z, -view.y * base * view.z);
      if (shake > 0.3) { cx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.86; } else { shake = 0; }
      cx.drawImage(land, 0, 0);
      if (w.walls) { walls(cx, w); }
      flags(cx, w, now);
      for (i = 0; i < w.graves.length; i++) { empty(cx, w, w.graves[i]); }
      for (i = 0; i < (w.mines || []).length; i++) { bottleTop(cx, w, w.mines[i], now); }
      for (i = 0; i < (w.casks || []).length; i++) { caskThing(cx, w, w.casks[i], now); }
      for (i = 0; i < (w.mags || []).length; i++) { magnetThing(cx, w, w.mags[i], now); }
      for (i = 0; i < (w.turrets || []).length; i++) { turretThing(cx, w, w.turrets[i], now); }
      ropeLine(cx, w);
      for (i = 0; i < (w.fires || []).length; i++) { flame(cx, w, w.fires[i], now); }
      for (i = 0; i < w.crates.length; i++) { crate(cx, w.crates[i], now); }
      for (i = 0; i < w.chars.length; i++) { if (w.chars[i].brolly && w.chars[i].alive) { brollyOver(cx, w, w.chars[i], now); } }
      for (i = 0; i < w.chars.length; i++) { if (i !== w.cur.ch) { snack(cx, w, i, now); } }
      snack(cx, w, w.cur.ch, now);
      beer(cx, w, now);
      for (i = 0; i < w.proj.length; i++) { thing(cx, w, w.proj[i], now); }
      gasCloud(cx, w, now);
      if (!replayWhy) { aim(cx, w, now); }
      for (i = bits.length - 1; i >= 0; i--) {
        b = bits[i]; b.life += dt;
        if (b.life >= b.max) { bits.splice(i, 1); continue; }
        var k = 1 - b.life / b.max;
        if (b.k === 'ember') {
          b.vy += b.grav * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.next -= dt;
          if (G.solid(w, Math.round(b.x), Math.round(b.y)) && b.life > 0.12 || b.y > w.haz) { b.life = b.max; }
          if (b.next <= 0) { b.next = 0.055; bit({ k: 'dot', s: 'cloud', x: b.x, y: b.y, vx: 0, vy: -10, r: b.r * 0.85, col: '#8d8078', life: 0, max: 0.42, grav: 0 }); }
          cx.save(); cx.translate(b.x, b.y); E.fireball(cx, b.vx, b.vy, b.r * (k > 0.3 ? 1 : 0.7), beat(now)); cx.restore();
        } else if (b.k === 'chunk') {
          b.vy += b.grav * dt;
          var cnx = b.x + b.vx * dt, cny = b.y + b.vy * dt;
          if (G.solid(w, Math.round(cnx), Math.round(cny))) {
            if (!G.solid(w, Math.round(b.x), Math.round(cny))) { b.vx *= -0.4; cnx = b.x; }
            else { if (b.vy > 60) { b.vy *= -0.35; b.vx *= 0.6; b.spin *= 0.6; } else { b.vy = 0; b.vx *= 0.8; b.spin *= 0.8; } cny = b.y; }
          }
          b.x = cnx; b.y = cny; b.rot += b.spin * dt;
          if (b.y > w.haz) { b.life = b.max; }
          cx.save(); if (k < 0.2) { cx.translate(b.x, b.y); cx.scale(k * 5, k * 5); cx.translate(-b.x, -b.y); } E.DRAW.chunk(cx, b); cx.restore();
        } else if (b.k === 'loose') {
          b.vy += b.grav * dt;
          var lnx = b.x + b.vx * dt, lny = b.y + b.vy * dt;
          if (G.solid(w, Math.round(lnx), Math.round(lny + 3))) {
            if (b.vy > 70) { b.vy *= -0.4; b.vx *= 0.6; b.spin *= 0.5; } else { b.vy = 0; b.vx *= 0.7; b.spin = 0; b.rot *= 0.8; }
            lny = b.y; if (G.solid(w, Math.round(lnx), Math.round(b.y))) { b.vx *= -0.4; lnx = b.x; }
          }
          b.x = lnx; b.y = lny; b.rot += b.spin * dt;
          if (b.y > w.haz) { b.life = b.max; }
          cx.globalAlpha = Math.min(1, k * 4);
          cx.save(); cx.translate(b.x, b.y); cx.rotate(Math.round(b.rot / 0.3927) * 0.3927); Art.loose(cx, b.what, b.cast, b.col); cx.restore();
        } else if (b.k !== 'text') {
          if (b.k === 'dot') { b.vy += b.grav * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
          E.DRAW[b.k](cx, b);
        } else {
          b.y += b.vy * dt; cx.globalAlpha = Math.min(1, k * 2); cx.textAlign = 'center'; label(cx, b.text, b.x, b.y, b.col, 13 / Math.max(view.z, 0.6));
        }
        cx.globalAlpha = 1;
      }
      flood(cx, w, now);
      cx.restore();
      cx.setTransform(base, 0, 0, base, 0, 0); crisp = true;
      if (!replayWhy && w === S.w) { bubbles(cx, w); }
      if (replayWhy) { replayHud(cx, w, real); } else { hud(cx, w, real); }
    }
    return {
      start: function (canvas) { cv = guard(canvas); cx = cv.getContext('2d'); paintBack(); requestAnimationFrame(frame); },
      cellar: cellar, holes: holes, fx: fx, hear: hear, clear: function () { bits.length = 0; }, icon: icon, thumb: thumb, portrait: portrait, preview: preview,
      // the shape of the picture: the screen grows across to match (see VW)
      size: function (asp, lo, hi) {
        var nv = Math.max(lo || G.W, Math.min(Math.round(VH * (hi || 2.4)), Math.round(VH * asp)));
        if (nv === VW) { return; }
        if (Math.abs(nv - VW) > VW * 0.2) { view.free = null; }          // a phone turned round: back to the snack in play, not to wherever the picture had been dragged
        VW = nv;
        repaint();
        view.snap = true;
      },
      vw: function () { return VW; },
      /* How big the picture is on the page: css pixels to a screen unit. The writing over it never
         goes below a size that can be read. g: how many css pixels of each bottom corner the touch
         buttons lie over; low: how many right across the bottom. want: with touch, how many css pixels
         a pixel of the cellar gets, whatever the shape of the screen. */
      fits: function (u, g, low, want) {
        pxu = Math.max(0.1, u); hs = Math.max(want ? 0.5 : 1, Math.min(2.6, 0.95 / pxu)); gut = (g || 0) / pxu; cov = (low || 0) / pxu;
        near = want ? Math.max(0.4, Math.min(3, want / (pxu * FAR))) : 1;
      },
      big: function (w) { return bigger(w); },
      low: function () { return hudLow * pxu * hs; },          // how far down the picture the writing along the top goes, in css pixels
      // looked away from the snack in play, and it is off the picture or behind the buttons: its name
      away: function () {
        var w = S.w, o = w && w.chars[w.cur.ch], m = Math.max(12, gut);
        if (!o || !view.free || !o.alive) { return ''; }
        var x = (o.x - view.x) * view.z, y = (o.y - view.y) * view.z;
        if (x > m && x < VW - m && y > 12 && y < clear() - 12) { return ''; }
        return castOf(w.squads[o.sq].cast).names[o.n];
      },
      /* Two fingers: the picture at zoom z with the spot wx, wy of the cellar held at sx, sy on the
         screen. As far out as the whole cellar, and in until a snack is a good size. */
      pinch: function (z, wx, wy, sx, sy) {
        var w = S.w; if (!w || w.over || w.ph === 'flood') { return; }
        var one = fill() * FAR * near, lo = Math.min(1, fill() / one, VW / w.W / one, clear() / w.H / one);
        view.whole = false;
        view.pinch = clampTo(z / one, lo, Math.max(1, 2.4 / (one * pxu)));
        z = zoom(); var b = reach(w);
        view.free = { x: clampTo(wx - sx / z, b.x0, b.x1), y: clampTo(wy - sy / z, b.y0, b.y1) };
        if (bigger(w)) { view.z = z; view.x = view.free.x; view.y = view.free.y; }
      },
      inset: function (u) { inset = Math.max(0, u || 0); },
      // a point on the screen (in screen units, VW by 540) to the point in the cellar under it
      toWorld: function (sx, sy) { return { x: sx / view.z + view.x, y: sy / view.z + view.y }; },
      // the whole cellar on show: asked for, or pinched out to
      whole: function () { return view.whole || !!(S.touch && S.w && (view.pinch || 1) < 1 && !bigger(S.w)); },
      pad: function (u) { pad = Math.max(0, Math.min(90, u || 0)); },
      toggleWhole: function () { view.whole = !this.whole(); view.pinch = 1; view.free = null; },
      /* Into a replay of world rw (why: its heading), or with no world back out of it to the
         turn as it ended (w). */
      replay: function (rw, why, w) {
        bits.length = 0; shake = 0; view.ko = null; view.hold = null; view.free = null; view.snap = true;
        // the big cellars take a moment to paint, so the one in play is kept aside for the replay and put back after
        if (rw) { rate = REPLAY_RATE; vt = Date.now(); replayWhy = { why: why.why, who: why.who, hint: why.hint || '', at: Date.now() }; keep = document.createElement('canvas'); keep.width = land.width; keep.height = land.height; keep.getContext('2d').drawImage(land, 0, 0); cellar(rw); }
        else {
          rate = 1; replayWhy = null;
          if (w && keep && keep.width === w.W && keep.height === w.H) { lx.clearRect(0, 0, w.W, w.H); lx.drawImage(keep, 0, 0); view.snap = true; }
          else if (w) { cellar(w); }
          keep = null;
        }
      },
      // back to following the snack in play
      centre: function () { view.free = null; view.armed = false; },
      // for dragging the picture about: where it is now, and put it there
      grab: function () { return { x: view.x, y: view.y, z: view.z }; },
      look: function (x, y) { var w = S.w; if (!w || !bigger(w) || wantWhole(w)) { return; } var b = reach(w); view.free = { x: clampTo(x, b.x0, b.x1), y: clampTo(y, b.y0, b.y1) }; }
    };
  })();

  // ---------- the page round the picture ----------
  function setText(node, text) { if (node.textContent !== text) { node.textContent = text; } }
  function renderChips() {
    var c = $('conn');
    setText(c, { connecting: 'Connecting', slow: 'Still connecting', live: 'Live', demo: S.local ? 'Kept on this device' : 'Demo, this browser only', none: 'Not connected' }[S.conn]);
    c.className = 'chip' + (S.conn === 'live' ? ' chip-live' : S.conn === 'none' ? ' chip-none' : '');
    setText($('roundLabel'), S.table.match ? 'Match ' + S.table.match.n + (S.w && !S.w.over ? ', turn ' + S.w.t : '') : '');
  }
  function upText(w) {
    var q = w.squads[w.cur.sq], o = w.chars[w.cur.ch];
    return castOf(q.cast).names[o.n] + ' of ' + Setup.called(castOf(q.cast));
  }
  function winnersText(w) {
    var win = G.winners(w);
    if (!win.length) { return 'Nobody is left standing. A draw.'; }
    var mine = win.indexOf(mySquad()) >= 0 && !(S.local && w.squads.filter(function (q) { return !q.cpu; }).length > 1), names = win.map(function (i) { return Setup.called(castOf(w.squads[i].cast)) + ' (' + ownerText(w.squads[i]) + ')'; });
    var text = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
    return (mine ? 'You win! ' : '') + text.charAt(0).toUpperCase() + text.slice(1) + ' win.';
  }
  function renderBanner(p) {
    var b = $('banner'), text = '', cls = 'is-wait', w = S.w;
    if (p === 'off') { text = 'This page cannot reach the shared table. Check your connection, then reload.'; }
    else if (leftOver()) { text = 'The game has been updated since this match began.'; }
    else if (p === 'loading') { text = S.conn === 'slow' ? 'Still opening the cellar…' : 'Opening the cellar…'; }
    else if (p === 'lobby') {
      var n = S.table.seats.length;
      text = S.local ? (n > 1 ? n + ' players share this phone. The game says when to pass it on.' : 'Play the computer, or add players under Teams and pass the phone round.') : seated() ? (n === 1 ? 'You are at the table. Start when you are ready, or wait for company.' : n + ' at the table. Any of you can start the match.')
        : n ? n + ' at the table. Take a seat to join the next match.' : 'Nobody is at the table yet. Take a seat.';
      cls = seated() ? 'is-you' : 'is-wait';
    }
    else if (p === 'over') { text = winnersText(w); cls = 'is-over'; }
    else {
      var q = w.squads[w.cur.sq];
      if (q.id === S.me.id) { text = 'Your turn: ' + upText(w) + '.'; cls = 'is-you'; }
      else { text = (q.cpu ? 'The computer' : nameOf(q.id)) + ' is playing ' + upText(w) + '.'; cls = ''; }
      if (Date.now() - S.lastFeedAt > 12000 && S.mode === 'watch' && !S.mine) { text += ' Waiting to hear from ' + (q.cpu ? 'the table' : nameOf(q.id, false)) + '…'; }
    }
    setText(b, text);
    b.className = 'banner ' + cls;
    S.hudNote = p === 'playing' && w && w.squads[w.cur.sq].id !== S.me.id ? text : '';      // in a match the banner is hidden: the picture says it
  }
  function goHome() { if (window.DTG && window.DTG.home) { window.DTG.home(); } }
  // how a match ended, squad by squad
  function resultTable(w) {
    var t = el('table', 'result'), thead = el('thead'), head = el('tr'), body = el('tbody'), win = G.winners(w);
    [['', 'Squad'], ['', 'Played by'], ['num-col', 'Health'], ['num-col', 'Damage dealt'], ['num-col', 'Knocked out']].forEach(function (h) { var th = el('th', h[0], h[1]); th.scope = 'col'; head.appendChild(th); });
    thead.appendChild(head); t.appendChild(thead);
    w.squads.forEach(function (q, i) {
      var tr = el('tr'), td = el('td'), dot = el('span', 'dot');
      dot.style.background = colOf(i); td.appendChild(dot); td.appendChild(document.createTextNode(castOf(q.cast).name + (win.indexOf(i) >= 0 ? ' (won)' : '')));
      tr.appendChild(td);
      tr.appendChild(el('td', null, ownerText(q) + (q.out ? ', left the pub' : '')));
      tr.appendChild(el('td', 'num-col', String(G.squadLeft(w, i).hp)));
      tr.appendChild(el('td', 'num-col', String(q.dmg)));
      tr.appendChild(el('td', 'num-col', String(q.kos)));
      body.appendChild(tr);
    });
    t.appendChild(body);
    return t;
  }
  /* The cover over the picture: the result at the end of a match, with the buttons to move on,
     so nobody has to look outside the picture; or the cellar opening. */
  function renderCover(p) {
    var box = $('cover'), w = S.w, now = Date.now(), over = p === 'over';
    if (S.film) {
      box.hidden = !S.film.done;
      if (box.hidden) { S.sig.cover = ''; return; }
      if (S.sig.cover === 'film' + S.film.rec.id) { return; }
      S.sig.cover = 'film' + S.film.rec.id;
      box.textContent = '';
      box.appendChild(el('h2', null, replayTitle(S.film.rec)));
      box.appendChild(el('p', null, S.film.rec.who + (S.film.rec.map ? ' in ' + S.film.rec.map : '') + ', saved by ' + nameOf(S.film.rec.by) + '.'));
      var fr = el('div', 'cover-actions');
      fr.appendChild(btn('btn primary big', 'Watch again', filmAgain));
      fr.appendChild(btn('btn', 'Back to the start menu', closeFilm));
      box.appendChild(fr);
      return;
    }
    var last = over && S.lastTurn && S.lastTurn.matchId === S.wMatch ? S.lastTurn : null;
    var sig = p + '|' + S.conn + '|' + (leftOver() ? 'old' + S.busy + canClear(now) + S.flash : '') + (w && w.over ? S.wKey : '') + (over ? '|' + [Math.ceil(holdLeft(now) / 1000), S.busy, canClear(now), seated(), blocked() || '', S.flash, w.squads.map(function (q) { return nameOf(q.id); }).join(), last ? last.id + !!S.saved[last.id] + S.saving : ''].join('|') : '');
    box.hidden = p === 'playing' || p === 'lobby';
    $('cellar').classList.toggle('mine', p === 'playing' && myTurn() && S.w.ph === 'aim' && !!POINTED[G.WEAPONS[S.w.wp].kind]);
    $('cellar').classList.toggle('roomy', !!S.w && (S.w.W > Draw.vw() || S.w.H > G.H));
    if (box.hidden || S.sig.cover === sig) { return; }
    S.sig.cover = sig;
    box.textContent = '';
    if (over) {
      var hold = holdLeft(now), played = mySquad() >= 0 && seated(), why = blocked(), row = el('div', 'cover-actions');
      box.appendChild(el('h2', null, G.winners(w).length ? 'Time, please!' : 'A draw'));
      box.appendChild(el('p', null, winnersText(w)));
      box.appendChild(resultTable(w));
      if (played) { row.appendChild(btn('btn primary big', S.busy ? 'Opening the cellar…' : 'Play again', function () { moveOn(true); })).disabled = S.busy || !!why || hold > 0; }
      if (canClear(now)) { row.appendChild(btn('btn', 'Back to the lobby', function () { moveOn(false); })).disabled = S.busy || hold > 0; }
      if (last && canSave()) { row.appendChild(btn('btn', S.saved[last.id] ? 'Last shot saved' : 'Save the last shot', function () { saveReplay(last); })).disabled = !!S.saved[last.id] || S.saving; }
      if (window.DTG && window.DTG.home) { row.appendChild(btn('btn', 'All the games', goHome)); }
      box.appendChild(row);
      var text = S.flash || (hold > 0 ? 'You can move on in ' + Math.ceil(hold / 1000) + '…' : played ? (why || 'Play again keeps the same table and settings. Go back to the lobby to change them.') : '');
      if (text) { box.appendChild(el('p', S.flash ? 'warn' : null, text)); }
    } else if (leftOver()) {
      box.appendChild(el('h2', null, 'The game has been updated'));
      box.appendChild(el('p', null, 'This match began on an older version and cannot carry on. Nothing is scored.'));
      if (canClear(now)) {
        var or = el('div', 'cover-actions');
        or.appendChild(btn('btn primary big', 'Back to the start menu', function () { moveOn(false); })).disabled = S.busy;
        box.appendChild(or);
      }
      if (S.flash) { box.appendChild(el('p', 'warn', S.flash)); }
    } else {
      box.appendChild(el('h2', null, p === 'off' ? 'Not connected' : 'Opening the cellar…'));
    }
  }
  /* The pause menu, over the picture while the match is paused: carry on, the sound and music,
     full screen, the turn and match buttons, and the controls. */
  function toggleFull() {
    try {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      var go = document.documentElement.requestFullscreen({ navigationUI: 'hide' });          // held whichever way it is: the picture fits both
      if (go && go.catch) { go.catch(noFull); }
    } catch (e) { noFull(); }
  }
  // whether there is full screen to be had: an iPhone has none for a page
  function canFull() { return !!document.fullscreenEnabled && !S.noFull; }
  function noFull() { S.noFull = true; S.sig.pause = ''; renderAll(); }          // the browser said no: the button goes
  function renderPause(p) {
    var paused = p === 'playing' && pausedNow();
    if (p !== 'playing' || canPause()) { S.menu = false; }
    var box = $('pauseBox'), on = paused || S.menu, w = S.w, now = Date.now(), by = paused ? pauser() : '';
    var stale = now - Math.max(S.lastFeedAt, S.firstSeen) > CLEAR_MS;
    box.hidden = !on;
    if (!on) { S.sig.pause = ''; if (S.keysOpen) { S.keysOpen = false; S.bind = null; } return; }
    var lastT = S.lastTurn && S.lastTurn.matchId === S.wMatch ? S.lastTurn : null;
    var sig = [lastT ? lastT.id + !!S.saved[lastT.id] + S.saving : '', paused, stale, by, nameOf(by), myTurn(), w.ph, S.busy, stillIn(), humansIn(w).length, amLobbyHost(), S.me.isOwner, Snd.muted(), Music.on(), canPause(), canClear(now), S.wKey, !!document.fullscreenElement, S.flash, S.keysOpen, S.touch].join('|');
    if (S.sig.pause === sig) { return; }
    S.sig.pause = sig;
    box.textContent = '';
    var card = el('div', 'pause-card'), row = el('div', 'row'), row2 = el('div', 'row'), row3 = el('div', 'row');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', paused ? 'Paused' : 'Menu');
    card.appendChild(el('h2', null, paused ? 'Paused' : 'Menu'));
    if (paused) { card.appendChild(el('p', 'hint', (S.local ? 'The clock has stopped.' : (by === S.me.id ? 'You paused the match.' : nameOf(by) + ' paused the match.') + ' The clock has stopped for everyone at the table.') + (canPause() ? '' : ' Only the players in the match can carry on.'))); }
    else { card.appendChild(el('p', 'hint', S.me.id && S.me.canWrite ? 'You are watching, so the match carries on. Take a seat when the table goes back to the lobby.' : 'You are watching, so the match carries on.')); }
    if (canPause()) { row.appendChild(btn('btn primary big', 'Carry on', function () { setPause(false); })).disabled = S.busy; }
    else if (!paused) { row.appendChild(btn('btn primary big', 'Back to the match', function () { S.menu = false; renderAll(); })); }
    if (row.childNodes.length) { card.appendChild(row); }
    row2.appendChild(btn('btn', Snd.muted() ? 'Sound: off' : 'Sound: on', function () { Snd.toggle(); renderSound(); S.sig.pause = ''; renderPause(phase()); }));
    row2.appendChild(btn('btn', Talk.on() ? 'Voices: on' : 'Voices: off', function () { Talk.toggle(); renderSound(); S.sig.pause = ''; renderPause(phase()); }));
    row2.appendChild(btn('btn', Music.on() ? 'Music: on' : 'Music: off', function () { Music.toggle(); renderSound(); S.sig.pause = ''; renderPause(phase()); }));
    if (canFull()) { row2.appendChild(btn('btn', document.fullscreenElement ? 'Leave full screen' : 'Full screen', toggleFull)); }
    if (lastT && canSave()) { row2.appendChild(btn('btn', S.saved[lastT.id] ? 'Last turn saved' : 'Save the last turn', function () { saveReplay(lastT); S.sig.pause = ''; })).disabled = !!S.saved[lastT.id] || S.saving; }
    card.appendChild(row2);
    if (myTurn() && (w.ph === 'aim' || w.ph === 'retreat')) { row3.appendChild(btn('btn', w.ph === 'retreat' ? 'Stay put' : 'End my turn', function () { queue(C.SKIP, 0, 0); setPause(false); })).disabled = S.busy; }
    if (stillIn()) {
      if (humansIn(w).length > 1) { row3.appendChild(btn('btn', S.local ? nameOf(S.me.id) + ' gives up' : 'Leave the match', leaveMatch)).disabled = S.busy; }
      if (humansIn(w).length <= 1 || amLobbyHost() || S.me.isOwner) { row3.appendChild(btn('btn', 'End the match', endMatch)).disabled = S.busy; }
    } else if (canClear(now) && (mySquad() < 0 || amLobbyHost() || S.me.isOwner || stale)) { row3.appendChild(btn('btn', 'End the match', endMatch)).disabled = S.busy; }
    if (window.DTG && window.DTG.home) { row3.appendChild(btn('btn', 'All the games', goHome)); }
    if (row3.childNodes.length) { card.appendChild(row3); }
    if (S.flash) { card.appendChild(el('p', 'warn', S.flash)); }
    if (S.keysOpen) { card.appendChild(el('h3', null, 'Your keys')); card.appendChild(keyBoard()); card.appendChild(btn('btn primary', 'Done', function () { S.keysOpen = false; S.bind = null; S.sig.pause = ''; renderPause(phase()); })); }
    else {
      var more = el('details'), sum = el('summary', null, 'Controls'), list = $('ctlPop').querySelector(S.touch ? '.ctl-list.fingers' : '.ctl-list.keys').cloneNode(true);
      list.removeAttribute('id');
      more.appendChild(sum); more.appendChild(list);
      card.appendChild(more);
      if (!S.touch) { card.appendChild(btn('btn', 'Change the keys', function () { S.keysOpen = true; S.sig.pause = ''; renderPause(phase()); })); }
    }
    box.appendChild(card);
  }
  // the two buttons top right, and the controls pop-up under them
  function setPop(on) { S.pop = !!on; renderHud(phase()); }
  function renderHud(p) {
    var show = p === 'playing', paused = show && pausedNow(), pop = $('ctlPop'), pb = $('pauseBtn');
    $('hudBtns').hidden = !show;
    var fb = $('fullBtn'), full = !!document.fullscreenElement;
    fb.hidden = !(S.touch && canFull());
    fb.classList.toggle('on', full); fb.setAttribute('aria-label', full ? 'Leave full screen' : 'Full screen');
    $('filmBtns').hidden = !S.film;
    pop.hidden = !(show && S.pop && !paused && !S.menu);
    $('ctlBtn').setAttribute('aria-expanded', pop.hidden ? 'false' : 'true');
    pb.classList.toggle('on', paused || S.menu); pb.disabled = !show || (paused && !canPause());
    pb.setAttribute('aria-label', !canPause() ? 'Menu' : paused ? 'Carry on with the match' : 'Pause the match'); pb.title = !canPause() ? (paused ? 'Only the players in the match can carry on' : 'Menu (the match carries on)') : paused ? 'Carry on (' + Keys.name('pause') + ')' : 'Pause the match (' + Keys.name('pause') + ')';
  }
  /* The picture's size. In a match it fills the window, in the window's shape from 16:9 up to
     2.4:1 (dark bars past that), and the drawing shows more of the cellar across instead of
     stretching. Otherwise it is as wide as the page, at 16:9. The canvas gets as many pixels as
     it shows, up to twice over on a sharp screen. */
  function fit() {
    var cv = $('cv'), box = $('cellar'), asp = 16 / 9, cw, ch, touch = S.touch && S.play, tall = false;
    if (touch) {
      /* With touch buttons the picture fills the whole screen and the buttons lie over it: over the
         bottom corners with the screen on its side, right across the bottom with it held upright,
         and there the play is kept above them. On a phone the sound buttons stay in the pause menu. */
      var bw = $('arena').clientWidth || window.innerWidth, bh = $('arena').clientHeight || window.innerHeight;
      tall = bw / bh < 1.2;
      cw = bw; ch = Math.max(160, bh); asp = cw / ch;
      if (asp > 3.6) { asp = 3.6; cw = Math.round(ch * asp); } else if (asp < 0.4) { asp = 0.4; ch = Math.round(cw / asp); }
      box.style.width = bw + 'px'; box.style.height = bh + 'px';
      cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    } else { cv.style.width = ''; cv.style.height = ''; }
    document.body.classList.toggle('co-tall', tall);
    document.body.classList.toggle('co-small', touch && Math.min(bw, bh) < 560);
    if (touch) { /* done above */ }
    else if (S.play) {
      var a = $('arena'), aw = a.clientWidth || window.innerWidth, ah = a.clientHeight || window.innerHeight;
      asp = Math.max(16 / 9, Math.min(2.4, aw / Math.max(1, ah)));
      if (aw / ah > asp) { ch = ah; cw = Math.round(ah * asp); } else { cw = aw; ch = Math.round(aw / asp); }
      box.style.width = cw + 'px'; box.style.height = ch + 'px';
    } else { box.style.width = ''; box.style.height = ''; cw = box.clientWidth || 960; }
    Menu.fit();
    Draw.size(asp, touch ? 200 : 0, touch ? 3.6 : 0);
    Draw.fits(cw / Draw.vw(), touch && !tall && !S.film ? 150 : 0, touch && tall && !S.film ? 204 : 0, touch ? Math.max(0.85, Math.min(1.1, Math.min(bw, bh) / 700)) : 0);
    var dpr = Math.min(window.devicePixelRatio || 1, 2), px = Math.max(640, Math.min(3400, Math.round(cw * dpr))), py = Math.round(px * G.H / Draw.vw());
    if (cv.width !== px || cv.height !== py) { cv.width = px; cv.height = py; }
    Draw.inset(((S.touch ? (canFull() ? 142 : 92) : $('hudBtns').offsetWidth || 84) + 10) * Draw.vw() / Math.max(1, cw));
    measurePad();
  }
  // the page's shape for the phase: the start menu, or the picture filling the window
  function layout(p) {
    if (S.film && p !== 'lobby') { closeFilm(); return; }          // a match started: the replay gives way
    var play = ((p === 'playing' || p === 'over') && !!S.w) || !!S.film;
    document.body.classList.toggle('co-lobby', p === 'lobby' && !S.film);
    if (play !== S.play) {
      S.play = play;
      document.body.classList.toggle('co-play', play);
      if (!play) { S.pop = false; if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* stays */ } } }
      fit();
      if (play) { window.scrollTo(0, 0); }
    }
  }
  // the tune for what is happening: the menu, the match (tense with the flood up or one against one), the pause, the end
  function oneOnOne(w) {
    var left = {}, sides = 0, one = true;
    w.chars.forEach(function (c) { if (c.alive) { var t = w.squads[c.sq].team; left[t] = (left[t] || 0) + 1; } });
    Object.keys(left).forEach(function (t) { sides++; if (left[t] !== 1) { one = false; } });
    return sides === 2 && one;
  }
  function mood(p) {
    var w = S.w;
    if (S.film) { return 'calm'; }
    if (p === 'over' && w) { return mySquad() >= 0 && !iWon(w) ? 'lose' : 'win'; }
    if (p !== 'playing' || !w) { return 'menu'; }
    if (pausedNow()) { return 'pause'; }
    return w.sd || w.ph === 'flood' || G.floodIn(w) <= 0 || oneOnOne(w) ? 'tense' : 'calm';
  }
  var SLANTS = { strike: ['Leaning left ↙', 'Straight down ↓', 'Leaning right ↘'], touch: ['Left ↙', 'Down ↓', 'Right ↘'] };
  // how a shelf turned to this step sits, in words
  function turnName(i) { var a = G.PLANK.TILTS[i]; return a === 0 ? 'Flat' : a === 90 ? 'On end, a wall' : a < 90 ? a + '° down to the right' : (180 - a) + '° up to the right'; }
  var BOUNCES = ['Soft', 'Medium', 'Lively'];
  var CHARGED = { shot: 1, lob: 1, homing: 1 };          // weapons charged up: hold Space, let go
  var POINTED = { strike: 1, hop: 1, build: 1, magnet: 1, homing: 1 };          // weapons you point at a spot and click (the wasp: the snack it goes after)
  function secOf(wp) { for (var i = 0; i < G.SECTIONS.length; i++) { if (G.SECTIONS[i].id === wp.sec) { return i; } } return 0; }
  // the weapons of one section that are in this match
  function inSection(w, si) { var out = []; G.WEAPONS.forEach(function (wp, i) { if (secOf(wp) === si && w.arms[i] >= 0) { out.push(i); } }); return out; }
  // every weapon in this match, in the order the rack shows them
  function rackOrder(w) { var out = []; G.SECTIONS.forEach(function (sec, si) { out = out.concat(inSection(w, si)); }); return out; }
  // Q and E: the weapon before or after the one in hand
  function cycleWeapon(dir) {
    var w = S.w, list = rackOrder(w).filter(function (i) { return G.canUse(w, i); });
    if (w.ph === 'aim' && list.length > 1) { queue(C.WEAPON, list[(list.indexOf(w.wp) + dir + list.length) % list.length], 0); }
  }
  /* How much of the bottom of the picture the weapon rack covers, so the cellar can be drawn
     clear of it: the rack, plus room for the strip of settings above it. Nothing when the rack
     is out of sight or sits under the picture (a narrow screen). */
  function measurePad() {
    var box = $('rack'), r = $('cv').getBoundingClientRect();
    if (box.hidden || !r.height || getComputedStyle($('dock')).position === 'static') { Draw.pad(0); return; }
    if (box.classList.contains('float')) { return; }             // the opened panel is passing: keep what was there
    Draw.pad((box.offsetHeight + 54) * G.H / r.height);
  }
  function setPanel(on) { if (S.panel !== on) { S.panel = on; S.sig.rack = ''; renderRack(phase()); } }
  function renderRack(p) {
    var box = $('rack'), w = S.w, mine = p === 'playing' && myTurn();
    box.hidden = p !== 'playing' || mySquad() < 0 || !!w.over || (S.touch && !S.panel);          // by touch it is behind its button
    $('rackShut').hidden = box.hidden || !S.touch;
    /* The rack sits inside the picture, along the bottom: icons and counts only, so it stays
       small. Tab opens it out into the full panel, with section names and weapon names. */
    var up = S.panel && !box.hidden;
    box.classList.toggle('float', up);
    box.classList.toggle('idle', !mine);
    if (box.hidden) { measurePad(); return; }
    var hang = mine && G.canDrop(w), sq = w.squads[mySquad()], free = mine && w.ph === 'aim' && !w.charging && !w.shots && !w.steer && !(w.chars[w.cur.ch] && w.chars[w.cur.ch].rope);
    var sig = S.wKey + '|' + (mine ? w.wp : -1) + '|' + sq.ammo.join() + '|' + free + '|' + hang + '|' + up;
    if (S.sig.rack === sig) { return; }
    S.sig.rack = sig;
    box.textContent = '';
    G.SECTIONS.forEach(function (sec, si) {
      var list = inSection(w, si);
      if (!list.length) { return; }
      var g = el('div', 'rack-sec'), row = el('div', 'rack-row');            // each group boxed, with its name over it
      g.setAttribute('role', 'group'); g.setAttribute('aria-label', sec.name);
      var hd = el('span', 'rack-h'); hd.appendChild(el('span', 'long', sec.name)); hd.appendChild(el('span', 'short', sec.short || sec.name)); hd.setAttribute('aria-hidden', 'true');
      g.appendChild(hd); g.appendChild(row);
      list.forEach(function (i) {
        var wp = G.WEAPONS[i], wait = G.unlockIn(w, i), n = sq.ammo[i];
        var b = btn('wpn' + (mine && w.wp === i ? ' on' : '') + (wait > 0 ? ' locked' : ''), '', function () { if (G.canDrop(S.w)) { queue(C.DROP, 0, 0); } else { queue(C.WEAPON, i, 0); } S.panel = false; S.sig.rack = ''; $('cv').focus(); if (S.touch) { renderRack(phase()); } });
        b.appendChild(Draw.icon(wp.id));
        b.appendChild(el('span', 'name', wp.name));
        var lf = el('span', 'left' + (n < 0 && !(wait > 0) ? ' inf' : ''), wait > 0 ? (up ? 'in ' : '') + clock(wait) : n < 0 ? '∞' : '');
        if (!(wait > 0) && n >= 0) { lf.appendChild(el('span', 'times', '×')); lf.appendChild(document.createTextNode(String(n))); }
        b.appendChild(lf);
        b.title = wp.name + '. ' + (wait > 0 ? 'Unlocks after another ' + clock(wait) + ' of play. ' : '') + say(wp.tip);
        b.setAttribute('aria-label', wp.name + ', ' + (wait > 0 ? 'unlocks after another ' + clock(wait) + ' of play' : n < 0 ? 'as many as you like' : n + ' left') + '. ' + say(wp.tip));
        b.disabled = !(free || (hang && i === G.CAP_W)) || n === 0 || wait > 0;
        row.appendChild(b);
      });
      box.appendChild(g);
    });
    measurePad();
  }
  /* The settings of the weapon in hand, under the rack: how long the fuse is, how much it
     bounces, which way it comes in. Only the turn player sees them. */
  function renderOpts(p) {
    var box = $('opts'), w = S.w, on = p === 'playing' && myTurn() && w.ph === 'aim' && !w.shots, wp = on ? G.WEAPONS[w.wp] : null;
    box.hidden = !wp;                       // the name of the weapon in hand, then its settings if it has any
    if (box.hidden) { S.sig.opts = ''; return; }
    var tipKey = w.wp + ':' + S.wKey;
    if (S.tipWp !== tipKey) { S.tipWp = tipKey; S.tipUntil = Date.now() + 5000; }        // a weapon just picked shows what it does for a few seconds
    var showTip = Date.now() < S.tipUntil;
    var sig = [S.wKey, w.wp, w.fuseI, w.bounceI, w.slantI, w.poleI, w.turnI, !!w.charging, showTip, on && w.chars[w.cur.ch].rope ? (G.canDrop(w) ? 2 : 1) : 0, S.touch, S.touch && !!S.cursor].join('|');
    if (S.sig.opts === sig) { return; }
    S.sig.opts = sig;
    box.textContent = '';
    box.appendChild(el('strong', 'in-hand', wp.name)).title = say(wp.tip);
    if (w.chars[w.cur.ch].rope) {          // on the line: what there is to do up there (by touch, the buttons say so)
      if (S.touch) { return; }
      [[Keys.name('fire'), 'let go']].concat(G.canDrop(w) ? [[Keys.name('drop'), 'drop a bottle top']] : []).forEach(function (h) { var hr = el('div', 'setting'); hr.appendChild(el('span', 'key', h[0])); hr.appendChild(el('span', 'setting-name', h[1])); box.appendChild(hr); });
      return;
    }
    function group(label, keys, names, cur, a) {
      var row = el('div', 'setting'), sg = el('div', 'seg');
      row.appendChild(el('span', 'setting-name', label));
      sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', label);
      names.forEach(function (n, i) {
        var b = btn(cur === i ? 'on' : '', n, function () { queue(C.SET, a, i); $('cv').focus(); });
        b.setAttribute('aria-pressed', cur === i ? 'true' : 'false'); b.disabled = !!w.charging;
        sg.appendChild(b);
      });
      row.appendChild(sg);
      keys.forEach(function (k) { row.appendChild(el('span', 'key', k)); });
      box.appendChild(row);
    }
    if (wp.fuses) { group('Fuse', [], wp.fuses.map(function (n) { return n + ' s'; }), w.fuseI, 0); }
    if (wp.bouncy) { group('Bounce', [Keys.name('less'), Keys.name('more')], BOUNCES, w.bounceI, 1); }
    if (wp.slant) { group('Comes in', ['1', '2', '3'], S.touch ? SLANTS.touch : SLANTS.strike, w.slantI, 2); }
    if (wp.turns) {                // a shelf: turn it a step either way, round and round
      var row = el('div', 'setting'), sg = el('div', 'seg');
      row.appendChild(el('span', 'setting-name', 'Turn'));
      sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Turn the shelf');
      [[-1, '↺', 'Turn it back a step'], [1, '↻', 'Turn it on a step']].forEach(function (t, k) {
        var b = btn('', t[1], function () { turnShelf(t[0]); $('cv').focus(); });
        b.setAttribute('aria-label', t[2]); b.title = t[2]; b.disabled = !!w.charging;
        sg.appendChild(b);
        if (!k) { var say = el('span', 'turn-now', turnName(w.turnI)); say.setAttribute('aria-live', 'polite'); sg.appendChild(say); }
      });
      row.appendChild(sg);
      [Keys.name('less'), Keys.name('more')].forEach(function (k) { row.appendChild(el('span', 'key', k)); });
      box.appendChild(row);
    }
    if (wp.pole) { group('Magnet', ['1', '2'], G.POLES, w.poleI, 3); }
    if (S.touch && SPOT[wp.kind] && !S.cursor && !showTip) { box.appendChild(el('span', 'spot', 'Tap a spot, then ' + (wp.kind === 'strike' ? 'Fire' : 'Place'))); }
    if (showTip) { box.appendChild(el('span', 'tip', S.touch ? brief(say(wp.tip)) : say(wp.tip))); }
  }
  function renderView(p) {
    var b = $('viewBtn'), w = S.w, big = !!w && (S.touch ? Draw.big(w) || Draw.whole() : w.W > Draw.vw() || w.H > G.H);
    b.hidden = !(big && p === 'playing') || !!(S.touch && S.replay);
    if (S.touch && S.play) { var row = Math.max(60, Math.round(Draw.low())) + 'px'; if (S.rowAt !== row) { S.rowAt = row; $('cellar').style.setProperty('--row', row); } }          // it and the small round buttons go under the writing
    var off = S.touch && Draw.away();
    if (!b.hidden) { setText(b, off ? 'Back to ' + off : Draw.whole() ? 'Close up' : 'Whole cellar'); b.setAttribute('aria-pressed', Draw.whole() ? 'true' : 'false'); }
  }
  function canClear(now) {
    var m = S.table.match;
    if (!m || !S.me.id || !S.me.canWrite) { return false; }
    if (mySquad() >= 0 || S.me.isOwner) { return true; }
    return now - Math.max(S.lastFeedAt, S.firstSeen) > CLEAR_MS;
  }
  function holdLeft(now) { var t = S.overAt[S.wKey]; return t ? Math.max(0, t + HOLD_MS - now) : 0; }
  function renderActions(p) {
    var box = $('actions'), hint = $('actionHint'), why = blocked(), text = '', now = Date.now(), w = S.w;
    var stale = now - Math.max(S.lastFeedAt, S.firstSeen) > CLEAR_MS;
    var sig = [p, S.busy, S.flash, why, seated(), S.table.seats.length, lineupFault(S.table), myTurn(), w ? w.ph + w.wp + (w.charging ? 'c' : '') : '', p === 'over' ? Math.ceil(holdLeft(now) / 1000) : 0, canClear(now), stale, stillIn(), S.wKey, p === 'loading' && now - S.firstLoad > 8000].join('|');
    if (S.sig.actions === sig) { return; }
    S.sig.actions = sig;
    box.textContent = '';
    if (p === 'lobby') {
      var seats = S.table.seats, fault = lineupFault(S.table);
      if (seated()) {
        box.appendChild(plank('amber', S.busy ? 'Opening the cellar…' : 'Start the match', startMatch, 1)).disabled = S.busy || !!why || !!fault;
        text = why || fault;
      } else {
        var full = seats.length >= MAX_SEATS, cant = !S.me.id || !S.me.canWrite;
        box.appendChild(plank('amber', 'Take a seat', takeSeat, 2)).disabled = S.busy || full || cant;
        text = cant ? why : full ? 'All ' + MAX_SEATS + ' seats are taken. You can sit in when someone leaves.' : '';
      }
    } else if (p === 'loading' && !leftOver() && S.table.status === 'playing' && canClear(now) && now - S.firstLoad > 8000) {
      box.appendChild(plank('amber', 'Clear the table', endMatch, 3)).disabled = S.busy;
      text = 'The match on this table did not load.';
    }
    hint.textContent = S.flash || text;
    hint.className = S.flash ? 'warn' : 'hint';
    setText($('boardFlash'), S.flash || '');
    Menu.wood();
  }

  function stepper(label, text, canLess, canMore, onLess, onMore, tag) {
    var row = el('div', 'setting'), box = el('div', 'stepper');
    row.appendChild(el('span', 'setting-name', label));
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
    var less = btn('btn', '−', onLess), more = btn('btn', '+', onMore), val = el('span', 'stepper-val', text);
    less.disabled = S.busy || !canLess; more.disabled = S.busy || !canMore;
    less.setAttribute('aria-label', label + ': fewer'); more.setAttribute('aria-label', label + ': more');
    less.dataset.keep = tag + '-'; more.dataset.keep = tag + '+';
    val.setAttribute('role', 'status');
    box.appendChild(less); box.appendChild(val); box.appendChild(more);
    row.appendChild(box);
    return row;
  }
  // a row of choices where one is on: names, which is on, what to do with a pick, and whether this page may pick
  function seg(label, names, cur, pick, can, tag) {
    var sg = el('div', 'seg');
    sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', label);
    names.forEach(function (n, i) {
      var b = btn(cur === i ? 'on' : '', n, function () { pick(i); });
      b.disabled = S.busy || !can; b.setAttribute('aria-pressed', cur === i ? 'true' : 'false'); b.dataset.keep = tag + i;
      sg.appendChild(b);
    });
    return sg;
  }
  function settingRow(label, control) { var row = el('div', 'setting'); row.appendChild(el('span', 'setting-name', label)); row.appendChild(control); return row; }
  function part(title) { var d = el('div'); if (title) { d.appendChild(el('h3', null, title)); } return d; }
  var SKILL_TEXT = [
    'Low: wild aim, the Cork Popper only, and it picks on anyone.',
    'Medium: fair aim. It throws a Fizz Bomb or calls in Flaming Shots when that suits, and sends an Angry Wasp or puts the Jukebox Rumble on when that would do more.',
    'High: sharp aim and most of the rack. It heals, gets clear after firing and climbs away from the flood.',
    'Pro: rarely misses, allows for the draught and uses everything, the Last Orders Bell included.'
  ];
  var MAP_IDS = [-2, -1].concat(G.MAPS.map(function (m, i) { return i; })), WALL_VALS = [0, 1, -1], ARM_VALS = [1, 2, 0];
  var LV_SIZES = [0, 1, 2, 3], LV_THEMES = [-1, 0, 1, 2], TD_VALS = [0, 1];
  var mins = function (secs) { return secs / 60 + ' min'; };
  // a board off the menu's signpost: which wood, the words, what it does, and a number so that no two are sawn alike
  function plank(tone, text, onClick, seed) {
    var b = btn('plank', '', onClick), c = el('canvas', 'wood');
    c.setAttribute('aria-hidden', 'true'); c.dataset.wood = tone; c.dataset.seed = seed || 1;
    b.appendChild(c); b.appendChild(el('span', null, text));
    return b;
  }
  /* ---------- the start menu ----------
     The whole window until a match starts: the picture outside the pub (menu.js), the signpost, and one
     chalkboard at a time over it. S.screen is the board that is down, '' for none. Everyone can look at
     every board; the lobby host's are the ones that set the match up. */
  var BOARDS = [
    { id: 'teams', name: 'Teams', live: true }, { id: 'cellar', name: 'The cellar', live: true }, { id: 'rules', name: 'Match rules', live: true }, { id: 'bar', name: 'Behind the bar', live: true },
    { id: 'keys', name: 'Controls and sound' }, { id: 'past', name: 'Replays and wins', live: true }, { id: 'how', name: 'How to play' }
  ];
  var BOX = { teams: 'scrTeams', squad: 'scrSquad', cellar: 'scrCellar', rules: 'scrRules', bar: 'scrBar', keys: 'scrKeys', past: 'scrPast', how: 'scrHow' };
  var Menu = (function () {
    var beat = -1, seen = '', shape = '', nav = {};
    function on() { return !S.play; }
    function go(id) {
      if (S.screen === id) { return; }
      var from = S.screen;
      if (from === 'squad') { keepSquad(); }
      if (from === 'keys') { S.bind = null; }
      S.screen = id; S.sig.lobby = ''; S.flash = '';
      renderMenu(phase());
      if (!on()) { return; }
      $('boardBody').scrollTop = 0;
      if (id) { $('boardTitle').focus({ preventScroll: true }); } else if (nav[from]) { nav[from].focus({ preventScroll: true }); }
    }
    function back() { if (S.screen) { go(S.screen === 'squad' ? 'teams' : ''); } }
    function start() {
      BOARDS.forEach(function (b, i) { nav[b.id] = plank('wood', b.name, function () { go(b.id); }, i + 4); $('menuNav').appendChild(nav[b.id]); });
      nav.squad = nav.teams;
      if (window.DTG && window.DTG.home) { var h = plank('green', 'All the games', goHome, 21); h.classList.add('home-btn'); $('menuHome').appendChild(h); }
      $('boardBack').querySelector('canvas').dataset.wood = 'amber';
      $('boardBack').addEventListener('click', back);
      $('boardCv').dataset.wood = 'slate';
    }
    // paint whatever wood is showing and is not painted at the size it is
    function wood() { if (on()) { $('menu').querySelectorAll('canvas.wood').forEach(function (c) { CoMenu.dress(c, c.dataset.wood === 'slate' ? 'slate' : 'board', c.dataset.wood, Number(c.dataset.seed) || 1, c.dataset.wood !== 'slate' && !c.parentNode.classList.contains('back')); }); } }
    // the hub's own bars (who is around, and the owner's switch) stand on the menu instead of along the top of the page
    function tidy() {
      var box = $('menuBars');
      ['dtgPeople', 'dtgOwner'].forEach(function (id) { var e = document.getElementById(id); if (e && e.parentNode !== box) { box.appendChild(e); } });
      var nb = document.querySelector('body > .dtg-back'); if (nb) { nb.hidden = true; }
    }
    // up and down the signpost, and through the cellars, with the arrow keys
    function arrows(e) {
      var k = e.key, list, at;
      if (S.screen === 'cellar' && (k === 'ArrowLeft' || k === 'ArrowRight') && amLobbyHost()) { e.preventDefault(); goDeal(k === 'ArrowLeft' ? -1 : 1); return true; }
      if (S.screen || k !== 'ArrowUp' && k !== 'ArrowDown') { return false; }
      list = Array.prototype.filter.call($('menuPost').querySelectorAll('button'), function (b) { return !b.disabled; }); at = list.indexOf(document.activeElement);
      if (list.length) { e.preventDefault(); list[at < 0 ? 0 : (at + (k === 'ArrowUp' ? -1 : 1) + list.length) % list.length].focus(); }
      return true;
    }
    function fitIt() {
      var w = window.innerWidth, h = window.innerHeight, was = shape, m = $('menu');
      shape = w < h ? 'm-tall' : h < 460 ? 'm-short' : 'm-wide';
      if (was !== shape) { if (was) { m.classList.remove(was); } m.classList.add(shape); }
      m.classList.toggle('touch', !!S.touch);
      m.style.setProperty('--u', (shape === 'm-tall' ? w / 430 : Math.min(h / 540, w / 760)).toFixed(4) + 'px');
      seen = ''; wood();
    }
    // the picture behind it all: again when something in it moves, which is twelve times a second at most
    function frame(now) {
      var n = calm ? 0 : Math.floor(now / 83), w = window.innerWidth, h = window.innerHeight, tall = shape === 'm-tall', short = shape === 'm-short';
      if (n === beat && seen === w + 'x' + h) { return; }
      beat = n; seen = w + 'x' + h;
      var u = tall ? w / 430 : short ? h / 400 : Math.min(h / 540, w / 760), post = $('menuPost').getBoundingClientRect(), t = S.table, live = phase() === 'lobby', gy = tall ? Math.max(200 * u, (S.screen ? h * 0.6 : post.top) - 16) : h - (short ? 34 : 74 * u);
      var lines = tall ? ['CHUCKING', '@UT TIME'] : ['CHUCKING @UT TIME'], room = tall ? w - 26 : short ? w - 190 : w - 60, size = Math.min(tall ? Math.min(74 * u, Math.max(34, (gy - 44 - 142 * u) / 1.8)) : short ? 40 : 78 * u, 100 * room / CoMenu.measure(lines, 100)), list = live ? squadsNow() : [], line = live ? lineup(t) : [], px = tall ? w * 0.56 : w - 250 * u;
      CoMenu.paint($('menuCv'), {
        w: w, h: h, dpr: Math.min(2, window.devicePixelRatio || 1), u: u, gy: Math.round(gy), px: Math.round(px), post: shape === 'm-wide' ? { x: Math.round(48 * u), y: Math.round(110 * u) } : null, n: n, calm: calm,
        squads: line.map(function (q, i) { return { id: list[i].id, col: list[i].col, name: list[i].name, who: q.cpu ? 'Computer' : nameOf(q.id), n: t.size }; }),
        from: tall ? 0 : short ? w * 0.57 : 340 * u, to: tall ? w : w - (short ? 6 : 26 * u),
        title: S.screen ? null : { lines: lines, x: tall ? w / 2 : short ? 14 : 28 * u, y: tall ? 44 + size * 0.7 : short ? 38 : 88 * u, size: size, mid: tall }
      });
    }
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    return { on: on, go: go, back: back, start: start, wood: wood, tidy: tidy, arrows: arrows, fit: fitIt, frame: frame, nav: function () { return nav; }, again: function () { beat = -1; } };
  })();
  function renderMenu(p) {
    if (S.play) { return; }
    var t = S.table, live = p === 'lobby', id = S.screen, B = null, mine = live && amLobbyHost(), host = lobbyHost(), nav = Menu.nav();
    BOARDS.forEach(function (b) { nav[b.id].disabled = !!b.live && !live; if (b.id === id || b.id === 'teams' && id === 'squad') { B = b; } });
    if (id && (!B || B.live && !live)) { S.screen = id = ''; }
    $('menuHome').hidden = !!id; $('board').hidden = !id; $('menu').classList.toggle('has-board', !!id);
    Object.keys(BOX).forEach(function (k) { $(BOX[k]).classList.toggle('on', k === id); });
    $('workBox').classList.toggle('on', id === 'rules');
    setText($('boardTitle'), id === 'squad' ? (S.edit && isCpu(S.edit.id) ? 'The computer’s squad' : S.local && S.edit ? nameOf(S.edit.id) + '’s squad' : 'Your squad') : B ? B.name : '');
    setText($('boardWho'), !id || !B.live || id === 'squad' || id === 'past' ? '' : S.local ? '' : mine ? 'You are the lobby host, so this is yours to set.' : host ? nameOf(host) + ' is the lobby host and sets the match up.' : 'The first to sit down is the lobby host and sets the match up.');
    setText($('menuSum'), live && !id ? cellarName(cellarNext(t)) + ', ' + t.size + ' snacks a squad, ' + t.secs + ' seconds a turn.' : '');
    if (id === 'keys') { renderKeys(); }
    if (live && id) { renderBoard(id, t, mine, host); }
    Menu.wood();
  }
  // the board that is down, made again when anything on it has changed
  function renderBoard(id, t, mine, host) {
    if (id !== 'teams' && id !== 'squad' && id !== 'cellar' && id !== 'rules' && id !== 'bar') { return; }
    var sig = JSON.stringify([id, t.seats, t.cpus, t.size, t.secs, t.teams, t.sides, t.skill, t.map, t.lvSize, t.lvTheme, t.td, t.walls, t.caps, t.casks, t.flood, t.late, t.arms, t.looks, t.keep, dealAt(), S.busy, mine, S.me.isOwner, S.myLook, S.armAt, S.edit && S.edit.id, t.seats.map(function (x) { return nameOf(x); })]);
    if (S.sig.lobby === sig) { return; }
    if (id === 'squad' && S.edit && S.edit.up) { S.sig.lobby = sig; S.edit.up(); return; }          // someone is typing in it: only what is taken changes
    S.sig.lobby = sig;
    var box = $(BOX[id]), a = document.activeElement, keep = a && box.contains(a) ? a.dataset.keep : '', top = $('boardBody').scrollTop;
    box.textContent = '';
    ({ teams: boardTeams, squad: boardSquad, cellar: boardCellar, rules: boardRules, bar: boardBar })[id](box, t, mine, host);
    $('boardBody').scrollTop = top;
    if (keep) { var again = box.querySelector('[data-keep="' + keep + '"]'); if (again && !again.disabled) { again.focus({ preventScroll: true }); } }
  }
  function boardTeams(box, t, mine, host) {
    var sq = lineup(t), dressed = squadsNow(), list = el('div', 'lineup'), i;
    for (i = 0; i < MAX_SEATS; i++) { list.appendChild(slot(i)); }
    box.appendChild(list);
    function slot(k) {
      var q = sq[k], d = el('div', 'slot'), pic = el('div', 'slot-pic'), bs = el('div', 'slot-btns'), look = q && dressed[k], me = q && q.id === S.me.id;
      d.appendChild(pic); d.appendChild(el('div', 'slot-bar'));
      if (!q) { d.classList.add('empty'); d.appendChild(el('span', 'who', 'Empty seat')); return d; }
      d.style.setProperty('--col', look.col);
      pic.appendChild(Draw.portrait(k, 264, function () { return look; }));
      d.appendChild(el('b', null, look.name));
      d.appendChild(el('span', 'who', (q.cpu ? 'Computer' : nameOf(q.id)) + (!q.cpu && q.id === host && !S.local ? ', host' : '')));
      if (me || (q.cpu || S.local) && mine) { var eb = btn('btn small' + (me ? ' primary' : ''), 'Change squad', function () { editSquad(q.id); }); eb.dataset.keep = 'look' + q.id; eb.setAttribute('aria-label', 'Change the name, snacks and colour of ' + look.name); bs.appendChild(eb); }
      if (t.teams) {
        var sb = btn('btn small', 'Side ' + SIDE_NAMES[t.sides[k]], function () { flipSide(k); });
        sb.disabled = !mine || S.busy; sb.dataset.keep = 'side' + k;
        sb.setAttribute('aria-label', (q.cpu ? 'Computer' : nameOf(q.id)) + ' is on side ' + SIDE_NAMES[t.sides[k]] + (mine ? '. Press to swap.' : ''));
        bs.appendChild(sb);
      }
      if (me && !S.local) { bs.appendChild(btn('btn small', 'Leave the table', leaveSeat)).disabled = S.busy; }
      else if (!q.cpu && (S.me.isOwner || mine) && !(S.local && t.seats.length < 2)) { var rb = btn('btn small', 'Remove', function () { removeSeat(q.id); }); rb.disabled = S.busy; rb.setAttribute('aria-label', 'Remove ' + nameOf(q.id) + ' from the table'); bs.appendChild(rb); }
      d.appendChild(bs);
      return d;
    }
    if (S.local) {          // one phone for everyone: more players for it to go round
      var rowL = el('div', 'row'), ab = btn('btn primary', 'Add a player', addPlayer);
      ab.disabled = S.busy || t.seats.length >= MAX_SEATS; ab.dataset.keep = 'addp';
      rowL.appendChild(ab);
      rowL.appendChild(el('span', 'hint', t.seats.length >= MAX_SEATS ? 'Four is a full table.' : t.seats.length > 1 ? 'The game says when to pass the phone on.' : 'Up to four can share this phone, a turn each.'));
      box.appendChild(rowL);
    }
    if (!seated() && S.me.id) {
      var row = el('div', 'row'), full = t.seats.length >= MAX_SEATS;
      row.appendChild(btn('btn primary', 'Take a seat', takeSeat)).disabled = S.busy || full || !S.me.canWrite;
      row.appendChild(btn('btn', 'Change your squad', function () { editSquad(S.me.id); }));
      box.appendChild(row);
    }
    var two = el('div', 'two'), cp = cpusFor(t), maxCp = G.MAX_SQUADS - t.seats.length, l = part('The computer'), r = part('Sides');
    l.appendChild(stepper('Computer squads', String(cp), mine && cp > 0, mine && cp < maxCp, function () { setCpus(cp - 1); }, function () { setCpus(cp + 1); }, 'cpu'));
    l.appendChild(settingRow('How well it plays', seg('Computer skill', G.SKILLS, t.skill, function (v) { setOpt('skill', v, [0, 1, 2, 3]); }, mine && cp > 0, 'skill')));
    l.appendChild(el('p', 'hint', cp > 0 ? SKILL_TEXT[t.skill] : 'No computer squads at this table.'));
    r.appendChild(seg('Sides', ['Every squad for itself', 'Two teams'], t.teams ? 1 : 0, function (v) { setTeams(v === 1); }, mine, 'teams'));
    r.appendChild(el('p', 'hint', !t.teams ? 'The last squad with a snack standing wins.' : mine ? 'Press a Side button to move a squad across. Squads on the same side win together.' : 'Squads on the same side win together.'));
    two.appendChild(l); two.appendChild(r); box.appendChild(two);
  }
  /* One squad's name, snacks and colour. What is typed is held here (S.edit) and goes to the table on
     the way out, so nobody's page is remade under them while they type. */
  function editSquad(id) {
    var l = (id === S.me.id ? S.myLook : S.table.looks[id]) || {};
    S.edit = { id: id, name: l.name || '', names: (l.names || ['', '', '', '']).slice(), cast: l.cast >= 0 ? l.cast : -1, col: l.col >= 0 ? l.col : -1, up: null };
    Menu.go('squad');
  }
  function keepSquad() {
    var e = S.edit;
    S.edit = null;
    if (e) { setLook(e.id, { name: e.name, names: e.names, cast: e.cast, col: e.col }); }
  }
  function boardSquad(box, t) {
    var E = S.edit, others = {}, kinds = [], cols = [];
    if (!E) { return; }
    // the squad as it would be dressed at this table, with the others as they are
    function now() {
      var sq = lineup(S.table), at = -1, looks = sq.map(function (q, i) { if (q.id === E.id) { at = i; return Setup.cleanLook(E); } return lookOf(q.id); });
      if (at < 0) { return Setup.dress([Setup.cleanLook(E)])[0]; }
      return Setup.dress(looks)[at];
    }
    function taken() { others = { cast: [], col: [] }; lineup(S.table).forEach(function (q) { var l = q.id !== E.id && lookOf(q.id); if (l) { if (l.cast >= 0) { others.cast.push(l.cast); } if (l.col >= 0) { others.col.push(l.col); } } }); }
    var look = null;
    function up() {
      taken(); look = now();
      kinds.forEach(function (b, i) { b.disabled = others.cast.indexOf(i) >= 0 && look.cast !== i; b.setAttribute('aria-pressed', look.cast === i ? 'true' : 'false'); });
      cols.forEach(function (b, i) { b.disabled = others.col.indexOf(i) >= 0 && look.ci !== i; b.setAttribute('aria-pressed', look.ci === i ? 'true' : 'false'); });
      nameIn.placeholder = G.CASTS[look.cast].name; snackIn.forEach(function (n, i) { n.placeholder = G.CASTS[look.cast].names[i]; });
      Menu.again();
    }
    function field(value, max, label, set) {
      var n = el('input'); n.type = 'text'; n.value = value; n.maxLength = max; n.autocomplete = 'off'; n.spellcheck = false; n.setAttribute('aria-label', label);
      n.addEventListener('input', function () { set(n.value); });
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); n.blur(); } if (e.key === 'Escape') { e.stopPropagation(); Menu.back(); } });
      return n;
    }
    var nameIn = field(E.name, Setup.NAME_MAX, 'Squad name', function (v) { E.name = v; }), four = el('div', 'squad-four'), snackIn = [0, 1, 2, 3].map(function (i) { return field(E.names[i], Setup.SNACK_MAX, 'Name of snack ' + (i + 1), function (v) { E.names[i] = v; }); });
    nameIn.className = 'squad-name-in';
    box.appendChild(settingRow('Squad name', nameIn));
    snackIn.forEach(function (n, i) { var lb = el('label'); lb.appendChild(Draw.portrait(i + 1, 224, function () { return look; })); lb.appendChild(n); four.appendChild(lb); });
    box.appendChild(four);
    if (S.table.size < 4) { box.appendChild(el('p', 'hint', 'This match has ' + S.table.size + ' snacks a squad, so the first ' + S.table.size + ' play.')); }
    var two = el('div', 'two'), a = part('Which snacks'), b = part('Hats, boots and health line'), kr = el('div', 'kinds'), cr = el('div', 'cols');
    two.style.marginTop = '16px';
    G.CASTS.forEach(function (C, i) {
      var k = btn('kind', '', function () { E.cast = i; up(); });
      k.appendChild(Draw.portrait(i + 6, 136, function () { return { id: C.id, col: look.col }; })); k.appendChild(document.createTextNode(C.name)); kinds.push(k); kr.appendChild(k);
    });
    Setup.COLS.forEach(function (c, i) {
      var k = btn('col-btn', '', function () { E.col = i; up(); }), pic = el('canvas'), x = pic.getContext('2d');
      pic.width = pic.height = 92; x.translate(46, 48); x.scale(3.6, 3.6); CoEffects.mine(x, c.hex, 'doze', 0, 0);
      k.appendChild(pic); k.title = c.name; k.setAttribute('aria-label', c.name); cols.push(k); cr.appendChild(k);
    });
    a.appendChild(kr); b.appendChild(cr); b.appendChild(el('p', 'hint', 'Snacks and colours another squad has picked are greyed out. Leave a name empty for the usual one.'));
    two.appendChild(a); two.appendChild(b); box.appendChild(two);
    var row = el('div', 'row'); row.style.marginTop = '14px';
    row.appendChild(btn('btn primary', 'Done', Menu.back));
    row.appendChild(btn('btn', 'Back to the usual', function () { E.name = nameIn.value = ''; E.names = ['', '', '', '']; snackIn.forEach(function (n) { n.value = ''; }); E.cast = E.col = -1; up(); }));
    box.appendChild(row);
    E.up = up; up();
  }
  function cellarName(cel) { var n = (G.mapDef(cel.map) || G.MAPS[0]).name.replace(/^(A|An) .*: /, function (s) { return s.replace(':', ','); }); return n + (cel.walls ? ', walled in' : ''); }
  /* The cellar as dealt, painted for real. The picture stays from one making of the board to the next,
     and is painted again only when it is of something else. */
  var Look = { box: null, pic: null, key: '', timer: 0 };
  function lookAt(cel) {
    var key = [cel.seed, cel.map, cel.walls].join('|');
    if (Look.key === key) { return; }
    Look.key = key; Look.box.classList.add('busy'); clearTimeout(Look.timer);
    Look.timer = setTimeout(function () { requestAnimationFrame(function () { if (Look.key !== key) { return; } try { Draw.preview(Look.pic, cel); } finally { Look.box.classList.remove('busy'); } }); }, 40);
  }
  function boardCellar(box, t, mine) {
    var nt = S.dealWant >= 0 ? Object.assign({}, t, { deal: S.dealWant }) : t, cel = cellarNext(nt), M = G.mapDef(cel.map) || G.MAPS[0], snacks = lineup(t).length * t.size, tdOn = t.td && tdOK(t), two = el('div', 'cellar-two'), l = el('div'), r = el('div'), at = S.deals.indexOf(dealAt());
    if (!Look.box) {
      Look.box = el('div', 'look'); Look.pic = el('canvas', 'look-pic'); Look.pic.width = 1120; Look.pic.height = 588; Look.pic.setAttribute('role', 'img');
      Look.box.appendChild(Look.pic); Look.box.appendChild(el('span', 'look-wait', 'Digging it out…'));
      [['prev', -1, 'M20 5L8 15l12 10z', 'The cellar before'], ['next', 1, 'M10 5l12 10-12 10z', 'Another cellar']].forEach(function (g) {
        var b = btn('look-go ' + g[0], '', function () { goDeal(g[1]); }); b.innerHTML = '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="' + g[2] + '"/></svg>';
        b.setAttribute('aria-label', g[3]); b.title = g[3]; b.dataset.keep = 'deal' + g[0]; Look[g[0]] = b; Look.box.appendChild(b);
      });
    }
    Look.prev.disabled = !mine || at < 1; Look.next.disabled = !mine;
    Look.pic.setAttribute('aria-label', 'The next cellar: ' + cellarName(cel));
    l.appendChild(Look.box);
    var sayIt = el('div', 'look-say'); sayIt.appendChild(el('b', null, cellarName(cel)));
    sayIt.appendChild(seg('After this match', ['A new one each match', 'Keep this one'], t.keep ? 1 : 0, function (v) { hostChange(function (x) { if (x.keep === (v === 1)) { return false; } x.keep = v === 1; if (S.dealWant >= 0) { x.deal = S.dealWant; } else if (x.keep) { x.deal = Setup.dealNo(x); } return true; }); }, mine, 'keep'));
    l.appendChild(sayIt);
    l.appendChild(el('p', M.fits < snacks ? 'warn' : 'hint', M.fits < snacks ? 'This line-up is ' + snacks + ' snacks and this cellar has room for ' + M.fits + '. It will be a squeeze.' : mine ? 'This is the one you will play. The arrows go through as many more as you like, and back.' : 'This is the one the next match is in.'));
    two.appendChild(l);
    if (t.map === -2) {
      r.appendChild(settingRow('Size', seg('Size', G.LEVEL_SIZES.map(function (z) { return z.name; }), t.lvSize, function (v) { setOpt('lvSize', v, LV_SIZES); }, mine, 'lvsize')));
      r.appendChild(settingRow('Look', seg('Look', ['Any', 'Cellar', 'Garden', 'Brewhouse'], t.lvTheme + 1, function (v) { setOpt('lvTheme', v - 1, LV_THEMES); }, mine, 'lvtheme')));
      r.appendChild(settingRow('Tower defence', seg('Tower defence', ['Off', 'On'], tdOn ? 1 : 0, function (v) { setOpt('td', v, TD_VALS); }, mine && (tdOK(t) || t.td === 1), 'td')));
      r.appendChild(el('p', 'hint', !tdOK(t) ? 'Tower defence is for two sides: turn on teams, or play with just two squads.' : tdOn ? 'A channel of beer down the middle and a tower on each side, one of each squad up in it.' : 'Splits the cellar in two, with a tower on each side.'));
    }
    r.appendChild(settingRow('Sides and roof', seg('Sides and roof', ['Open', 'Walled in', 'Sometimes'], WALL_VALS.indexOf(t.walls), function (v) { setOpt('walls', WALL_VALS[v], WALL_VALS); }, mine, 'walls')));
    r.appendChild(el('p', 'hint', t.walls === 1 ? 'Brick down both sides and across the top. Nothing breaks it, so mind what bounces back.' : t.walls === 0 ? 'Anything knocked off the edge is gone, and the draught can carry a shot clean out.' : 'Walled in about two matches in five, open the rest.'));
    two.appendChild(r); box.appendChild(two);
    box.appendChild(el('h3', null, 'Pick a cellar'));
    var maps = el('div', 'maps');
    MAP_IDS.forEach(function (id) {
      var m = id === -2 ? { name: 'Built to order', tip: 'A new layout every time, at the size and look you choose: cliffs, islands, floors stacked up, rock arches, floating rocks, a cave, a canyon and more.', fits: 99 } : id < 0 ? { name: 'Any of these', tip: 'One of the ten below, with room for everyone.', fits: 99 } : G.MAPS[id];
      var b = btn('map-btn' + (t.map === id ? ' on' : ''), '', function () { setOpt('map', id, MAP_IDS); });
      b.appendChild(copyOf(Draw.thumb(id === -2 ? G.levelCode(t.lvSize, Math.max(0, t.lvTheme), 9, 0) : id))); b.appendChild(el('b', null, m.name));
      if (m.fits < snacks) { b.appendChild(el('span', 'map-room', 'Room for ' + m.fits)); }
      b.title = m.tip; b.disabled = S.busy || !mine; b.setAttribute('aria-pressed', t.map === id ? 'true' : 'false'); b.dataset.keep = 'map' + id;
      maps.appendChild(b);
    });
    box.appendChild(maps);
    lookAt(cel);
  }
  function copyOf(c) { var d = el('canvas'); d.width = c.width; d.height = c.height; d.getContext('2d').drawImage(c, 0, 0); d.setAttribute('aria-hidden', 'true'); return d; }
  function boardRules(box, t, mine) {
    var ti = G.TIMES.indexOf(t.secs), fi = G.FLOODS.indexOf(t.flood), ci = G.CAPS.indexOf(t.caps), two = el('div', 'two'), l = part(), r = part();
    l.appendChild(stepper('Snacks a squad', String(t.size), mine && t.size > G.SIZES[0], mine && t.size < G.SIZES[G.SIZES.length - 1], function () { setSize(t.size - 1); }, function () { setSize(t.size + 1); }, 'size'));
    l.appendChild(stepper('Turn time', t.secs + ' s', mine && ti > 0, mine && ti < G.TIMES.length - 1, function () { setSecs(G.TIMES[ti - 1]); }, function () { setSecs(G.TIMES[ti + 1]); }, 'secs'));
    l.appendChild(stepper('Flood starts after', mins(t.flood), mine && fi > 0, mine && fi < G.FLOODS.length - 1, function () { setOpt('flood', G.FLOODS[fi - 1], G.FLOODS); }, function () { setOpt('flood', G.FLOODS[fi + 1], G.FLOODS); }, 'flood'));
    l.appendChild(el('p', 'hint', 'Counted on the match clock. From then the beer comes up once a round, after every squad has had a go, and further each time.'));
    r.appendChild(stepper('Bottle tops about', t.caps ? String(t.caps) : 'None', mine && ci > 0, mine && ci < G.CAPS.length - 1, function () { setOpt('caps', G.CAPS[ci - 1], G.CAPS); }, function () { setOpt('caps', G.CAPS[ci + 1], G.CAPS); }, 'caps'));
    r.appendChild(el('p', 'hint', t.caps ? 'On the floor at the start, belonging to nobody. Go near one and it fizzes, then goes off a moment later.' : 'None on the floor at the start. Squads can still drop their own.'));
    r.appendChild(settingRow('Spirit casks', seg('Spirit casks', ['None', 'A few', 'Plenty'], G.CASKS.indexOf(t.casks), function (v) { setOpt('casks', G.CASKS[v], G.CASKS); }, mine, 'casks')));
    r.appendChild(el('p', 'hint', t.casks ? 'Stood about the floor. A bang near one, a flame or a squirt sets it off, and it throws burning spirits out along the floor either side.' : 'No casks in the cellar.'));
    two.appendChild(l); two.appendChild(r); box.appendChild(two);
  }
  // every weapon on its shelf, and the one picked out written up beside them
  function boardBar(box, t, mine) {
    var two = el('div', 'bar-two'), shelves = el('div'), sayIt = el('div', 'arm-say'), at = S.armAt || 0, li = G.LATES.indexOf(t.late), wp = G.WEAPONS[at];
    G.SECTIONS.forEach(function (sec) {
      var d = el('div', 'shelf'), row = el('div', 'shelf-row');
      d.appendChild(el('h4', null, sec.name));
      G.WEAPONS.forEach(function (w, k) {
        if (w.sec !== sec.id) { return; }
        var a = t.arms[k], b = btn('arm' + (a === 2 ? ' later' : a ? '' : ' out'), '', function () { S.armAt = k; renderMenu(phase()); });
        b.appendChild(Draw.icon(w.id)); b.title = w.name; b.dataset.keep = 'arm' + k;
        b.setAttribute('aria-pressed', at === k ? 'true' : 'false'); b.setAttribute('aria-label', w.name + ', ' + (a === 2 ? 'unlocks after ' + mins(t.late) : a ? 'in' : 'out'));
        if (a !== 1) { b.appendChild(el('span', 'arm-tag', a ? t.late / 60 + 'm' : 'Out')); } else if (w.ammo > 0) { b.appendChild(el('span', 'arm-tag', '×' + w.ammo)); }
        row.appendChild(b);
      });
      d.appendChild(row); shelves.appendChild(d);
    });
    var h = el('h3'); h.appendChild(Draw.icon(wp.id)); h.appendChild(document.createTextNode(wp.name)); sayIt.appendChild(h);
    sayIt.appendChild(el('p', null, say(wp.tip)));
    sayIt.appendChild(el('p', null, (wp.special ? 'A special. ' : '') + (wp.ammo > 0 ? wp.ammo + ' a match for each squad, more from crates.' : 'As many as you like.')));
    sayIt.setAttribute('aria-live', 'polite');
    if (at) { sayIt.appendChild(seg(wp.name, ['In', 'Later', 'Out'], ARM_VALS.indexOf(t.arms[at]), function (v) { setArm(at, ARM_VALS[v]); }, mine, 'armset')); } else { sayIt.appendChild(el('p', null, 'Always in.')); }
    two.appendChild(shelves); two.appendChild(sayIt); box.appendChild(two);
    box.appendChild(stepper('Later means after', mins(t.late), mine && li > 0, mine && li < G.LATES.length - 1, function () { setOpt('late', G.LATES[li - 1], G.LATES); }, function () { setOpt('late', G.LATES[li + 1], G.LATES); }, 'late'));
    if (mine && (t.arms.join() !== G.ARM_DEF.join() || t.late !== G.LATE_AFTER)) { var rb = btn('btn', 'Back to the usual bar', resetArms); rb.disabled = S.busy; rb.dataset.keep = 'armreset'; box.appendChild(rb); }
  }
  function renderKeys() {
    var sig = [Snd.muted(), Music.on(), Talk.on(), !!document.fullscreenElement, canFull(), S.touch].join('|'), row = $('menuSound'), box = $('menuKeys');
    if (S.sig.keys === sig) { return; }
    S.sig.keys = sig;
    row.textContent = ''; box.textContent = '';
    [['Sound', !Snd.muted(), function () { Snd.toggle(); }], ['Voices', Talk.on(), function () { Talk.toggle(); }], ['Music', Music.on(), function () { Music.toggle(); }]].forEach(function (g) {
      row.appendChild(btn('btn' + (g[1] ? ' primary' : ''), g[0] + (g[1] ? ': on' : ': off'), function () { g[2](); renderSound(); renderKeys(); })).setAttribute('aria-pressed', g[1] ? 'true' : 'false');
    });
    if (canFull()) { row.appendChild(btn('btn', document.fullscreenElement ? 'Leave full screen' : 'Full screen', toggleFull)); }
    if (S.touch) { box.appendChild(el('h3', null, 'By touch')); box.appendChild($('ctlPop').querySelector('.ctl-list.fingers').cloneNode(true)); }
    else { box.appendChild(el('h3', null, 'Your keys')); box.appendChild(keyBoard()); }
  }
  function winsTable() {
    var rows = {};
    S.history.forEach(function (h) {
      if (h.humans < 2 || (S.tallySince && h.closedAt <= S.tallySince)) { return; }
      h.ids.forEach(function (id) { rows[id] = rows[id] || { id: id, played: 0, wins: 0 }; rows[id].played++; });
      h.won.forEach(function (id) { if (rows[id]) { rows[id].wins++; } });
    });
    return Object.keys(rows).map(function (id) { return rows[id]; }).sort(function (a, b) { return b.wins - a.wins || a.played - b.played || nameOf(a.id).localeCompare(nameOf(b.id)); });
  }
  function renderWins(p) {
    var box = $('winsBox');
    box.hidden = !S.history.length || p === 'loading' || p === 'off' || p === 'playing' || !!S.film;
    if (box.hidden) { return; }
    var rows = winsTable(), sig = JSON.stringify([rows, S.history.slice(0, 6), S.tallySince, S.busy, S.me.isOwner, rows.map(function (r) { return nameOf(r.id); })]);
    if (S.sig.wins === sig) { return; }
    S.sig.wins = sig;
    box.textContent = '';
    box.appendChild(el('h2', null, 'Match wins'));
    if (rows.length) {
      var table = el('table'), thead = el('thead'), hr = el('tr'), body = el('tbody');
      [['', 'Player'], ['num-col', 'Played'], ['num-col', 'Wins']].forEach(function (h) { var th = el('th', h[0], h[1]); th.scope = 'col'; hr.appendChild(th); });
      thead.appendChild(hr); table.appendChild(thead);
      rows.forEach(function (r) {
        var tr = el('tr');
        tr.appendChild(el('td', 'who', nameOf(r.id)));
        tr.appendChild(el('td', 'num-col', String(r.played)));
        tr.appendChild(el('td', 'num-col big', String(r.wins)));
        body.appendChild(tr);
      });
      table.appendChild(body); box.appendChild(table);
    }
    box.appendChild(el('p', 'hint', (rows.length ? 'A match counts when at least two people played it.' : 'No match with two or more players has finished' + (S.tallySince ? ' since the count was restarted.' : ' yet.')) +
      (S.tallySince && rows.length ? ' Counted since ' + K.dayText(S.tallySince) + '.' : '')));
    var past = el('ul', 'past');
    S.history.slice(0, 6).forEach(function (h) {
      var li = el('li');
      li.appendChild(el('span', 'n', 'Match ' + h.n));
      var who = h.won.map(function (id) { return nameOf(id); });
      if (h.cpuWon) { who.push('the computer'); }
      li.appendChild(document.createTextNode((who.length ? who.join(' and ') + ' won' : 'A draw') + ' in ' + h.turns + ' turns'));
      past.appendChild(li);
    });
    box.appendChild(past);
    if (S.me.isOwner && rows.length) {
      var row = el('div', 'row');
      row.appendChild(btn('btn', 'Start the count again', newCount)).disabled = S.busy;
      box.appendChild(row);
    }
  }
  function renderSound() {
    var so = !Snd.muted(), mo = Music.on(), vo = Talk.on();
    ['voiceBtn', 'voiceBtn2'].forEach(function (id) { var b = $(id); if (b) { b.classList.toggle('off', !vo); b.setAttribute('aria-pressed', vo ? 'true' : 'false'); b.title = vo ? 'Snacks talking' : 'Snacks quiet'; } });
    ['soundBtn', 'soundBtn2'].forEach(function (id) { var b = $(id); if (b) { b.classList.toggle('off', !so); b.setAttribute('aria-pressed', so ? 'true' : 'false'); b.title = so ? 'Sound effects on' : 'Sound effects off'; } });
    ['musicBtn', 'musicBtn2'].forEach(function (id) { var b = $(id); if (b) { b.classList.toggle('off', !mo); b.setAttribute('aria-pressed', mo ? 'true' : 'false'); b.title = mo ? 'Music on' : 'Music off'; } });
  }

  function renderAll() {
    var p = phase();
    if (p !== S.lastPhase) { S.sig = {}; if (p === 'lobby') { Draw.clear(); } if (S.lastPhase === 'lobby') { Menu.go(''); } }
    S.lastPhase = p;
    layout(p);
    renderChips(); renderBanner(p); renderCover(p); renderRack(p); renderOpts(p); renderView(p); renderActions(p); renderWins(p); renderReplays(p); renderSound(); renderMenu(p); renderHud(p); renderPause(p); renderSaveBtn(p); renderPad(p); renderHand(p);
    Music.set(mood(p));
    if (S.work) { S.work.render(); }
    Menu.tidy();
  }
  /* One phone for everyone: before a different player's turn the match waits behind a card that says who
     to pass the phone to. Ready (or Space, or Enter) starts their turn. */
  function handReady() {
    if (!S.hand) { return; }
    S.lastHand = S.hand; S.hand = ''; S.turnStart = Date.now() + 500; S.firstSeen = S.lastFeedAt = Date.now();
    Snd.unlock(); Music.unlock(); renderAll();
    try { $('cv').focus({ preventScroll: true }); } catch (e) { /* no matter */ }
  }
  function renderHand(p) {
    var box = $('handBox'), w = S.w, on = !!S.hand && p === 'playing' && !!w && !S.replay && !S.film && !pausedNow() && !S.menu;
    box.hidden = !on;
    var sig = on ? S.wKey + '|' + S.hand : '';
    if (S.sig.hand === sig) { return; }
    S.sig.hand = sig;
    box.textContent = '';
    if (!on) { return; }
    var q = w.squads[w.cur.sq], go = btn('btn primary big', 'Ready', handReady);
    box.style.setProperty('--col', colOf(q.cast));
    box.appendChild(el('p', 'hand-pass', 'Pass the phone to'));
    box.appendChild(el('h2', null, nameOf(q.id)));
    box.appendChild(el('p', null, upText(w) + ' is up.'));
    box.appendChild(go);
    try { go.focus({ preventScroll: true }); } catch (e) { /* no matter */ }
  }
  var lastSec = -1;
  function tick() {
    var p = phase(), w = S.w, wb = $('workBanner');
    S.workNote = S.play && wb && !wb.hidden ? ($('workText').textContent + ($('workClock').hidden ? '' : ' ' + $('workClock').textContent)).trim() : '';
    if (p !== S.lastPhase) { renderAll(); return; }
    layout(p);
    renderChips(); renderBanner(p); renderCover(p); renderRack(p); renderOpts(p); renderView(p); renderActions(p); renderHud(p); renderPause(p); renderSaveBtn(p); renderPad(p); renderHand(p);
    Music.set(mood(p));
    if (p === 'playing' && w.ph === 'aim' && myTurn() && !pausedNow()) {            // the last five seconds tick
      var s = Math.ceil(w.timer / G.TPS);
      if (s !== lastSec && s <= 5 && s > 0) { Snd.play('tick'); }
      lastSec = s;
    }
  }

  // ---------- the turn player's controls ----------
  /* Which key does what is the player's own business: keys.js. The mouse does not aim or fire (a stray click must never let a shot go): with a weapon you
     point at a spot a left click places it there; right click jumps. Dragging looks around the cellar. */
  // where the pointer is: on the screen (960 by 540 whatever size the picture is drawn), and in the cellar
  function place(e) {
    var r = $('cv').getBoundingClientRect();
    S.scr = { x: (e.clientX - r.left) * Draw.vw() / r.width, y: (e.clientY - r.top) * G.H / r.height };
    S.cursor = Draw.toWorld(S.scr.x, S.scr.y);
    return S.cursor;
  }
  function pressFire() {
    var w = S.w, kind = G.WEAPONS[w.wp].kind;
    if (w.ph === 'retreat' && w.chars[w.cur.ch].rope) { queue(C.FIRE, 0, 0); return; }          // a bottle top dropped off the line: it can still let go
    if (w.ph !== 'aim') { return; }
    if (CHARGED[kind]) { if (!w.charging) { queue(C.PRESS, 0, 0); } }
    else if (kind === 'ray' || kind === 'prod' || kind === 'dig' || kind === 'heal' || kind === 'mine' || kind === 'hose' || kind === 'rope' || kind === 'turret' || kind === 'pie' || kind === 'quake' || kind === 'brolly' || kind === 'burst' || kind === 'bat' || kind === 'ball' || kind === 'punch') { if (!w.hose && !w.burst) { queue(C.FIRE, 0, 0); } }
  }
  function letGo() {
    var w = S.w, kind = w ? G.WEAPONS[w.wp].kind : '';
    if (myTurn() && CHARGED[kind]) { queue(C.FIRE, 0, 0); }
  }
  function dropKeys() {
    S.drag = null; Stick.id = null; Fing = {};
    if (!myTurn()) { S.keys = {}; return; }
    ['l', 'r', 'u', 'd'].forEach(function (k) { if (S.keys[k]) { queue({ l: C.L, r: C.R, u: C.U, d: C.D }[k], 0, 0); } });
    if (S.keys.fire) { letGo(); }
    S.keys = {};
  }
  // a number key: the fuse in seconds or, with a strike in hand, 1 2 3 for which way it comes in
  function setting(n) {
    var w = S.w, wp = G.WEAPONS[w.wp];
    if (w.ph !== 'aim' || w.charging) { return; }
    if (wp.fuses) { if (wp.fuses.indexOf(n) >= 0) { queue(C.SET, 0, wp.fuses.indexOf(n)); } }
    else if (wp.slant && n >= 1 && n <= 3) { queue(C.SET, 2, n - 1); }
    else if (wp.pole && n >= 1 && n <= 2) { queue(C.SET, 3, n - 1); }
  }
  // a shelf in hand: a step round (15 degrees), on past on end and back round to flat
  function turnShelf(dir) {
    var w = S.w;
    if (myTurn() && G.WEAPONS[w.wp].turns && w.ph === 'aim' && !w.charging) { queue(C.SET, 4, (w.turnI + dir + G.PLANK.TILTS.length) % G.PLANK.TILTS.length); }
  }
  // - and +: a shelf's turn, or else the bounce
  function lessMore(dir) { if (G.WEAPONS[S.w.wp].turns) { turnShelf(dir); } else { bounce(dir); } }
  function bounce(dir) {
    var w = S.w, v = w.bounceI + dir;
    if (G.WEAPONS[w.wp].bouncy && w.ph === 'aim' && !w.charging && v >= 0 && v < BOUNCES.length) { queue(C.SET, 1, v); }
  }
  function typing(e) { var t = e.target && e.target.tagName; return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT'; }
  function onKey(e, down) {
    if (S.bind) { catchKey(e, down); return; }
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || typing(e)) { return; }
    var k = e.key, act = Keys.of(e), once = down && !e.repeat, skip = act === 'fire' || act === 'jump' || k === ' ' || k === 'Enter';
    if (S.film) {
      if (skip || k === 'Escape' || k === 'Tab') { e.preventDefault(); }
      if (once) {
        if (k === 'Escape') { closeFilm(); }
        else if (skip) { if (S.film.done) { filmAgain(); } else { S.film.R.skip = true; } }
      }
      return;
    }
    if (Menu.on()) { if (k === 'Escape') { if (once) { Menu.back(); } } else if (down) { Menu.arrows(e); } return; }
    if (S.hand && !pausedNow() && act !== 'pause' && k !== 'Escape') { if (skip) { e.preventDefault(); if (once) { handReady(); } } return; }
    if (act === 'pause' || k === 'Escape') {          // pause and carry on (Esc shuts a pop-up or the panel first)
      if (once) {
        if (k === 'Escape' && S.pop) { setPop(false); }
        else if (k === 'Escape' && S.panel) { setPanel(false); }
        else if (k === 'Escape' && S.keysOpen) { S.keysOpen = false; S.sig.pause = ''; renderPause(phase()); }
        else if (k === 'Escape' && S.menu) { S.menu = false; renderAll(); }
        else if (phase() === 'playing') { togglePause(); }
      }
      return;
    }
    if (S.replay && !pausedNow() && skip) { e.preventDefault(); if (down) { skipReplay(); } return; }
    if (act === 'whole') { if (once && S.w) { Draw.toggleWhole(); renderView(phase()); } return; }
    if (act === 'centre') { if (down && S.w) { e.preventDefault(); Draw.centre(); } return; }
    if (act === 'panel') { if (phase() === 'playing' && mySquad() >= 0) { e.preventDefault(); if (once) { setPanel(!S.panel); } } return; }
    if (!myTurn()) { return; }
    if (down && pausedNow()) { return; }          // paused: keys can be let go, nothing new starts
    if (act) { e.preventDefault(); }
    var held = { left: 'l', right: 'r', up: 'u', down: 'd' }[act], digit = /^(Digit|Numpad)([1-9])$/.exec(Keys.codeOf(e));
    if (held) {
      if (!!S.keys[held] !== down) { S.keys[held] = down; queue({ l: C.L, r: C.R, u: C.U, d: C.D }[held], down ? 1 : 0, 0); }
      return;
    }
    if (act === 'fire') {
      if (down && !S.keys.fire) { S.keys.fire = true; pressFire(); } else if (!down && S.keys.fire) { S.keys.fire = false; letGo(); }
      return;
    }
    if (!down) { return; }
    if (act === 'less') { lessMore(-1); return; }
    if (act === 'more') { lessMore(1); return; }
    if (!once) { return; }
    if (act === 'jump') { queue(C.JUMP, 0, 0); }     // again in the air: the second jump
    else if (act === 'flip') { queue(C.FLIP, 0, 0); }
    else if (digit) { setting(Number(digit[2])); }
    else if (act === 'drop') { if (G.canDrop(S.w)) { queue(C.DROP, 0, 0); } }          // off a Beer Line
    else if (act === 'prev') { cycleWeapon(-1); }
    else if (act === 'next') { cycleWeapon(1); }
  }
  /* ---------- the keys, as each player likes them ----------
     keys.js holds them; this is the list to read and the board to change them on. Press a key on the
     board, then the one it is to be. S.bind is the one being waited for: { id, i }. */
  var keyNote = '', keyDraw = [];
  function keysChanged() { S.sig.opts = ''; S.sig.pause = ''; S.sig.lobby = ''; keyList(); keyDraw = keyDraw.filter(function (d) { return d.box.isConnected; }); keyDraw.forEach(function (d) { d.draw(); }); renderAll(); }
  function catchKey(e, down) {
    e.preventDefault(); e.stopPropagation();
    if (!down || e.repeat) { return; }
    var b = S.bind;
    S.bind = null;
    keyNote = e.key === 'Escape' ? '' : Keys.bind(b.id, b.i, Keys.codeOf(e));
    S.keyFocus = b.id + b.i;
    keysChanged();
  }
  function dropBind() { if (S.bind) { S.bind = null; keysChanged(); } }
  // what the keys do, to read: in the pop-up from the controls button and in the pause menu
  function keyList() {
    var box = $('keyList');
    box.textContent = '';
    function line(keys, does, join) {
      var dt = el('dt');
      keys.forEach(function (k, i) { if (i) { dt.appendChild(document.createTextNode(join || ' ')); } dt.appendChild(k.charAt(0) === '*' ? document.createTextNode(k.slice(1)) : el('kbd', null, k)); });
      box.appendChild(dt); box.appendChild(el('dd', null, does));
    }
    Keys.ACTIONS.forEach(function (a) {
      line(Keys.names(a.id), a.does, ' or ');
      if (a.id === 'fire') { line(['*Left click'], 'With a strike, a hop, a shelf, a magnet or the bin, puts it where you point. Drag to look around the cellar.'); }
      if (a.id === 'more') { line(['1', '5'], 'Fuse, in seconds. With a strike in hand: 1 left, 2 straight, 3 right. With a magnet: 1 pull, 2 push.', ' to '); }
    });
    line(['*Mouse'], 'Look around a big cellar: rest the pointer at the edge of the picture, or drag with the left or middle button');
  }
  function keyBoard() {
    var box = el('div', 'keyboard'), d = { box: box, draw: draw };
    function draw() {
      box.textContent = '';
      var ids = Object.keys(Keys.LAYOUTS), at = ids.indexOf(Keys.layout()), row = settingRow('Start from', seg('Keys', ids.map(function (id) { return Keys.LAYOUTS[id].name; }), at, function (i) { Keys.pick(ids[i]); keyNote = ''; keysChanged(); }, true, 'layout'));
      row.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
      box.appendChild(row);
      box.appendChild(el('p', 'hint', Keys.LAYOUTS[Keys.layout()].note + ' Press any key below to change it. Your keys are kept in this browser.'));
      var grid = el('div', 'keygrid');
      Keys.ACTIONS.forEach(function (a) {
        var r = el('div', 'keyrow'), two = Keys.two(a.id);
        r.appendChild(el('span', 'key-does', a.name));
        [0, 1].forEach(function (i) {
          var wait = S.bind && S.bind.id === a.id && S.bind.i === i, b = btn('keycap' + (wait ? ' wait' : '') + (two[i] ? '' : ' none'), wait ? 'Press a key' : Keys.label(two[i]) || 'add', function () { keyNote = ''; S.bind = wait ? null : { id: a.id, i: i }; S.keyFocus = a.id + i; keysChanged(); });
          b.dataset.keep = 'key-' + a.id + i;
          b.setAttribute('aria-label', a.name + (i ? ', second key' : '') + ': ' + (wait ? 'waiting for a key' : two[i] ? Keys.label(two[i]) : 'none') + '. Press to change.');
          r.appendChild(b);
        });
        var x = btn('key-clear', '×', function () { Keys.clear(a.id); keyNote = ''; S.keyFocus = a.id + 1; keysChanged(); });
        x.disabled = !two[1]; x.setAttribute('aria-label', 'Take the second key off ' + a.name);
        r.appendChild(x);
        grid.appendChild(r);
      });
      box.appendChild(grid);
      var note = el('p', 'hint key-note', S.bind ? 'Press the new key, or Esc to leave it as it was.' : keyNote || 'Esc and the numbers stay as they are: Esc pauses, and the numbers set a fuse.');
      note.setAttribute('role', 'status'); box.appendChild(note);
      if (Keys.changed()) { box.appendChild(btn('btn', 'Put the ' + Keys.LAYOUTS[Keys.layout()].name + ' keys back as they came', function () { Keys.reset(); keyNote = ''; keysChanged(); })); }
      if (S.keyFocus) { var f = box.querySelector('[data-keep="key-' + S.keyFocus + '"]'); if (f && box.isConnected) { f.focus({ preventScroll: true }); S.keyFocus = ''; } }
    }
    draw(); keyDraw.push(d);
    return box;
  }
  function onMove(e) {
    if (S.touch) { fingerMove(e); return; }
    place(e);
    if ((e.buttons & 2) && !(S.btns & 2) && myTurn() && !pausedNow()) { queue(C.JUMP, 0, 0); }      // right button pressed while the left is held
    S.btns = e.buttons;
    var d = S.drag;
    if (!d) { return; }
    var r = $('cv').getBoundingClientRect(), sx = (e.clientX - d.cx) * Draw.vw() / r.width, sy = (e.clientY - d.cy) * G.H / r.height;
    if (!d.on && sx * sx + sy * sy > 49) { d.on = true; }
    if (d.on) { Draw.look(d.vx - sx / d.vz, d.vy - sy / d.vz); }          // the picture comes with the pointer
  }
  function onDown(e) {
    Snd.unlock(); Music.unlock();
    e.preventDefault();
    S.btns = e.buttons;
    if (S.film) { if (!S.film.done) { S.film.R.skip = true; } return; }
    if (S.replay && !pausedNow()) { skipReplay(); return; }
    if (S.pop) { setPop(false); }
    $('cv').focus();
    if (S.touch) { fingerDown(e); return; }
    place(e);
    if (pausedNow()) { return; }
    if (e.button === 2) { if (myTurn()) { queue(C.JUMP, 0, 0); } return; }
    if (e.button > 1) { return; }
    var v = Draw.grab();
    S.drag = { cx: e.clientX, cy: e.clientY, on: false, vx: v.x, vy: v.y, vz: v.z, btn: e.button };
    try { $('cv').setPointerCapture(e.pointerId); } catch (err) { /* the drag still works inside the picture */ }
  }
  // letting go without having dragged: a click that places whatever is pointed at a spot
  function onUp(e) {
    if (S.touch) { fingerUp(e); return; }
    S.btns = e && typeof e.buttons === 'number' ? e.buttons : 0;
    var d = S.drag;
    S.drag = null;
    if (!d || d.on) { return; }
    if (S.panel) { setPanel(false); return; }
    if (d.btn !== 0 || !myTurn() || !S.cursor || pausedNow() || Date.now() - S.focusAt < 350) { return; }
    var w = S.w;
    if (w.ph === 'aim' && POINTED[G.WEAPONS[w.wp].kind]) { queue(C.POINT, Math.round(S.cursor.x), Math.round(S.cursor.y)); }
  }
  function onMenu(e) { e.preventDefault(); }          // right click is a jump: no menu over the picture

  // ---------- by touch ----------
  /* A stick bottom left, and Fire, Jump, Flip and Weapons bottom right. The stick goes one way at a
     time, whichever it is pushed most: sideways walks, up and down aims, so aiming never walks a
     snack off a ledge. A gentle push is slow. On a Beer Line it goes both ways at once. A finger on
     the picture only looks around (two zoom it) and picks a spot: it never jumps or fires. */
  var SPOT = { strike: 1, hop: 1, build: 1, magnet: 1 };          // weapons that need a spot picked, then the button
  var Stick = { id: null, ox: 0, oy: 0, dx: 0, dy: 0, axis: '', acc: 0 }, Fing = {}, REACH = 46, DEAD = 9, SOFT = 30;
  // a weapon's words with the touch buttons in place of the keys
  function say(t) { return !S.touch ? Keys.words(t) : t.replace('Space or Enter lets go', 'Let go when you like').replace('Space fires', 'Fire throws').replace(/\bSpace\b/g, 'Fire').replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap'); }
  // the start of them, as many whole sentences as a small screen has room for; the rest is under The weapons
  function brief(t) { var out = ''; (t.match(/[^.]+(\.|$)/g) || [t]).map(function (s) { return s.trim(); }).some(function (s) { if (out.length > 45 && out.length + s.length > 125) { return true; } out += (out ? ' ' : '') + s; return false; }); return out; }
  function setTouch(on) {
    if (S.touch === on) { return; }
    dropKeys(); S.scr = null; S.cursor = null;
    S.touch = on; document.body.classList.toggle('co-touch', on);
    S.sig = {}; renderAll(); fit();
  }
  function hold(k, on) { if (!!S.keys[k] !== on) { S.keys[k] = on; queue({ l: C.L, r: C.R, u: C.U, d: C.D }[k], on ? 1 : 0, 0); } }
  // asked every loop: turns where the stick is into walking, aiming or swinging
  function steer(now, dt) {
    var s = Stick, w = S.w, want = { l: false, r: false, u: false, d: false }, ax = Math.abs(s.dx), ay = Math.abs(s.dy), far = Math.sqrt(ax * ax + ay * ay);
    var key = w ? S.wKey + w.wp + w.ph : '';
    if (S.spotKey !== key) { S.spotKey = key; S.cursor = null; }          // a spot is picked for the weapon in hand, this turn
    if (!myTurn()) { return; }
    if (s.id !== null && far >= DEAD && !pausedNow()) {
      if (w.chars[w.cur.ch].rope) {
        s.axis = '';
        want.l = s.dx < -far * 0.38; want.r = s.dx > far * 0.38; want.u = s.dy < -far * 0.38; want.d = s.dy > far * 0.38;
      } else {
        if (!s.axis) { s.axis = ax >= ay ? 'x' : 'y'; } else if (s.axis === 'x' ? ay > ax * 1.7 : ax > ay * 1.7) { s.axis = s.axis === 'x' ? 'y' : 'x'; s.acc = 0; }
        if (s.axis === 'x') { var step = ax >= SOFT || now % 150 < 55; want.l = s.dx < 0 && step; want.r = s.dx > 0 && step; }
        else if (ay >= SOFT) { want.u = s.dy < 0; want.d = s.dy > 0; }
        else if (w.ph === 'aim') {
          s.acc += dt / 1000 * (4 + 9 * (ay - DEAD) / (SOFT - DEAD));          // 4 to 13 degrees a second; full push is 30
          if (s.acc >= 1) { var by = Math.floor(s.acc); s.acc -= by; Draw.centre(); queue(C.AIM, w.chars[w.cur.ch].face, w.elev + (s.dy < 0 ? by : -by)); }
        }
      }
    } else { s.axis = ''; s.acc = 0; }
    hold('l', want.l); hold('r', want.r); hold('u', want.u); hold('d', want.d);
  }
  function stickAt(e) {
    var s = Stick, dx = e.clientX - s.ox, dy = e.clientY - s.oy, far = Math.sqrt(dx * dx + dy * dy), k = far > REACH ? REACH / far : 1;
    s.dx = dx * k; s.dy = dy * k;
    $('stickTop').style.transform = 'translate(' + s.dx + 'px,' + s.dy + 'px)';
  }
  function stickDown(e) {
    e.preventDefault();
    if (Stick.id !== null) { return; }
    var r = $('stick').getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2, dx = e.clientX - mx, dy = e.clientY - my;
    Stick.id = e.pointerId; Stick.axis = ''; Stick.acc = 0;
    // a thumb put down near the middle starts from where it is; one put down on a side pushes that way at once
    var close = dx * dx + dy * dy < 22 * 22;
    Stick.ox = close ? e.clientX : mx; Stick.oy = close ? e.clientY : my;
    try { $('stick').setPointerCapture(e.pointerId); } catch (err) { /* still works over the stick */ }
    $('stick').classList.add('held'); stickAt(e);
  }
  function stickMove(e) { if (e.pointerId === Stick.id) { stickAt(e); } }
  function stickUp(e) {
    if (e.pointerId !== Stick.id) { return; }
    Stick.id = null; Stick.dx = Stick.dy = 0; $('stickTop').style.transform = ''; $('stick').classList.remove('held');
    steer(Date.now(), 0);
  }
  /* A button for a finger: goes on the press, not the lift, and stays with the finger that pressed
     it. A switch or a keyboard, which only sends a click, gets a press and a lift. */
  function finger(id, down, up) {
    var b = $(id), on = null;
    function off(e) { if (e.pointerId !== on) { return; } on = null; b.classList.remove('held'); if (up) { up(); } }
    b.addEventListener('pointerdown', function (e) {
      e.preventDefault(); if (on !== null || b.disabled) { return; }
      on = e.pointerId; b.classList.add('held'); try { b.setPointerCapture(e.pointerId); } catch (err) { /* as above */ }
      down();
    });
    b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    b.addEventListener('click', function (e) { if (e.detail === 0 && !b.disabled) { down(); if (up) { up(); } } });
  }
  function padFire() {
    if (!myTurn() || pausedNow()) { return; }
    var w = S.w, kind = G.WEAPONS[w.wp].kind;
    if (w.ph === 'aim' && SPOT[kind]) {
      if (S.cursor) { queue(C.POINT, Math.round(S.cursor.x), Math.round(S.cursor.y)); } else { S.tipUntil = Date.now() + 5000; }
      return;
    }
    S.keys.fire = true; pressFire();
  }
  function padLift() { if (S.keys.fire) { S.keys.fire = false; letGo(); } }
  function padDo(code) { if (myTurn() && !pausedNow()) { queue(code, 0, 0); } }
  function padGun() { if (S.w && G.canDrop(S.w) && myTurn()) { padDo(C.DROP); } else { setPanel(!S.panel); } }
  function renderPad(p) {
    var box = $('pad'), w = S.w, show = !!S.touch && p === 'playing' && mySquad() >= 0 && !w.over && !S.film && !S.replay;
    box.hidden = !show;
    if (!show) { S.sig.pad = ''; if (Stick.id !== null) { stickUp({ pointerId: Stick.id }); } return; }
    var mine = myTurn() && (w.ph === 'aim' || w.ph === 'retreat'), sq = w.squads[mySquad()], o = mine ? w.chars[w.cur.ch] : null, i = mine ? w.wp : sq.wsel || 0, wp = G.WEAPONS[i], rope = !!(o && o.rope), drop = mine && G.canDrop(w);
    var sig = [mine, w.ph, i, sq.ammo[i], rope, drop, w.steer ? 1 : 0, o && o.brolly ? 1 : 0].join('|');
    if (S.sig.pad === sig) { return; }
    S.sig.pad = sig;
    box.classList.toggle('idle', !mine);
    setText($('padFireText'), rope ? 'Let go' : w.steer ? 'Go' : SPOT[wp.kind] && wp.kind !== 'strike' ? 'Place' : 'Fire');
    $('padFire').disabled = !(mine && (w.ph === 'aim' || rope));
    $('padJump').disabled = $('padFlip').disabled = !mine || rope;
    var g = $('padGun'), show2 = drop ? G.WEAPONS[G.CAP_W] : wp, n = sq.ammo[drop ? G.CAP_W : i];
    g.textContent = ''; g.appendChild(Draw.icon(show2.id));
    if (n >= 0) { g.appendChild(el('span', 'left', String(n))); }
    g.appendChild(el('span', 'pad-word', drop ? 'Drop' : 'Weapons'));
    g.setAttribute('aria-label', drop ? 'Drop a bottle top' : 'Weapons. In hand: ' + wp.name);
    g.disabled = rope && !drop;
  }
  // the fingers on the picture
  function spotOn(e) { var r = $('cv').getBoundingClientRect(); return { x: (e.x - r.left) * Draw.vw() / r.width, y: (e.y - r.top) * G.H / r.height }; }
  function fingers() { return Object.keys(Fing).map(function (k) { return Fing[k]; }); }
  function rebase(f) { var v = Draw.grab(); f.x0 = f.x; f.y0 = f.y; f.v = v; }
  function pinchFrom(a, b) {
    var pa = spotOn(a), pb = spotOn(b), v = Draw.grab(), mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    S.pinch = { d: Math.max(20, Math.sqrt((pa.x - pb.x) * (pa.x - pb.x) + (pa.y - pb.y) * (pa.y - pb.y))), z: v.z, wx: mx / v.z + v.x, wy: my / v.z + v.y };
    a.moved = b.moved = true;
  }
  function fingerDown(e) {
    if (S.panel) { setPanel(false); return; }
    if (pausedNow() || e.button > 0) { return; }
    var list = fingers();
    if (list.length >= 2) { return; }
    var f = Fing[e.pointerId] = { x: e.clientX, y: e.clientY, moved: false, mark: null };
    rebase(f);
    try { $('cv').setPointerCapture(e.pointerId); } catch (err) { /* still works inside the picture */ }
    if (list.length === 1) { pinchFrom(list[0], f); return; }
    // on the marker of a spot already picked: it comes with the finger, so the finger need not cover it
    if (S.cursor && myTurn() && SPOT[G.WEAPONS[S.w.wp].kind]) {
      var p = spotOn(f), v = f.v, dx = (S.cursor.x - v.x) * v.z - p.x, dy = (S.cursor.y - v.y) * v.z - p.y, u = 40 * Draw.vw() / $('cv').getBoundingClientRect().width;
      if (dx * dx + dy * dy < u * u) { f.mark = { x: S.cursor.x, y: S.cursor.y }; }
    }
  }
  function fingerMove(e) {
    var f = Fing[e.pointerId];
    if (!f) { return; }
    f.x = e.clientX; f.y = e.clientY;
    var list = fingers(), r = $('cv').getBoundingClientRect(), k = Draw.vw() / r.width;
    if (list.length === 2 && S.pinch) {
      var a = spotOn(list[0]), b = spotOn(list[1]), d = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
      Draw.pinch(S.pinch.z * d / S.pinch.d, S.pinch.wx, S.pinch.wy, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    var dx = f.x - f.x0, dy = f.y - f.y0;
    if (!f.moved && dx * dx + dy * dy > 81) { f.moved = true; }
    if (!f.moved) { return; }
    if (f.mark) { S.cursor = { x: f.mark.x + dx * k / f.v.z, y: f.mark.y + dy * k / f.v.z }; }
    else { Draw.look(f.v.x - dx * k / f.v.z, f.v.y - dy * k / f.v.z); }
  }
  function fingerUp(e) {
    var f = Fing[e.pointerId], w = S.w;
    if (!f) { return; }
    delete Fing[e.pointerId]; S.pinch = null;
    fingers().forEach(rebase);                    // the one left down carries on from where it is
    if (f.moved || e.type === 'pointercancel' || !myTurn() || pausedNow() || w.ph !== 'aim') { return; }
    var kind = G.WEAPONS[w.wp].kind, p = spotOn(f), at = Draw.toWorld(p.x, p.y);
    if (SPOT[kind]) { S.cursor = at; }
    else if (kind === 'homing' && !w.charging) { queue(C.POINT, Math.round(at.x), Math.round(at.y)); }
  }

  // ---------- start ----------
  async function init() {
    var cv = $('cv');
    Draw.start(cv);
    S.myLook = readLook(); keyList();
    ['voiceBtn', 'musicBtn', 'soundBtn'].forEach(function (id) { $(id + '2').appendChild($(id).querySelector('svg').cloneNode(true)); });
    Menu.start(); renderAll(); fit();
    ['soundBtn', 'soundBtn2'].forEach(function (id) { if ($(id)) { $(id).addEventListener('click', function () { Snd.toggle(); renderSound(); S.sig.pause = ''; renderPause(phase()); }); } });
    ['musicBtn', 'musicBtn2'].forEach(function (id) { if ($(id)) { $(id).addEventListener('click', function () { Music.toggle(); renderSound(); S.sig.pause = ''; renderPause(phase()); }); } });
    ['voiceBtn', 'voiceBtn2'].forEach(function (id) { $(id).addEventListener('click', function () { Talk.toggle(); renderSound(); S.sig.pause = ''; renderPause(phase()); }); });
    $('pauseBtn').addEventListener('click', function () { togglePause(); });
    $('fullBtn').addEventListener('click', toggleFull);
    $('filmClose').addEventListener('click', closeFilm);
    $('saveReplay').addEventListener('click', function () { saveReplay(liveRecord()); renderSaveBtn(phase()); });
    $('ctlBtn').addEventListener('click', function () { setPop(!S.pop); });
    window.addEventListener('focus', function () { S.focusAt = Date.now(); });
    /* Touch buttons come up when the screen is mainly for fingers, or at the first touch on one that
       takes both; there a mouse press puts them away again. */
    var hand = window.matchMedia ? matchMedia('(pointer: coarse)') : { matches: false };
    document.addEventListener('pointerdown', function (e) {
      Snd.unlock(); Music.unlock();
      if (e.pointerType === 'touch') { setTouch(true); } else if (e.pointerType === 'mouse' && !hand.matches) { setTouch(false); }
    }, true);
    // a phone only lets sound start once the finger lifts
    ['pointerup', 'click'].forEach(function (n) { document.addEventListener(n, function () { Snd.unlock(); Music.unlock(); }, true); });
    if (hand.addEventListener) { hand.addEventListener('change', function () { setTouch(hand.matches); }); }
    $('stick').addEventListener('pointerdown', stickDown); $('stick').addEventListener('pointermove', stickMove);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { $('stick').addEventListener(n, stickUp); });
    finger('padFire', padFire, padLift);
    finger('padJump', function () { padDo(C.JUMP); }); finger('padFlip', function () { padDo(C.FLIP); }); finger('padGun', padGun);
    $('rackShut').addEventListener('click', function () { setPanel(false); });
    window.addEventListener('pointercancel', function (e) { if (S.touch) { fingerUp(e); } });
    setTouch(hand.matches);
    document.addEventListener('fullscreenchange', function () { fit(); S.sig.pause = ''; renderHud(phase()); });
    document.addEventListener('keydown', function (e) { Snd.unlock(); Music.unlock(); onKey(e, true); });
    document.addEventListener('keyup', function (e) { onKey(e, false); });
    window.addEventListener('blur', function () { dropKeys(); dropBind(); });
    document.addEventListener('pointerdown', function (e) { if (S.bind && !(e.target.closest && e.target.closest('.keycap'))) { dropBind(); } }, true);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('wheel', function (e) {          // a shelf in hand: the wheel turns it, a step a notch
      var w = S.w;
      if (!w || !myTurn() || !G.WEAPONS[w.wp].turns || pausedNow()) { return; }
      e.preventDefault();
      S.wheel = (S.wheel || 0) + e.deltaY;
      while (Math.abs(S.wheel) >= 60) { var st = S.wheel > 0 ? 1 : -1; S.wheel -= st * 60; turnShelf(st); }
    }, { passive: false });
    cv.addEventListener('pointerleave', function () { if (!S.drag && !S.touch) { S.scr = null; S.cursor = null; } });
    $('viewBtn').addEventListener('click', function () { if (S.touch && Draw.away()) { Draw.centre(); } else { Draw.toggleWhole(); } renderView(phase()); cv.focus(); });
    $('cellar').addEventListener('contextmenu', onMenu);
    window.addEventListener('resize', fit);
    window.addEventListener('pointerup', onUp);

    S.firstLoad = Date.now();
    var ctx = await K.connect('co-demo');
    // this game's corner of the shared database: every path gets 'co-' (see K.scopeDb)
    S.db = K.scopeDb(ctx.db, 'co'); S.user = ctx.user; S.demo = ctx.demo; S.me = ctx.me;
    S.local = !!ctx.local;          // the stand-alone app: one phone plays for every seat
    if (S.local) { S.me = localMe(); S.myLook = null; S.hand = ''; S.lastHand = ''; document.body.classList.add('co-local'); }
    // a shared phone put down or locked mid-match: the match waits, so nobody loses their go
    document.addEventListener('visibilitychange', function () { if (S.local && document.hidden && phase() === 'playing' && !S.hand && canPause() && !pausedNow()) { setPause(true); } });
    if (!S.db) { lost(); return; }
    if (S.demo) { window.coDemo = S; window.coTalk = Talk; }          // for poking at on this PC's preview only
    S.names = K.names(ctx, renderAll);
    S.work = S.local ? { frozen: function () { return false; }, guard: function () { return Promise.resolve(); }, render: function () {}, tick: function () {}, upText: '' } : K.workTime({
      db: S.db, me: S.me, onChange: renderAll, setFlash: function (t) { S.flash = t; },
      upText: 'Play time is up. Nobody can start a match until the host reopens the table.',
      hint: 'Only you see this. Everyone gets a countdown at the top. When it runs out, nobody can start a match until you add time or end work time. A match already running finishes.'
    });

    loadTimer = setTimeout(function () { if (!(S.got.table && S.got.state)) { S.conn = 'slow'; renderAll(); } }, 10000);
    tableRef().onSnapshot(onTable, lost);
    stateRef().onSnapshot(onState, lost);
    feedRef().onSnapshot(onFeed, function () { S.got.feed = true; });
    S.db.collection('history').onSnapshot(onHistory, function () {});
    S.db.collection(REPLAYS).onSnapshot(onReplays, function () {});
    S.db.doc(TALLY).onSnapshot(onTally, function () {});
    setInterval(function () { loop(); }, 16);
    setInterval(tick, 200);
    setInterval(function () { S.work.tick(); }, 1000);
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();
