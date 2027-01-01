# Mac App

Learn Studio also runs as a macOS app, next to the web app. The app is an
[Electron](https://www.electronjs.org/) shell in `desktop/` around the same static export that
Cloudflare Pages serves, so the web app and the Mac app are one codebase: every change to
`frontend/` reaches both. Everything here is free. There is no paid Apple Developer account,
code signing certificate or update service.

_Decided 2026-12-21: Mostafa chose Electron over Tauri and a plain website wrapper._

## Two apps

| App | What it shows | Use it for |
| --- | --- | --- |
| **Learn Studio** | The static export bundled inside the app, served at `app://studio/` | Daily work. Opens and edits courses offline. |
| **Learn Studio Preview** | The local web preview at `http://localhost:3100` | Checking every change in the Mac app the moment the web preview has it. |

Both are built from the same code. `LEARN_STUDIO_MODE=preview` selects the preview app (its own
name, bundle id `com.mostafaelsheikh.learnstudio.preview`, and no bundled web build).

## How it works

```mermaid
flowchart LR
  F[frontend/ static export] -->|npm run web| W[desktop/web]
  W -->|app://studio/| R[Window: the studio UI]
  R -- preload bridge --> M[Electron main process]
  M -->|system browser + 127.0.0.1 loopback| G[Google sign-in]
  M -->|token| R
  R -->|signInWithCredential| FA[Firebase Auth + Firestore]
```

| File | Role |
| --- | --- |
| `desktop/src/main.js` | Creates the window, serves `app://studio/`, guards navigation, builds the menu (its **Window** menu shows and hides the canvas panels), answers the bridge. |
| `desktop/src/preload.js` | Exposes `window.learnStudioDesktop` (`info`, `googleSignIn`, `checkForUpdates`, `onPanelCommand`, `cloudSignIn`, `cloudRefresh`, `secretStore`, `media`, `recording`, `social`) to the page. |
| `desktop/src/media.js` | The local media folder (`Media/` in the app data folder) for recordings and uploads; only `<sha256>.<ext>` names, bytes checked against the name. |
| `desktop/src/parts.js` | `Media/Recording/`: takes written to the disk while they record, so a crash does not lose them. |
| `desktop/src/recordingControls.js` | The menu bar item with the time and the ⌃⌥⌘ shortcuts, only while a take records ([Recording](Recording.md#say-it-again)). The Mac stays awake, quitting asks first, and a new build waits. |
| `desktop/src/fullScreen.js` | Follows the window in and out of full screen. macOS animates it for under a second, and a page that leaves (or goes back in) before the end gets stuck, so the page asks `fullScreenSettled`, waits for its turn, and then does only the last thing that was asked for (`frontend/src/lib/workspace/fullScreenQueue.ts`). Esc on the way in goes to the page, which leaves on arrival. |
| `desktop/src/recording.js` | Screen and window sources for the studio's own picker, and the whole-screen cursor sampling while a screen records. |
| `desktop/src/staticFiles.js` | Maps URLs to export files the way the static host does (`/docs` to `docs.html`, unknown paths to `404.html`); refuses paths outside the export. |
| `desktop/src/googleAuth.js` | Google sign-in through the system browser (OAuth 2.0 with PKCE and a loopback redirect). |
| `desktop/src/cloudAuth.js` | Save in cloud sign-in for OneDrive, Google Drive and Dropbox: system browser, PKCE, fixed loopback `http://localhost:53682/cloud/callback`; token exchange and refresh in the main process. Endpoints and scopes are fixed in the file. Google Drive uses the built-in desktop client, or the one set in the studio's Cloud storage settings when the app has none. See [Cloud Storage](Cloud-Storage.md#sign-in-flows). |
| `desktop/src/secretStore.js` | Cloud connections (tokens and keys) encrypted with Electron `safeStorage` (the macOS keychain) in `cloud-secrets.json` in the user data folder. Only `me_learn_studio_*` keys are accepted. |
| `desktop/src/social/` | Publishing to social platforms: one connector per platform, sign-in, the queue and its clock, old posts, comments. Tokens are in `social-secrets.json` (keychain-encrypted), the queue in `social-queue.json` ([Social Publishing](Social-Publishing.md)). |
| `desktop/src/updater.js` | Checks the update feed, verifies the download's SHA-256 and swaps the app bundle. |
| `desktop/src/config.js` | Reads `app-config.json` and environment overrides; decides the mode. |
| `frontend/src/lib/desktop.ts` | The web side of the bridge. The web app uses it only when it runs inside the Mac app. |

The menu bar's **Window** menu has **Show/Hide** for each canvas panel (Alt+1 to Alt+9 for the first nine, where Alt+9 shows or hides the timeline docked under the stage; later panels such as Cloud Storage have no shortcut), **Show
All Panels**, **Hide Interface (Canvas Only)** (`⌘\`), **Reset Workspace**, and a **Workspaces**
submenu (Edit, Design, Record, Audio, Review, Export on `⌥⇧1` to `⌥⇧6`, and **Reset to Saved
Layout**). Each item sends
a command on the `studio:panel-command` channel; the page checks it against the known panels and
ignores anything else. Inside the app, the page leaves these keys to the menu so a key press does
not toggle a panel twice. The panel list in `main.js` must match
`frontend/src/lib/workspace/panels.ts`, and its workspace list
`frontend/src/lib/workspace/workspaces.ts`; frontend tests check both.

The **File** menu is the studio's own ([Projects and the File Menu](Projects.md#file-menu)): **New
Project…** (`⌘N`), **Open Project…** (`⌘O`), **Open Recent**, **Close Project** (`⌘W`), **Close
All Projects**, **Next Project** (`⌃Tab`), **Previous Project** (`⌃⇧Tab`), **Save**
(`⌘S`), **Save As…** (`⌘⇧S`), **Import…** (`⌘⇧I`), the exports and the templates, plus **Play
Preview** (`K`) and **Close Window** (`⌘⇧W`). It works on every tab; items about the stage need the
Stage Canvas. The page tells the app which projects are recent and which items apply
(`setProjectMenu`), and the app checks what it is sent (`desktop/src/projectMenu.js`).

The **View** menu holds the canvas zoom: **Zoom In** (`⌘ =`), **Zoom Out** (`⌘ −`), **Zoom to
Fit** (`⌘ 0`) and **Actual Size** (`⌘ 1`). They zoom the stage canvas, not the whole page, and
travel on the same channel as the Window menu. Reload, developer tools and full screen are
there too.

Security settings: context isolation and the renderer sandbox are on, Node integration is off.
Only the app's own origin loads in the window; any other link opens in the default browser.
The main process refuses bridge calls that do not come from the app's own page.

## Sign-in

**For now Learn Studio is an experimental demo app** (Mostafa, 2026-12-21). `mac-refresh.sh`
builds it with `LEARN_STUDIO_DEMO=1`: the same role switcher and demo users as the local preview,
with data kept on this Mac (the app's own storage, separate from the browser's). Demo sign-in is
allowed only on the app's own host, `studio`. The Google flow below is used once
`LEARN_STUDIO_DEMO=0` and a desktop client are set.

Google refuses sign-in inside embedded app windows, so the popup the website uses cannot work in
the Mac app. Instead:

1. **Sign in with Google** in the app calls the bridge.
2. The app opens Google's sign-in page in Safari or Chrome and listens once on
   `http://127.0.0.1:<random port>/callback`.
3. After the account is chosen, the app exchanges the code (with PKCE) for a Google ID token.
4. The page signs in to Firebase with `signInWithCredential`. Roles, `studio_roles`, the owner
   check and the Firestore rules are exactly the same as on the web.

The app supports the Firebase sign-in mode (Option A). Option B's HTTP-only cookie is tied to
`.mostafaelsheikh.com` and does not reach an `app://` page.

### One-time Google setup

1. In the Google Cloud console of the **same project as Firebase**, create an OAuth client of
   type **Desktop app**. Firebase accepts ID tokens from clients in its own project.
2. Put its client ID and secret in `desktop/.env` (ignored by git):

   ```bash
   LEARN_STUDIO_GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com
   LEARN_STUDIO_GOOGLE_CLIENT_SECRET=<desktop client secret>
   ```

   Google treats a desktop client's secret as non-confidential, but it still stays out of the
   repository.
3. If the Firebase API key has HTTP referrer restrictions, it must also allow requests without
   a web referrer, or use a separate key for the Mac build.

## Offline use

- The whole UI ships inside the app, so it opens with no network, including the brand fonts and
  the font catalog.
- In the Mac app, Firestore uses a **persistent local cache** (IndexedDB). Courses that were
  opened once stay readable offline, and edits are queued and synced when the Mac is back online.
- Firebase keeps the sign-in between launches, so an offline launch stays signed in.
- Python code problems load Pyodide from jsDelivr, so they need the network the first time.

## Local files

Saving and opening files works through the Mac's own dialogs, with no extra permissions:

- Downloads, such as the AI Video Generator Kit `.zip` and preset exports, open a **Save** dialog.
- **Voice engine:** the app reaches the local [voice engine](Voice-Engine.md) through its main process,
  which only calls `127.0.0.1:8178` and a short list of paths. The
  [voice trainer](Voice-Creation.md#the-trainer) on `127.0.0.1:8179` is reached the same way.
- File pickers (portrait and audio uploads, **Import…**, **Open a file…**) open the Mac's **Open** dialog.
- **Export Project File…** opens a **Save** dialog for the `.lstudio` file.
- Files dragged onto the window are imported (see [Templates, Import and Project Files](Templates-and-Projects.md#import)).

The page never gets general disk access; it only sees the files you pick, plus its own media
folder for recordings ([Recording](Recording.md#where-recordings-are-kept)).

## Recording permissions

Recording the screen, camera, microphone or system audio needs macOS's consent, asked once per
app: **Camera**, **Microphone**, **Screen & System Audio Recording** and, on macOS 14.2 or later,
**System Audio Recording**. Only the app's own pages may use them. If one was refused, turn it
on in **System Settings > Privacy & Security** and restart the app. Details:
[Recording](Recording.md#mac-app-permissions).

## Live streaming

The app sends a live to every chosen platform itself, over RTMP and RTMPS, from the main process
(`desktop/src/live/`). Stream keys are kept in `live-secrets.json` in the data folder, encrypted
with the keychain. The camera, microphone and screen use the permissions above. While a live runs, the Mac stays
awake and quitting asks first. See [Live Streaming](Live-Streaming.md).

## Updates

| Where | How it stays current |
| --- | --- |
| Mostafa's Mac | `desktop/scripts/mac-refresh.sh` rebuilds both apps into `~/Applications` after the local preview pulls `main` (see below). |
| Any other Mac | The app reads a JSON feed (`LEARN_STUDIO_UPDATE_FEED_URL`) on launch and every 6 hours, and from **Learn Studio > Check for Updates…**. |

The feed looks like this:

```json
{ "version": "0.2.0", "url": "https://…/Learn Studio-0.2.0-universal-mac.zip", "sha256": "<64 hex>" }
```

The app downloads the zip over HTTPS, refuses it if the SHA-256 does not match, unpacks it with
`ditto`, and replaces itself after it quits. Electron's built-in updater (Squirrel.Mac) is not
used because it requires a paid Developer ID signature.

The feed and zip must be reachable without a GitHub login, because the repository is private.
Any free public host works (a public releases repository, Cloudflare R2 or Pages). With no feed
configured, the updater is off.

## Preview on every change

The local web preview on Mostafa's Mac (`~/workspace/lcms.mostafaelsheikh.com`,
`http://localhost:3100`) already pulls and rebuilds after every merge to `main`. The Mac apps
follow it:

- **Learn Studio Preview** shows `localhost:3100` directly. While the preview restarts it shows
  a "Waiting for the local preview" page and reloads by itself when the server is back.
- The same launchd job runs `desktop/scripts/mac-refresh.sh` after it rebuilds the web
  preview. The script rebuilds **Learn Studio** and **Learn Studio Preview** into
  `~/Applications`, but only when `frontend/` or `desktop/` changed since the last build. It
  keeps the last built commit in `~/Library/Application Support/Learn Studio Build/last-commit`.
- A commit whose build fails is tried only once (`last-commit.failed`); the next commit on
  `main` tries again. The web preview keeps running whatever happens to the Mac build.
- When both apps are installed, it runs the [checks](#checks-after-each-build).
- The web export is built in a private copy of `frontend/` (`desktop/.web-build/`), never in
  `frontend/` itself. A `next build` in `frontend/` would overwrite the `.next` folder of the
  running `next dev` and break `localhost:3100`; this happened once on 2026-12-21 and is why the
  copy exists.
- The rebuild installs into `~/Applications`, the only copy on the Mac and the one the Dock
  opens (checked 2026-12-21).
- **Restart prompt:** if **Learn Studio** is open while a new build is installed, the window
  keeps running the build it opened with. `build-web.js` writes `web/build-info.json`
  (`commit`, `builtAt`); the app checks it every 30 seconds and, once per new build, asks
  **"A new version of Learn Studio is ready" — Restart Now / Later**. It never restarts by
  itself, so unsaved work is never lost (Mostafa's choice, 2026-12-21). **Learn Studio Preview**
  does not need this: reload it with ⌘R.

The first run downloads Electron (about 100 MB) and takes a few minutes; later runs reuse the cache.

### Checks after each build

`mac-refresh.sh` ends with `npm run check`: the Mac app's unit tests and its
[end-to-end tests](Testing.md#end-to-end-tests), including the one that listens to a lesson's voice.
The end-to-end tests run also when a unit
test failed, and a test that hangs is stopped, so the check always ends. They run on their own data, without a window or sound, and do not touch the open app.

- The result is in `~/Library/Application Support/Learn Studio Build/last-check` (`passed` or
  `failed`, the commit and the time) and the details in `~/Library/Logs/learn-studio-check.log`.
- A failure shows a macOS notification. The new apps stay installed.
- An end-to-end test that already passed on the same code, such as on the branch before it merged, is
  not run again ([how](Testing.md#no-test-runs-twice)).
- When `main` has a newer commit by the end of the build, the check is left to that commit
  (`last-check` says `skipped`), so several merges in a row are checked once, on the last one.
- Only one `mac-refresh.sh` works at a time, build and check together. It holds
  `mac-refresh.lock` beside `last-commit`, which counts while its process runs, however long that
  takes. Another run says `already running` and leaves, even when the job that started it believes the
  first one is dead. When the first is done it goes on by itself to a commit pulled meanwhile.

## Build and run

```bash
cd desktop
npm ci
npm start                 # builds the web export, writes app-config.json, opens the app
npm run preview           # the preview app against http://localhost:3100
npm test                  # unit tests (config, static files, sign-in flow, updater)
npm run dist:mac          # Learn Studio as a universal .zip in desktop/dist/app
npm run dist:mac:preview  # Learn Studio Preview in desktop/dist/preview
```

`npm run web` builds the export in `desktop/.web-build/` (a copy of `frontend/`, `shared/` and
`docs/`, using `frontend/node_modules`) and copies the result to `desktop/web/`. It uses the same
`NEXT_PUBLIC_*` values as the web build (from `frontend/.env*` or the environment). Build on a Mac; electron-builder cannot make macOS apps on Linux.

The **Mac app** workflow (`.github/workflows/mac-app.yml`) builds the zip and `latest.json` on a
macOS runner when run by hand. See [Deployment](Deployment.md#6-mac-app).

## First launch

The app has a free ad-hoc signature but is not notarized by Apple, so macOS asks once:

1. Open **~/Applications** (or wherever you put the app) in Finder.
2. Control-click **Learn Studio** and choose **Open**, then **Open** again.

After that it opens normally. Apps built on the same Mac by `mac-refresh.sh` are not
quarantined and open straight away. Notarization would remove this step but needs the paid
Apple Developer Program, which is not planned.
