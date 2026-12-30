/* Chucking Out Time on its own, away from the Data Team Games page.

   There is no shared table out here, so everything is kept on the device it is played on, and one
   phone plays for every seat: on your own against the computer, or passed round between up to four
   people (app.js calls this S.local). This file loads after kit.js and before app.js.

   It also does the three things only the installed app needs: telling a player when a newer
   version is out, making the phone's back button do what Esc does, and nothing else. */
(function () {
  'use strict';
  var K = window.Kit;
  var SITE = 'https://b3ed.github.io/chucking-out-time/';
  var APK = 'https://github.com/b3Ed/chucking-out-time/releases/latest/download/ChuckingOutTime.apk';
  var IN_APP = location.hostname === 'appassets.androidplatform.net';
  var SETTLE_MS = 20 * 60 * 1000;          // a new version is on the web link a few minutes before its app is built

  // the table, the match and the replays live in this browser's own storage
  K.connect = function (prefix) {
    return Promise.resolve({ db: K.demoDb(prefix), user: null, demo: true, local: true, me: { id: 'local-1', isOwner: true, canWrite: true } });
  };

  /* The phone's back button, called by the app's shell. It does what Esc does: shuts a board, a panel
     or a replay, or pauses the match. false means there was nothing to go back from, so the shell
     puts the app away. */
  window.coBack = function () {
    var S = window.coDemo;
    if (!S) { return false; }
    var busy = !!(S.screen || S.film || S.bind || (S.table && S.table.status === 'playing'));
    if (!busy) { return false; }
    ['keydown', 'keyup'].forEach(function (n) {
      document.dispatchEvent(new KeyboardEvent(n, { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    });
    return true;
  };

  // ---------- a newer version ----------
  function get(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); });
  }
  function clean(v) { return v && v.n === Math.floor(v.n) && v.n > 0 ? { n: v.n, name: String(v.name || '').slice(0, 20), notes: String(v.notes || '').slice(0, 200), at: Date.parse(v.at) || 0 } : null; }
  function offer(v) {
    var bar = document.createElement('div'), text = document.createElement('span'), yes = document.createElement('a'), no = document.createElement('button');
    bar.className = 'co-upd'; bar.setAttribute('role', 'status');
    text.textContent = 'Version ' + v.name + ' is out' + (v.notes ? ': ' + v.notes : '.');
    yes.textContent = 'Get it'; yes.href = APK; yes.className = 'btn primary';
    no.textContent = 'Later'; no.type = 'button'; no.className = 'btn';
    no.addEventListener('click', function () { bar.remove(); try { sessionStorage.setItem('co-upd-later', String(v.n)); } catch (e) { /* asked again next time */ } });
    bar.appendChild(text); bar.appendChild(yes); bar.appendChild(no);
    document.body.appendChild(bar);
  }
  function lookForNewer() {
    if (!IN_APP || !window.fetch) { return; }
    Promise.all([get('version.json'), get(SITE + 'version.json?' + Date.now())]).then(function (got) {
      var mine = clean(got[0]), out = clean(got[1]), later = 0;
      try { later = +sessionStorage.getItem('co-upd-later') || 0; } catch (e) { /* none */ }
      if (mine && out && out.n > mine.n && out.n !== later && Date.now() - out.at > SETTLE_MS) { offer(out); }
    }).catch(function () { /* offline, or nothing newer to see: carry on */ });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', lookForNewer); } else { lookForNewer(); }
})();
