# Camtasia Feature Parity

Mostafa asked (2026-12-21) for a list of every feature in TechSmith **Camtasia** and for the
studio to gain them too. This page is that list: each Camtasia feature, what the studio has
today, and the pull request that adds the rest. Mostafa chose to build every group in parallel, one pull request each, on the shared
[Timeline](Timeline.md) model; the work items are on the [Roadmap](Roadmap.md#camtasia-parity) and the
decision is on the [Platform Plan](Platform-Plan.md#decisions).

_Last reviewed: 2026-12-21, against Camtasia 2026.2 and 2027.0 (November 2026)._

## How the studio differs from Camtasia

Camtasia is a desktop screen recorder and timeline video editor. Learn Studio is a course
platform whose videos are built from a versioned blueprint, partly by AI, and exported as a
deterministic kit. So the parity work keeps the studio's own rules:

- **Everything works fully offline on the user's own machine** (Mostafa, 2026-12-21). The
  Mac app is the main target: recording, effects, audio cleanup, transcription, rendering and
  export run locally (WebCodecs and WebAssembly in the app, and local tools such as `ffmpeg`
  and `whisper.cpp` bundled with the Mac app), with no cloud service needed. Cloud services,
  including the free tiers in the [AI Media Plan](AI-Media-Plan.md), become optional extras.
- Timeline edits, effects and captions are **data in the preset or lesson**, rendered by the
  stage, so a kit export stays reproducible. Recorded media is kept as files with SHA-256
  hashes, like the rest of the kit.
- Content governance does not change: AI-made narration, captions, translations and images are
  `مولّد بالذكاء الاصطناعي` until the owner or a reviewer signs off; no voice except
  Mostafa's own or a stock voice (`forbidUnauthorizedVoiceClone`).
- The brand rules hold: no blue or purple neon in the Studio theme, and nothing in
  `brand-kit/original/` changes.

Status words below: **Have** (built), **Partly** (some of it is built), **Planned** (already on
the roadmap before this page), **New** (added by this page), **Skip** (not worth building, with
the reason).

## Recording

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Screen recording (full screen, window, region) | **Have (PR F):** full screen or a window, in the browser and the Mac app, saved on the device ([Recording](Recording.md)). Region: crop the clip (PR I). | Region recording later. |
| Camera recording | **Have (PR F):** its own track, with a device menu. | |
| Microphone (audio) recording | **Have (PR F):** straight into an audio track, with a level check in words. The natural voice by default, cleaned up while recording if wanted. | |
| Fixing a mistake while recording | **Have, beyond Camtasia:** *Say it again* goes back to the start of the line or sentence without stopping and keeps every try ([Recording](Recording.md#say-it-again)). | |
| Several takes of one line, compared and joined | **Have, beyond Camtasia:** any caption can be recorded several times by voice or on camera; the takes line up word for word, and one take or parts of several are used ([Recording](Recording.md#several-takes-of-one-caption)). | |
| Recovering a recording after a crash | **Have:** takes are on the disk from the first second and are offered back ([Recording](Recording.md#a-take-cannot-be-lost)). | |
| Recording hotkeys and a menu bar item | **Have:** pause, say it again, mark and stop from any app in the Mac app. | |
| Reading a script while recording (teleprompter) | **Have:** the script reader shows the lesson's script while the camera and microphone, or the microphone alone, record ([Recording](Recording.md#reading-the-script)). | |
| System audio recording | **Have (PR F):** tab or screen audio where the browser shares it; system audio in the Mac app on macOS 14.2 or later (Electron audio loopback). | |
| Multi-track screen recording (screen, camera and mic as separate tracks) | **Have (PR F):** each source on its own timeline track, grouped by take. | |
| Mouse paths, clicks and keystrokes recorded as data | **Have (PR F):** the `cursor-v1` track. Positions, clicks and keys inside the studio window; in the Mac app also the pointer over the whole recorded screen. Keys only while the red recording bar shows; password and payment fields redacted. | Clicks and keys in other apps would need a native hook: left out. |
| Rev looks and layouts (screen-focused, camera-focused, balanced) | **Have (PR F):** five layouts for screen and camera, mirrored for Arabic lessons, shown on the stage as the timeline plays. | |
| Step capture to video (Snagit) | Step capture in the media bin | **Have (PR N):** screenshots become image clips on a new track, with a hold time, a transition and an opening title. |
| Zoom cloud recording import | None | **Skip for now:** needs a Zoom app and OAuth; uploading the file works. |

## Timeline and editing

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Multi-track timeline (video, audio, annotations, captions) | None; the stage shows one moment | **New, PR E:** a timeline per scene with tracks for each stage layer, recorded media, audio and captions. |
| Cut, split, trim, ripple delete, copy and paste clips | None | **New, PR E.** |
| Several scenes per lesson | Planned as PR D | **Planned, PR D, built together with PR E** (a scene is a timeline). |
| Markers and chapters | None | **New, PR E:** markers on the timeline; chapters feed the player and the kit. |
| Clip speed, freeze frame, extend frame | None | **New, PR E.** |
| Snapping, magnetic tracks, zoom on the timeline | None | **New, PR E.** |
| Undo and redo | Planned on the canvas | **Planned, built in PR E** for the canvas and the timeline together. |
| Group clips, lock tracks, hide tracks | Layer hide; lock planned | **Partly; lock and group in PR E.** |
| Media bin and import media (video, audio, images) | Media bin panel | **Have (PR N):** a bin per project with search, folders, tags and favourites; files stay on the user's device, records in Firestore ([Media Bin and Asset Library](Media-Library.md)). |
| Auto sync media (align camera tracks by their audio) | Auto sync in the Audio panel | **Have (PR J):** cross-correlates the audio in the browser. |
| Text-based video editing (cut the video by deleting words in the transcript) | Transcript tab: selected words are ripple-deleted from every track | **Have (PR K),** see [Captions and Transcripts](Captions-and-Transcripts.md). |
| Customizable workflows (tool layout) | Floating panels and the Window menu | **Have.** |

## Visual effects, animations and transitions

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Transitions between clips and scenes | Fade, slide, wipe, zoom, whip pan and glitch between scenes, on the stage and in exports ([Cinematic Animation](Cinematic-Animation.md)) | **Have** |
| Animations (scale, position, rotation, opacity over time) | Per-layer animation styles plus keyframes for move, scale, rotate and opacity on each clip | **Have (PR H).** See [Motion](Motion.md). |
| Behaviors (ready-made in, during and out animations for text and media) | Behaviors with in, during and out phases | **Have (PR H).** |
| Motion path animations | Motion paths with templates (including the drone delivery) | **Have (PR H);** dragging points on the stage comes later. |
| Zoom and pan (zoom-n-pan) | Camera clips on a camera track | **Have (PR H).** |
| AI auto zoom and pan / SmartFocus | SmartFocus from a cursor track, editable afterwards | **Have (PR H);** runs on recordings once PR F lands, a sample track until then. No AI service needed. |
| Customizable animations, Lottie files with color changes | None | **New, PR C follow-up:** Lottie layers (lottie-web, MIT) with colors mapped to the theme palette. |
| Filters and color adjustment (brightness, contrast, saturation, LUT) | Color adjust, temperature, nine filter looks, blur, colorize ([Visual Effects](Visual-Effects.md)) | **Have**; `.cube` looks are a timed effect in the [Cinema panel](Cinematic-Animation.md). |
| Background removal for camera video (green screen and AI) | Chroma key and MediaPipe selfie segmentation in the browser, on the presenter's image | **Have** for images; recorded camera video uses the same functions with PR F. |
| Video effects: drop shadow, border, rounded corners, device frame, reflection, colorize, blur | All of them, per layer and per timeline clip; device frames drawn in CSS | **Have.** |
| Dynamic backgrounds and motion backgrounds | Five animated backgrounds (drift, aurora, waves, bokeh, grid) in the theme's colors | **Have.** |
| Customizable titles, templates and themes | Themes per track, typography panel, presets, title templates | **Have:** intro, outro, lower third and chapter title templates in the media bin (PR N), styled by the brand tokens; stage templates on the canvas. |
| Quick layouts | Stage layout and presets | **Partly; layout presets in PR F.** |

## Annotations and cursor effects

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| On-screen annotations: callouts, arrows, lines, shapes, highlights, sketch motion | Callouts, arrows, lines, rectangles, ellipses, highlights, spotlights and sketch motion on the timeline ([Annotations](Annotations.md)) | **Have** (PR C). |
| Blur and pixelate (redact) regions | Blur and pixelate annotations; the preview approximates pixelate | **Have** (PR C); real pixel blocks in the video renderer (PR M). |
| Keystroke callouts | Have | **Done, PR G:** made from the cursor track's keys, as editable clips on a Keystrokes track ([Cursor Effects](Cursor-Effects.md)). |
| Emojis in callouts as single characters | Callout text counts and cuts by visible characters, so an emoji is one | **Have** (PR C). |
| Cursor highlight, spotlight, magnify | Have | **Done, PR G.** |
| Click effects (ripples, rings, sounds) | Have | **Done, PR G** (sounds in the export with PR J and M). |
| Cursor scaling, smoothing, hiding, replacing the cursor image | Partly | **Done, PR G,** except an uploaded cursor image (later). |
| Cursor path editing (fix a shaky path, straighten moves) | Have | **Done, PR G:** drag the cursor at a moment in the preview; straight moves between stops. |
| Cursor optimizations (remove jitter, idle cursor) | Have | **Done, PR G.** |

## Audio

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| AI voices (text to speech) | Voice library and voice preview; voice gateway planned | **Partly; any-line speech with the voice worker (Planned, Phase 2).** |
| Audio tracks, volume points, fade in and out, mute | Audio panel | **Have (PR J)**, see [Audio Editing](Audio-Editing.md). |
| Audio leveling and normalization (loudness to a target) | Level per clip and the mix | **Have (PR J):** EBU R128 loudness measured and fixed in the browser. |
| AI background noise removal | Remove noise | **Have (PR J):** RNNoise in WebAssembly in the browser, offline. |
| Emphasize audio (ducking music under the voice) | Duck music under the voice | **Have (PR J)**, as editable points. |
| Professional audio effects (compressor, EQ, noise gate, pitch, clip speed) | EQ, compressor, noise gate, pitch, clip speed | **Have (PR J)**, in plain TypeScript so renders match in every browser. |
| Filler word and hesitation detection and removal | Find fillers and Remove fillers from the Whisper words ("اممم", "um", and "يعني" or "like" only between pauses) | **Have (PR K).** |
| Audio visualizers | Bars in the Audio panel while playing | **Partly (PR J); a stage layer comes with PR M.** |
| Sound effects and music library | Music & sound in the media bin | **Have (PR N):** files from Pixabay or Freesound (CC0 or CC BY) with the licence and source kept on each item; none ship with the app. |
| Audio transcription | Whisper large-v3-turbo on this device (Transformers.js, WebGPU or WebAssembly), with word timings | **Have (PR K);** matching Whisper to the script spelling is still planned. |

## Captions, transcripts and translation

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Generate captions from transcription | Whisper words grouped into cues by line length, duration, pauses and sentence ends; or from the script | **Have (PR K);** the kit still builds `captions.ar.vtt` from the script until it reads caption tracks. |
| Closed captions and subtitles, caption editor | Captions panel: text, timing, split, merge, insert, delete; right-to-left for Arabic; pinned to the bottom or top edge | **Have (PR K).** |
| Dynamic captions (styled, word-by-word highlight) | Word highlight from the word timings (`useCurrentCaption` for the stage); styles from the typography panel | **Partly (PR K):** the data and the panel are done; drawing the lit word on the stage comes with the canvas captions layer. |
| VTT and SRT caption import and export | Import and download in the Captions panel; VTT and SRT in the kit | **Have (PR K).** |
| AI translation (captions and narration into other languages) | Caption translation line by line with M2M-100 on this device, keeping cue times; `مولّد بالذكاء الاصطناعي` until signed off | **Have for captions (PR K);** translated narration needs the voice worker. |
| AI-generated titles, descriptions and chapters | Drafted from the transcript by Qwen2.5 1.5B on this device; chapters become chapter markers | **Have (PR K).** |

## AI features

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| AI script writing | Planned in the media gateway | **Planned, Phase 2.** |
| Script and narration generation (send a script, get narration) | Planned | **Planned, Phase 2** (voice gateway). |
| AI avatars | Avatar library, personas, performance track format | **Partly; playback Planned, Phase 2.** |
| AI image creator | AI-image items are always labelled AI-generated | **Partly (PR N):** the label rule is in the app, backend and rules; generating images with a local image model (cloud models optional) is still to come. |
| Generative AI video | Video Generator Kit for outside tools | **Partly; full generated video stays an experiment** ([AI Media Plan](AI-Media-Plan.md#avatar-performance)). |

## Interactivity and learning

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Quizzes inside the video | Quiz markers pause the player and ask course-style questions; required ones block seeking; results kept on the learner's device | **Have (PR L).** Camtasia retired its quiz results service; the SCORM package reports scores to the LMS. See [Interactive Player](Interactive-Player.md). |
| Hotspots (clickable areas that jump to a time or open a link) | Hotspot clips on an interaction track: jump to a time or chapter, open a link, pause until clicked | **Have (PR L).** |
| Table of contents and chapters in the player | Chapter markers listed under the player | **Have (PR L).** |
| Search inside the video transcript | Search over the timed script, with Arabic letter folding | **Have (PR L)** for the timed script; Whisper transcripts join with PR K. |
| SCORM package for a learning management system | SCORM 1.2 zip of a lesson with its own player, score, pass mark and resume; content-source badge kept | **Have (PR L)**; the rendered MP4 from PR M joins it next. |

## Export and sharing

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Export MP4 | H.264 on the device with WebCodecs and Mediabunny | **Have (PR M):** see [Video Export](Video-Export.md). Remotion is not used. |
| Export WebM, GIF, audio only, still frame | WebM (VP9), GIF and PNG still frame | **Have (PR M)** for WebM, GIF and still frames; audio only comes with narration files and the local media store. |
| Export presets (resolution, frame rate, quality) and batch export | Seven video presets; batch by preset, treatment and scene or concept | **Have (PR M).** |
| Share to YouTube, Screencast, Vimeo, Google Drive | **Publish** tab: YouTube, Facebook, Instagram, LinkedIn and seven more ([Social Publishing](Social-Publishing.md)) | **Done.** Google Drive is in Save in cloud; Screencast and Vimeo skipped unless asked. |
| Local file export | Kit `.zip` and video files, native Save dialog in the Mac app | **Have.** |
| Thumbnail from a frame | PNG of the frame at the playhead | **Have (PR M).** |

## Library, templates and collaboration

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Library of reusable assets, favorites | Media bin library and favourites | **Have (PR N).** |
| Templates and packages (import and export a set of themes, templates and assets) | `.lspkg` packages of library items | **Have (PR N):** packages carry title templates and media with SHA-256 checks; whole projects travel as `.lstudio` files. Themes are built in, so they are not packaged. |
| Shareable brand elements and shareable collections | Themes per track, shared through Firestore | **Partly; shared collections in PR O.** |
| Collaborative video creation | Roles (owner, reviewer, author, AI pipeline) on the same data | **Partly; live presence in PR O.** |
| Comments and reviews on a time in the video | Review panel: comments pinned to a scene, time and clip, replies, resolve, review links, owner or reviewer verdict ([Review and Collaboration](Review-and-Collaboration.md)) | **Have (PR O, first part).** The reviewer's sign-off stays the governance step. |

## App

| Camtasia feature | Studio today | Plan |
| --- | --- | --- |
| Delayed update option (standard or delayed updates) | Mac app self-updater (off until an update host exists) | **New, small, with the update host:** a stable and an early channel. |
| Reduced startup time | Static export | **Skip:** no separate work item; watched in each PR. |

## Pull requests

PR C and PR D were planned before this page. The new ones, in the recommended order. PR E comes
first because almost every other feature lives on a timeline.

| PR | Scope | Depends on |
| --- | --- | --- |
| **D + E** | Scenes per lesson and the timeline: tracks, clips, split, trim, ripple delete, markers, speed, freeze frame, snapping, undo and redo, transitions. | None |
| **C** | Annotations: callouts, arrows, shapes, highlights, sketch motion, blur and pixelate, Lottie layers, emoji in callouts. | E (timing) |
| **F** | Recording: screen, camera, mic, system audio, cursor track, layout presets. | E |
| **G** | Cursor effects and keystroke callouts. | F |
| **H** | Keyframes, behaviors, motion paths, zoom and pan, SmartFocus auto zoom. | E, F for auto zoom |
| **I** | Visual effects: filters, color, background removal, shadows, borders, device frames, animated backgrounds. **Built** ([Visual Effects](Visual-Effects.md)). | E |
| **J** | Audio editing: tracks, volume, fades, leveling, noise removal, ducking, effects, visualizers, auto sync. | E |
| **K** | Captions and transcript: caption editor, dynamic captions, VTT and SRT, text-based editing, filler words, translation, AI titles and chapters. Built: [Captions and Transcripts](Captions-and-Transcripts.md). | E, Whisper from Phase 2 |
| **L** | Interactive player: quizzes in the video, hotspots, chapters, transcript search, SCORM 1.2. | E, K for search |
| **M** | Video export: MP4, WebM, GIF, audio, presets, batch, thumbnails, YouTube upload. | E |
| **N** | Media bin, asset library, templates and packages, step capture, music and sound effects, AI images. | Storage decision |
| **O** | Collaboration: time-pinned comments, shared collections, presence. | E |

## Open questions

- **Order of work (decided 2026-12-21).** Every group is built in parallel, one pull request
  each, on the shared timeline model that landed first.
- **Where recorded media lives (decided 2026-12-21).** The app is used locally, so
  recordings and other large media stay on the user's own device: the Mac app's disk, or the
  browser's private file storage (OPFS) on the web. Firestore keeps only metadata and SHA-256
  hashes. A **Save in cloud** option comes later, as its own feature, with connectors to the user's own
  OneDrive, Google Drive, Dropbox or another cloud.
- **Renderer licence.** Remotion is free for individuals and small companies; confirm that fits
  before PR M, or render with WebCodecs directly.

## Sources

- [Camtasia features](https://techsmith.com/camtasia/features) (TechSmith)
- [What's new in Camtasia](https://www.techsmith.com/camtasia/whats-new/) (2026.1 to 2027.0)
- [Camtasia 2026: what's new in Camtasia Editor](https://www.unic.ac.cy/ai-lc/2026/04/02/camtasia-2026-what-s-new-in-camtasia-editor-and-upcoming-training/) (University of Nicosia)
- [Changes to quizzing in TechSmith apps](https://support.techsmith.com/hc/en-us/articles/14539861012237-Changes-to-Quizzing-in-TechSmith-Apps)
