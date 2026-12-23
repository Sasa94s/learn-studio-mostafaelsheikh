# Cinematic Animation

Subtitles that move with the voice, a presenter who speaks and reacts, cinematic effects and
transitions, all on the lesson's [Timeline](Timeline.md). What plays on the stage and what the
export writes are drawn by the same code from the same data. Everything runs on the device,
offline.

_Last reviewed: 2026-12-23._

## In the studio

Open **Window > Cinema**. While the panel is in front, or a scene with cinematic parts plays, the
stage shows the **Final picture**: the export's own drawing, over the parts you edit. **Auto**,
**Always** and **Off** set when.

| Part | What it does |
| --- | --- |
| **Effects** | Adds an effect at the playhead. It becomes a clip on an effects track: move it, trim it, delete it. Its settings open in the panel. |
| **Presenter** | **Speak, blink, breathe and look around with the voice** makes the presenter act for the whole scene. Lips follow the words, or the loudness when there are no word times. **Acting style** is how the character moves while it speaks: one of 14 [presets](#acting-styles), also on the presenter's right-click menu. Pick a mood from the playhead on, or **Take the moods from the script**. Frame the presenter in a circle or a rounded box, and add a shadow behind. |
| **Subtitles** | A style for a caption track: **Studio** (the preset's own), **Clean lower third**, **Karaoke**, **Pop and bounce**, **Typewriter**, **Highlight box**. Size, weight, font, colors, outline, shadow, background, and the curve and length of the move can be changed. One caption can have its own place. |
| **Scene change** | How this scene comes in: fade, slide, wipe, zoom, whip pan or glitch, and its length. |
| **Video or picture at the playhead** | A round or rounded frame, a shadow, and removing a green screen, for a recorded or imported clip. |

Effects by group:

| Group | Effects |
| --- | --- |
| Camera | Slow move (Ken Burns), Punch-in, Handheld |
| Picture look | Color grade (brightness, contrast, saturation, warmth and a `.cube` look), Vignette, Film grain, Glow, Background blur |
| Teaching graphics | Lower third, Step progress, Spotlight, Callout (box or arrow), Code or formula card |
| Particles | Confetti, Dust in the light, Sparkles |

Most effects can **move with the sound**: loudness, low sounds, the voice range or high sounds.

The timeline gained **Slip** (`Y`: drag inside a clip to show another part of its file),
**Duplicate** (`⌘D`), a **Grid** to snap to, dragging a clip to another track of its kind, and
waveforms on audio clips. Playback follows the sound's own clock, so picture and voice stay
together. A key in the **Motion** panel can have a **Custom curve** or a **Spring**.

[Video Export](Video-Export.md) gained **MP4 vertical 9:16**, and **Only a short clip from the
playhead**.

## Rules

- **One stored source.** `lesson.video` is the only thing saved, with the lesson, as before
  (undo, autosave and review included). The project manifest is compiled from it and never stored
  beside it.
- **The picture is a function of the project and the time.** No clock, no `Math.random()`, nothing
  kept from the frame before. Anything that looks random takes its numbers from a seed made from
  the clip's id. Seeking 0, 5000, 1200, 5000 gives the same bytes for 5000 both times.
- **Media is never changed.** Edits change times, offsets and settings only.
- **The badge and the lockup are drawn last.** No effect covers, moves or recolors them, and
  neither they nor the subtitles zoom with the camera.
- **Colors are brand tokens**, so no effect brings blue or purple neon into the Studio theme.
- **A real person's face is never changed.** Only the kit's Cartoon pictures and avatars with a 3D
  model move their lips. A real presenter's picture sways and breathes as a whole.

## How it fits together

```text
lesson.video ── compileManifest ──► ProjectManifest ── evaluateProjectAtTime(manifest, ms) ──► RenderGraph
                                                                                                   │
                                          stage (Final picture) ◄── drawCinemaFrame ──► video export
```

| File in `frontend/src/` | What it holds |
| --- | --- |
| `types/cinema.ts` | The manifest, its tracks and clips, and the render graph. |
| `lib/cinema/manifest.ts` | Checks every value of a manifest, says where a wrong one is, and brings older versions up to date. |
| `lib/cinema/compile.ts` | Turns the timeline into a manifest in lesson time. |
| `lib/cinema/evaluate.ts`, `interpolate.ts`, `random.ts` | `evaluateProjectAtTime`, keyframes between points, seeded numbers and noise. |
| `lib/motion/spring.ts`, `easing.ts` | A damped spring solved directly at any time, and CSS cubic curves. |
| `lib/cinema/subtitles.ts` | Word times, styles, lines, safe places, word lists from transcribers. |
| `lib/cinema/talkStyles.ts` | The acting styles: their presets, when to pose, the gestures, the snap, brows and lids, the mouth shapes. |
| `lib/cinema/avatar.ts`, `audioAnalysis.ts` | Mouth shapes, blinks, breathing, gaze, moods; loudness and bands of a sound file. |
| `lib/cinema/effects.ts`, `particles.ts`, `lut.ts` | The effects and their ranges, particles with no memory, `.cube` looks. |
| `lib/cinema/timeline.ts` | The clip kinds `vfx` and `acting`, the `mood` marker, `captionLook` on caption tracks, and their edits. |
| `lib/cinema/compositor.ts`, `draw*.ts` | The one drawing for stage and export (Canvas 2D). |
| `lib/cinema/prepare.ts`, `audio.ts` | Opens the timeline's files, and mixes the sound of an export with the Audio panel's mixer. |
| `components/cinema/` | The panel and the final picture. |

The app's own parts were kept: the existing timeline, history and saving; WebCodecs with
Mediabunny for files; the avatars' rigs and picture faces for the presenter. No library was added.
Validation is written by hand, as in the rest of the studio.

### Subtitles

- Word times come from the voice engine or Whisper when the caption says the same words. Otherwise
  the caption's time is shared out by the letters of each word (Arabic short vowels do not count),
  with a pause after punctuation.
- Two lines at most, about 42 letters each; 30 on a square stage and 22 on a tall one. A longer
  caption turns pages with the voice.
- They stay 8% inside the frame, and move up or down to the nearest place clear of the presenter's
  face and a lower third.
- When captions overlap, the earlier one is cut. Two that start together follow each other.
- The Captions panel imports SRT, VTT and word-level JSON (Whisper's, or a list of words with
  times). Another transcriber plugs in as a `TranscriptProvider`. SRT and VTT export is unchanged.

### Presenter

- Mouth shapes come from the words and turn into each other over 40 to 80 ms.
- Blinks come every 2.5 to 5.5 s and last 120 ms. Breathing, small head moves on loud syllables
  and eye moves are seeded. A 3D model stands with its arms by its body, and a hand rises a little
  while the voice is strong.
- Moods ease in and out: calm, happy, focused, surprised, emphatic. They are markers on the timeline.
- A Performance clip ([Motion Capture](Motion-Capture.md)) wins over live acting while it plays.

#### Acting styles

An acting style is how a character moves while it speaks. It is a different thing from the voice's
way of speaking in the Audio panel, and from an avatar's [motion style](Avatar-Motion.md#motion-styles),
which shapes generated animation scripts. Pick one in **Window > Cinema**, or right-click the
presenter and open **Acting style**: the pick turns the acting on and shows the final picture.
**Use in every scene** gives it to the whole lesson. It is kept on the scene, so a lesson can change style.

| Group | Style | What it looks like |
| --- | --- | --- |
| People | **Natural** | Small, smooth moves |
| | **Enthusiastic** | Fists, pointing and strong nods |
| | **Emotional** | Hand on the heart, a tilted head, a face that shows it all |
| | **Talks with the hands** | Both hands draw every phrase |
| | **Storyteller** | Slow, flowing hands and a gentle sway |
| | **News presenter** | Hands together, small firm gestures |
| | **Explainer** | One hand held out for the whole sentence while the head beats out the words |
| | **Warm and chatty** | A big smile, one busy hand near the chest, a body that never stops |
| | **Shy and curious** | Hands close to the face and chest, a tilted head, wide eyes |
| | **Heavy-hearted** | Head down, heavy eyes, slow hands that give up |
| | **Deadpan** | Almost still, half-shut eyes, one small move at a time |
| Cartoons | **Cartoon** (new scenes) | A snappy pose for each phrase |
| | **Cartoon, big / calm / fast** | The same, larger, quieter or quicker |
| | **Wacky TV cartoon** | Jumps from pose to pose in a blink, a finger up, a huge grin |
| | **Slow burn** | Holds it in with tight hands, bursts wide open, then gathers itself again |
| | **Feature film** | The head leads, the hands follow, each move flows into the next |
| | **Cut-out cartoon** | Still body, tilting head, wide eyes, a mouth that jumps from one drawing to the next |
| For fun | **Retro cartoon** | Rocks to a beat all the time, with a big smile |
| | **Puppet** | Only the jaw flaps, the head hops, and it moves in steps |
| | **Robot** | Straight, exact moves with dead stops |

**How much it moves** scales any of them. A new style is one more line in `TALK_PRESETS`: which
gestures, how long a pose is held, how fast and springy the move is, and the size of arms, head,
brows and mouth.

#### Where the cartoon timing comes from

Mostafa asked for characters that talk like the Egyptian 3D cartoon *المفتش كرومبو*. Two of its
episodes were watched frame by frame (25 frames a second). Only the manner of moving is followed:
no character, picture, voice or gesture was copied into the studio.

| Seen in the cartoon | In the studio |
| --- | --- |
| A new body pose for each phrase, about every 1 to 1.8 s | A pose on the first word after 1 s, or after 0.6 s when the speaker breathes |
| The arm crosses to the new pose in about 4 frames (0.16 s); the whole move lasts about 0.35 s | A 0.36 s move that goes back a touch, snaps over in 0.16 s, goes a touch too far and settles |
| The pose is then held, but never frozen | A slow drift of head, hands and body |
| The head leads, tilts and turns; the feet stay | Head and brows start 40 ms before the arms, the body 50 ms after |
| Open palms, a pointing finger, hands by the head, the other hand on the belly | Seven gestures that take turns, on either side, never the same twice in a row |
| The mouth flaps: open, round or shut, with the upper teeth showing | Bigger open and round shapes; most consonants nearly shut the mouth |
| Heavy eyelids, strong brows, one brow up for doubt, a slow blink as the head turns | The same, with a 0.28 s blink on about half of the poses |
| A listener hardly moves | Hands come down after 0.65 s without a word |

The **Cut-out cartoon** follows *حموكشة*, a flat 2D cartoon, from two episodes watched the same way:
the body and arms hardly move, the head tilts to one side in about 0.4 s and stays there, the eyes
are wide and shut at once in a blink, and a few drawn mouths replace each other every 2 frames or
more with nothing in between.

Six more titles gave the eight newest styles. Short scenes were watched the same way, in Egyptian
Arabic except for Recess, whose first episode in English was used for the motion:

| Title | Seen | Style |
| --- | --- | --- |
| Timmy Turner | The pose changes within 1 or 2 frames after a small dip, then holds; a wide grin between words; big head tilts; one finger up | **Wacky TV cartoon** |
| Hercules (Hades) | Hands drawn in and almost still for 0.7 s, arms thrown wide in 0.15 to 0.3 s, held for about 1 s, gathered back over 0.8 s | **Slow burn** |
| Aladdin (the Genie) | A new pose about every 0.6 to 1 s, and the move takes most of that; the head arrives before the hands. In the sad scene the head hangs and the eyes shut | **Feature film**, **Heavy-hearted** |
| Tarzan (Tarzan and Jane) | Hands by the chin and chest, tilted heads, wide eyes, long looks before a word | **Shy and curious** |
| Monsters, Inc. | The Yeti never stops: one hand by the chest, a smile, a swaying body. Mike stands still with a half-shut eye and moves one hand a little | **Warm and chatty**, **Deadpan** |
| Recess | One open palm held for over 2 s while the head bobs with the words; the change takes about 0.25 s | **Explainer** |

With no word times a pose starts about every 1.4 s, and only
while the voice is heard. It needs an avatar with a 3D model; a kit Cartoon picture gets the mouth,
lids and head. Any other picture, such as a real person's, keeps the natural moves whatever is picked.
Scenes saved without the choice stay natural.

## Limits

- Playback draws a smaller picture when a scene is too heavy for the machine, and the full one when
  paused. Speed on the Mac mini has not been measured yet.
- A transition of "only the text box" is close to, not exactly, a carry-over of layers.
- PNG sequences go in as image clips, not as one clip.
- Not in the final picture yet: device frames, AI background removal, animated backgrounds, video
  backgrounds and video placed on the stage.
- Safari has no canvas filters, so blur is approximated there and some looks are missing. Chrome, Edge and
  the Mac app draw all of them.
- Where the browser cannot write AAC, an MP4 gets Opus sound, which some players do not play.

## Checking by hand

1. Open a lesson, wait for its voice, open **Window > Cinema** and pick **Karaoke**. Press Play: the
   lit word follows the voice.
2. Put a Cartoon avatar on stage and turn on **Speak, blink, breathe…**. The lips follow the words.
   Pick **Surprised** at a word and play over it. Right-click the presenter, pick another **Acting style** and compare.
3. Add **Punch-in**, **Lower third** and **Confetti**. Drag their clips. `⌘Z` takes each back.
4. Move the playhead back and forth over one moment. It looks the same each time.
5. Export **MP4 vertical 9:16**, **Only a short clip from the playhead**, 5 s. Compare it with the stage.

Tests: `lib/cinema/*.test.ts`, `lib/timeline/timeline.test.ts`, `lib/audio/playbackGate.test.ts`, and
the real app in [Cinematic animation, end to end](Testing.md#cinematic-animation-end-to-end).
