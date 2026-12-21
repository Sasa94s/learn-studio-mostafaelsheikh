# Platform Plan

This page is the living plan for the Learn Studio platform: where it is going, what has been
decided and why, where it stands today, and what is still open. It changes in the same pull
request as any change that affects it (see [Contributing](Contributing.md#keep-the-docs-and-the-plan-in-sync)).
The phase-by-phase feature list is on the [Roadmap](Roadmap.md).

_Last reviewed: 2026-12-21._

## Vision

A bilingual (Egyptian Arabic with English technical terms) engineering learning platform under
the `mostafaelsheikh.com` brand, where:

- Mostafa and invited staff author courses with interactive concepts, quizzes, in-browser code
  problems and projects;
- every lesson's video is produced from a versioned blueprint, by humans or AI tools, and
  exported as a deterministic kit;
- learners can always tell human-supervised content (`بإشراف مصطفى`) from AI-generated content
  (`مولّد بالذكاء الاصطناعي`), and the label cannot be faked;
- the platform runs at near-zero cost until usage justifies more.

## Domains

| Domain | Serves |
| --- | --- |
| `learn.mostafaelsheikh.com` | Learners: published courses and interactive lessons. |
| `studio.learn.mostafaelsheikh.com` | Staff: authoring, Blueprint Studio, Preset Vault, role management, and the docs at `/docs` (owner only). |
| `mostafaelsheikh.com` | The portfolio site and source of the brand kit and Role Lens motion. |
| Mac app (no domain) | **Learn Studio** for macOS, the same studio as the web app with offline use; **Learn Studio Preview** shows the local web preview. See [Mac App](Mac-App.md). |

## Decisions

Each decision keeps its date. When one changes, add the new decision and mark the old one as
replaced; do not delete it.

| Date | Decision | Why | Status |
| --- | --- | --- | --- |
| 2026-12-20 | Keep the code in a new private GitHub repository, `Sasa94s/learn-studio-mostafaelsheikh`. | Separate from the portfolio repo; private until launch. | Done (2026-12-21) |
| 2026-12-20 | **Option A first:** Firebase Auth (Google) and Cloud Firestore for sign-in and data. | Same pattern as the `mostafaelsheikh.com` admin; no server to run; Firestore rules are the security boundary; free Spark plan is enough. | Implemented |
| 2026-12-20 | **Option B as fallback:** FastAPI with Google OIDC and an HTTP-only cookie, with PostgreSQL storage. | A path off Firebase if needed. | Auth implemented; PostgreSQL not yet |
| 2026-12-21 | Use a **separate Firebase project** from the portfolio. | A project has one Firestore rules set; sharing it would let one site's deploy overwrite the other's rules. | Decided |
| 2026-12-21 | Host the front end on **Cloudflare Pages (free tier)** as a static export. | All data loads in the browser, so plain files are enough. | Configured, not yet deployed |
| 2026-12-21 | Demo sign-in only in development and allowlisted preview hosts, never on the real domains. | The role switcher would let anyone become owner. | Implemented |
| 2026-12-21 | The lens switch (330 ms, `cubic-bezier(0.22, 1, 0.36, 1)`) is **synced** with `roleLens.motion.ts` at `d328f34`, no longer a proposal. | Confirmed against the site's source. | Done |
| 2026-12-21 | GitHub Actions CI is **off by default** behind `CI_ENABLED`; every job carries the switch. | Save Actions minutes. See [CI Switch](CI-Switch.md). | Done |
| 2026-12-21 | Full English documentation lives in `docs/` as a wiki, ready to publish, and is updated in the same pull request as every change. This plan and the roadmap are part of that. | Docs and plan are part of the development process. | In place |
| 2026-12-21 | The docs are live in the web app at `/docs`, on the studio domain only, and readable only by the signed-in owner. Their content is published to Firestore (`docs_pages`), not shipped in the public build. | A static site cannot hide content that is in its files; Firestore rules can. | In place |
| 2026-12-21 | All commits carry Mostafa as the only author. | Mostafa's rule for the repository. | Standing rule |
| 2026-12-21 | Phase 2 media (AI scripts, Path B audio, captions, lip-sync cues, stage preview) runs on **free tiers only and without local machines**: a `media-gateway` Cloudflare Worker routes across several free LLM tiers with a queue, quota ledger and cache; Azure Speech F0 `ar-EG` stock voices for Path B; Workers AI Whisper for alignment; Remotion Player in the studio for previews. Replaces the FastAPI + WhisperX/MFA/Rhubarb + Mac mini worker plan, which stays optional. See [AI Media Plan](AI-Media-Plan.md). | Mostafa wants a free tier and no local resources used up. No single LLM is free and unlimited, so we spread load across providers and cache. | Superseded by the offline plan (2026-12-21) |
| 2026-12-21 | Path B voices go through **our own voice gateway**, which routes to open-source voices we host for free or to free-tier services; **open-source voices first**. Building a speech engine from scratch is ruled out. Recommended voice: VoiceTut-TTS (Apache-2.0) converted to Mostafa's own voice with his Applio (RVC) model, on Modal's free monthly credits (now on the Mac, per the offline plan). See [AI Media Plan](AI-Media-Plan.md#voice-gateway). | Mostafa wants both his own gateway and open-source voices. VoiceTut was the clearest of five sampled models. Using Mostafa's own voice is an authorized clone, so it keeps `forbidUnauthorizedVoiceClone` with a consent record. | Gateway decided; model choice proposed |
| 2026-12-21 | A **Mac app** next to the web app, built with **Electron** from the same static export (`desktop/`). Google sign-in goes through the system browser; Firestore keeps an offline cache in the app; native Save and Open dialogs; free self-update from a JSON feed with SHA-256 checks; no paid Apple signing. A second app, **Learn Studio Preview**, shows `localhost:3100`, and both are rebuilt on Mostafa's Mac after every merge to `main`. See [Mac App](Mac-App.md). | Mostafa asked for a Mac app and to see every change in both the web preview and the Mac app. He chose Electron over Tauri (smaller) and a plain website wrapper (no offline use). | Implemented; Google desktop client and update host still to set up |

| 2026-12-21 | Presenters come from an **avatar library**. The production kit's two presenters are read-only kit originals; the owner creates, edits and clones custom avatars, and a new portrait for a kit original always goes on a clone. Only the owner (`avatar:manage`) changes avatars. | Mostafa asked to browse and replace the portrait reference file and to create, edit and clone avatars, while the original designs stay locked. Portraits are Mostafa's likeness, so only he manages them. | Implemented |
| 2026-12-21 | Portraits are scaled down in the browser (768 px, at most 700,000 characters as a data URL) and stored **inside the avatar document**, not in Firebase Cloud Storage. | Cloud Storage needs the paid Blaze plan; a small image fits in a Firestore document on the free Spark plan. | Implemented |
| 2026-12-21 | The stage preview is an **editor**: select, drag and resize boxes, a layers panel with order, visibility and animation styles (live preview, then Apply), full screen, and the side panels as a tab group (later replaced by floating panels on a canvas). Drags write the existing preset fields within their schema ranges; positions with no field live in `preset.stageLayout`, outside the 5 domains, so kit prompts and the golden fixture do not change. | Mostafa's review of the preview. Keeping drags inside schema ranges keeps the brand's safe framing. | Implemented |
| 2026-12-21 | The stage shows the production kit's drone SVGs (`brand-kit/derived/drone/`) instead of a hand-drawn drone. | The preview should match the designs Mostafa sent. | Implemented |
| 2026-12-21 | Mostafa's further stage requests ship as separate pull requests: **B** typography panel and font library (pick, upload, or load fonts from a URL; brand fonts stay the locked defaults), **C** graphic editing of panels and snapshots, **D** several previews (scenes) per lesson with transitions between snapshots and previews, for a whole preview or for selected components that carry into the next one. | Each is large enough to review on its own. | Planned |

| 2026-12-21 | **Typography and font library (PR B):** per-text-layer styles saved in `preset.typography`, outside the 5 domains. Brand fonts stay locked as defaults and fallback; the lockup and badge keep their brand colors. Fonts come from a read-only catalog, `https` font file links, stylesheets from Google Fonts, Bunny Fonts or Fontshare, or uploads up to 520 KB stored in the font document. Owner and authors (`preset:manage`) manage the library. | Mostafa asked to choose fonts, add new fonts and load fonts from direct URLs. Allowing only font files and known font hosts keeps arbitrary stylesheets out of the studio; storing uploads in Firestore avoids paid Cloud Storage. | Implemented |

| 2026-12-21 | **Themes per track.** A theme groups a real presenter, a cartoon avatar, a drone style, a badge style and a palette; each course picks one. Studio (the approved grey crew-neck set and the cream sphere drone) is the default; Concept (the earlier navy-tee set, glasses on the cartoon, quadcopter drone, neon) is the second. Kit images are background-removed cut-outs in `brand-kit/derived/`; the full images, including the ID-style portrait photo, stay in `shared/presenter-references/`, outside the public build. | Mostafa wants several themes, one per track, each with its own presenters and drone, keeping both image sets. | Implemented |
| 2026-12-21 | **Glasses and neon are look settings, not locks.** `noGlassesEnforced` and `forbidBluePurpleNeon` lose their schema guardrails. Avatars carry **Wears glasses** and **Palette** (brand or neon); putting one on stage copies them into the preset, and the Parameters tab can change them. Prompts follow the settings; with the defaults they are unchanged, so the golden fixture is the same. The Studio theme and both master presets keep no glasses and no neon. | Mostafa may wear glasses in one shot and not another, and the Concept theme uses neon. | Implemented |
| 2026-12-21 | The avatar library has two sections: **Real** (motion from recorded studio video) and **Cartoon** (generated or rigged animation). | Mostafa's request; the motion source differs. | Implemented |
| 2026-12-21 | **Avatar persona.** Each avatar has a persona: speaking style, teaching style, delivery (voice version, pitch restyle, mood, gestures, pointing) and up to 10 real examples of Mostafa's explanations used as few-shot examples. No model is trained. Real avatars default to the expert, Cartoon avatars to the curious learner who asks and sums up. See [Avatar Persona](Avatar-Persona.md). | Mostafa asked for a model of how the avatars speak and explain. Rules plus examples work on every free LLM tier and can be changed in the studio; fine-tuning would cost GPU time for no gain at this volume. | Implemented (editor and checks); script drafting comes with the media gateway |
| 2026-12-21 | **The Cartoon speaks with Mostafa's own voice, restyled** (pitch shift on top of a voice version), not a stock or third-party voice. | Mostafa's choice. It stays inside his own-voice consent. | Decided |
| 2026-12-21 | **Voice library:** several versions of Mostafa's own voice (Applio RVC models) are kept as voice versions, and each avatar picks one. Only names, SHA-256 hashes and his own-voice consent are stored; the model files are not uploaded until the voice worker exists. Owner only (`voice:manage`), reads included. | Mostafa has more than one model of his voice and wants to choose per avatar. Owner-only reads keep `forbidUnauthorizedVoiceClone` strict. | Implemented |
| 2026-12-21 | **Totally offline on the local Mac.** AI scripts, voice, captions, lip-sync and avatar animation run on Mostafa's Mac mini with open models: a local LLM (Ollama or MLX-LM), VoiceTut-TTS on MPS, Applio RVC, Whisper on MLX, TalkingHead for the Cartoon, MuseTalk 1.5 on MLX for the Real presenter, ffmpeg for MP4. A local media service on `127.0.0.1` runs them. Models are downloaded once at setup. Replaces the free-cloud-tier plan (Worker gateway, Modal, Azure, Workers AI). See [AI Media Plan](AI-Media-Plan.md#offline-plan). | Mostafa wants the application to run totally offline on the local machine. | Proposed, waiting for Mostafa's review |
| 2026-12-21 | **Voice preview in the browser.** A voice version can carry a short clip made with it in Applio (stored as 16-bit mono WAV, at most 10 seconds, in the voice document). **Preview** plays it in the voice library and in each persona with the avatar's pitch restyle, shifted in the browser (WSOLA plus resampling). Saying any line comes with the voice worker. See [Avatar Persona](Avatar-Persona.md#voice-preview). | Mostafa asked to hear a voice version when he picks it. The worker needs a Modal account, a Hugging Face token and his model files, which are not ready; a stored clip works now, for free. | Implemented |
| 2026-12-21 | **The script carries the performance.** The script LLM returns a performance track (speaker, mood, gesture, point target, gesture word, pauses) checked against both personas. Cartoon: TalkingHead (MIT) in the browser with Arabic visemes and aiming at the target box. Real: recorded gesture clips stitched per beat, then lips and face re-synced on the GPU worker at export (LatentSync, or InfiniteTalk if it fits the credits). Fully generated avatar video (OmniAvatar, Kandinsky S2V) stays an experiment. See [AI Media Plan](AI-Media-Plan.md#avatar-performance). | Mostafa wants the avatar to follow the meaning and feeling of the speech and point at what is on the panel. Audio-only models cannot know where the panel is; the stage layout does. | Format and checks implemented; playback planned |
| 2026-12-21 | **Canvas-first studio.** The Stage Canvas tab is laid out like a creator app: the stage fills the window and fits the space between the open panels, and every setting group (Preset & export, Layers, Parameters, Animation, Typography, Avatars, Voices, Versions) is a floating panel that can be moved, resized, collapsed and hidden. A **Window** menu (top bar, and the Mac app's menu bar) shows and hides each panel, with Alt+1 to Alt+8 and Ctrl or Cmd + backslash for canvas only. The layout is a per-browser view setting in localStorage, not part of the preset. This replaces the side panels as a tab group. | Mostafa wants the graphics to be the base of the view and to hide the panels he does not need. Keeping the layout out of the preset means kit exports and the golden fixture do not change. | Implemented |
| 2026-12-21 | **Design-tool canvas controls.** Space or the Hand tool (H) and drag pans, the middle button pans, Ctrl/Cmd + scroll or a pinch zooms toward the pointer, and Cmd/Ctrl + = - 0 1 zoom in, out, to fit and to 100% (the frame's real pixels). A selection window and Shift-click select several layers, which move together as one edit. Right-clicking a layer or the canvas opens a menu of what fits that item; the presenter's **Change avatar…** opens a picker and keeps the Real/Cartoon confirmation. The Mac app's View menu zooms the canvas instead of the page. | Mostafa asked for the standard controls of XD, Photoshop, Illustrator and Pixelmator, for right-click options on every item, and for multiple selection. Group moves reuse the single-layer drag rules, so schema ranges and guardrails still hold. | Implemented |
| 2026-12-21 | **Stage templates with zones.** The stage starts from a template: **Lesson frame** (today's approved frame, with named zones for the portrait, the API text box, the subtitles, the companion drone and the top chrome) or **Blank** (no layers, no zones), plus the owner's own templates saved from a stage (**Save as template**, with zones measured from the layers, an imported background and logo, and a brand lockup switch; the content-source badge always shows). Zones show on the stage and flag a layer moved out of its zone. Custom templates are kept on the device and travel in project files. | Mostafa asked for today's preview to become a template beside a blank one, for every non-blank template to define where the portrait, text box and subtitles go, and for his own templates with different layouts, safe zones, backgrounds and logos. | Implemented |
| 2026-12-21 | **Smart guides and exact positions follow design-tool keys.** Dragging snaps to the stage, other layers and template zones with red guides; **Shift** locks the axis (Figma, XD); **Alt/Option** shows distances (Figma, XD); **⌘/Ctrl while dragging** moves without snapping (Figma) and shows distances (Photoshop). X/Y fields in Parameters, in video pixels, stay inside the layer's zone. | Mostafa asked for alignment like design tools, Shift for one axis, distances with a modifier, and X/Y fields within each layer's safe zone, following the tools' standards. | Implemented |
| 2026-12-21 | **The companion drone presents its box.** The drone belongs to a box (`stageLayout.droneLink`, the API text box in the Lesson frame): moving the box moves the drone, the drone leans toward it, and the **Drone presents** animation style flies the drone to the box and opens the box from there. | Mostafa wants a relationship between the animated drone and the box that explains the API, with the drone flying in to present the box as an animation preset. | Implemented |
| 2026-12-21 | **Subtitles stay on an edge.** Subtitles sit on the bottom, top, left or right edge and move only along it, with limits that keep them off the centre of the stage. | Mostafa asked that subtitles move horizontally at the top or bottom and vertically at the sides, never touching the centre. | Implemented |
| 2026-12-21 | **Import like design tools, files on the device.** Files are dropped anywhere on the app (placed at the drop point), pasted, or picked with Import (⌘⇧I): images, SVG and video become stage items; fonts, preset JSON and project files go to their place; PSD, AI and XD files get a hint to export PNG or SVG. Imported files stay in the device's IndexedDB asset library and presets keep only a reference, so no paid storage is used. | Mostafa asked for drag and drop for fast import and an Import feature following XD, Photoshop, Illustrator and Pixelmator, on the web and in the Mac app. Firestore documents are limited to about 1 MB and paid storage is ruled out. | Implemented |
| 2026-12-21 | **One project file.** A project saves as one `.lstudio` file (a zip like `.xd` and `.sketch`: `project.json` with the preset and its template, plus the imported files), with Save Project As (⌘⇧S) and Open Project (⌘O) or a drop. Mostafa chose `.lstudio` for now; it is temporary and may change. | Mostafa wants to save a project as a single file, with an extension to agree on. | Implemented; extension temporary |
| 2026-12-21 | **Lesson preview on the canvas.** **Preview** (or K) plays the selected lesson's video segments on the stage with their subtitles, drone cues and the layers' animation styles, with a segment timeline. No audio until voice rendering exists. | Mostafa wants to test the segments, subtitles and animations easily from the main canvas. | Implemented |
| 2026-12-21 | **Media bin and asset library (PR N).** Each project (preset) has a media bin; items marked for the library are shared by all projects. Files stay on the user's device in the local media store (Mac app disk or OPFS), keyed by SHA-256; Firestore `media_items` holds only records and a small preview image. Title templates are text plus brand tokens; music and sound need a reusable licence (Pixabay, CC0, CC BY) kept on the item; `.lspkg` packages move library items with hash checks. A new `media:manage` permission (owner, author, AI pipeline); AI images and pipeline items are always AI-generated. See [Media Bin and Asset Library](Media-Library.md). | Mostafa decided media stays on the device. Keying by hash stores a file once and lets the timeline, packages and a later cloud copy point at the same file. | Implemented |
| 2026-12-21 | **Camtasia parity.** The studio gains the features of TechSmith Camtasia, adapted to its blueprint and kit model: every feature is listed with its status and a pull request on [Camtasia Feature Parity](Camtasia-Parity.md). Recording, effects, audio cleanup, captions and export run in the browser or the Mac app (WebCodecs, WebAssembly, MediaPipe) so they stay free; AI steps go through the planned free-tier gateway and stay `مولّد بالذكاء الاصطناعي` until signed off. All groups are built in parallel on the shared [Timeline](Timeline.md) model. | Mostafa asked for every Camtasia feature in the studio. Nearly all of them sit on a timeline, which the studio does not have yet. | Decided: Mostafa chose to build every group in parallel, one pull request each |
| 2026-12-21 | **Video export on the device.** MP4 (H.264), WebM (VP9), GIF and PNG thumbnails are rendered in the browser or the Mac app: frames drawn on a canvas from the preset and the lesson's timeline (or script segments), encoded with WebCodecs, written by Mediabunny (MPL-2.0) and gifenc (MIT). Seven presets and batch export by preset, treatment and scene or concept. The badge on every frame comes from governance. Remotion is not used for export. See [Video Export](Video-Export.md). | Mostafa wants local rendering and free tools. Mediabunny is free for any use; Remotion is free only for individuals and companies of up to 3 people. Hardware encoders keep the Mac fast. | Implemented; library choice waiting for Mostafa's confirmation |
| 2026-12-21 | **Cursor effects are settings, not edits to the recording.** Highlight, clicks, smoothing, path edits and keystroke callouts are stored on the screen-recording clip (`cursorEffects`) or as `keystroke` clips, and drawn by one renderer for the preview and the export. Keystrokes from password fields arrive redacted and are shown as dots. Effect colours exclude blue and purple. | Keeps kits reproducible and the recording untouched; one renderer means the preview matches the export. | Decided (PR G) |
| 2026-12-21 | **Audio editing runs offline on the device.** The Audio panel mixes, levels (EBU R128), cleans (RNNoise in WebAssembly, bundled), ducks and syncs audio in plain TypeScript in the browser or the Mac app; no file is uploaded and no service is called. Its settings ride on the timeline's audio clips and tracks (`clip.audio`, `track.audioTrack`); the timeline's own volume and fades win where both apply. See [Audio Editing](Audio-Editing.md). | Mostafa wants the app to work fully offline on the local machine, and plain TypeScript renders the same samples in every browser, which kit and video export need. | Implemented |
| 2026-12-21 | **Recorded media stays on the user's device.** Screen, camera and audio recordings and other large media are kept on the Mac app's disk or in the browser's private file storage (OPFS); Firestore holds only metadata and SHA-256 hashes. A Save in cloud option is a later feature. | Mostafa: the app is used locally; cloud saving comes later if it is added. Firestore documents cannot hold large files on the free plan. | Decided |
| 2026-12-21 | **The app works fully offline on the local machine.** Recording, editing, effects, audio cleanup, transcription (Whisper run locally), AI drafting with local models, rendering and export all run on the user's machine, mainly in the Mac app with bundled tools such as `ffmpeg` and `whisper.cpp`. Cloud services (sign-in sync, the free-tier media gateway, cloud storage connectors) become optional. Replaces the "free tiers only, no local resources" rule of the AI media decision above for the studio's features. | Mostafa: "I want the application to work totally offline on the local machine." | Decided; each feature PR follows it |
| 2026-12-21 | **Save in cloud.** Media stays on the user's device by default; each user can link their own **OneDrive**, **Google Drive** or **Dropbox** (OAuth with least access: app folder or `drive.file`) and, for any other cloud, an **S3-compatible** store or a **WebDAV** server. A cloud copy is another location of the same SHA-256, never a new media id, so timelines do not change. Files go straight from the device to the provider; sign-ins and keys stay on the device (macOS keychain in the Mac app, localStorage on the website), never in Firestore. Which connectors are offered and each provider's OAuth client id are set in the app (**Cloud storage → Settings**), with build settings only as starting values. See [Cloud Storage](Cloud-Storage.md). | Mostafa: users run the app locally, and may link OneDrive, Google Drive, Dropbox "and any cloud"; he wants to add the OAuth connectors he chooses from the app's settings. S3 and WebDAV cover almost every other provider without one integration each. | Implemented; provider OAuth apps still to register |
| 2026-12-21 | **Review and collaboration (PR O, first part), offline first.** Reviews work with no network: comments and verdicts stay on the device and travel as a review file (export, import, merge by id), following Mostafa's 2026-12-21 request that the app run totally offline. Comments are pinned to a scene, the time from its start and the clip under the playhead (plus the lesson time), so they follow their scene when earlier scenes change. People without a studio role review through a **review link**: a 32-character random token, 1 to 30 days, view-only or with comments, revocable; they sign in, and the rules check the link on every request. Owner and reviewer give the verdict; approving goes through the existing governance and sign-off, and a link never approves. Comments and verdicts live in Firestore under `lesson_reviews`, links in `review_links`. | Camtasia-style review on a time in the video, without weakening the بإشراف مصطفى rule and within Firebase's free plan. | Implemented; see [Review and Collaboration](Review-and-Collaboration.md) |

## Where things stand

| Area | Status |
| --- | --- |
| Blueprint Studio (119 parameters, guardrails, preview, versions, diff) | Done |
| Avatar library and portrait upload | Done; waiting for Mostafa's portrait and presenter images |
| Stage editor (select, drag, resize, layers, animation styles, full screen) | Done |
| Canvas-first studio: full-window stage, floating panels, Window menu (web and Mac app), zoom | Done |
| Canvas controls: pan and zoom like design tools, right-click menus, selection window and group moves | Done |
| Templates with zones, own templates, drone presents its box, subtitle edges, drag-and-drop import, `.lstudio` project files, lesson preview | Done |
| Smart guides, snapping, Shift axis lock, distances and X/Y fields in a zone | Done |
| Typography panel and font library (PR B) | Done |
| Themes per track, kit presenter and drone images, glasses and neon settings | Done |
| Kit presenter cut-outs re-framed so heads, shoulders and hands are not cropped; Concept AI avatar's missing body drawn in | Done |
| Confirmation dialog listing the affected settings when Put on stage switches between Real and Cartoon | Done |
| Editable themes and drone styles (colors, logo motion, uploaded drone variants) | Planned |
| Graphic editing of panels and snapshots (PR C) | Annotations done ([Annotations](Annotations.md)); crop planned |
| Scenes per lesson and transitions (PR D) | Scenes done in the timeline panel; transition rendering planned |
| Timeline model and panel (scenes, tracks, clips, markers, edits, undo/redo, playback on the stage) | Done; rendering transitions next. See [Timeline](Timeline.md) |
| Annotations (callouts, arrows, shapes, highlights, spotlight, blur, pixelate, sketch motion) | Done on the timeline; Lottie layers and export next. See [Annotations](Annotations.md) |
| Motion: keyframes, behaviors, motion paths, zoom and pan, SmartFocus (PR H) | Done on the timeline, with the **Motion** panel; SmartFocus uses a sample track until recordings land. See [Motion](Motion.md) |
| Visual effects (color, filters, background removal, device frames, shadows, reflections, animated backgrounds) | Done, per layer and per timeline clip; LUTs not yet. See [Visual Effects](Visual-Effects.md) |
| Cursor effects and keystroke callouts (PR G) | Done; stage playback, export and loading a recorded track wait for PR D + E, M and F. See [Cursor Effects](Cursor-Effects.md) |
| Recording (PR F): screen, camera, mic and system audio on separate tracks, cursor track, layouts, local media store | Done in the browser and the Mac app; files stay on the device. Recorded screen and camera play on the stage with the timeline. See [Recording](Recording.md) |
| Audio editing (tracks, waveforms, fades, volume points, levelling, noise removal, ducking, effects, auto sync, WAV export) | Done; offline. See [Audio Editing](Audio-Editing.md) |
| Camtasia parity (timeline, recording, cursor effects, audio, captions, interactive player, video export) | Feature list done; PRs C to O planned, see [Camtasia Feature Parity](Camtasia-Parity.md) |
| Video export: MP4, WebM, GIF, thumbnails, presets, batch (PR M) | Done; audio waits for narration files and the local media store. See [Video Export](Video-Export.md) |
| Interactive player (quizzes in the video, hotspots, chapters, transcript search) and SCORM 1.2 export (PR L) | Done; see [Interactive Player and SCORM](Interactive-Player.md). Results on the learner's device, scores to the LMS through SCORM; no paid service |
| Review comments, review links and verdicts (PR O, first part) | Done; shared collections and presence next. See [Review and Collaboration](Review-and-Collaboration.md) |
| Video Generator Kit (browser and FastAPI builders, golden fixture) | Done |
| Course engine (6 concept types, editors, learner views) | Done |
| JavaScript and Python grading in the browser | Done |
| Content governance with hashed sign-offs | Done |
| Firebase sign-in, Firestore storage and rules (Option A) | Done, tested against emulators |
| FastAPI Google OIDC (Option B) | Done; storage in memory |
| Documentation wiki and owner-only `/docs` | Done |
| Save in cloud: OneDrive, Google Drive, Dropbox, S3-compatible and WebDAV connectors, Cloud storage panel, Mac app keychain and browser sign-in | Done; OneDrive, Google Drive and Dropbox buttons work once their OAuth apps are registered ([setup](Cloud-Storage.md#setting-up-the-providers-owner-once)) |
| Production deployment (Firebase project, Cloudflare Pages, domains) | Not yet; steps in [Deployment](Deployment.md) |
| Avatar persona, voice library and performance track format | Done; see [Avatar Persona](Avatar-Persona.md) |
| Voice preview (stored clip, pitch restyle in the browser) | Done; any-line preview waits for the voice worker |
| Avatar performance (voice per avatar, lip-sync, gestures, pointing at the panel) | Planned; see [AI Media Plan](AI-Media-Plan.md#avatar-performance) |
| AI media (scripts, audio, captions, lip-sync, stage preview) | Planned; see [AI Media Plan](AI-Media-Plan.md) |
| Mac app (Electron) and Learn Studio Preview | Installed on Mostafa's Mac mini. For now **Learn Studio is an experimental demo app** (demo sign-in, data on the Mac) with every studio feature on `main`; Google sign-in follows once a desktop client exists. Automatic rebuild after each merge: back on once the isolated web build is merged. See [Mac App](Mac-App.md). |

## Open items

| Item | Notes |
| --- | --- |
| Create the production Firebase project and deploy | Follow [Deployment](Deployment.md); needs Mostafa's accounts. |
| PostgreSQL storage for Option B | Repository plus Alembic migrations; FastAPI is in memory until then. |
| SQL grader | SQL code problems only check regex criteria today. |
| TypeScript type syntax in code problems | TypeScript runs as JavaScript; type annotations fail. |
| Brand kit sync CI | Check `original/` checksums against the `mostafaelsheikh.com` brand kit when it changes. |
| One-click preset rollback | The diff viewer exists; rollback does not. |
| Project file uploads | Submissions record the file name and size, not the file. |
| Course create, rename and delete screens | The studio edits lessons within existing courses only. |
| AI pipeline reading submissions in Firestore | The UI asks for all submissions; the rules refuse. See [Troubleshooting](Troubleshooting.md#known-issues). |
| Offline-first follow-ups | Sign-in and storage that work with no network at all (the Mac app's demo mode does today), local models for scripts, transcription and translation, and which local tools the Mac app bundles. |
| Review the [offline plan](AI-Media-Plan.md#offline-plan) | Mostafa to confirm the local models. It runs on his Mac mini (M4 Pro, 24 GB), so a 14B LLM at 4 bits fits. Then a 1 to 2 day spike on the Mac measures each model. |
| One-time model download | About 15 to 20 GB from Hugging Face and Ollama at setup; a Hugging Face token only if a model is gated. No accounts are needed after that. |
| Mostafa's Applio voice model | Share the `.pth` and `.index` files so the RVC step can be tested on VoiceTut output. He can already add each version to the voice library (hashes only). |
| Voice preview of any line | Needs the local media service with VoiceTut and Applio on the Mac. Until then Preview plays each version's stored clip. |
| Examples of Mostafa's explanations | 3 to 5 videos or transcripts of his own teaching, to fill the personas' examples. |
| Real gesture clips | Record short studio clips (idle, point left, right and up, count on fingers, open hands) for the Real avatar's gesture library. |
| Rigged cartoon model | A rigged 3D model (GLB with ARKit or Oculus visemes) made from the cartoon design, for TalkingHead. |
| Portrait reference file name | Mostafa sent the presenter images and an ID-style portrait photo on 2026-12-21. Confirm whether that photo is `88433858-F163-4683-85C2-78B6DB00058B.png`, which the presets name. |
| Portrait in the Video Generator Kit | The prompts name the portrait file, but the kit does not carry the image yet. Adding it changes both builders and the golden fixture. |
| Avatars and fonts in FastAPI | `/api/avatars` and `/api/fonts` keep their data in memory, like the other Option B data. |
| Mac app: Google desktop OAuth client | Create a **Desktop app** client in the Firebase project and put its ID and secret in `desktop/.env`. Sign-in in the Mac app needs it. |
| Mac app: hook into the local preview job | First build done. The sync job ran `mac-refresh.sh` once and broke `localhost:3100` (the build overwrote the preview's `.next`), so the hook was taken back out. With the build moved to `desktop/.web-build/`, turn it back on (`sync.sh.with-mac-hook` on the Mac). |
| Mac app: update host | Choose a free public place for the zip and `latest.json` (a public releases repository, Cloudflare R2 or Pages). Until then the updater is off; Mostafa's Mac is kept current by the rebuild script. |
| Panel presets and docking | Possible next steps for the canvas: saved panel arrangements per task (for example "Avatars" or "Typography"), docking panels side by side, and syncing the layout across devices. Waiting on Mostafa's feedback on the canvas. |
| Project file extension | `.lstudio` is temporary (Mostafa, 2026-12-21). Changing it is one constant (`PROJECT_EXT` in `frontend/src/lib/stage/projectFile.ts`); older files would need to keep opening. |
| Imported files across devices | Imported files live on the device that imported them (the local media store, shared with the media bin); project files carry them between devices. Syncing them needs a storage choice within the free tiers. |
| Editing template zones directly | Zones are measured from the layers when a template is saved; dragging zone outlines is a possible next step. |
| Media bin across devices | The bin's records sync through Firestore but files do not, so a record made elsewhere shows "file not on this device". Today files move by `.lspkg` package or through the Cloud storage panel; the bin's own Save in cloud and Open from cloud buttons are the next step (see "Save in cloud for recordings and the media bin"). |
| Recording: long takes | A take is held in memory until Stop (about 2.7 GB for an hour of screen video). Writing chunks to the media store while recording is the next step if long takes are needed. |
| Recording: clicks and keys outside the studio | The Mac app records the pointer over the whole screen, but clicks and keys only inside its own window. Other apps would need a native input hook and the Accessibility permission; left out unless Mostafa wants it. |
| Cloud storage OAuth apps | Mostafa registers a Microsoft Entra app, a Google web OAuth client with the Drive API and `drive.file`, and a Dropbox App-folder app, and pastes their client ids in **Cloud storage → Settings** (or the `NEXT_PUBLIC_*` build settings). Steps in [Cloud Storage](Cloud-Storage.md#setting-up-the-providers-owner-once). Dropbox needs production approval before more than 500 users link it. |
| Cloud copies across devices | The list of cloud copies is per device. Syncing it (provider, remote id and SHA-256 only, no tokens) through Firestore would let a second device open the same copies after linking the same cloud. |
| Audio follow-ups | A visualizer layer on the stage (with video export), keeping noise-removed audio between sessions, processing long files in a worker thread. See [Audio Editing](Audio-Editing.md#not-yet). |
| Save in cloud for recordings and the media bin | The panel saves any picked file today. Recording (group F) and the media bin (group N) call `saveInCloud` and `openFromCloud` when they land, with streaming hashes for very large files. |
| Video export library | Export uses Mediabunny (MPL-2.0) with WebCodecs, not Remotion (free only for individuals and companies of up to 3 people). Mostafa to confirm on the decision card; Remotion may still be used for the preview player. |
| Video export audio | Narration and recorded audio need the local media store from the recording PR; exports are silent until then. |
| Remotion licence | Free for individuals and small companies; confirm before the video export PR, or render with WebCodecs directly. |
| Snapping while resizing | Guides and distances show while moving; resizing does not snap yet. |
| Review files inside `.lstudio` | Put each lesson's review in the project file as `review/<lessonId>.json` once project files carry lessons (the format is ready). |
| Review storage in FastAPI | Option B has no review comments, links or verdicts yet; the Review panel says so. |
| Comment notifications | Email or in-app notice when someone comments or replies. Needs a free sender (for example a Cloudflare Worker); not started. |
| Which compact wordmarks are current | The studio's two compact wordmarks differ from the production kit's. Waiting on Mostafa's answer. |

## Cost plan

| Piece | Plan | Expected cost |
| --- | --- | --- |
| Front end | Cloudflare Pages free tier | Free |
| Auth and data | Firebase Spark plan | Free at current scale |
| Python grading | Pyodide in the learner's browser, from jsDelivr | Free |
| CI | GitHub Actions, off unless switched on | Free when off |
| Mac app | Electron and electron-builder (open source), ad-hoc signature, own update feed | Free; Apple notarization would need the paid Developer Program (not planned) |
| Mac app builds in CI | macOS runner, by hand only | Counts 10x against the free Actions minutes on a private repository; building on the Mac is free |
| FastAPI (only if Option B is used) | Any container host | Paid; outside Cloudflare's free tier |
| AI text (planned) | Local LLM on the Mac (Ollama or MLX-LM) | Free; uses the Mac's memory and power |
| Path B speech (planned) | VoiceTut-TTS + Mostafa's RVC voice on the Mac | Free |
| Avatar animation (planned) | Cartoon in the studio (TalkingHead); Real lip re-sync with MuseTalk 1.5 on MLX at export | Free |
| Path B fallback (planned) | Azure Speech F0, 500,000 characters a month | Free (about 70 ten-minute lessons a month) |
| Captions alignment (planned) | Workers AI Whisper turbo | Free within 10,000 neurons a day |
| Media storage | On the user's device by default; **Save in cloud** to the user's own OneDrive, Google Drive, Dropbox, S3 store or WebDAV server | Free for us: the user's own cloud quota; provider APIs are free |
| Stage preview (planned) | Remotion Player in the studio tab | Free licence for an individual |

## Next milestones

1. Deploy Phase 1: Firebase project, rules, Cloudflare Pages on both domains.
2. Phase 2: real audio, forced alignment and preview rendering, offline on the Mac ([AI Media Plan](AI-Media-Plan.md#offline-plan)).
3. Phase 3: sandboxed multi-language grading and project review.

Details for each phase are on the [Roadmap](Roadmap.md).
