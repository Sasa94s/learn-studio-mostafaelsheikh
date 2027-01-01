# Testing

## Run everything

```bash
cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build
cd backend && pip install -r requirements.txt pytest httpx && pytest
cd firebase && npm ci && npm run test:rules && npm run test:app   # needs Java
cd desktop && npm ci && npm test && npm run test:e2e              # Mac app, and the real app end to end
python3 scripts/docs/blueprint_reference.py --check
(cd ml/egyptian-lm && python3 -m pytest -q tests)                # Egyptian language model data and rules
pip install -r docs/requirements.txt && mkdocs build --strict     # docs site and links
```

The end-to-end tests also run on Mostafa's Mac after every build of the apps
([how](Mac-App.md#checks-after-each-build)).

The **Check** GitHub workflow runs the same steps except the end-to-end tests (`frontend`, `backend`,
`firestore` and `docs` jobs), but only when CI is switched on or the workflow is run by hand. See
[CI Switch](CI-Switch.md).

## Front end (`frontend/`)

| Command | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` over the whole app. |
| `npm run lint` | ESLint (flat config, `eslint-config-next`). |
| `npm test` | Vitest, Node environment, every `src/**/*.test.ts`. |
| `npm run test:golden` | Rewrites `shared/fixtures/bundle-golden.json` from the TypeScript builder. Only after an intended kit change. |
| `npm run build` | Production build (`next start` capable). |
| `npm run build:static` | Static export to `out/`, as deployed. |

| Test file | Covers |
| --- | --- |
| `src/lib/blueprint/schema.test.ts` | Schema covers every preset field and nothing else; shipped presets fit their ranges and guardrails; guardrails win over edits; older presets are filled; version bumps and the v1.0.0 to v1.0.1 diff. |
| `src/lib/bundle/compile.test.ts` | Every file in the kit spec is present; byte-for-byte determinism; correct SHA-256 per file; every parameter reaches the prompts; the golden checksums shared with Python; caption timing and wrapping; unsigned lessons labelled AI-generated. |
| `src/lib/evaluator.test.ts` | Grading the shipped idempotency problem; io-case deep equality; weighted scores; invalid regexes; isolation between criteria; hidden-test redaction. |
| `src/lib/runners/pythonHarness.test.ts` | The Pyodide harness under Node: io-case and py-assertion, a fresh namespace per criterion, errors in code and tests. |
| `src/lib/governance.test.ts` | Approval rules, author edits sending content back for review, reviewer edits becoming sign-offs, AI pipeline locked to AI-generated. |
| `src/lib/defaults.test.ts` | The seeded course: solutions pass, starters fail, quizzes answerable, scripts fit their videos. |
| `src/lib/session/session.test.ts` | Auth mode resolution and the demo allowlist; account roles; sign-off verification and content hashing. |
| `src/lib/motion/motion.test.ts` | Easing curves; sampling, upserting and splitting keyframe tracks; behaviors; motion paths and the drone delivery template; clamping stored motion; split and trim hooks on the timeline; camera clamping, zoom in, hold, out and pan-on; SmartFocus grouping, non-overlapping clips and replacing only its own clips; camera payload cleaning and save-load round trips. |
| `src/lib/docs/docs.test.ts` | Docs access (owner only, never on the learner domain); link and heading-id rendering; every page in `_Sidebar.md`; no broken links or anchors between pages. |
| `src/lib/avatars/library.test.ts` | Kit avatars are read-only and never replaced by stored copies; create, clone, assign and fall back; glasses and palette settings (blue or purple wardrobe only with neon) and how they reach the preset; portrait file type, size, scaling and safe names. |
| `src/lib/avatars/persona.test.ts` | Persona defaults per section (Real expert, Cartoon curious asker in a restyled voice); repair of missing and out-of-range values; the avatar check runs the persona check; voice versions need own-voice consent and a hashed `.pth`; browser SHA-256; performance track errors (no target, hidden target, missing gesture word) and persona warnings; reading the LLM answer and building the script prompt. |
| `src/lib/avatars/motion.test.ts` | Motion styles (defaults per kind, clamping, custom and back to a preset, checks, part of the persona); Arabic visemes (lips on ب and م, written vowels, shadda, ج in Egyptian and MSA, English terms, digits, timing in a word); the motion planner (estimated word times, same seed same plan, own lines only, pointing before its word and looking at the target, no pointing when the persona never points, blink rate and no blinks on closed lips, livelier styles add gestures, a beat's own style, frames); `motionPreset` in the track; the TalkingHead adapter. |
| `src/lib/avatars/animationScript.test.ts` | Motion capture: channel names and parts; blendshapes; head turn from the matrix; standing, leaning, tilting and a raised arm from pose points; hidden arms skipped; open hand and fist; mirrored hand labels; keyframe reduction; gaps filled and rare channels dropped; values between keyframes; each framing keeps its parts; TalkingHead targets per framing; script checks; save, list, load and delete on the device; `visibleParts` in the persona. The MediaPipe models are not run in tests. |
| `src/lib/avatars/performance.test.ts` | Performance clips: placed at the playhead on a free track, found at a time, kept through save, split and hide, broken refs dropped; visible parts of a frame; the flat picture's pose stays in bounds; export source and trims; the export performer with a fake model renderer and with none; posing a synthetic Mixamo skeleton (bone and shape names, arms and forearms aimed, head turn, face shapes, finger curl toward the palm, hidden parts at rest, spine lean and tilt); each avatar's model on the device; the kit AI avatar's own model: when it is used, every bone and face shape present, size, and the wrists turning. |
| `src/lib/avatars/facePack.test.ts` | The face pack a private cartoon can be made from: a pack that is one file with its picture and the map measured on that picture is read; a file that is not a pack, an unknown version, a picture not inside the file, a non-image type, a damaged map, a map measured on another size, or a picture over 768 px is refused with the reason. |
| `src/lib/avatars/pictureFace.test.ts` | The kit's Cartoon pictures speaking: only they have a face map (never a Real presenter or an uploaded portrait); mouth opens, lips close over the teeth, one lid blinks at a time; no seam where the moving part meets the still part; wild values stay in bounds. A face map with depth, brows and irises: the middle of the face travels with a turn and a nod, each brow rises and lowers apart from the other and from the eye, both irises slide the same way and keep their size, and a map without them plays as before; in a nod the brow and the eye stay as far apart, a face with depth tilts further, the brows lift with an open mouth and the cheeks come in; the tongue shows for ل ن ت د on every kit picture. A private avatar's own portrait moves only with a face map that is checked: a map missing a part or with a wrong size is refused. |
| `src/lib/avatars/liveMirror.test.ts` | Following the camera, with a fake tracker and clock: values steadied, eyelids faster than the body, a hidden part held and then let go, each picture read once with a growing time, stopping frees the tracker, a reading error stops it and is reported. |
| `src/lib/audio/voicePreview.test.ts` | Time stretch keeps pitch; pitch shift (+3 and +12 semitones) changes pitch and keeps length; mono mix, resampling, 10-second trim and normalizing; WAV and base64 round trip within the stored size. |
| `src/lib/audio/audioEditing.test.ts` | Fades, volume points, mute and solo, setting bounds; EQ band gains, compressor, noise gate; EBU Tech 3341 case 1 at 48 and 44.1 kHz, silence gating, true peak, levelling gain; waveform peaks, speech detection and ducking points, auto sync of two recordings at different rates, visualizer bars; RNNoise framing with a stand-in (two-frame delay, resampling, blend); the mixer's ducking, master levelling under the ceiling, missing media, WAV header. |
| `src/lib/voice/voice.test.ts` | Numbers, times, prices, identifiers in Egyptian Arabic; every pronunciation mistake that was heard, said right again; the voice engine's answers with a stand-in server, the words of a recording included; one clip per line, pushing the scene back, changed lines only, word times on written words, guessed times refused, any voice with any way of speaking, own voices and each way of speaking only with consent and a suitable clip, a way of speaking per line, lines nobody says, stopping half way, the preview's times. |
| `src/lib/voice/training.test.ts` | The voice wizard's recordings: trimming, level, what is refused and why, cutting long recordings between phrases, the lines to read; a training set only with a recorded agreement, saved clip by clip, and the files it gives. |
| `src/lib/voice/manner.test.ts` | Pitch movement, pace and pauses measured from a clip, the name suggested from them, and ways of speaking made from one recording with a stand-in for the speech model. |
| `src/lib/voice/autoStyle.test.ts` | The manner read from a line's words, ways of speaking known by Arabic and English names, and only manners the voice has. |
| `src/lib/voice/lineVoice.test.ts` | One caption's own settings: its style and trained voice on that line alone, never a voice of the other kind, singing only with a recording and a singing voice, nobody but the owner, and what is saved. |
| `src/lib/audio/playbackGate.test.ts` | The playheads' time stands still while the sound is prepared and loses nothing when frames come late. |
| `src/lib/audio/timelineAudio.test.ts` | Reading timeline audio clips (volume, fades, trim, speed, track roles) into the mixer, writing edits back through the timeline's own cleaning, gain above +6 dB, mute on the track, volume points through split and front trim. |
| `src/lib/typography/fonts.test.ts` | Brand fonts locked and first; stored copies of built-in fonts ignored; https font files and allowed stylesheet hosts only; CSS-safe family names; uploads checked by their bytes and data URL; every catalog font shipped in the app and no network font in the app layout. |
| `src/lib/typography/optionsBar.test.ts` | The options bar edits the selected box's text and keeps the last one for other selections; size steps of 5% on a 5% grid, kept in range, with 100% clearing the override. |
| `src/lib/typography/style.test.ts` | Brand defaults when unstyled; clamped values; the chosen font first in the stack; lockup and badge limited to typeface, size and weight; reset; contrast and blue/purple warnings. |
| `src/lib/themes/themes.test.ts` | Studio is the default theme; every theme points at kit avatars and a drone style that exist; theme avatars unless the preset chose its own; drone images per lens with the `all` fallback and the preset's drone override. |
| `src/lib/stage/layout.test.ts` | Stage layout defaults and repair; dragging writes domain fields clamped to schema ranges; guardrails after a drag; layer reordering; moving several layers in one patch; Shift-click selection; which layers a selection window touches; bringing a group to the front or back; imported items (add, move, resize, clamp, remove, background); subtitles sliding along an edge, moving to another edge and staying off the centre; the drone moving with its linked box. |
| `src/lib/stage/templates.test.ts` | The Lesson frame's zones with today's layers inside them; a layer moved out of its zone and Fit to zone; Blank hides every layer and has no zones; the Lesson frame links the drone to the text box; saving a stage as a template and making a new stage from it. |
| `src/lib/stage/componentTemplates.test.ts` | Each component template changes only its part; the four studio frames with every layer in its zone; Light/Dark turns the toned parts; own backgrounds replace each other and go to the back; the presenter template never changes the preset |
| `src/lib/stage/importFiles.test.ts` | Which file becomes what (image, SVG, video, font, preset, project); hints for PSD, AI and XD; size limits; fitting dropped items into half the stage; cascading several drops; reading preset JSON. |
| `src/lib/project/project.test.ts` | New projects from a template and size without changing the preset they came from; course lessons live or as a snapshot; independent copies with an unreviewed lesson; renaming; free names; files that cannot grant a review; broken concepts dropped; the library and the session kept apart. |
| `src/lib/project/tabs.test.ts` | Project tabs: opening next to the current one, an open project shown instead of opened twice, which tab follows a closed one, going round, moving, edits for a closed tab ignored; the stored session with every tab, one from before tabs, damaged ones; undo kept for a hidden tab only while its lesson is unchanged. |
| `src/lib/stage/projectFile.test.ts` | The `.lstudio` file round trip (project, the template it uses, imported files, timeline recordings once each); no sign-off in the file; version 1 files; refusing other files and newer versions; ignoring paths outside `assets/`. |
| `src/lib/stage/snap.test.ts` | Snapping to the stage centre and to another layer's edges, Shift's axis lock, distances in video pixels, the X/Y range inside a zone, and the snap distance at any zoom. |
| `src/lib/stage/playback.test.ts` | Reading a lesson's segments, the segment at a time, one-shot styles playing once, and the drone presenting its box on a concept cue. |
| `src/lib/workspace/viewport.test.ts` | Canvas navigation: fit for every aspect ratio, zoom against the video's real width, zoom steps and limits, zooming toward the pointer, wheel and pinch factors, keeping the stage on the canvas, the zoom shortcuts, ignoring keys while typing, and which focused elements keep Space from playing the timeline. |
| `src/lib/workspace/panels.test.ts` | Canvas panels: default open set, toggle, hide-all keeping the open list, show or close all, front-to-back order, clamping to the canvas, anchoring to the nearer edge, stored layout repair, fitting the stage between panels for every aspect ratio, zoom steps, Mac menu commands, the Mac app menu matching the panel list, and the File menu sending only known file commands. |
| `src/lib/workspace/workspaces.test.ts` | Side docks: docking as a tab or a new group, floating out, empty groups dropped, the timeline never in a side dock, a docked panel behind a tab coming to the front, closing a group, icons-only width, storage and old layouts opening in Edit. Workspaces: built-ins use real panels once each, switching keeps changes until reset, save as new and delete, a malformed store, and the Mac app's Workspaces menu matching. |
| `src/lib/cloud/cloud.test.ts` | Save in cloud: SHA-256 and PKCE; SigV4 against AWS's published example; least-access OAuth URLs, callback parsing, code exchange without a secret, refresh in the browser and through the Mac app, reconnect when no refresh token; device connection validation (no plain http to remote servers, no secrets shown); the SHA-256 location index; each connector's upload (OneDrive simple and chunked, Google Drive multipart with appProperties and reuse, Dropbox, signed S3 PUT, WebDAV folders) with a fake fetch; hash mismatch refused on save and on open; refreshed tokens stored back. |
| `src/lib/cloud/settings.test.ts` | Connector settings: defaults, malformed values dropped, the app's client id before the build setting, only cleaned values stored, the Google desktop client from settings passed to the Mac app. |
| `src/lib/cursor/cursor.test.ts` | Cursor settings repair and the blue/purple colour guard; interpolation, jitter removal, smoothing, stops, straight moves, path edits and idle fade; shortcut labels (Mac and Windows), joined typing with Backspace, repeat counts, redacted keys, Arabic right to left; click effects, clicks landing on their recorded spot, the demo track. |
| `src/lib/cursor/timeline.test.ts` | Recording-to-timeline time through trim and speed; `cursorEffects` on a screen clip survives a save and load; keystroke clips placed where the keys play, made again without duplicates, locked tracks left alone, broken payloads dropped. |
| `src/lib/recording/prompter.test.ts` | Script reader: a lesson's scripts, Arabic direction, position by words per minute, line steps, the script track (skipped and repeated lines), captions from it, the voice gate, settings repair. |
| `src/lib/recording/lineUp.test.ts`, `follow.test.ts`, `montage.test.ts`, `captionTakes.test.ts` | Several takes of a caption: the same words found in a slower, later and quieter take, words estimated from pauses, where a caption splits; choosing, splitting, moved cuts and one level; on the timeline, room made and given back, the AI voice and the avatar leaving and coming back, one shared track, locked tracks; numbers and layers of takes, a part that was said again in its place; a picture that waits for its word and never goes back. |
| `src/lib/recording/picture.test.ts` | The picture of an input: black, too dark for a camera, a dark theme on a screen is fine. |
| `src/lib/recording/devices.test.ts` | Devices kept ready: opened together, a copy for each recording, closed when not wanted, unplugged ones noticed, Bluetooth microphones not held. |
| `src/lib/live/live.test.ts` | Live streaming: platforms start switched off, stored settings repaired, what stops a platform from going live, upload needed and the quality that fits, the quality following the internet, and the picture layouts for wide and upright. |
| `src/lib/interactive/player.test.ts` | In-video quizzes stop forward playback and long seeks, the seek limit, grading, hotspot timing and link safety, chapters, Arabic transcript search, authoring problems, and the round trip through timeline markers and hotspot clips. |
| `src/lib/scorm/scorm.test.ts` | SCORM 1.2 manifest, badge, script-safe lesson data, identical zip bytes, and the package player's rules matching the studio player's. |
| `src/lib/cinema/core.test.ts` | Seeded numbers; springs and keyframes; the manifest's checks, round trip and older versions; byte-identical graphs for 0, 5000, 1200, 5000; transitions overlapping scenes; layers and camera as on the stage; undo and redo to the same scene. |
| `src/lib/cinema/subtitles.test.ts` | Word times shared out by letters; two lines of 42; overlapping captions; each style; the safe area and keeping clear of the presenter and a lower third; Arabic lines with English words; SRT and VTT round trip; word lists. |
| `src/lib/cinema/avatar.test.ts` | Mouth shapes from words and from loudness, 40 to 80 ms between them; blinks every 2.5 to 5.5 s; moods easing in and out; silence staying shut. |
| `src/lib/cinema/inStep.test.ts` | On three real lines, in every acting style: no letter on the lips in silence, and the mouth in step with the sound; words cut, split and moved to where the voice is; each word said within 100 ms of when it is heard, also when it was timed on a gasp after the sentence; older speech corrected when drawn. |
| `src/lib/cinema/talkStyles.test.ts` | Acting styles: poses on words, no jumps, the same after a seek; no two styles sharing a gesture, a hand position or a face; only natural moves for a plain picture; the switch back to the shared gestures. |
| `src/lib/cinema/clearance.test.ts` | Hands stay out of the head, the body and each other in every acting style, measured on the skin of the studio's character; also when a close shot raises them; no jumps on the way out. |
| `src/lib/cinema/handMotion.test.ts` | The hands never jump: in every acting style except the stepped puppet, at full strength and calmer, no wrist is somewhere else from one thousandth of a second to the next, also when folded hands change which one leads. |
| `src/lib/avatars/handsInFrame.test.ts` | Whole hands: in all 23 acting styles and the shared moves, in wide, close and split shots, the real skin of both hands stays inside the frame; nothing but the arms moves; no jumps while the camera moves in; a person the frame moves past goes out as they are; room in the picture for arms held straight out. |
| `src/lib/skits/sameAvatar.test.ts` | A part is played by one avatar in every scene and shot, in 16:9, 1:1 and 9:16, at one size; the avatar on the stage plays it only when the author chose that or there is no other. The drawn people's hands are whole in every template, camera and frame size. |
| `src/lib/figures/figures.test.ts` | Simple figures: the settings are valid, with no blue or purple, and every option changes the picture; feet on the ground and one size in every pose; the same picture at the same moment, on canvas and as shapes; no jump in any move between any two poses; never cut, in every pose, move and direction, by points and by pixels; a saved figure speaks and blinks as a library avatar; the picture-stories list and its drawing. |
| `src/lib/storyData/beats.test.ts` | Number beats of picture stories: cleaning and its limits, the state at each moment, the same after a seek, brand colours only in both themes, the list's kinds and the shot's number. |
| `src/lib/cinema/picture.test.ts` | Particles the same at a moment; `.cube` looks; colored code; the sound of each scene in its place; the tall stage; the preview's size; live acting; a key's own curve. |
| `src/lib/skits/skits.test.ts` | Acted scenes: every template whole, with no tip left and the same after its script is read back; wrong stored values; lines, pauses and added clips on the timeline; one voice per person, and only changed ones made again; teaching lines slower than acted ones; the owner's own voice for the presenter's part only; the same picture after a seek, no jumps; hands clear of the head, the body, each other and the neighbour for all twenty people; the cut to the laugh; the card; the author's own camera winning. |
| `src/lib/storyFrame/storyFrame.test.ts` | The story frame: off until turned on and kept with the project; every stored value brought into range; no blue or purple in a look or drawn in the Studio theme; names over the window, tiles under it and the bottom empty, with nothing overlapping or off the page at every end of every setting and in 16:9, 1:1 and 9:16; Arabic tiles from the right; marks kept on their letters; the same picture for the same time; tiles popping in one by one; an upright file whatever the export preset. |
| `src/lib/reactions/reactions.test.ts` | Reaction sounds: every file is there, is the one in the list and says where it is from; added at the playhead; found by the media store; in every acted scene the joke is laughed at, never over words; two people never have the same laugh, and a repeated recording never sounds the same twice; no face laughs without a sound, in every template and with every line said laughing; picked, silent and switched-off sounds; the author's own clips and a locked track stay. |
| `src/lib/skits/skits.test.ts` | Acted scenes: the speech Mostafa accepted stays the same; every template whole, with no tip left and the same after its script is read back; wrong stored values; lines, pauses and added clips on the timeline; one voice per person, and only changed ones made again; teaching lines slower than acted ones; the owner's own voice for the presenter's part only; the same picture after a seek, no jumps; hands clear of the head, the body, each other and the neighbour for all twenty people; the cut to the laugh; the card; the author's own camera winning. |
| `src/lib/walk/walk.test.ts` | Page walkthroughs: every template whole and on made-up pages; key words and the narrator's lines; wrong stored values; edits; steps in time and speech setting their length; each sound at its moment, on its own track, with one level; the same picture after a seek; nothing jumps between frames; a framed part whole in both shapes of video; typing, clicks, cards, words and part numbers; every layout inside the frame with the presenter whole; the manifest |
| `src/lib/audio/intonation.test.ts` | A line's melody made wider: around the same middle, with the same length and quiet, and nothing changed at 1 |
| `src/lib/captions/captions.test.ts` | VTT and SRT import and export (tags, Windows line ends, broken blocks); Whisper words into cues by length, pause and sentence end; filler detection (يعني only between pauses); the lit word; cue text, timing, split, merge and insert; ripple times; text-based editing cutting words and the silence between deleted neighbours; right-to-left tracks; caption governance; translation keeping cue times; chapter checks; caption tracks on the timeline, and a cut rippling the audio track too; Whisper word chunks with missing ends; the model files per device; language codes; JSON pulled from a chatty model answer. The models themselves are not run in tests. |
| `src/lib/desktop.test.ts` | The Mac app bridge is used only when the app exposes it. |
| `src/lib/social/plan.test.ts`, `outputs.test.ts` | What each of the eleven platforms gets from one post (splits, limits, text counted each platform's way, titles, subtitles, files left out), X's share link, and what a project offers. |
| `src/lib/session/firestore.emulator.test.ts` | The Firestore repository against the emulators, for owner, reviewer, author and learner flows. Skipped unless `FIREBASE_EMULATORS=1`. |

## Mac app (`desktop/`)

`npm test` runs Node's built-in test runner over `desktop/test/*.test.js`:

| Test file | Covers |
| --- | --- |
| `config.test.js` | Bundled and preview modes, environment overrides, refused preview URLs, which URLs count as the app's own. |
| `staticFiles.test.js` | URL to export file mapping, the 404 fallback, and paths that try to leave the export folder. |
| `googleAuth.test.js` | The sign-in URL (PKCE, loopback, account chooser), the full loopback flow with a fake token endpoint, a forged `state`, a missing client ID. |
| `cloudAuth.test.js` | Cloud sign-in URLs per provider (least access, PKCE, fixed loopback), Google Drive using the built-in desktop client or the one set in the studio, client id checks, the full loopback flow without a secret, a forged `state`, refresh with Google's secret and OneDrive's scopes. |
| `secretStore.test.js` | Values written encrypted and read back, unknown keys refused, a missing keychain refused. |
| `buildInfo.test.js` | Reading `build-info.json` (missing or broken file), and when a different build counts as new. |
| `projectMenu.test.js` | The File menu: malformed state from the page dropped, recent projects sent by id, project items off with no project open, Next and Previous only with another tab. |
| `social.test.js` | Social publishing against a scripted network: Facebook, Instagram and YouTube, scheduling, late, dropped and part-failed posts, cancelling, token refresh, lending a picture, old posts, and refused input from the page. |
| `connectors.test.js` | The other connectors, each: connecting, the exact requests for text, pictures, videos and documents, its own limits and failures, old posts, comments and likes; YouTube's subtitles and playlists. |
| `fullScreen.test.js` | Waiting for the window in and out of full screen as macOS and Linux report it, and a window that was already full screen. |
| `pageCapture.test.js` | Page walkthrough captures: only web addresses without logins are taken; the picture's height stays between a screen and a sane limit. The capture itself was checked by hand in Electron under xvfb (a 2,600-pixel page came back whole). |
| `voice.test.js` | The voice engine bridge: its own address and paths only; starting the installed engine once and stopping only that one; `start.sh` run twice, or with its port taken. |
| `testRecord.test.js` | The record of end-to-end results: the same code in two copies, what counts as a change, failures adding up, and the lock: old but alive, after a killed run, and with a reused process number. |
| `macRefresh.test.js` | `mac-refresh.sh` with a stand-in for npm: a second run leaves while a check is running, the first goes on to a newer commit, and a killed run does not hold the next. |
| `updater.test.js` | Version comparison, feed validation (HTTPS only, SHA-256 required), newer-only updates, checksums, finding the app bundle. |
| `live.test.js` | Live streaming: the RTMP handshake, chunks and FLV packets; stream keys never returned to the page or sent to another server; a refused or lost platform leaving the others alone; making and ending YouTube and Facebook lives (fake servers). One test sends to a local `ffmpeg` and is skipped without it. |

### End-to-end tests

`npm run test:e2e` in `desktop/` builds the page and drives the **real Mac app** the way a person
does, with no window on the screen and no sound (`LEARN_STUDIO_E2E_SHOW=1` shows it).
`npm run test:e2e:only` never builds, and `npm run check` is the unit
tests and then those. They are in no workflow, so they use no GitHub Actions minutes.

#### No test runs twice

`desktop/scripts/e2e.js` runs the files, and every copy of the repository on the computer shares one
record of the results (`~/Library/Application Support/Learn Studio Build/tests` on the Mac,
`~/.cache/learn-studio-tests` on Linux, or `LEARN_STUDIO_TEST_RECORD`):

- **Once per code.** A file that already passed on the same code is not run again, whoever ran it: a
  branch in a temporary copy, or the check after a build. The code is compared by its content
  (`frontend/`, `shared/`, `desktop/src/`, the stand-ins, the test itself and the build settings),
  not by its commit, so a rebase or a change to the docs repeats nothing.
- **Only what is needed.** `npm run test:e2e -- windows space` runs those two files. After a failure
  only the failed files run again.
- **Two tries.** A file that failed twice on the same code is not run a third time until the code
  changes.
- **One at a time.** One file runs at a time on the computer; another run waits and says for what. A
  run that was killed does not hold the others. What counts is whether the process that took the lock
  still runs (its number and its start time), never how old the lock is.
- The page is not built again when its code did not change.
- `npm run test:e2e -- windows --again` runs whatever is recorded, for a test that passes and fails by
  turns. `LEARN_STUDIO_E2E_SHOW` and `LEARN_STUDIO_E2E_SHOTS` do the same.

Start these tests only this way: `node --test e2e/…` by hand is neither recorded nor waits its turn.

### Voice, end to end

`e2e/voice.e2e.js` follows a lesson's voice from an open tab to the speakers. Only the engine is a
stand-in (`e2e/voiceEngine.js`): it says every line as a tone of its own, and the test measures the
sound the app plays, so it knows which line is heard and when. It takes about five minutes,
most of it listening. Before it counts lines it waits until the background has nothing left to say,
because a new choice of voice is made for every open tab. It checks that:

- an open project gets its voice with nothing pressed, starting an engine that was off, and **Play**
  is heard line by line, each in its place on the timeline, in the
  [default voice](Voice-Engine.md#the-default-voice) and no other;
- a tab that is not shown gets its voice too, and a copy of a project does not need the engine again;
- no tab is marked as changed and there is nothing to undo;
- a changed line is spoken again, alone;
- nothing is spoken while a voice is being trained;
- with a way of speaking picked and a trained voice on top (a stand-in too), **Try it** and **Play** are
  heard in the same result;
- the background speaks nothing while a line is being tried, and goes on afterwards;
- a caption set to singing offers singing voices only, is not said by the narrator, and is heard with the
  recording's own tone in the trained voice, while the next caption stays spoken;
- after a restart without an engine the voice is still there and heard.

The real engine's speech itself is not tested here.

### The real trained voice

`e2e/real-voice.e2e.js` is the only end-to-end test with nothing in place of the voice: the real app, the
real engine and the real trainer of the Mac. It switches **Trained voice** between the
[two versions Mostafa calls good](Voice-Creation.md#versions-of-one-voice) and has a scene said in each. It checks that:

- each version is asked for the way he heard it, and says every line once;
- each line has sound, is not clipped, is as long as the narrator's line and in step with it, and is not
  just the narrator's sound again;
- 150 rounds comes out higher than 200, as it should, so the setting does change the voice;
- the scene is heard when it plays, and the narrator does not say the lines again for the second version;
- going back to the first version makes nothing again.

It prints each line's time, level and pitch. It does not say whether the voice sounds good or a word is
said right: that is for Mostafa's ear. It uses an empty profile, lets nothing through that could change a
trained voice, and deletes the lines it made. It starts the engine and the trainer when they are off, and
stops only those.

Where the voice is not installed, or while a voice is being trained, it is **skipped with the reason and
not recorded**, so it runs the next time it can.

### Cinematic animation, end to end

`e2e/cinema.e2e.js` opens a lesson in the real app, waits for its stand-in voice, and turns on moving
subtitles, the acting presenter and four effects in the Cinema panel. It adds a [key phrase](Cinematic-Animation.md#key-phrases) that waits for a later word, and checks that the picture is untouched before that word, has the phrase after it, and that Undo and Redo take it away and bring the same picture back. It checks Undo and Redo, that a
moment is drawn the same, pixel for pixel, after the playhead went elsewhere and came back, that the presenter's
right-click menu changes how it acts, that every entry of a menu taller than the window can be reached and clicked, and then
exports two seconds as MP4 and plays the file: its size, length, picture and sound. It takes about a
minute and a half.

### Story frame, end to end

`e2e/storyFrame.e2e.js` opens the **Story frame** panel from the Window menu in the real app and
exports a still, which is wide while the frame is off. It turns the frame on, names the series and
the episode, and exports again: the file is 1080 x 1920, with the page's colour in the corner, the
names written, the scene in the window, the tiles under it and nothing in the bottom 30%. A two
second MP4 comes out 720 x 1280 and plays. It takes about half a minute.

### Motion of the avatars, end to end

`e2e/motion.e2e.js` puts each of the [original looks](Original-Looks.md) on the stage and makes it talk,
first with an animation script and then with live acting. Then it does the same for **every avatar in
the library**, Real and Cartoon, and fails naming each one whose face (or 3D model) stays still while it
talks, so a new avatar that does not move is caught after the next build. A 3D model counts when its
picture changes. An avatar is first made in the [designer](Avatar-Designer.md) and saved, and then a [simple figure](Simple-Figures.md) in a pose, so both designed kinds are measured too. While the lesson plays it counts the faces drawn.
On a Mac every look must draw at least 25 pictures a second, with no wait over 150 ms, or the test
fails and names the look; a slow look is measured up to three times, because another program can take
the computer for a moment. A container has no graphics card, so there the limits are 5 a second and 800 ms, and a 3D model,
drawn by the processor alone, is only checked for moving. The
measured numbers are in the log. It takes about three minutes.

macOS and Linux draw a hidden window only once or twice a second. So this test shows its window, almost
transparent, without taking the focus or the mouse. It counts the pictures the app draws, not what the
screen shows, and it does not judge whether a movement looks good.

### Acted scenes, end to end

`e2e/skit.e2e.js` adds an acted scene from a template in the real app and waits until every line has its
speech from the stand-in engine. It checks that the listener's laugh is on the timeline after the joke, turns the
laughs off and on, and adds applause from the Reaction sounds panel. It pastes a shorter script and undoes it, gives a part to another person
and then to the presenter, as their Cartoon version and as the picture on the stage, checks that a moment is drawn the same after going elsewhere and back, and
exports two seconds around the laugh: the laugh is heard before the voice. It takes about two and a half minutes.

### Taking a page's picture, end to end

`desktop/e2e/pageCapture.e2e.js` adds a page to a walkthrough in the real app, types the address of a
long page served on this machine, and presses **Take the picture of this address**. The page has a part
that loads only on a scroll; the test checks that the picture has it. Run it with
`npm run test:e2e -- pageCapture`.

### Page walkthroughs, end to end

`e2e/walk.e2e.js` adds a page walkthrough from a template in the real app and waits until every step has its
speech from the stand-in engine and the sounds are on the timeline. It checks that the picture moves between steps and is the same after going elsewhere and back,
turns the sounds off and on, gives a page a picture, drags a hidden part over it, rewords one step (only that one is said again), adds a step and undoes it,
and exports two seconds: the first sound and the voice are in the file. It takes about a minute and a half.

### Recording, end to end

`e2e/recording.e2e.js` records with Chromium's fake camera and a microphone made in the page
(`e2e/microphone.js`) that "says" three sentences, each a tone, over and over, and a screen made in the page
(`e2e/screen.js`). No real device is opened and the real screen is not captured. It takes about seven minutes. It checks that:

- every input has its own test: the screen and the camera are seen, the microphone and the system audio are played back, a black
  or refused screen is said in words, another window is shown when it is picked, the recording carries on with the shared screen
  without asking again, and a closed test leaves nothing open;
- the microphone's test says *Sounds good*, and a running take is already on the disk;
- **Say it again** leaves the mistake out of the review, of playback and of the timeline, where the
  two parts meet, and the saved file has its length;
- in the script reader, **R** goes back to the line and the review names it;
- when macOS does not list the screens, the panel says to allow Screen Recording;
- several takes of one caption, by voice and on camera, line up; parts of two are joined and meet on the timeline; the choice
  opens again as it was, a whole take replaces it, and it comes off again. A take that becomes ready during a press, as on a
  slow computer, does not make *Me on camera* or *Back to the AI voice* miss it;
- a picked part is recorded again in its place only, by voice and on camera, and stops by itself; with nothing picked a new take
  goes right above the one stood on, and the numbers stay when a take is deleted;
- the takes window maximizes with its picture, stays maximized for the next caption, and closes on Esc one thing at a time;
  minimized while it records, the take still lands in it;
- after the app is killed in the middle of a take, the next start offers it and brings it back.

macOS's permission questions, the list of screens and the shortcuts are stand-ins, so a check after a build never asks
the person at the Mac for the camera, the microphone or the screen, and never waits for an answer. Those three and the menu
bar item need a try on a Mac.

### Space to play and pause, end to end

`e2e/space.e2e.js` presses Space with the focus on the stage, a button, a list, a slider and a dock
tab, and checks that it plays and pauses from the playhead, that Space and drag pans instead, and
that text fields and dialogs keep the key.

### A face pack, end to end

`e2e/facePack.e2e.js` runs the real app with a made-up drawn face (its picture and its map are made
in the test, so no likeness is in git). **New private cartoon** takes a face pack, the note "With a
face map" shows, the avatar is saved and put on stage after the switch to the Cartoon kind. A pack
whose map was measured on another size is refused with the reason. It checks the pack's path through
the app, not how the face moves: the player's motion is checked by `pictureFace.test.ts`.

### Windows, end to end

`e2e/windows.e2e.js` takes about a minute. It drags the timeline to a side and back, resizes it and
opens the app again; resizes docked groups and a floating panel; maximizes panels and takes them
full screen with the buttons and the keys, also leaving at once and going back in; and, with the fake camera, moves and resizes the self
view during a take and puts it behind the script, then resizes, maximizes and minimizes the review.
`LEARN_STUDIO_E2E_SHOTS=<folder>` keeps screenshots. A real camera and macOS's own full screen
need a try on a Mac.

### Social publishing, end to end

`e2e/social.e2e.js` uses the app as a person would: it connects all eleven platforms, posts a picture, a video with subtitles and a PDF to all of them,
opens X's share page, schedules, meets a refusal and posts again, edits, answers a comment, deletes,
and restarts the app. It also checks that no token reaches the page or a readable file.

- Run it before merging a change to social publishing. It takes about a minute.
- **Nothing real is touched.** The platforms, the browser and the keychain are stand-ins
  (`desktop/e2e/platforms.js`, `standins.js`), the app's data is a temporary folder, and an address the
  stand-ins do not know is an error. The app loads them only from source with `LEARN_STUDIO_E2E` set;
  a packaged app never does.
- `LEARN_STUDIO_E2E_SHOTS=<folder>` keeps a picture of each step. On Linux without a screen, put
  `xvfb-run -a` in front.
- The stand-ins answer as the platforms document. When a platform changes, change its stand-in too.

Building a real `.app` needs macOS; see [Mac App](Mac-App.md#build-and-run).

## Back end (`backend/`)

`pytest` runs `backend/tests/`. Install `pytest` and `httpx` next to the requirements.

| Test file | Covers |
| --- | --- |
| `test_bundle_builder.py` | The Python builder matches the TypeScript golden manifest; deterministic zip with valid checksums; guardrails applied before building; caption time rounding. |
| `test_avatars.py` | Only the owner writes avatars; kit ids and `locked` refused; glasses and neon palette as settings, wardrobe color, framing and portrait data URL rules; the blue/purple rule matches the front end; presets keep `avatars` and `stageLayout`. |
| `test_voice_models.py` | Only the owner reads and writes voice versions; own-voice consent, `rvc-applio`, a `.pth` file and hex hashes required; avatars keep their persona and motion style and out-of-range values are refused; preview clips must be WAV data URLs of at most 10 seconds. |
| `test_fonts.py` | Owner and author write fonts, others cannot; built-in ids and `locked` refused; link and upload rules; presets keep `typography`. |
| `test_auth_rbac.py` | Anonymous requests are not the owner; `dev_header` refused in production; OIDC settings validation; learners cannot write courses; AI pipeline output stays AI-generated; learners submit as themselves; hidden criteria redacted; the bundle endpoint; Google sign-in cookie flags; refused tokens; forged and expired cookies; the origin check on writes. |

## Motion tracker (`ml/motion-tracker/`)

`pip install -r requirements.txt`, then `python -m pytest -q tests`. The tests check that the label
names match the app's, that left is the person's left, that head signs match `headChannels`, and
that the same seed draws the same picture, that a closed mouth is labelled closed, and that errors on
real photos are counted in percent of the eye distance. For hands they check that bending moves the points toward the palm, that
training turns the points with the picture, and that every picture comes with 21 points. The first run downloads the
3D head and body. The scoring of
the real-test page has its own tests: `npm install && npm test` in `realtest/`.

## Motion model (`ml/motion-model/`)

`pip install -r requirements.txt`, then `python -m pytest -q tests`. The tests check that pitch is heard,
that a quiet recording sounds the same as a loud one, that silence is nothing, that broken skeleton files
are refused, that blinks keep their rate and a gap, that a take can be made again exactly, that a moment
does not depend on how long the line is, that the output is a plain animation script with no lips, that
the studio's rules can be played for comparison (needs Node 22.15 or later), and that the exported files
move like the trained network. They use small random networks, so no data is needed.

## Egyptian language model (`ml/egyptian-lm/`)

`python3 -m pytest -q tests`, with nothing else to install. The tests check every record against the
labels, that every heard mistake and accepted line is in the dataset with how it was said, that a guess
never replaces a surer value, that non-commercial text is never trained on, that the labels match the
studio's `SkitEmotion`, `SkitBeat` and `SkitGesture`, that the export from the studio is up to date (with
node), the sounds by rule, the tokenizer, and that the test of reading a word by its meaning gives no
word to a reader that always or never holds the letter, and that its test sentences are never trained on
or copied into `senses.ts`. `python3 -m egyptian_lm.senses` prints the scores. See [Egyptian Language Model](Egyptian-Language-Model.md#running-it).

## Firestore (`firebase/`)

Both commands start the emulators for the duration of the run (Java required).

| Command | What it does |
| --- | --- |
| `npm run test:rules` | `tests/rules.test.mjs` against the Firestore emulator: who may read and write each collection, role assignment, sign-offs in one's own name, submissions, owner-only documentation pages, the owner-only avatar library with bounded personas and motion styles, the owner-only voice library (consent, `.pth`, hashes, WAV preview clips), the font library, and review comments, review links (expiry, revoke, view-only) and verdicts. |
| `npm run test:app` | Fills `owner@example.test` into the rules, starts Auth and Firestore emulators, and runs `firestore.emulator.test.ts` from the front end. |

## The kit golden fixture

Both kit builders must produce the manifest in `shared/fixtures/bundle-golden.json` for the
input in `shared/fixtures/bundle-input.json`. When you change the kit output on purpose:

1. Change the TypeScript builder (`frontend/src/lib/bundle/compile.ts`).
2. Run `npm run test:golden` in `frontend/` to rewrite the golden fixture.
3. Make the same change in `backend/app/services/bundle_builder.py` until `pytest` passes.
4. Update [Video Generator Kit](Video-Generator-Kit.md).

## Documentation checks

| Command | What it does |
| --- | --- |
| `python3 scripts/docs/blueprint_reference.py --check` | Fails if [Blueprint Parameter Reference](Blueprint-Parameter-Reference.md) does not match the schema. Run without `--check` to regenerate it. |
| `mkdocs build --strict` | Builds the wiki as a static site and fails on any broken link between pages. |
| `npm run build` in `frontend/` | Also builds the `/docs` pages of the web app from `docs/`. |

See [Documentation](Documentation.md).
