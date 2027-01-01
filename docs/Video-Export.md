# Video Export

The studio renders a lesson to a video file on the author's own device: MP4, WebM, GIF or a
PNG thumbnail, one file or a batch. Nothing is uploaded and no server is involved, in the web
app and in the Mac app alike. Export works fully offline: both libraries are bundled with the
app (loaded from the app's own files when an export starts, never from a CDN), and the frames
use the presenter and drone images that ship with the app or are stored on the device. This is group M of [Camtasia Feature Parity](Camtasia-Parity.md).

_Last reviewed: 2026-12-23._

The **Publish** tab renders with the same engine and uploads to YouTube, Facebook, Instagram, LinkedIn and others ([Social Publishing](Social-Publishing.md)).

## How it works

1. **Source.** The export reads the selected lesson. With a [timeline](Timeline.md)
   (`lesson.video` with scenes), caption clips give the captions, stage-layer clips say when
   each stage layer is on and which animation it plays, and audio clips give the sound.
   Performance clips make the presenter play an animation script: the avatar's rigged model
   when this device has one, otherwise a kit Cartoon picture moves its lips, eyelids and head,
   and any other picture follows the head and body
   ([Motion Capture](Motion-Capture.md#on-the-timeline-and-in-the-export)). A lesson
   with no timeline yet uses the script segments of its video concepts, back to back. With no
   lesson selected, the stage sample (six seconds, the preview's caption) is exported.
   A timeline is compiled into one manifest and drawn by the cinematic compositor, the same one the
   stage's final picture uses, with its transitions, effects, moving subtitles, annotations, titles and
   recorded clips ([Cinematic Animation](Cinematic-Animation.md)). Its sound is the Audio panel's own mix.
2. **Frames.** Every frame is drawn on a canvas by `frontend/src/lib/export/frame.ts`, which
   follows the stage preview's geometry in percent of the frame: wall and key light, shelving
   and plant, diagram card, presenter, drone, subtitles on their edge (bottom, top, left or
   right), vignette, lockup and badge. Motion
   (drone hover, presenter breathe, float, pulse, fade in, slide in) is a function of time, so
   the same preset and lesson always give the same frames, whatever the device.
3. **Encoding.** The browser's own encoders (WebCodecs, hardware accelerated on a Mac) encode
   the frames. [Mediabunny](https://mediabunny.dev) (MPL-2.0, free for any use, including
   commercial) writes the MP4 or WebM file; [gifenc](https://github.com/mattdesl/gifenc) (MIT)
   writes GIFs. Both are loaded only when an export starts.
4. **Saving.** The file downloads with a name like
   `<preset>_<lesson>[_<part>]_v<version>_<theme>-<presenter>_<export preset>.mp4`. The Mac
   app shows its Save dialog.

### Exporting again

The picture is encoded in parts of two seconds. The studio keeps the parts of the exports made since it
was opened (up to 400 MB, in memory only), and an export of the same lesson encodes only the parts that
look different. The panel says how much of the picture was ready.

- Whether a part looks the same is decided from what is drawn in every one of its frames, the pictures
  used, the size, the frame rate, the bitrate and the theme. Any visible change encodes its part again.
- **Another version of a trained voice keeps the whole picture**, because every version says a line
  in exactly the same time. Only the sound is mixed again. Loudness that only leans the presenter's head
  does not count as a change (it does for speech made before 2026-12-24, whose lips are fitted to the sound when drawn); an effect that reacts to the sound does.
- Measured on 2026-12-24 on a cloud machine without a graphics chip, with a 55-second acted scene at 720p and the presenter's 3D
  Cartoon: 470 s the first time, 7 s after changing the version of the voice. A Mac's first export is faster; it was not measured.
- GIF and PNG are always made in full, and so is the first export after the studio is opened.

## Export presets

| Preset | Format | Size (16:9) | Frame rate | Notes |
| --- | --- | --- | --- | --- |
| MP4 1080p · 30 fps | H.264 + AAC | 1920 x 1080 | 30 | Default; YouTube and most players |
| MP4 720p · 30 fps | H.264 + AAC | 1280 x 720 | 30 | Smaller and faster |
| MP4 1080p · 60 fps | H.264 + AAC | 1920 x 1080 | 60 | Smooth motion |
| MP4 4K · 30 fps | H.264 + AAC | 3840 x 2160 | 30 | Master; slow on older Macs |
| MP4 vertical 9:16 · 30 fps | H.264 + AAC | 1080 x 1920 in every case | 30 | Shorts, Reels and TikTok; the text box moves to the top, the presenter to the middle, and the subtitles above the apps' buttons. The preset does not change |
| WebM 1080p · 30 fps | VP9 + Opus | 1920 x 1080 | 30 | Open format for the web player |
| GIF 480p · 10 fps | GIF | 854 x 480 | 10 | Up to 10 s from the playhead, loops, no sound |
| Thumbnail (PNG) | PNG | 1920 x 1080 | | The frame at the playhead |

**Only a short clip from the playhead** exports 1 to 120 seconds from the playhead (MP4 and WebM),
for a quick check or a short post.

Sizes follow the preset's aspect ratio (9:16 and 1:1 keep the short side) and are rounded up to
even numbers, which encoders need. Bitrates are about 0.1 bit per pixel per frame at "high"
(1080p30 is about 6.2 Mbit/s). If H.264 is missing the export falls back to HEVC, and if AAC is missing to Opus sound; WebM falls back
to VP8 or AV1.

## Story frame

With **Window > Story frame** turned on for the project, every preset renders an upright page
(the short side is the width: 1080 x 1920 for the 1080p presets, 720 x 1280 for 720p, 2160 x 3840
for 4K) with the scene in the frame's window. The scene is not reflowed as for **MP4 vertical**: it
keeps its own shape and is drawn at the window's size. Stills, GIFs, batches and posts from the
**Publish** tab are framed the same way. See [Picture Stories](Picture-Stories.md#a-story-frame).

## Batch export

The panel's **Batch** tab picks several export presets, the treatments (Light or Dark, Primary
or AI avatar) and whether to write one file per scene (timeline) or per concept (script
segments). Jobs run one after another, so only one encoder runs at a time; a failed job is
reported and the batch goes on; **Cancel** stops the running job and skips the rest.

## Governance

The content-source badge is drawn on every frame and comes from the lesson's governance
(`lessonGovernance`), not from the treatment or the preview: a lesson without a reviewer
sign-off, AI pipeline content and the stage sample are always `مولّد بالذكاء الاصطناعي`, and
only a signed-off human-supervised lesson shows `بإشراف مصطفى`. An "AI avatar" treatment of a
signed lesson changes the presenter, not the badge. The badge and lockup cannot be hidden.

## Where it lives

| File | What it holds |
| --- | --- |
| `frontend/src/lib/export/presets.ts` | Export presets, frame sizes, bitrates, file names |
| `frontend/src/lib/export/source.ts` | `ExportSource` from a timeline, script segments or the stage sample; captions and layer clips at a time; trimming |
| `frontend/src/lib/export/frame.ts`, `painters.ts` | `drawStageFrame`; stage geometry, layer motion and the drawing of each layer |
| `frontend/src/lib/export/reflow.ts` | Moves the stage's parts to fit a tall frame |
| `frontend/src/lib/storyFrame/` | The story frame an export is drawn in when the project has one |
| `frontend/src/lib/export/assets.ts` | Loads the presenter and drone images; themes the kit's drone SVG |
| `frontend/src/lib/export/encode.ts` | MP4/WebM (Mediabunny), GIF (gifenc) and PNG rendering, audio mixing |
| `frontend/src/lib/export/reuse.ts` | The parts kept from earlier exports, and what counts as the same picture |
| `frontend/src/lib/export/batch.ts` | Batch planning and the one-at-a-time runner |
| `frontend/src/components/export/VideoExportPanel.tsx` | The **Video export** panel |

Tests: `frontend/src/lib/export/export.test.ts` (sizes, names, sources, the governance badge on
frames, layer clips, motion, batch planning and cancelling), and `reuse.test.ts` (what is used again and what is not).

## Browsers

MP4 and WebM need WebCodecs: Chrome, Edge, Safari 17 or later, and the Mac app. Firefox can
encode in recent versions; where WebCodecs is missing the panel says so, and GIF and PNG still
work. A 54-second lesson at 720p took about 18 s in headless Chromium on a small cloud machine;
a Mac's hardware encoder is faster.

## Not yet

- **Audio-only export.**
- **Tech-term accent** in captions (Latin words in the accent color).
- **Video placed on the stage**, video backgrounds, animated backgrounds, device frames and AI
  background removal.
- **Drone presents:** the box fades in, but the drone does not fly to it, and a drone linked to
  a box (`droneLink`) stays at its anchor.
- A native ffmpeg path in the Mac app (faster, more formats such as ProRes).
