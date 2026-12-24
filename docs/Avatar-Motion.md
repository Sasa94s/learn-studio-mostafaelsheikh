# Avatar Motion

**Status: phase 1 (ready-made libraries) is being built: motion styles, Arabic lip-sync, the
motion planner, the motion preview and the TalkingHead adapter are in the studio. Phase 2 (full
generation) comes after it. Decided by Mostafa on 2026-12-21.**

Mostafa asked for motion rendering: the avatar moves its hands, moves its lips, blinks and
talks, driven by the text it is given or by motion styles that he configures. This page studies
how well-known avatar products and animation tools do this, picks what to take from each, and
proposes how Learn Studio does it **fully offline on the Mac** (see the
[offline plan](AI-Media-Plan.md#offline-plan)).

It builds on the [performance track](Avatar-Persona.md#performance-track): the script, split
into beats with a mood, a gesture, a pointing target and the word that the gesture lands on.

_Last reviewed: 2026-12-21._

## What the tools do

### AI avatar video services (cloud, closed)

| Product | How motion is driven | What the author controls | Take for Learn Studio |
| --- | --- | --- | --- |
| [HeyGen Avatar IV and V](https://help.heygen.com/en/articles/12805098-how-to-fine-tune-avatar-movements-with-motion-prompts) | Default motion made from the audio. Short **motion prompts** in plain words add one gesture or expression, for example "right arm raises in a wave, enthusiastic". Avatar V adds Expression, Gesture and Gaze presets. | Face expression, hand gesture, posture, gaze, "hands still". No per-word timing; custom motion lasts at most 10 seconds and then loops. | Keep default motion for most of the line and add **short gestures on chosen words**. Use presets (mood, gesture, gaze) plus optional free text. We do better on timing, because our beats name the word. |
| [Synthesia Express-2](https://www.synthesia.io/post/express-2-is-synthesias-next-chapter-for-full-body-expressive-ai-avatars) | Separate stages: voice, then gestures made from the audio (Express-Animate), then a scorer that picks the motion candidate that best fits the audio, then a renderer. Motion is kept apart from appearance. | Seed (another take), "temporal diversity" (how much movement), performance intensity, camera framing, voice style. | **Motion apart from appearance:** one performance track drives either avatar. **Takes:** a seed gives another variation of the same line. **Intensity** and **movement amount** become knobs in a motion style. |
| Hedra Character-3 | One model takes an image, the audio and a text prompt together. | The text prompt sets emotion and style. | A short **style prompt** next to the presets. Cloud only, so not used. |
| D-ID, Colossyan, Captions | Talking-photo and presenter video from a script. | Mostly voice and template. | Nothing new beyond the above. |

None of these run offline, and none can point at a stage element they do not know about. We take
their **controls**, not their models.

### Animation tools (desktop, the author drives them)

| Tool | How it works | Take for Learn Studio |
| --- | --- | --- |
| [Adobe Character Animator](https://helpx.adobe.com/adobe-character-animator/using/behavior.html) | Each puppet has a stack of **behaviors** that run together: Auto Blink, Breath, Lip Sync, Eye Gaze, Head Turner, Limb IK, Physics (dangle and sway), a Motion Library of 350+ body motions, and **Triggers** (keys that show a pose or gesture). | The main idea of this design: **a motion style is a stack of behaviors with settings**, always on, and gestures are triggers fired by the performance track instead of keys. |
| [Reallusion Cartoon Animator and iClone (AccuLips)](https://reallusion.com/iclone/lipsync-animation.html) | Text plus audio are aligned into a **viseme track that the author can edit**, with lip strength and smoothing settings, and a library of talking gestures. | An **editable viseme and gesture lane** on the timeline, with lip strength and smoothing knobs. |
| [Duolingo characters in Rive](https://blog.duolingo.com/world-character-visemes) | The speech is aligned to get word and phoneme times. Each phoneme maps to one of 20+ mouth shapes, played by a Rive state machine. Head nods, blinks and eyebrow moves run as idle states. Tools generate, **audit and fix** the timings. | Timing data, not video, drives the character, so it stays small and stops on time. Idle states run under speech. Build the **audit and fix** tool along with the animation. |
| [Live2D Cubism](https://docs.live2d.com/en/cubism-sdk-manual/autoeyeblink) and [VTube Studio](https://github.com/DenchiSoft/VTubeStudio/wiki/VTS-Model-Settings) | A 2D rig with parameters (eye open, mouth open and form, breath, body angle). Automatic blinking at random intervals, breathing, physics on hair and clothes. | **Random blink timing** and **breath** as parameters, and soft physics. A 2D Live2D rig is a possible second Cartoon style later. |
| [Unreal MetaHuman audio-driven animation](https://dev.epicgames.com/documentation/en-us/metahuman/audio-driven-animation) | Face animation from audio, offline or live. Options: head movement on or off, **Generate Blinks**, a **mood override with intensity** (or auto detect), and a mouth-only mask that is layered over other animation. | **Layers**: mouth from speech, face from mood and intensity, blinks and head motion as switches. Unreal on the Mac is far too heavy for the studio, so we copy the design only. |
| [NVIDIA Audio2Face-3D v3.0](https://huggingface.co/nvidia/Audio2Face-3D-v3.0) | Open model (NVIDIA Open Model License) that turns audio plus an emotion label into face motion (skin, jaw, tongue, eyes). | Runs only on NVIDIA GPUs with TensorRT under Linux or Windows, so **not on the Mac**. Kept as an idea: emotion label + audio → face. |

### Research models (open, mostly CUDA)

| Model | What it does | Fit for the Mac |
| --- | --- | --- |
| [SemTalk](https://arxiv.org/html/2412.16563v3), EMAGE, GestureHYDRA | Co-speech body and hand motion from audio and text, with **stronger gestures on the words that matter**. | Research code on NVIDIA GPUs. We take the idea: the script LLM marks the key words (`gestureOnWord`) and a small rule set adds beat gestures on stressed words. |
| [EchoMimicV2](https://github.com/antgroup/echomimic_v2) (Apache-2.0) | Half-body video with hands, from audio and a pose sequence. | Needs CUDA; about 50 seconds per 120 frames on an A100. Not usable on the Mac. |
| [LivePortrait](https://huggingface.co/KwaiVGI/LivePortrait) (MIT) | Moves a face photo from a driving face (expressions, head, blinks). | Possible later for the Real presenter's face and blinks; not needed now, because recorded clips already blink. |
| [MuseTalk 1.5 for MLX](https://huggingface.co/mlx-community/MuseTalk-1.5-q8) (MIT) | Lip re-sync on video, about real time on Apple chips. | Already in the offline plan for the Real presenter. |
| [TalkingHead](https://github.com/met4citizen/TalkingHead) (MIT) | 3D avatar in the browser: moods (`neutral`, `happy`, `angry`, `sad`, `fear`, `disgust`, `love`, `sleep`), gestures (`handup`, `index`, `ok`, `thumbup`, `thumbdown`, `side`, `shrug`), eye contact and head movement while idle and speaking, lip-sync from word timings or Oculus visemes. Lip-sync languages include English, German, French and Finnish, **but not Arabic**. | Already chosen for the Cartoon. We must write an **Arabic lip-sync module** for it. |

## What we take

1. **Layers that always run** (Character Animator, MetaHuman, Duolingo): idle, speech, mood and
   gesture layers are blended, so the avatar is never frozen between gestures.
2. **Motion styles** (Character Animator behaviors, Synthesia knobs): a named set of settings that
   Mostafa configures once and picks per avatar, per lesson or per beat.
3. **Gestures on words** (HeyGen, SemTalk): the performance track names the word, and the gesture
   peaks on that word's time from Whisper.
4. **Pointing at the stage** (ours): the target is a stage layer, so the hand and head aim at the
   real box. No product above does this.
5. **Edit and audit** (AccuLips, Duolingo): a timeline lane shows visemes, blinks and gestures,
   and the author can move or replace them.
6. **Takes** (Synthesia): a seed changes the random parts (blink times, idle sway, beat gestures)
   so the same line can be tried again.

## Proposed design

### The layers

| Layer | What moves | Driven by |
| --- | --- | --- |
| Idle | Breathing, small head and body sway, blinks at random intervals (with an occasional double blink), small eye moves, eye contact with the camera | The motion style |
| Speech | Mouth shapes (visemes), jaw, small head nods and eyebrow lifts on stressed words | Whisper word timings, an Arabic letter-to-viseme table and the audio's loudness |
| Mood | Face expression and its strength, blended over a fraction of a second | The beat's `mood`, scaled by the style's expressiveness |
| Gesture | Hands and arms: point at a target, count on fingers, open hands, thumbs up, shrug, thinking, beat gestures | The beat's `gesture`, timed on `gestureOnWord`; extra beat gestures on stressed words, at the style's gesture frequency |
| Look | Head and eyes toward the camera, the other avatar or a stage element | `pointAt`, and who is speaking in a dialogue |

Blinks are held back while a viseme closes the lips, and a blink is more likely at the start of
a sentence and in pauses, as people do.

### Motion styles

A motion style is part of each avatar's persona (`persona.delivery.motion`), so it is saved
with the avatar, owner-only. Four built-in styles fill the values: **هادي وبيشرح** (calm
teacher, the Real default), **فضولي وحيوي** (lively asker, the Cartoon default), **رسمي**
(formal) and **حماسي** (energetic). Changing any value makes the style **مخصص** (custom), and
it goes back to the preset's name if the values match it again. Fields
(`frontend/src/types/avatarMotion.ts`, `lib/avatars/motionStyles.ts`):

| Field | Meaning | Range |
| --- | --- | --- |
| `preset` | `calm-teacher`, `lively-asker`, `formal`, `energetic` or `custom` | |
| `blinkPerMinute` | Average blinks | 6 to 30 |
| `idleEnergy` | Breathing and sway amount | 0 to 1 |
| `headMotion` | Nods and turns while speaking | 0 to 1 |
| `expressiveness` | How strong moods show on the face | 0 to 1 |
| `gestureFrequency` | Extra beat gestures on stressed words | 0 to 1 |
| `gestureSize` | Small, near the body, to wide | 0 to 1 |
| `dominantHand` | `left` or `right` | |
| `eyeContact` | Share of time looking at the camera | 0 to 1 |
| `lipStrength`, `lipSmoothing` | Mouth opening and smoothing between shapes | 0 to 1 |
| `smileBaseline` | Resting smile | 0 to 1 |
| `prompt` | Optional words for the script LLM, for example "uses the hands a lot when counting" | At most 200 characters |

A beat in the performance track may name another preset for that line only
(`motionPreset`, for example `energetic` on the lesson's key point); the avatar's main hand is
kept. The script prompt lists the presets and passes the movement note on.

### Text in, motion out

1. The script LLM writes the performance track from the personas (already built).
2. The voice runs: VoiceTut, then Applio with the avatar's voice version.
3. Whisper on MLX gives word timings; the Arabic table turns letters into visemes.
4. The **motion planner** (new, plain TypeScript, no model) turns the track, the timings and the
   motion style into keyframes for each layer, using the take's seed.
5. **Cartoon:** TalkingHead plays the keyframes in the studio, live in the preview.
   **Real:** the planner picks recorded gesture clips for each beat, the clips are stitched, and
   MuseTalk re-syncs the lips at export. Blinks and idle motion come from the recorded footage.
6. The timeline shows a **performance lane** where visemes, blinks and gestures can be moved,
   swapped or deleted. An edit is saved with the lesson.

Everything runs on the Mac. The planner and TalkingHead run in the studio itself, and only the
voice, Whisper and MuseTalk need the local media service.

## What is built (phase 1)

Phase 1 uses ready-made libraries and plain code, with no generative model:

- **Arabic lip-sync** (`lib/avatars/arabicVisemes.ts`): letters to the 15 Oculus visemes. `ب`
  and `م` close the lips, `ف` touches them, long vowels open the mouth, written short vowels and
  shadda are used when present, and a short neutral vowel is put between two consonants when
  they are not, so the mouth does not stay shut through undiacritized text. `ج` is read as /g/
  in Egyptian Arabic and /j/ in MSA, and `ث` `ذ` `ظ` as /s/ and /z/ in Egyptian Arabic. English tech terms use simple letter rules, and digits are
  spoken as Egyptian number words. Word shapes share the word's time by TalkingHead's measured
  viseme lengths.
- **Motion planner** (`lib/avatars/motionPlanner.ts`): from the track, word timings and the
  style it makes keyframes for mouth, blinks (random, more at sentence starts, sometimes twice,
  never while the lips close), moods (the beat's mood while speaking, the default mood while
  listening), gestures (the beat's gesture 150 ms before its word, plus beat gestures on
  stressed words and nods by the style), looks (camera, short glances away, the other avatar
  while listening, the target while pointing) and breathing. The same seed gives the same plan;
  **New take** changes the seed. Until the voice and Whisper exist, word times are estimated
  from the text and the persona's pace.
- **Motion preview** in each avatar's persona: type a line, press **Play**, and a flat figure
  shows the mouth, blinks, face, hands, gaze and breathing, with a read-only performance lane
  under it. **Rigged model (.glb)** loads a rigged model from the device (not saved) and plays
  the same plan in **TalkingHead**, which is bundled from npm (`@met4citizen/talkinghead`, MIT).
- **TalkingHead adapter** (`lib/avatars/talkingHead.ts`): the plan's visemes go into
  `speakAudio` ready-made (TalkingHead's own lip-sync modules are not loaded), moods map to
  TalkingHead moods, gestures to its templates (`index` for pointing, `handup`, `side`,
  `thumbup`, `shrug`, a `yes` head move for nods), mirrored for a right-handed style, and
  looks to `lookAt` and `lookAtCamera`. TalkingHead blinks and sways by itself; its eye contact
  and head movement settings follow the style.

A presenter who speaks, blinks, breathes and changes mood live from the voice, with moods as
markers on the timeline, is built: see [Cinematic Animation](Cinematic-Animation.md).

Still to do in phase 1: the editable performance lane on the lesson timeline, the Cartoon
model pointing at the real stage box position, real word timings from Whisper, and the
Real presenter's gesture clips with MuseTalk.

Motion captured from a video of Mostafa is a third driver next to the planner and recorded
clips: see [Motion Capture](Motion-Capture.md).

## Phase 2: full generation

After phase 1, the avatars move by a generative model instead of templates: a model makes the
body, hand and face motion (or the video frames) from the voice and the performance track. It
must run on the Mac. Today's open models for this (EchoMimicV2, the co-speech gesture research
models, Audio2Face) need NVIDIA GPUs, so phase 2 starts with a spike that measures what runs on
the M4 Pro with MLX or PyTorch MPS: ports of those models, LivePortrait for the Real face, and
any newer open model. The performance track and the motion styles stay the same, so the
generated motion still follows the script's moods, gestures and pointing.

### What the spike found (2026-12-22)

Samples were made from the kit pictures, all offline:

- **2D video models** (LivePortrait for the face, a cut-out arm rig, EchoMimicV3): the head can be
  turned and the lips moved from our own numbers, but the face, nose and skin shimmer from frame to
  frame and the light cannot be set. Mostafa rejected this look.
- **3D from one picture** (Hunyuan3D-2mini on CPU in the cloud, about 30 minutes per mesh): the
  Cartoon model keeps the likeness well. The Real model gets the body, pose and clothes right, but
  the face is generic, not Mostafa.
- On the Mac mini (M4 Pro, 24 GB), the Hunyuan3D-2.1 Mac port makes the shape in about 6 minutes
  and the full texture in about 9, with about 30 GB of disk. MetaHuman does not run on a Mac.

**Decision:** Cartoon avatars become lit 3D models, rigged automatically (UniRig) with face shapes
added; Real avatars keep using Mostafa's recorded videos with lip re-sync. Every 3D model is lit by
the avatar's [lighting settings](Motion-Capture.md#lighting).

## Build steps

| Step | Work | Size |
| --- | --- | --- |
| 1. Motion styles | Schema, presets, editor in the avatar library, validation in the frontend, backend and Firestore rules | 2 days |
| 2. Arabic lip-sync | Letter-to-viseme module for TalkingHead (Oculus visemes), with tests on Egyptian words and English tech terms | 2 to 3 days |
| 3. Motion planner | Idle, speech, mood, gesture and look layers from the track and timings, seeded takes | 3 to 4 days |
| 4. Cartoon playback | TalkingHead bundled in the app, a rigged cartoon model, pointing with the arm and head at the stage box | 3 to 5 days, plus the rigged model |
| 5. Performance lane | Timeline lane to see and edit visemes, blinks and gestures | 2 to 3 days |
| 6. Real presenter | Gesture-clip library, clip picking per beat, stitching, MuseTalk re-sync at export | 5 to 7 days, plus recording the clips |

Steps 1 to 3 are built, with a flat preview and the TalkingHead adapter for step 4. They use
word timings estimated from the text until the voice and Whisper are ready.

## What Mostafa needs to give

- **Short studio clips** of the Real presenter: idle, point left, right and up, count on fingers,
  open hands, thumbs up, shrug.
- Changes to the four built-in motion styles, or more styles.
