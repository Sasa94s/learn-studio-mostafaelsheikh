# Roadmap

The phased plan from the working prototype to a full bilingual engineering learning platform
with an automated AI video pipeline. Decisions, current status and open items are on the
[Platform Plan](Platform-Plan.md). Tick an item in the same pull request that finishes it, and
add new items when a change creates follow-up work.

_Last reviewed: 2026-12-21._

## Phase 1: Hardened Prototype & Subdomain Deployment (weeks 1 to 2)
- [x] **Build health:** typecheck, ESLint (flat config), production build, vitest and pytest all pass; lockfile committed.
- [x] **Brand sync:** production kit imported; `original/` checksums unchanged; lens timing synced with `roleLens.motion.ts@d328f34`.
- [x] **Blueprint Studio:** all 119 parameters across the 5 domains editable, persisted, previewed and exported, from one shared schema (`shared/blueprint-schema.json`) with guardrails and WCAG contrast badges.
- [x] **Deterministic video kit:** identical zip and SHA-256 manifest from the browser and FastAPI, checked against a golden fixture.
- [x] **Preset versioning & diffing:** v1.0.0 vs v1.0.1 field and JSON diff; "Export all 4 pilot treatments".
- [x] **Course engine:** lesson (`standard`/`project`) and concept CRUD for all 6 concept types; quiz and completion-criteria editors (visible + hidden); JS worker and Pyodide runners.
- [x] **Persistence + auth, Option A:** Firebase Auth (Google) + Firestore repository and rules, tested against the emulators.
- [x] **Auth, Option B (fallback):** FastAPI Google OIDC with an HTTP-only `.mostafaelsheikh.com` session cookie.
- [x] **Demo auth guarded:** off in production builds unless explicitly allowlisted per host; never on the real domains.
- [x] **Documentation:** full English wiki in `docs/`, kept in sync with every change; owner-only `/docs` pages in the studio, published to Firestore.
- [x] **Avatar library:** read-only kit avatars, owner-only create, edit, clone and delete, portrait browse and replace, in local storage, Firestore and FastAPI.
- [x] **Private avatars and archive:** existing cartoons for the owner's previews only, with earlier versions kept, blocked from every export and publishing path ([Private Avatars](Private-Avatars.md)).
- [x] **Reference voice clips in the archive:** short clips from the owner's own files next to a private avatar, to listen to and note the delivery. Never a voice to clone, speak with or train on ([Private Avatars](Private-Avatars.md#reference-voice-clips)).
- [x] **Original avatar looks:** five characters of our own in different drawing styles, free for everyone to use and publish, with no existing character copied ([Original Looks](Original-Looks.md)).
- [x] **Avatar designer, first version:** a cartoon avatar made in the studio from ready faces and more than 80 settings (face, skin texture, eyes, lashes, make-up, hair, beard, accessories, outfit), which talks and moves like the others; a recipe file and a command for Claude ([Avatar Designer](Avatar-Designer.md)).
- [x] **Avatar designer, closer likeness:** eye, brow, nose, beard, hair, ear, neck and shading options to make an avatar look like one person ([Avatar Designer](Avatar-Designer.md#add-an-option-or-a-setting)).
- [x] **Narrator in the library:** a character made in the avatar designer, free for everyone, that can be cloned and changed ([Original Looks](Original-Looks.md#the-narrator)).
- [ ] **Avatar designer, next:** the same settings on the 3D model with full gestures, the whole figure, and the rest of the [planned list](Avatar-Designer.md#limits-and-what-comes-next).
- [x] **Everyday people in the library:** eight more cartoon characters, one of them full figure, that talk, blink and move, drawn from one table ([Original Looks](Original-Looks.md#the-everyday-people)).
- [x] **Stage editor:** the kit's drone SVGs on stage; select, drag and resize boxes within schema ranges; parameter highlighting both ways; layers panel with order, visibility and animation styles; full screen; side panels as a tab group (now floating panels).
- [x] **Typography panel and font library (PR B):** fonts, size, weight, line height, alignment, color and direction per text layer; pick, upload, or load fonts from a direct URL; brand fonts locked as defaults.
- [x] **Themes and kit images:** Studio and Concept themes per track, kit presenter cut-outs and drone renders per lens, Real and Cartoon avatar sections, glasses and neon palette as settings.
- [x] **Uncropped kit avatars:** presenter cut-outs re-framed to keep heads, shoulders and hands, with soft bottom edges and re-measured glasses anchors; the Concept AI avatar's missing body drawn in to the waist.
- [x] **Confirm Real/Cartoon switches:** Put on stage between Real and Cartoon shows a dialog with every affected setting, then updates the preview at once.
- [x] **Canvas-first studio:** the stage fills the window and fits the free space; every setting group is a floating panel (move, resize, collapse, hide); a Window menu in the top bar and the Mac app menu bar, with Alt+1 to Alt+8 and Ctrl/Cmd + backslash; zoom and Fit; layout saved per browser.
- [x] **Canvas controls:** Space/Hand/middle-button pan, Ctrl/Cmd + scroll and pinch zoom toward the pointer, Cmd + = - 0 1, right-click menus per layer (Change avatar… with the Real/Cartoon confirmation, drone style and lens, text style, arrange, hide), a selection window, Shift-click and group moves, and a canvas View menu in the Mac app.
- [x] **Templates and import:** Lesson frame and Blank templates with zones, Save as template (background, logo, lockup switch), the drone presenting its box, subtitles on an edge, drag-and-drop, paste and Import (⌘⇧I) for images, SVG, video, fonts, presets and projects, `.lstudio` project files, and the lesson preview on the canvas.
- [x] **Projects and a File menu:** what the canvas opens is a project with its own stage and timeline; New, Open, Open Recent, Close, Save, Save As, Rename, Revert, Export; a start screen; unsaved edits kept across restarts; the same menu in the Mac app ([Projects](Projects.md)).
- [x] **Project tabs:** several projects open at once, each in a tab with its own unsaved edits, undo, playhead and zoom; reorder, close others or all, next and previous, every tab back after a restart ([Tabs](Projects.md#tabs)).
- [ ] **Projects next:** work in one project while another records or exports, copy between tabs, put a project's own lesson into a course, open `.lstudio` files from Finder, save back to a file, review comments in the file.
- [x] **Smart guides and positions:** snapping to the stage, layers and zones with guides, Shift to move on one axis, distances with Alt/Option or ⌘/Ctrl, ⌘/Ctrl to move freely, and X/Y fields kept inside the layer's zone.
- [x] **Component templates:** background, text box, lockup and badge, presenter and drone each have their own templates; four studio lesson frames; own backgrounds with Browse ([Templates](Templates-and-Projects.md#component-templates)).
- [ ] **Templates next:** save your own text box and badge styles as component templates, draw video backgrounds in exports, drag zone outlines to edit them, sync templates and imported files across devices, and audio in the lesson preview once voices render.
- [ ] **More canvas options:** align and distribute selected layers, snapping while resizing, copy and paste styles between layers, a lock per layer, and undo/redo of stage edits (timeline edits already have it).
- [x] **Docks and workspaces:** tabbed panel groups in left and right docks, drag to dock, float or regroup, collapse to icons, and workspaces per task (Edit, Design, Record, Audio, Review, Export, own) in the web app and the Mac app's Window menu.
- [x] **Options bar:** the selection's text style and animation in one row over the stage (Photoshop's options bar, Office's Home ribbon), so Typography and Animation leave the default docks.
- [ ] **Options bar follow-ups:** groups for the presenter, drone, imported items and effects, and styling a selected word or line of a caption.
- [x] **Window controls:** minimize, maximize, resize and full screen on every panel, the timeline and the media boxes, also while recording; the timeline at the bottom or at a side by dragging; groups resized within a dock ([Window controls](Blueprint-Studio.md#window-controls)).
- [ ] **Panel layout follow-ups:** dock panels beside the timeline, and sync workspaces across devices.
- [ ] **Editable themes and drone styles:** clone a theme and edit its colors, logo motion timings and badge look; add drone styles with uploaded role variants.
- [ ] **Per-scene looks (with PR D):** glasses and other look settings per scene, shot or paragraph.
- [ ] **Portrait image in the Video Generator Kit** (both builders and the golden fixture).
- [ ] **Graphic editing (PR C):** crop, annotate, text, shapes and colors on the panels and snapshots in the video. Annotate, text, shapes and colors are done as [Annotations](Annotations.md); crop is left.
- [ ] **Scenes and transitions (PR D):** several previews per lesson, each explaining one reading or concept with its video segments; transitions such as fade and slide between snapshots and previews, for a whole preview or for selected components that carry into the next one.
- [x] **Mac app:** Electron app from the same static export, with browser-based Google sign-in, an offline Firestore cache, native file dialogs, a free self-updater, and **Learn Studio Preview** for `localhost:3100` ([Mac App](Mac-App.md)).
- [x] **Fonts offline:** the brand fonts and the font catalog ship inside the app; only fonts added by link need the network.
- [ ] **Python problems offline:** bundle Pyodide in the app instead of loading it from jsDelivr.
- [x] **Mac app first build** on Mostafa's Mac mini, both apps in `~/Applications`.
- [x] **Mac app auto-rebuild:** `mac-refresh.sh` runs from the local preview job after every merge; the open app offers **Restart Now** when a new build is installed.
- [ ] **Mac app setup:** Google desktop OAuth client.
- [ ] **Mac app updates for other Macs:** publish the zip and `latest.json` on a free public host.
- [x] **Save in cloud:** link your own OneDrive, Google Drive or Dropbox (OAuth, least access), any S3-compatible store or any WebDAV server; save media copies by SHA-256 with hash checks both ways; sign-ins kept on the device (macOS keychain in the Mac app); Cloud storage panel with connector settings (which connectors, OAuth client ids) in the app ([Cloud Storage](Cloud-Storage.md)).
- [ ] **Cloud storage OAuth apps:** register the Microsoft, Google and Dropbox apps and paste their client ids in Cloud storage → Settings; Dropbox production approval.
- [ ] **Cloud copies everywhere:** Save in cloud and Open from cloud on recordings and the media bin; streaming hashes for large files; sync the list of copies across devices through Firestore (metadata only).
- [x] **Social publishing:** one post to eleven platforms and X's share page, all free, with settings per platform, pictures, videos, PDFs and subtitles from projects or files, scheduling, old posts and comments, from the Mac app ([Social Publishing](Social-Publishing.md)).
- [x] **Series of videos:** videos told in numbered parts on this device, each with its own caption and hashtags, handed to the Publish tab; a private-avatar project is refused ([Series](Series.md)).
- [ ] **Series, next:** the shared frame of a series (after the story frame); syncing series between devices.
- [ ] **Social publishing setup:** connect the accounts, registering the Meta and Google apps where needed, and make the first real post on each.
- [ ] **Social publishing, next:** a calendar view of what is scheduled; LinkedIn company Pages if a company Page is used (needs LinkedIn's review).
- [ ] **Option B storage:** PostgreSQL repository with Alembic migrations (backend stores data in memory today).
- [ ] **Deploy studio subdomain:** Cloudflare Pages (free tier) at `studio.learn.mostafaelsheikh.com` and `learn.mostafaelsheikh.com`; steps in [Deployment](Deployment.md).
- [ ] **Brand Kit Sync CI:** GitHub Action that checks `original/` checksums against the `mostafaelsheikh.com` brand kit when it changes.
- [ ] **One-click preset rollback** (diff viewer is done).
- [ ] **Course management screens:** create, rename and delete courses in the studio.
- [ ] **Project file storage:** keep uploaded project files, not just their name and size.
- [ ] **TypeScript type syntax** in code problems (strip types before running).

## Camtasia parity
Every Camtasia feature, what the studio has and the pull request for the rest: [Camtasia Feature Parity](Camtasia-Parity.md) (all groups built in parallel).
- [x] **Feature list:** every Camtasia 2026 to 2027 feature mapped to the studio, with a status and a pull request.
- [x] **Timeline model:** scenes, tracks, clips, markers and transitions in `lesson.video`, with split, trim, move, ripple delete, speed, freeze frame, snapping and undo/redo, open to other features through module augmentation ([Timeline](Timeline.md)).
- [x] **Timeline panel (PR D + E, part 1):** scenes per lesson (add, rename, reorder, delete), tracks and clips with move, trim, split, ripple delete, speed, freeze frame, markers and snapping, undo and redo, playback with the stage following the playhead, and a transition type per scene.
- [x] **Docked timeline:** the timeline is docked under the stage like a video editor (resize, collapse, hide), with a transport, timecode, Select and Blade tools, snapping toggle, lift and ripple delete, zoom slider and Fit, ruler scrubbing, and the editors' shortcuts.
- [x] **Timeline from the script:** a lesson with no scenes opens with its script on the timeline (subtitle track, segment markers, layer clips with the script's animations), and a stage-layer clip's animation can be changed from the timeline.
- [x] **Timeline follows the playhead:** auto-scroll while playing (Page, Smooth or Off), and the playhead brought back into view after a seek.
- [x] **Cinematic animation:** one manifest and one evaluator for stage and export; moving subtitles, an acting presenter, camera moves, looks, teaching graphics, particles and nine scene changes; slip, duplicate, grid, waveforms and playback on the sound's clock; vertical and short-clip exports ([Cinematic Animation](Cinematic-Animation.md)).
- [x] **Acting styles for characters:** 23 presets for how a character moves while it speaks, from natural and enthusiastic to the manner of eight cartoons and films, each with its own hands and face, hands that keep clear of the body, a switch back to the version before, on the presenter's right-click menu and in the Cinema panel ([Acting styles](Cinematic-Animation.md#acting-styles)).
- [x] **Acted scenes:** teach through a scene that people act, with 13 templates and full Egyptian scripts, a cast of up to four from 20 drawn people or the presenter as their moving Cartoon version, a voice for each, a slow explanation and an exciting ending, eight places, split screen, film cuts on the joke, a card for the information, a script as text and a writing brief ([Acted Scenes](Acted-Scenes.md)).
- [x] **Reaction sounds:** a library of 55 real laughs, gasps, sighs, cheers and more that comes with the studio, added by hand or by itself in acted scenes ([Reaction Sounds](Reaction-Sounds.md)).
- [x] **Switch versions of the owner's voice, and a fast second export:** a version picked in the Audio panel speaks at once, and an export uses the parts of the earlier one that look the same ([Voice Creation](Voice-Creation.md#versions-of-one-voice), [Video Export](Video-Export.md#exporting-again)).
- [x] **Lips and focus:** every letter seen on the lips in all 23 acting styles, people who leave the picture only with the frame, and *Focus on a character*, *Look at the zoomed character* and *Listen to the speaker* ([Cinematic Animation](Cinematic-Animation.md#the-lips), [Acted Scenes](Acted-Scenes.md#the-camera-and-who-is-in-the-picture)).
- [x] **Lips in step with the sound:** the mouth shut in every pause and within 70 ms of the voice, checked in every style; a turned face with clean sides that blinks and dips as it turns ([Cinematic Animation](Cinematic-Animation.md#the-lips), [How a face turns](Cartoon-Studies.md#how-a-face-turns)).
- [ ] **Acted scenes, next:** add a woman's and a child's voice Mostafa approves; livelier acting from recordings with real feeling; light music from the media library; walking in, sitting and handing things over; saving your own scene as a template.
- [x] **A study of Mostafa's own recordings:** four videos measured for speech, head, face and lips ([Recording Studies](Recording-Studies.md)).
- [x] **At the slides,** the first of Mostafa's four manners, as an acting style ([Acting styles](Cinematic-Animation.md#acting-styles)).
- [ ] **The other three manners** (live solving, to the camera, interview), and the pace and pauses of all four as ways of speaking, each after a yes on a sample.
- [ ] **Later: a recording with hands, made in the studio.** Mostafa reads the script from a black screen and records 3 to 5 minutes of video, to learn the gestures; a part without reading for gaze and blinks ([what is missing](Recording-Studies.md#still-missing)).
- [x] **A study record for every cartoon:** eight titles and a real newscast, with their Egyptian speech and 52 reference sheets ([Cartoon Studies](Cartoon-Studies.md)).
- [ ] **Fill the gaps in the studies:** speech in Hercules, an Egyptian episode of Recess, and doubled letters measured in a scene without music.
- [ ] **Cinematic animation, next:** measure playback on the Mac mini; exact carry-over of chosen layers in a transition; PNG sequences as one clip; device frames, AI background removal, animated and video backgrounds, and stage video in the final picture; an editable lane for mouth shapes.
- [x] **Space plays and pauses everywhere:** from the playhead, whatever has the focus, except while typing or in a dialog; Space and drag still pans.
- [ ] **PR D + E, part 2:** marker editing, clip copy and paste, and keyboard trimming.
- [x] **PR C, annotations:** callouts (emoji kept as one character), arrows, lines, rectangles, ellipses, highlights, spotlights, sketch motion, blur and pixelate, as clips on the timeline with an Annotations panel and drag editing on the stage ([Annotations](Annotations.md)).
- [ ] **PR C follow-up:** Lottie layers with theme colors; annotations in the kit and video export (with PR M).
- [x] **PR F, recording:** screen, camera, mic and system audio in the browser and the Mac app, each on its own track, a cursor track (positions, clicks, keys, password fields redacted), layout presets and the local media store ([Recording](Recording.md)).
- [x] **Script reader:** read the lesson's script (or your own text) while recording on video or voice only, with steady, voice-paced or manual scrolling, rehearsal, framing guide, a review step, captions from the script and the `script-v1` track ([Recording](Recording.md#reading-the-script)).
- [ ] **Script reader follow-ups:** a camera take inside the presenter's box; make an animation script from a take; follow the spoken words.
- [x] **Recording without fear of mistakes:** *Say it again* without stopping, a review with every try, takes written to the disk and recovered after a crash, a check of the sound in words, shortcuts from any app, and a simpler panel ([Recording](Recording.md#say-it-again)).
- [x] **Several takes of one caption:** record a caption as often as wanted by voice or on camera, compare the takes word for word under one playhead, and use one or the best parts of several; record only a picked part again, or a new take in a layer above; recording starts at once ([Recording](Recording.md#several-takes-of-one-caption)).
- [ ] **Recording follow-ups:** region recording (crop with PR I); keep the cursor track through a crash; motion capture without the parts left out.
- [x] **Live streaming:** one live to YouTube, a Facebook Page, Instagram, X and any RTMP platform at the same time from the Mac app, with a choice of platforms, wide and upright pictures, an upload test, and separate reconnects for each platform ([Live Streaming](Live-Streaming.md)).
- [ ] **Live streaming follow-ups:** a first private live on the real platforms; keep a local copy of the live; schedule a live; show the comments of every platform in one place; imported media layers in the live picture.
- [x] **PR G, cursor effects:** highlight, spotlight, magnify, click effects, scaling, smoothing, jitter removal, straight moves, idle hiding, path editing, keystroke callouts, the Cursor effects panel and keystroke clips on the timeline ([Cursor Effects](Cursor-Effects.md)).
- [ ] **Cursor effects, follow-ups:** load the recorded cursor track into the panel once recording (PR F) merges; draw the overlay on stage playback (PR D + E) and in the video export (PR M); click sounds in the exported audio; custom cursor images.
- [x] **PR H, motion:** keyframes, behaviors, motion paths, zoom and pan, SmartFocus auto zoom from the cursor track ([Motion](Motion.md)).
- [ ] **Motion follow-ups:** drag path points and camera frames on the stage, SmartFocus on real recordings (with PR F), motion in the video export (PR M), the drone-presents reveal at the end of a delivery path.
- [x] **PR I, visual effects:** filters, color, background removal in the browser (green screen and AI), shadows, borders, rounded corners, reflections, device frames, animated backgrounds, per layer and per timeline clip ([Visual Effects](Visual-Effects.md)).
- [ ] **Effects follow-ups:** background removal on recorded camera video (with PR F); effects that change over time (with PR H).
- [x] **PR J, audio editing:** audio tracks with roles, mute and solo, waveforms, volume points, fades, loudness levelling (EBU R128), RNNoise noise removal in WebAssembly, ducking, EQ, compressor, noise gate, pitch, auto sync by audio, a visualizer in the panel and WAV export, all offline ([Audio Editing](Audio-Editing.md)).
- [ ] **Audio follow-ups:** a visualizer layer on the stage (with PR M), keeping noise-removed audio between sessions, and processing long files in a worker thread.
- [x] **PR K, captions and transcript:** caption tracks on the timeline, caption editor, VTT and SRT import and export, Whisper transcription with word timings, text-based editing that ripples every track, filler words, caption translation, AI title, description and chapters, owner or reviewer sign-off, all running on the device with no network ([Captions and Transcripts](Captions-and-Transcripts.md)).
- [ ] **PR K follow-ups:** match Whisper's words to the script's spelling; build the kit's `captions.*.vtt` from the caption tracks instead of the script (both builders and the golden fixture); `whisper.cpp` in the Mac app for long recordings.
- [x] **PR L, interactive player:** quizzes in the video, hotspots, chapters, transcript search, SCORM 1.2 export ([Interactive Player](Interactive-Player.md)).
- [ ] **Interactive player follow-ups:** hotspot boxes drawn and dragged on the canvas stage; transcript search over Whisper words (with PR K); the rendered MP4 from Video Export inside the SCORM package; SCORM 2004 and xAPI only if an LMS needs them.
- [x] **PR N, media bin and library:** bin per project, shared library and favourites, title templates (intro, outro, lower third, chapter), music and sound with licences, step capture, `.lspkg` packages; files on the device, records in Firestore ([Media Bin and Asset Library](Media-Library.md)).
- [ ] **AI image creator:** generate images with a local image model (cloud models optional); the AI-generated label rule is already in place.
- [x] **PR M, video export:** MP4 (H.264), WebM (VP9), GIF and PNG thumbnails rendered on the device with WebCodecs, Mediabunny and gifenc; seven presets; batch by preset, treatment and scene or concept; reads the shared timeline ([Video Export](Video-Export.md)).
- [ ] **Video export, next:** audio-only export, tech-term accent in captions, native ffmpeg in the Mac app.
- [x] **PR O, review comments:** comments pinned to a scene, time and clip, with replies, resolve and reopen; review links with expiry, revoke and view-only; owner or reviewer verdict (approve through governance, or request changes); works offline, with review files to export and import. See [Review and Collaboration](Review-and-Collaboration.md).
- [ ] **PR O, collaboration (rest):** shared collections, live presence (who is looking at a lesson), comment notifications.
- [ ] **Mac app update channels:** stable and early updates, with the update host.

## Phase 2: Real Audio, Forced Alignment & Interactive Video Rendering (weeks 3 to 6)
Totally offline on Mostafa's Mac with open models (decided 2026-12-21). Plan: [AI Media Plan → Offline plan](AI-Media-Plan.md#offline-plan) (proposed).
- [ ] **Spike on the Mac:** VoiceTut on MPS, Applio with each voice version and +3 semitones, Whisper MLX timings on Egyptian Arabic, MuseTalk MLX on a studio clip, and 2 or 3 local LLMs on a real lesson.
- [ ] **Local media service:** FastAPI on `127.0.0.1`, started by the Mac app; one-time model setup; local file store.
- [x] **Voice engine, draft voices:** the script spoken on the Mac by VoiceTut through audio.cpp, placed on the timeline, heard in playback and the preview, with word times ([Voice Engine](Voice-Engine.md)).
- [x] **Voice and speaking settings:** whose voice and how it speaks are chosen apart, and the owner adds their own voice from a short recording ([Voice Engine](Voice-Engine.md#voice-and-speaking)).
- [x] **Ways of speaking from recordings:** a voice holds several manners, each from its own clip, picked for the lesson or for one line and tried before the voice is made ([Voice Engine](Voice-Engine.md#voice-and-speaking)).
- [x] **Voice wizard:** a quick copy, heard before it is saved, or a checked training recording with files ready for Applio ([Voice Creation](Voice-Creation.md)).
- [x] **Training from the wizard:** a trainer on the Mac started from the wizard, versions to pick by ear, and the trained voice speaking in the narrator ([Voice Creation](Voice-Creation.md#training)).
- [x] **Speaking and singing voices kept apart:** a kind on every style and trained voice, and only matching ones are offered together ([Voice Creation](Voice-Creation.md#speaking-and-singing)).
- [x] **Singing for one caption:** a caption's advanced settings pick a style, then a trained voice of its kind, and take a sung recording ([Voice Engine](Voice-Engine.md#advanced-settings-for-one-caption)).
- [ ] **Real singing tried on the Mac:** a caption Mostafa sang, through a trained singing voice, judged by ear.
- [ ] **First real voice from the wizard:** a training on the Mac with Mostafa's own recordings, judged by ear, and the settings it proves.
- [x] **Silent scenes say so:** playing a scene without a voice shows why and makes it from there ([Voice Engine](Voice-Engine.md#make-a-lessons-voice)).
- [x] **A fitting way of speaking for each line:** picked from what the line says, and changeable ([Voice Engine](Voice-Engine.md#voice-and-speaking)).
- [x] **More pace and pause settings:** rapid, slow burn, heavy and dry, next to calm and lively ([Voice Engine](Voice-Engine.md#voice-and-speaking)).
- [x] **Ways of speaking from any recording:** the wizard finds, names and writes down the manners in one recording ([Voice Creation](Voice-Creation.md#quick-copy)).
- [x] **A way of speaking from the settings:** a slider from calm to lively picks the nearest of the owner's recordings, with its own pace and pauses ([Voice Engine](Voice-Engine.md#add-your-own-voice)).
- [x] **Voice ready in every open project:** made in the background, with the engine started by the Mac app ([Voice Engine](Voice-Engine.md#voice-made-by-itself)).
- [x] **Word times with two windows open:** the studio asks the engine again while another window keeps it busy ([Voice Engine](Voice-Engine.md#how-it-works)).
- [x] **Voice tested end to end:** from the project tab to the sound that is heard, after every build on the Mac ([Testing](Testing.md#voice-end-to-end)).
- [x] **The real trained voice tested on the Mac:** both versions say a scene and the sound is measured, with nobody trying it by hand ([Testing](Testing.md#the-real-trained-voice)).
- [x] **No test runs twice:** the end-to-end tests on the Mac share one record and one queue, so a test that passed on the same code is not run again by a branch or after a merge ([Testing](Testing.md#no-test-runs-twice)).
- [x] **The default voice is Mostafa's choice:** VoiceTut's speaker "Mostafa", with nothing standing in for it, and lines in a voice nobody chose made again ([Voice Engine](Voice-Engine.md#the-default-voice)).
- [x] **Voice file:** one file with a voice and all its ways of speaking, for backup and for moving it between the preview and the Mac app ([Voice Engine](Voice-Engine.md#add-your-own-voice)).
- [ ] **AI script drafting** with the local LLM, returning a performance track, always saved as `ai-generated`.
- [ ] **Own voice:** the engine's speech converted to Mostafa's own voice with Applio, per avatar voice version and pitch; Piper on CPU as a draft-only fallback.
- [ ] **Decoupled Audio Studio:** Path A upload of Mostafa's WAV (Logic Pro / Shure SV200) or Path B through the local voice, with `synthesizedAudioDisclosed`; no voice except Mostafa's own.
- [ ] **Alignment:** Whisper on MLX word timings matched to the script into `captions.ar.vtt` / `.srt` and `lipsync-cues.json` (ARKit-52 visemes from an Arabic letter table); Rhubarb optional.
- [ ] **Stage preview:** Remotion Player in the studio compositing:
  - Light & Dark video treatments
  - Role Lens companion drone animation pass + reduced-motion static pass
  - Animated diagram cards (`POST /pay`, sequence flows, code diffs)
  - Persistent content-source badge (`بإشراف مصطفى` / `مولّد بالذكاء الاصطناعي`)
- [x] **Avatar persona and voice library:** per-avatar speaking and teaching style, real examples, voice version and restyle, performance track format and style check ([Avatar Persona](Avatar-Persona.md)).
- [x] **Voice preview:** a short clip per voice version, played in the voice library and in each persona with the avatar's pitch restyle, in the browser.
- [ ] **Voice settings (owner only):** choose the local base voice model, its speaker and the fallback order (VoiceTut, NAMAA, Piper as draft), the default voice version, and a per-lesson override. See [AI Media Plan](AI-Media-Plan.md#voice-settings-in-the-studio).
- [ ] **Voice preview of any line** through the local media service.
- [ ] **Avatar performance:** the script LLM returns a performance track; Cartoon played with TalkingHead (Arabic visemes, moods, gestures, aiming at the panel); Real from a recorded gesture-clip library with lip re-sync by MuseTalk 1.5 on the Mac ([AI Media Plan](AI-Media-Plan.md#avatar-performance)).
- [x] **Avatar motion study:** how avatar products and animation tools drive hands, lips and blinks, and the proposed offline design ([Avatar Motion](Avatar-Motion.md)).
- [x] **Motion styles:** four built-in styles and configurable blink rate, energy, expressiveness, gestures, main hand, eye contact and lip settings per avatar, and a style per beat ([Avatar Motion](Avatar-Motion.md#motion-styles)).
- [x] **Arabic lip-sync module:** letters to Oculus visemes, handed to TalkingHead ready-made.
- [x] **Motion planner:** idle, speech, mood, gesture and look layers from the performance track, with seeded takes; motion preview in the persona and TalkingHead playback of a rigged model from the device.
- [x] **Motion capture:** record yourself or pick a video; MediaPipe face, hand and pose models read it on the device into an animation script (anim-v1) that any avatar plays with only the parts it shows; preview, save, export and import ([Motion Capture](Motion-Capture.md)).
- [x] **Animation scripts on the timeline and in the export:** Performance clips played by the presenter on the stage and in MP4, WebM, GIF and thumbnails; each avatar's rigged model (Mixamo or Ready Player Me) posed with arms, fingers, head, spine and face ([Motion Capture](Motion-Capture.md#on-the-timeline-and-in-the-export)).
- [x] **Cartoon pictures that speak:** the kit's two Cartoon pictures move their lips, eyelids and head with a Performance clip, with no 3D model, on the stage and in the export ([Motion Capture](Motion-Capture.md#the-kit-pictures)).
- [x] **The Real presenter speaks too:** the kit's Real photos move their lips, eyelids and head (Primary presenter its hands too), without a model or footage; a lesson's scenes act with the voice from the start; the motion check fails for any avatar in the library that stays still while it talks ([Motion Capture](Motion-Capture.md#the-kit-pictures), [Testing](Testing.md#motion-of-the-avatars-end-to-end)).
- [x] **Pictures with a whole moving face:** a picture whose face map has depth, brows and irises turns and nods in depth, raises and lowers its brows and glances while it speaks, and every picture shows the tongue for ل ن ت د ث ذ ([The kit pictures](Motion-Capture.md#the-kit-pictures)).
- [ ] **Whole moving face for every picture:** depth, brows and irises in the face maps of the designed avatars and the kit pictures (each to be shown to Mostafa first), and a face map for an avatar's own picture, kept on the device.
- [x] **Whole hands while moving:** the 3D model's and the drawn people's arms bend to keep each hand inside the shot, with the same avatar, size, place and camera; checked in every acting style and frame size ([Whole hands](Motion-Capture.md#whole-hands)).
- [x] **Hands that never jump:** folded hands no longer trade places in one frame when a new pose starts; checked in every acting style.
- [ ] **Photos with a part missing:** the kit photos whose own picture ends at a hand or an arm, and close shots of photos; to be shown to Mostafa before anything changes.
- [ ] **Concept host's hands and uploaded portraits:** the Concept host speaks (face, lids, head); its hands move once its completed picture lands. An uploaded portrait gets a face measured on the device.
- [x] **Live from the camera:** an avatar follows the face, hands and body of whoever is in front of the camera, with nothing recorded, behind one tracker interface ([Motion Capture](Motion-Capture.md#live-from-the-camera)).
- [x] **Our own Cartoon model:** a rigged `.glb` built from the AI avatar's picture, with face shapes, fingers, wrists and body, used on the stage, in the export and live ([The Cartoon Avatar's 3D Model](Character-Model.md)); its mouth was repaired on 2026-12-24: full rows of teeth and no gaps in the corners.
- [x] **Studio lighting for 3D models:** key, fill, rim and ambient lights with colour, strength and direction, exposure and tone mapping, five presets (Studio, Cinematic, Cartoon studio, Soft daylight, Dramatic), kept per avatar and used on the stage, live and in the export ([Lighting](Motion-Capture.md#lighting)).
- [ ] **3D Cartoon model from a picture, generated on the Mac:** Hunyuan3D-2.1 shape and full texture (about 15 minutes on an M4 Pro, about 30 GB of disk), an automatic body rig (UniRig), then face shapes. Real avatars keep using recorded video ([Avatar Motion](Avatar-Motion.md)).
- [x] **Egyptian language model, research base:** our rule base of Cairo sounds, the analysis labels, a dataset exported from the studio's heard mistakes, accepted lines and acted scenes, checks, sounds by rule and our own tokenizer ([Egyptian Language Model](Egyptian-Language-Model.md)).
- [ ] **Egyptian language model, the models:** spoken form for the narrator, analysis for styles, acting and animation, and a language model for the recogniser, each from random weights and in the studio only once it beats what is there ([Egyptian Language Model](Egyptian-Language-Model.md#the-models)).
- [ ] **Our own tracking model** in place of MediaPipe: the face data maker, network, training and comparison are in `ml/motion-tracker/`; scored by script on real photos, about level with MediaPipe, which still places the lips slightly better outdoors; the face finder copes with crowds; a hand network is trained but still behind MediaPipe; next are better hands, lip position and the body ([Motion Tracker Model](Motion-Tracker-Model.md)).
- [ ] **Our own motion model:** moves an avatar from its voice, trained from random weights on open recordings; data reader, network, training, scores and ONNX export are in `ml/motion-model/`. It runs in the studio, offline, as a setting of each avatar and scene. Next: learning from recordings made in it, then hands ([Motion Model](Motion-Model.md)).
- [ ] **Live capture** from the camera, without recording a take first.
- [ ] **Performance lane** on the lesson timeline to edit visemes, blinks and gestures (the persona preview shows a read-only one).
- [x] **Emotion settings:** Auto for teaching (no sadness) or a level for each emotion, for an avatar or one Performance clip, shown at once ([Emotions](Motion-Capture.md#emotions)).
- [ ] **The Cartoon model points** at the real stage box position.
- [ ] **Phase 2, full generation:** spike on the Mac for open generative motion models (MLX or MPS), then generated body, hand and face motion from the voice and the performance track.
- [x] **MP4 export in the browser:** done with WebCodecs and Mediabunny instead of Remotion's web renderer ([Video Export](Video-Export.md)).
- [ ] **Kit:** audio, real captions and cues in the Video Generator Kit, each track hashed separately; golden fixture updated in both builders.

## Phase 3: Sandboxed Multi-Language Code Evaluator & Project Grading (weeks 7 to 10)
- **In-Browser Runtime (Zero Server Cost):** Pyodide (Python in WebAssembly) and the JavaScript worker are done; add **SQLite-WASM** (SQL) and real TypeScript to the code problem runner so learners run real code with zero backend cost.
- **Containerized Backend Grader (Heavy Languages):** Extend `backend/app/routers/evaluator.py` to dispatch Java, Go, C#, and Dockerized microservice labs to isolated Judge0 / Firecracker microVMs.
- **Completion Criteria DSL:** Support structured grading criteria:
  - Unit test suites (visible + hidden test cases)
  - Static assertions (e.g., must handle `Idempotency-Key` header, HTTP 409/200 semantics, time complexity bounds)
  - Rubric-based AI + human review for `project` submissions (GitHub PR URL, uploaded `.zip`, or in-browser workspace snapshot).

## Phase 4: Role Lens Adaptive Learning & Learner Portal (weeks 11 to 14)
- **True Role Lens Filtering:** Every concept supports optional lens overlays (`ALL`, `Technical Lead`, `Solution Architect`), allowing a learner to switch lenses mid-lesson using the exact `330ms` transition while keeping progress synced.
- **Learner Progress & Certificates:** Track concept completion, quiz mastery, code problem pass rates, and signed verifiable completion badges hosted on `learn.mostafaelsheikh.com/verify/<id>`.
- **Bi-directional `mostafaelsheikh.com` Integration:** Surface published courses and blueprints directly on the main portfolio site using shared static/edge feeds.

## Phase 5: Autonomous AI Pipeline Governance & Analytics (week 15 on)
- **Scoped `ai_pipeline` API Keys:** Allow local Ollama / OpenCode / Antigravity agents to generate draft courses via FastAPI, strictly locked to `contentSource: "ai-generated"` and the Secondary Cartoon Avatar preset.
- **Human-in-the-Loop Promotion Workflow:** Review queue where Mostafa inspects AI-generated concepts line-by-line, edits code/script, and signs off to promote a lesson to `بإشراف مصطفى` with an immutable audit log (`reviewerId`, `reviewedAt`, `contentSha256`).
- **Telemetry & Pedagogical Insights:** Track drop-off timestamps on video concepts, failing test cases on code problems, and quiz distractor hit rates to continuously refine curriculum clarity.
