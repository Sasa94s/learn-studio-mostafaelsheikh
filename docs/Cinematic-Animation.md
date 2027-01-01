# Cinematic Animation

Subtitles that move with the voice, a presenter who speaks and reacts, cinematic effects and
transitions, all on the lesson's [Timeline](Timeline.md). What plays on the stage and what the
export writes are drawn by the same code from the same data. Everything runs on the device,
offline.

_Last reviewed: 2027-01-01._

## In the studio

Open **Window > Cinema**. While the panel is in front, or a scene with cinematic parts plays, the
stage shows the **Final picture**: the export's own drawing, over the parts you edit. **Auto**,
**Always** and **Off** set when.

| Part | What it does |
| --- | --- |
| **Effects** | Adds an effect at the playhead. It becomes a clip on an effects track: move it, trim it, delete it. Its settings open in the panel. |
| **Presenter** | **Speak, blink, breathe and look around with the voice** makes the presenter act for the whole scene. It is on in every scene a lesson opens with from its script; a saved video keeps its own choice. Lips follow the words, or the loudness when there are no word times. **Acting style** is how the character moves while it speaks: one of 23 [presets](#acting-styles), also on the presenter's right-click menu. **Movement comes from** picks what moves the head, torso, brows and eyes: our [motion model](Motion-Model.md#in-the-studio), which listens to the voice, or the simple movement. Pick a mood from the playhead on, or **Take the moods from the script**. Frame the presenter in a circle or a rounded box, and add a shadow behind. |
| **Subtitles** | A style for a caption track: **Studio** (the preset's own), **Clean lower third**, **Karaoke**, **Pop and bounce**, **Typewriter**, **Highlight box**. Size, weight, font, colors, outline, shadow, background, and the curve and length of the move can be changed. One caption can have its own place. |
| **Key phrases** | A few words of the sentence, shown in the picture when the voice says them, in one of six looks: **Stamp**, **Ribbon**, **Tag with an arrow**, **Number with its unit**, **Handwritten note**, **Two colours**. See [Key phrases](#key-phrases). |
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

A scene can also be [acted by several people](Acted-Scenes.md), each with a voice of their own.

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
| `lib/cinema/labels/` | [Key phrases](#key-phrases): the six looks, the word that brings a phrase in, and its drawing. |
| `lib/cinema/talkPresets.ts` | The acting styles themselves: each one's own resting hands, gestures, face, blinks, look, mouth and timing. |
| `lib/cinema/talkStyles.ts` | Plays them: when to pose, the snap, the blinks, the mouth shapes. |
| `lib/cinema/talkShared.ts`, `talkTiming.ts` | The version before, where the styles share their gestures; and when to pose, for both. |
| `lib/cinema/arms.ts` | Where a hand is, where the palm faces and its finger shape, turned into arm and hand turns. |
| `lib/cinema/clearance.ts` | Keeps the hands out of the head, the body and each other. |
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

### Key phrases

A key phrase is a few words of the sentence, shown large in the picture at the moment the voice
says them. It is not a subtitle: there is at most a phrase or two a sentence, and each one has a
look that says what kind of words they are. The looks come from the reel studied for
[Picture Stories](Picture-Stories.md), and work in every scene of the studio.

In **Window > Cinema > Key phrases**, pick a look. The phrase is added at the playhead as a clip
on a **Key phrases** track, with sample words to change. Move, trim and delete the clip on the
timeline like any other; its length is how long the phrase stays.

| Look | What it looks like | How it comes in |
| --- | --- | --- |
| **Stamp** | Heavy letters on a tilted red box with an uneven edge and an inner line | Falls on the page and lands with a small shake |
| **Ribbon** | Letters on a tilted red ribbon with cut ends | Unrolls from the side the reading starts on, then the letters appear |
| **Tag with an arrow** | A small label in the ink's colour, and a curved arrow toward what it names | Slides in, then the arrow draws itself |
| **Number with its unit** | The number large and what it counts beside it, in one colour: `15 دقيقة فقط`, `60%` | Pops |
| **Handwritten note** | Green handwriting with a hand-drawn line under it | Written word by word, then the line is drawn |
| **Two colours** | Plain heavy words, one of them in a second colour | The words rise one by one; the coloured one pops |

Settings of one phrase:

| Setting | What it does |
| --- | --- |
| **Words** | Up to 80 letters. Three to five words read best. |
| **Look** | One of the six. The other settings stay. |
| **Comes in with the word** | The spoken word that brings the phrase in, out of the words said while its clip is on. A new phrase takes the word said at the playhead. **The start of its clip** makes it come in with the clip. |
| **Ahead of the word** | Starts it this many ms before the word (after it, with a minus), so a stamp can land exactly on the word. |
| | A new stamp starts 250 ms ahead of its word by default, because its slam takes about that long to land. Changing the setting changes only that phrase. |
| **Its words come one by one** | For a note and two colours: when the voice says the phrase's own words, each word comes as it is said; otherwise at the look's own pace. Off brings them together. |
| **Size**, **Tilt** | Against the look's own. |
| **Choose its place** | The middle of the phrase, across and down the picture. Each look has a place of its own until one is chosen. |
| **Colour**, **Letters**, **Word in the second colour** | Brand colours only. |
| **Arrow** | Where the arrow of a tag points, or no arrow. |

How it works:

- **The word comes from the voice's own word times.** The phrase keeps the place of its word among
  the words said in the scene, and the word itself. When the voice is made again with a word more
  or less, the phrase finds the nearest place that says the same word. It uses the same fitted
  times as [the lips](#the-lips), so it lands where the mouth does.
- **The clip is the window, the word is the moment.** The phrase is hidden from the start of its
  clip until its word, and fades out over the clip's last 200 ms. If its word is not said while the
  clip is on, it comes in when the clip starts, and the panel says so.
- **One drawing.** `drawPhrase(ctx, t, params, box)` in `lib/cinema/labels/draw.ts` is a pure
  function of the time since the phrase came in. The compositor calls it for the stage and for the
  export, and a picture story calls the same function for its own picture window through
  `STORY_PHRASES` (`lib/cinema/labels/story.ts`), which also lists the look ids a shot may name and
  the words of a sentence that suggest each look.
- **Never cut.** Wherever its middle is put, the phrase is moved so that all of it, tilt, ribbon
  ends and arrow included, is inside the picture, and made smaller if it still does not fit.
  A tall frame gets larger letters.
- **Readable on any picture.** Words without a box have a soft edge in the surface colour. On a box,
  white letters turn black when the box is a light colour, as the red of the dark theme is.
- Phrases belong to the frame: they do not zoom with the camera. Moving subtitles keep clear of a
  phrase as they do of a lower third.
- The handwriting is Playpen Sans Arabic (SIL Open Font License), shipped in the app like the other
  fonts and loaded the first time a lesson has a phrase. Every weight a phrase uses is loaded before
  the first drawing, on the stage and in the export.

`labels.test.ts` checks the cue (the word's time, a remade voice, a word outside the clip), that no
look jumps between two frames, that a moment draws the same however the playhead got there, that no
look at any place leaves a wide, a tall or a small frame, and the manifest. The
[end-to-end test](Testing.md#cinematic-animation-end-to-end) adds a stamp in the real app.

### The lips

`lib/cinema/lips.ts` is the one list of what each letter looks like, for the 3D model, the pictures and
the drawn people of an acted scene:

| Letters | What is seen |
| --- | --- |
| ب م پ | Lips pressed together, thinner than at rest |
| ف ڤ | The upper teeth on the lower lip |
| و | Small round lips, pushed forward, no teeth |
| س ص ز, and ث ذ ظ the Egyptian way | Teeth together, lips apart and wide |
| ش | Teeth together, lips pushed forward |
| ه ح ع ء | An open, relaxed mouth: only breath comes out |
| خ غ ك ق ج | Half open |
| ل ن ت د ط ض ر | The tongue's tip up behind the upper teeth |
| ا, ي | Wide open; narrow and spread |

- **The sound has the last word on when the mouth moves** (`lib/cinema/inStep.ts`). The aligner says which word
  comes where, but it lets a word run on into the silence after it. So each word is fitted to the loudness of the
  finished speech: cut where the voice stops, started where it starts, and split when there is a silence of
  100 ms or more inside it. The mouth is shut in every such silence. This is done when the speech is made, and
  for older speech when it is drawn. The words lit in new captions use the same times.
- **A sound after the sentence says no word.** If the last word was timed on a quieter sound on its own after the
  speech (a gasp, a breath), it goes back into the speech, and the word before it is no longer drawn out.
- A gesture is held 450 ms after its last word, so the hands do not start a move that the next cut breaks off.
- The lips are 40 ms ahead of the voice, as in the cartoons studied and in life.
- ب, م and ف last at least 100 ms: they take what they miss from the shapes beside them, so they are fully
  formed for a frame or more at 25 and 30 pictures a second.
- A style that swaps drawings (`mouthStepMs`, `stepMs`) draws every ب, م and ف: the one whose middle falls
  in the step wins, otherwise the shape that fills most of it. Puppets and robots keep these letters too.
- No smile, bared teeth or mood opens a contact, and round letters stay round in a smile (`keepLetters`).
- A ب, ت or ك before a pause lets go with a small breath.
- Without word times there are no letters: the jaw follows the loudness. Speech made in the studio always has them.

`mouthModel.test.ts` measures 13 letters on the real character in all 23 styles, in a happy mood, at 30
pictures a second from three starting moments. `skits.test.ts` does the same for the drawn people.
`inStep.test.ts` takes three real lines with pauses (their loudness and word times, no sound) and checks every
style: no letter in silence, and the mouth within 70 ms of the sound (a style drawn in steps gets half a step more).
It also checks a line word by word: each word is said within 100 ms of when it is heard.

### Presenter

- Mouth shapes come from the words and turn into each other over 40 to 80 ms. [The lips](#the-lips) has the rules.
- Blinks come every 2.5 to 5.5 s and last 120 ms. Breathing, small head moves on loud syllables
  and eye moves are seeded. A 3D model stands with its arms by its body, and a hand rises a little
  while the voice is strong. It listens over 3 seconds that fade in and out, and the
  forearm comes a moment after the upper arm, so a hand is seen travelling, gathers speed and slows
  down softly, and never jumps between two frames (tested in `avatar.test.ts`).
- Moods ease in and out: calm, happy, focused, surprised, emphatic. They are markers on the timeline.
- A Performance clip ([Motion Capture](Motion-Capture.md)) wins over live acting while it plays.

#### Acting styles

An acting style is how a character moves while it speaks. It is a different thing from the voice's
way of speaking in the Audio panel, and from an avatar's [motion style](Avatar-Motion.md#motion-styles),
which shapes generated animation scripts. Pick one in **Window > Cinema**, or right-click the
presenter and open **Acting style**: the pick turns the acting on and shows the final picture.
**Use in every scene** gives it to the whole lesson. It is kept on the scene, so a lesson can change style.
The styles play on a 3D model and on every kit picture with a speaking face, Real and Cartoon
([The kit pictures](Motion-Capture.md#the-kit-pictures)). A picture without one, such as an uploaded
portrait, only moves naturally, and the menu says so.

| Group | Style | What it looks like |
| --- | --- | --- |
| People | **Natural** | Small, smooth moves |
| | **News presenter** (new scenes) | Hands together, eyes on the viewer, small firm gestures |
| | **At the slides** | Calm head, turns to the slide for a new point, back to the viewer to close it, hands down in a pause. Measured on [Mostafa's own session](Recording-Studies.md#manners-to-build) |
| | **Enthusiastic** | Fists up high, thumbs up, beaming face |
| | **Emotional** | Hands on the heart, reaching out, brows that plead |
| | **Talks with the hands** | Both hands roll, weigh, stack and measure every idea |
| | **Storyteller** | Paints the scene in the air, whispers secrets, sways |
| | **Explainer** | Raised finger, points on the other palm, one brow up, head beats out the words |
| | **Warm and chatty** | A wide toothy smile, loose wrists, a hand on the belly, never still |
| | **Shy and curious** | Fiddling fingers, a hand at the mouth, looks away and back |
| | **Heavy-hearted** | Eyes shut on long words, brows that peak, hands that give up |
| | **Deadpan** | Folded arms, half-shut eyes, a long blink before every line |
| Cartoons | **Cartoon** | A snappy pose for each phrase, heavy eyelids, thick brows |
| | **Cartoon, big** | Arms thrown wide and high, hands on the hips, a huge mouth |
| | **Cartoon, calm** | One arm loose by the side, low pats and slow shrugs, sleepy eyes |
| | **Cartoon, fast** | Chops, finger counts and wagging fingers, a tight busy face |
| | **Wacky TV cartoon** | Eyes shut, a jump to a new extreme, then a hold: clenched grins, a smug half-shut look, a plea with open palms |
| | **Slow burn** | Tight claws and narrow eyes, then a burst with a glare, then a forced smile |
| | **Feature film** | The head leads, hands follow in wide curves, a lopsided mouth, eyes that shut on a hard word |
| | **Cut-out cartoon** | Flat arms that swing like paper, tilting head, wide eyes, a mouth that swaps drawings |
| For fun | **Retro cartoon** | Rubber arms that conduct the beat, thumbs in the braces, a big round smile |
| | **Puppet** | Mitten hands on sticks, a face that never changes, only the jaw flaps, in steps |
| | **Robot** | Right angles, one joint after the other, a blank face that clicks |

**Each style has its own hands and face** is one switch for the whole lesson, in the panel and at the
top of the **Acting style** menu. On, which is how a lesson starts, is the current version. Off plays
the version before it, where the styles shared one set of gestures, so the two can be compared. The
picked styles stay as they are, and the video export follows the switch.

**How much it moves** scales any of them. **News presenter** is the general one, and what a scene
starts with when the acting is turned on.

No two styles share a gesture or a face. Each one in `TALK_PRESETS` has its own:

- **Hands:** where they rest, and 4 to 6 gestures. A gesture says where each hand is (out, up and in
  front of the shoulder), where the palm faces, the finger shape, where the elbow points, and a small
  move while it is held, such as a chop, a shake or a circle.
- **Face:** the face it always wears, and what each gesture adds: brows, lids, eyes, smile, teeth.
- **Eyes:** how often and how long it blinks, whether it shuts its eyes on a new pose, and how much it looks away.
- **Mouth:** how far the jaw opens, how wide and round the lips go, how much the teeth show, and how crooked it is.
- **Timing:** how long a pose is held, how fast and springy the move is, and the path of the hand.

**Hands keep a gap.** While a character talks, its hands stay about 3 cm clear of the head, the body
and each other, also on the way from one pose to the next. `clearHands` treats the head, the chest
and belly, the hands and the forearms as a few round shapes and moves a hand that comes too close
out, smoothly. A gesture that means to touch (hand on the heart, fists on the hips, folded arms)
is written with `on(...)` instead of `h(...)`: it has no gap and stops at the skin. A test measures
every style on the skin of the studio's own character. A model with a much bigger head or belly can
still touch, because the shapes are those of the studio's character. The version before the switch is left as it was.

**Hands never jump.** One hand passes in front of the other, and which one it is changes during the
move to a new pose, not at its start; a resting pose keeps the hand that led before it, so folded
hands do not trade places. The way a hand takes to stay clear is shared with the moments 40 ms before
and after. A test looks for a wrist that is somewhere else at once in every style but the puppet,
which moves in steps on purpose.

A new style is one more entry there. A test measures the distance between all styles and fails
when two of them come too close, in the hands or in the face.

#### Sample videos

The samples Mostafa was shown are in the Claude project's files, in `learn-studio/cinematic/`. They are not
part of the app or this repository. All of them are made with the studio's own export.

| File | What it shows | State |
| --- | --- | --- |
| `mouth-before-after.mp4` | The same style, close up: the old mouth of the 3D model and the repaired one | **Newest** |
| `wacky-tv-cartoon-3.mp4` | Wacky TV cartoon with the repaired mouth | **Newest** |
| `wacky-tv-cartoon-2.mp4` | Wacky TV cartoon after the second look at Timmy Turner, before the mouth was repaired | Older |
| `acting-styles-22-gap.mp4` | All 22 styles saying the same line, hands with a gap. Wacky TV cartoon is the older one | Newest of all 22 |
| `acting-styles-22.mp4` | The same 22, before the gap | Older |
| `acting-styles-compare.mp4`, `acting-styles-compare-2.mp4` | The styles when they shared their gestures: what the switch turned off plays | Older |
| `cartoon-talking.mp4`, `cartoon-talking-compare.mp4` | The first cartoon style, alone and beside the natural one | Older |
| `cinematic-sample.mp4`, `cinematic-sample-vertical.mp4` | Subtitles, effects and scene changes, wide and tall | Current |
| `acting-style-menu.png` | The right-click menu | Older, before the switch |

#### Where the cartoon timing comes from

The full record of each title, with links and what is still missing, is in [Cartoon Studies](Cartoon-Studies.md).

Mostafa asked for characters that talk like the Egyptian 3D cartoon *المفتش كرومبو*. Two of its
episodes were watched frame by frame (25 frames a second). Only the manner of moving is followed:
no character, picture, voice or gesture was copied into the studio.

| Seen in the cartoon | In the studio |
| --- | --- |
| A new body pose for each phrase, about every 1 to 1.8 s | A pose on the first word after 1 s, or after 0.6 s when the speaker breathes |
| The arm crosses to the new pose in about 4 frames (0.16 s); the whole move lasts about 0.35 s | A 0.36 s move that goes back a touch, snaps over in 0.16 s, goes a touch too far and settles |
| The pose is then held, but never frozen | A slow drift of head, hands and body |
| The head leads, tilts and turns; the feet stay | Head and brows start 40 ms before the arms, the body 50 ms after |
| Open palms, a pointing finger, hands by the head, the other hand on the belly | Six gestures of its own that take turns, on either side, never the same twice in a row |
| The mouth flaps: open, round or shut, with the upper teeth showing | Bigger open and round shapes; most consonants nearly shut the mouth |
| Heavy eyelids, strong brows, one brow up for doubt, a slow blink as the head turns | The same, with a 0.28 s blink on about half of the poses |
| A listener hardly moves | Hands come down after 0.65 s without a word |

The **Cut-out cartoon** follows *حموكشة*, a flat 2D cartoon, from two episodes watched the same way:
the body and arms hardly move, the head tilts to one side in about 0.4 s and stays there, the eyes
are wide and shut at once in a blink, and a few drawn mouths replace each other every 2 frames or
more with nothing in between.

Six more titles gave the eight newest styles. Short scenes were watched the same way, in Egyptian
Arabic except for Recess, whose first episode in English was used for the motion:

| Title | How it moves | The face | Style |
| --- | --- | --- | --- |
| Timmy Turner | Eyes shut and hands drawn in for 2 to 4 frames, a new pose in 2 to 4 more, then a hold of 1.2 to 1.4 s; open palms, hands on the cheeks, a long pointed finger | Smug with half-shut lids, alarmed with round eyes, or delighted with eyes squeezed shut; a new mouth about every 2 frames | **Wacky TV cartoon** |
| Hercules (Hades) | Hands drawn in and almost still for 0.7 s, arms thrown wide in 0.15 to 0.3 s, held for about 1 s, gathered back over 0.8 s | Narrow eyes under flat brows, then round eyes, brows in a V and bare teeth | **Slow burn** |
| Aladdin (Aladdin, the Genie) | A new pose about every 0.6 to 1 s, and the move takes most of that; the head arrives before the hands. In the sad scene the head hangs | Eyes shut for about 0.35 s on a hard word, then one brow up; a lopsided mouth. Sad: eyes shut for over 1 s, brows that peak, the mouth turned down | **Feature film**, **Heavy-hearted** |
| Tarzan (Tarzan and Jane) | Hands by the chin and chest, tilted heads, long looks before a word | The face changes every 0.2 to 0.4 s, uneven brows, a small round mouth | **Shy and curious** |
| Monsters, Inc. | The Yeti never stops: one hand by the chest, a swaying body. Mike stands still and moves one hand a little | The Yeti smiles with the upper teeth all the time. Mike shuts the eye at each new phrase, opens it wide, then lets the lid drop | **Warm and chatty**, **Deadpan** |
| Recess | One open palm held for over 2 s while the head bobs with the words; the change takes about 0.25 s | Not studied up close | **Explainer** |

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
