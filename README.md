# Chucking Out Time

Squads of bar snacks fight across a flooding beer cellar, a turn at a time. This repo is the stand-alone game: an Android app and a web link, for friends who do not have Claude.

One phone plays for every seat. Play the computer on your own, or add up to four players and pass the phone round: the game says when to pass it on. Nothing is sent anywhere. Matches, squads and settings are kept on the device.

## Play it

- Web link (any phone or laptop): https://b3ed.github.io/chucking-out-time/
- Android app: https://github.com/b3Ed/chucking-out-time/releases/latest/download/ChuckingOutTime.apk

To install the app, open the second link on the phone, open the download, and allow the browser to install apps when Android asks. Later versions install over the top and keep saved matches. The app says when a newer version is out and links to it.

iPhone friends use the web link. Share > Add to Home Screen gives them an icon.

## What is where

| Folder | What it holds |
|--------|---------------|
| `docs/` | The built game. GitHub Pages serves it as the web link, and the build puts the same files inside the app. Built by a script: do not edit by hand. |
| `shell/` | The few files only the stand-alone game has: `local.js` (keeps everything on the device, the back button, the "newer version" strip), the icon, the web manifest and `version.json`. |
| `android/` | The app: one full-screen page that shows the game. |
| `scripts/` | `build.mjs` makes `docs/`. `serve.mjs` shows it on this PC. |
| `.github/workflows/android.yml` | Builds the app on GitHub and puts it on the `latest` release. |
| `signing/` | The app's signing key. Git-ignored. Never commit it, and keep a copy somewhere safe. |

The game's own source is not in this repo. It is the same source the team's games page is built from, in `..\Data Team Games\chucking-out-time`, so one change reaches both. `app.js` plays the shared-phone way only when `local.js` asks it to.

## Send out an update

1. Change the game in `..\Data Team Games\chucking-out-time` and try it there.
2. In `shell/version.json`, add one to `n`, set `name` (for example `1.1`) and write one line of `notes`. Friends see the name and the notes in the app.
3. Build and look:

```powershell
node scripts/build.mjs
```

```powershell
node scripts/serve.mjs
```

   Then open http://127.0.0.1:8041/

4. Commit and push to `main`. The web link updates in a minute or two. GitHub builds the app in about five minutes and replaces the one on the `latest` release.
5. Friends' apps offer the new version the next time they open the app, once it is 20 minutes old (so the app is always built before anyone is sent to it).

Leave `n` alone for a change nobody needs telling about: the web link still updates, and the app picks the change up at its next version.

If a build fails, the reason is in `build-report.md` on the `ci-reports` branch.

## One-time GitHub setup

Do these in order. The secrets go in before the first push, so the very first app is signed with the real key.

1. Create a public repository `chucking-out-time` under `b3Ed`. Leave it empty: no README, no licence.
2. In the new repository: Settings > Secrets and variables > Actions > New repository secret, twice:
   - `KEYSTORE_B64`: the contents of `signing/KEYSTORE_B64.txt`
   - `KEYSTORE_PASSWORD`: the contents of `signing/KEYSTORE_PASSWORD.txt`
3. Push this folder to `main`. The push starts the first app build (Actions tab, about five minutes).
4. Settings > Pages: deploy from a branch, `main`, folder `/docs`.
5. Check the web link opens, install the app from the link above and play a turn. Then send both links to friends.

If the build ran before the secrets were in, add them and run it again: Actions > Build Android app > Run workflow. Do not share the app link until a build has run with the secrets. A build without them signs with a throwaway key, and an app signed that way cannot be updated in place: the phone has to uninstall first, which loses saved matches.

## The signing key

`signing/release.p12` signs every version. Android only lets an update install over the top if it is signed with the same key, so if this key is lost, every friend has to uninstall and install again. Copy the `signing/` folder somewhere safe and private. It is not in git on purpose.

## What it does not do

- No play over the internet. Friends on two phones cannot share a match: that needs a server, and this has none. The team's games page does that for people with Claude.
- No Play Store. Friends install from the link, which is why Android asks them to allow it once.
- The two fonts load from Google Fonts. With no connection the first time, the game falls back to the phone's own fonts and still plays.
