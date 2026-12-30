/* The computer squads' thinking, done away from the page. Working out a turn takes from a tenth of
   a second to a second or more, and done on the page it stops the picture dead for that long. This
   runs beside it instead: app.js sends the position, this sends back the turn's inputs. The rules
   are the same game.js the page uses. If a browser will not start it, app.js thinks on the page. */
importScripts('game.js');
onmessage = function (e) {
  var d = e.data, G = self.Game;
  try { postMessage({ id: d.id, ev: G.cpuPlan(G.unpack(d.snap, d.squads, null), Math.random) }); }
  catch (err) { postMessage({ id: d.id, err: String(err && err.message || err) }); }
};
