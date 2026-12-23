# Troubleshooting

## Sign-in

**"Demo sign-in is off in production builds."** A production build (including
`npm run build && npm start` locally) refuses demo mode. Use `npm run dev`, set
`NEXT_PUBLIC_AUTH_MODE=firebase` or `oidc`, or, for a preview host only, set
`NEXT_PUBLIC_ALLOW_DEMO_AUTH=1` and list the host in `NEXT_PUBLIC_DEMO_AUTH_HOSTS`. It never
works on the two real domains.

**"Firebase is not configured."** One of `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`,
`_PROJECT_ID` or `_APP_ID` is empty. These are inlined at build time, so rebuild after setting
them.

**"Firebase emulators may only be used on localhost."** `NEXT_PUBLIC_FIREBASE_USE_EMULATORS=1`
was set in a build served from another host. Remove it from deployed builds.

**The Google popup closes and nothing happens.** The page must send
`Cross-Origin-Opener-Policy: same-origin-allow-popups` (set in `frontend/public/_headers` for
Cloudflare Pages). Also check that the domain is in Firebase **Authorized domains**.

**I signed in as the owner but I am a learner.** `NEXT_PUBLIC_OWNER_EMAIL` must equal your
Google email (case does not matter), and the deployed rules must have been built with the same
`OWNER_EMAIL`. The email must be verified.

**A staff member is still a learner.** Add them under **Auth & RBAC > Studio roles** with the
exact email they sign in with. They must sign out and in again (roles are read on sign-in).

**FastAPI answers 401.** With `dev_header`, send `X-Studio-Role` and `X-Studio-Email`. With
`google_oidc`, the `ls_session` cookie is missing or expired; sign in again.

**FastAPI answers 403 "Request origin not allowed."** The request's `Origin` is not in
`CORS_ORIGINS`. Add the exact origin, including scheme and port.

**FastAPI does not start.** Read the error: `validate_settings` refuses `dev_header` in
production, and `google_oidc` without `GOOGLE_CLIENT_ID`, `OWNER_EMAIL` and a 32+ character
`SESSION_SECRET`.

**Mac app: "Google sign-in is not set up for the Mac app."** The build has no
`LEARN_STUDIO_GOOGLE_CLIENT_ID`. Set it in `desktop/.env`, then `npm run config` and rebuild. See
[Mac App](Mac-App.md#one-time-google-setup).

**Mac app: "Learn Studio can't be opened because Apple cannot check it."** The app is not
notarized. Control-click it in Finder and choose **Open** once.

**Learn Studio Preview shows "Waiting for the local preview".** Nothing answers on
`localhost:3100`. The app reloads by itself when the web preview is back.

**The local preview returns 500 after a Mac app build.** A `next build` ran inside `frontend/`
while `next dev` was serving from it, and overwrote `.next`. `desktop/scripts/build-web.js`
builds in `desktop/.web-build/` to avoid this; restart the preview server to recover. See
[Mac App](Mac-App.md#preview-on-every-change).

## Data

**"Not saved: Missing or insufficient permissions."** The Firestore rules refused the write.
Check your role against [Data and Storage](Data-and-Storage.md#firestore-rules), and that the
latest rules are deployed.

**"N lesson(s) are shown as مولّد بالذكاء الاصطناعي ..."** Those lessons claim
human-supervised but have no matching sign-off for their current content (for example the
course document was edited directly, or the content changed after review). An owner or
reviewer can approve them again. See [Content Governance](Content-Governance.md).

**My edit turned the lesson back to AI-generated.** Expected when an author edits a reviewed
lesson. An owner or reviewer must approve it again.

**FastAPI lost all my data.** It stores data in memory until the PostgreSQL repository exists.

## Code problems

**"Stopped after 4s. Check for an infinite loop."** The JavaScript worker timed out. Look for a
loop that never ends.

**Python takes long the first time.** The first run downloads Pyodide (allowed up to 60 s).
Later runs are fast. If your network blocks jsDelivr, host Pyodide yourself and set
`NEXT_PUBLIC_PYODIDE_INDEX_URL`.

**TypeScript code fails on a type annotation.** TypeScript runs as plain JavaScript for now;
remove type syntax.

**SQL criteria always fail.** There is no SQL runner yet; only regex criteria work on SQL
problems.

## Kits and tests

**"Export failed" with a missing file.** A brand asset could not be fetched from
`/brand-kit/...`. The export never skips assets; check `frontend/public/brand-kit/`.

**The golden fixture test fails.** The kit output changed. If intended, follow
[Testing](Testing.md#the-kit-golden-fixture); otherwise find what changed the bytes.

**Rules tests fail to start.** The Firebase emulators need Java. Install a JDK (21 works).

**`blueprint_reference.py --check` fails.** The schema changed. Run
`python3 scripts/docs/blueprint_reference.py` and commit the page.

**`docs.test.ts` fails.** A page is missing from `_Sidebar.md`, or a link or anchor between
pages is broken. The failure names the page and link.

## Docs in the studio

**`/docs` sends me to the studio domain.** The docs are not served on
`learn.mostafaelsheikh.com`, by design.

**"The documentation is available to the studio owner only."** Only the owner can read the
docs. Sign in with the owner account.

**"No documentation has been published yet."** Run `npm run docs:publish` in `firebase/`
([Documentation](Documentation.md#publishing-to-the-studio)).

**The docs in the studio are out of date.** They change only when published. Publish again, or
turn on CI so the **Publish docs** workflow runs on merges to `main`.

**No sound when the character talks.** The lesson has no speech yet: playback only plays what is on the
timeline. Press **Make the voice** in the notice above the timeline, or in the Audio panel under
**Narration** ([Voice Engine](Voice-Engine.md)).

**"The voice engine is not running on this computer."** Run `voice-engine/start.sh`, then press
**Check again**. The studio must be open at `http://localhost:3100` or in the Mac app.

**"The voice trainer is not running on this computer."** Run `voice-engine/start.sh`; it starts the trainer
when Applio is in Applications. Its log is `~/Library/Logs/learn-studio-voice-trainer.log`
([Voice Creation](Voice-Creation.md#the-trainer)).

**"The words could not be written."** The wizard found neither the voice engine's Whisper nor the page's
own. Start the engine; if it has no Whisper, [add one](Voice-Engine.md#set-it-up).

**"The recording of … is not on this device."** The voice was added in another browser or in the Mac
app, or the browser cleared its storage. Remove the voice and add it again.

## Known issues

- **AI pipeline and submissions (Firebase).** The studio asks Firestore for every submission
  when the user has `course:write`, which includes the AI pipeline, but the rules allow only
  owner, reviewer and author to read others' submissions. An AI pipeline account in Firebase
  mode therefore gets "Could not load studio data". Fix: query only the user's own submissions
  for the AI pipeline, or stop loading submissions for it.
- **No course management screens.** Courses cannot be created, renamed or deleted in the UI.
- **Uploads keep only metadata.** Project submissions record the file name and size, not the
  file.
- **`lensOverride` has no editor.** The field works in data and in the stage preview, but the
  concept editor does not set it.

These are tracked on the [Platform Plan](Platform-Plan.md#open-items).
