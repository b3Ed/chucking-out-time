// Builds docs\, the stand-alone game: what the web link serves and what goes inside the Android app.
// Run from this folder:   node scripts/build.mjs
// Then look at it:        node scripts/serve.mjs      (http://127.0.0.1:8041/)
//
// The game itself is not kept here. It is the same source the Data Team Games hub is built from
// (..\Data Team Games\chucking-out-time), so a change made there reaches both. Pass another folder
// as the first argument if it has moved. This script copies the game in, adds the few files that only
// the stand-alone game has (shell\), and stamps the version.
//
// Before a release: put the next number, a name and one line of notes in shell\version.json. The
// installed app compares its own number with the one on the web link and offers the newer app.
import { cp, mkdir, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const games = resolve(process.argv[2] || join(here, '..', 'Data Team Games'));
const src = join(games, 'chucking-out-time'), kit = join(games, 'kit'), shell = join(here, 'shell'), out = join(here, 'docs');

const GAME = ['index.html', 'game.js', 'brain.js', 'music.js', 'sounds.js', 'snacks.js', 'scene.js', 'effects.js', 'keys.js', 'setup.js', 'menu.js', 'app.js'];
const KIT = ['kit.js', 'kit.css'];
const SHELL = ['local.js', 'local.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

// every swap must find its place exactly once, or the game's page has changed and this needs a look
function swap(s, a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) { throw new Error('index.html: expected one "' + a.slice(0, 60) + '", found ' + n); }
  return s.replace(a, () => b);
}

await rm(out, { recursive: true, force: true });
await mkdir(out);
for (const f of GAME) { await cp(join(src, f), join(out, f)); }
for (const f of KIT) { await cp(join(kit, f), join(out, f)); }
for (const f of SHELL) { await cp(join(shell, f), join(out, f)); }

let html = await readFile(join(out, 'index.html'), 'utf8');
html = html.replace(/<meta name="claude:search"[^>]*>\r?\n/, '');          // the hub's search words
html = swap(html, '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
  '<meta name="description" content="Squads of bar snacks fight across a flooding beer cellar, a turn at a time. Play the computer or pass the phone round.">\n' +
  '<meta name="theme-color" content="#14100d">\n' +
  '<link rel="manifest" href="manifest.webmanifest">\n' +
  '<link rel="icon" href="icon.svg" type="image/svg+xml">\n' +
  '<link rel="apple-touch-icon" href="icon-192.png">');
html = swap(html, '<link rel="stylesheet" href="kit.css">', '<link rel="stylesheet" href="kit.css">\n<link rel="stylesheet" href="local.css">');
html = swap(html, '<script src="kit.js"></script>', '<script src="kit.js"></script>\n<script src="local.js"></script>');
await writeFile(join(out, 'index.html'), html);

// This folder is public. The team's source names people in a couple of comments: reword those here,
// and stop the build if a name or the company is anywhere in what goes out. The words are spelt
// backwards so this file does not carry them either.
const back = s => [...s].reverse().join('');
const FIRST = back('yelhsA'), HIDE = ['yelhsa', 'namyeh', 'tenaiv'].map(back);
const REWORD = [[new RegExp(' \\(' + FIRST + ', (\\d{4}-\\d\\d-\\d\\d)\\)', 'g'), ' ($1)'], [new RegExp(FIRST + "'s Army", 'g'), "Dave's Army"]];
const PRIVATE = new RegExp(HIDE.join('|'), 'i');
const named = [];
for (const f of (await readdir(out)).filter(f => /\.(js|css|html|json|webmanifest|svg)$/.test(f))) {
  const was = await readFile(join(out, f), 'utf8');
  const now = REWORD.reduce((s, [a, b]) => s.replace(a, b), was);
  if (now !== was) { await writeFile(join(out, f), now); }
  if (PRIVATE.test(now)) { named.push(f + ': ' + now.split(/\r?\n/).findIndex(l => PRIVATE.test(l)) + 1); }
}
if (named.length) { throw new Error('a name that must not be public is in ' + named.join(', ') + '. Reword it in the source or add it to REWORD.'); }

const ver = JSON.parse(await readFile(join(shell, 'version.json'), 'utf8'));
if (!(ver.n > 0 && ver.n === Math.floor(ver.n)) || !ver.name) { throw new Error('shell/version.json needs a whole number n and a name'); }
ver.at = new Date().toISOString();
await writeFile(join(out, 'version.json'), JSON.stringify(ver, null, 2) + '\n');
await writeFile(join(out, '.nojekyll'), '');          // GitHub Pages: serve the files as they are

const files = (await readdir(out)).sort();
const sum = createHash('sha256');
for (const f of files) { if (f !== 'version.json') { sum.update(f).update(await readFile(join(out, f))); } }
console.log('Built docs\\ with ' + files.length + ' files. Version ' + ver.name + ' (number ' + ver.n + '). Contents ' + sum.digest('hex').slice(0, 12) + '.');
