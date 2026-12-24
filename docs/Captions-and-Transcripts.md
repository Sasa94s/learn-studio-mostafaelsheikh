# Captions and Transcripts

Captions, the transcript editor and translation for the lesson video: group **K** of the
[Camtasia parity](Camtasia-Parity.md) work. Captions are tracks on the scene's
[timeline](Timeline.md). Following Mostafa's decision that the app works fully offline
([Platform Plan](Platform-Plan.md#decisions)), the AI steps run **on this device**, with no
network: see [On-device models](#on-device-models).

_Last reviewed: 2026-12-23._

## In the studio

Open **Window → Captions**. The panel works on the current scene of the selected lesson.

| Action | What it does |
| --- | --- |
| **From script** | Makes an Arabic track from the concept's script segments (their planned times). No network. |
| **Import VTT / SRT / JSON** | Reads a `.vtt` or `.srt` file, or a `.json` transcript with a time for each word (Whisper's format, or a list of words). Voice and style tags are dropped; unreadable blocks are counted and skipped. A file name with `.en.` is read as English. |
| **Transcribe audio** | Runs Whisper on this device (large-v3-turbo by default; the model menu next to it also offers Whisper small, which is faster and rougher) over any audio or video file the browser can play (decoded to 16 kHz mono, read in 30-second windows). Returns word timings, which are grouped into cues by the preset's `maxCharsPerCaptionLine` (two lines a cue), at most 6 seconds a cue, and a new cue at every pause of 0.7 s or more and at every sentence end. Fillers are marked. |
| **Captions** tab | Each cue's start, end and text. Split at the playhead, merge with the next cue, delete. Cues never overlap and are at least 0.3 s long. Editing a cue's words drops its word timings (the highlight stops for that cue). |
| **Transcript** tab | Text-based editing. Click words to select them and **Cut**: the same time is ripple-deleted from every unlocked track of the scene (video, audio, stage layers, other captions), so the video loses those words. Double-click a word to move the playhead to it. **Find fillers** and **Remove fillers** cut the marked fillers in one step. |
| **Word highlight** | Dynamic captions: the spoken word is lit while it plays. More styles, with estimated times when a caption has none, are in **Window > Cinema** ([Cinematic Animation](Cinematic-Animation.md)). |
| **VTT / SRT** | Downloads the track, wrapped like the kit's `captions.ar.vtt`. |
| **Translate** | Translates the track line by line (M2M-100 418M on this device) into English, Arabic, French, German, Spanish, Turkish or Urdu. The new track keeps the source cue times, has no word timings, and is right-to-left for Arabic and Urdu. |
| **Title & chapters** | Drafts a title, a two-sentence description and up to 12 chapters from the transcript (Qwen2.5 1.5B Instruct on this device; the JSON is pulled out of its answer). Chapters are checked: inside the video, in order, at least 10 s apart, the first at 0. **Add as chapter markers** puts them on the scene as `chapter` markers. |
| **Approve captions** | Owner or reviewer only: marks the track `بإشراف مصطفى` with their sign-off. |

Every edit is one undoable step on the timeline (undo and redo in the studio).

The microphone beside each caption opens its takes: record the caption several times by voice or on camera,
compare the takes, and use one or the best parts of several. See
[Recording](Recording.md#several-takes-of-one-caption).

## Content source

Every track starts as `مولّد بالذكاء الاصطناعي`: Whisper output, imports, translations, the
script-made track and AI titles and chapters. Only an owner or a reviewer can approve a track.
An edit by anyone else to an approved track sends it back to `مولّد بالذكاء الاصطناعي` and
removes the sign-off, and the AI pipeline's tracks are always AI-generated
(`applyTrackGovernance` in `frontend/src/lib/captions/track.ts`, the same rules as lessons in
[Content Governance](Content-Governance.md)). The lesson itself also goes back to review when
someone other than the owner or a reviewer changes its video.

## How captions sit on the timeline

A caption track is a timeline track of kind `caption`; each cue is a `caption` clip.
`frontend/src/lib/captions/timeline.ts` adds two fields by module augmentation and registers
the `caption` clip kind again with a sanitizer that keeps them:

| Field | Where | What |
| --- | --- | --- |
| `payload.words` | Caption clip | Word timings in ms **from the clip's source start**. Split, trim and `rippleDeleteRange` move `sourceInMs`, so each part shows only the words in its source window, with no edit hook needed. |
| `captions` | Track | `language` (BCP 47, such as `ar-EG`), `direction`, `label`, `contentSource`, `reviewerSignoff`, `origin` (`whisper`, `import`, `translation`, `manual`), `sourceTrackId` for translations, and `style.highlightWords`. |

The caption logic itself works in seconds, like the kit's VTT, and converts at the boundary
(`writeCaptionTrack`, `captionTrackFromTimeline`). `useCurrentCaption()` in
`frontend/src/components/captions/` gives the stage the cue and lit word at the playhead; the
stage already shows the cue text (`StageCaption`), falling back to the script segment when the
scene has no caption track. The
edge the subtitles are pinned to (bottom, top, left or right, sliding only along it and never
covering the center) is the stage layout's `captionEdge`, set on the canvas's captions layer.

## On-device models

The models run with [Transformers.js](https://huggingface.co/docs/transformers.js) (ONNX
Runtime) in a Web Worker (`frontend/src/lib/captions/localAi.worker.ts`), on WebGPU when the
browser or the Mac app has it and on WebAssembly otherwise. Remote downloads and the browser
model cache are switched off: files load only from the app's own `/models/` folder, and ONNX
Runtime's WebAssembly files from `/models/ort/`, so nothing leaves the machine.

| Step | Model | Files (WebGPU / WebAssembly) | Licence |
| --- | --- | --- | --- |
| Transcribe | `onnx-community/whisper-large-v3-turbo_timestamped` | encoder fp16, decoder q4 / both q8 | MIT |
| Transcribe (optional, faster) | `onnx-community/whisper-small_timestamped` | same | MIT |
| Translate | `Xenova/m2m100_418M` | q8 | MIT |
| Title & chapters | `onnx-community/Qwen2.5-1.5B-Instruct` | q4f16 / q4 | Apache-2.0 |

The list is `frontend/src/lib/captions/localModels.json`. Fetch the files once per machine
with `cd frontend && npm run models:fetch` (about 5 GB for both devices; `-- --device wasm`
or `-- --device webgpu` for one). Until they are there, the AI buttons say which command to
run; importing, editing and export work without them. NLLB-200 was left out because its
licence is non-commercial.

The first run of each step loads its model into memory (the panel shows the progress); later
runs in the same session reuse it. A long lesson takes a few minutes to transcribe on
WebAssembly and much less on WebGPU. Tried on 2026-12-21 in headless Chromium (WebAssembly,
no network): Whisper small transcribed the 6-second VoiceTut sample in about 30 seconds
including loading, with every word timed; its Egyptian Arabic was rough, which is why
large-v3-turbo is the default. One model can be fetched alone with
`npm run models:fetch -- --only <repo>`.

## Not yet

- Matching Whisper's words to the known script words, so the captions use the script's
  spelling (the [AI Media Plan](AI-Media-Plan.md#pipeline) alignment step).
- Using the timeline caption tracks in the kit export instead of the script segments; both kit
  builders and the golden fixture change together.
- `whisper.cpp` in the Mac app as a faster native path for long recordings.
- Translated narration (needs the voice worker).
