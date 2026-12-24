# Motion Model

**Our own network that moves an avatar from its voice**: head, torso, brows, eyelids, gaze and
cheeks. Mostafa asked for it on 2026-12-24: good movement must come by itself, recording your own
face is the last thing anyone should need, and the studio builds the model from scratch and lets it
learn from the recordings made in it.

It is trained in `ml/motion-model/` and runs in the app, on the device, offline: see
[In the studio](#in-the-studio).

It is not the [Motion Tracker Model](Motion-Tracker-Model.md), which reads the movement of a person
from a video. This one makes movement where there is no video.

## What goes in and out

| | |
| --- | --- |
| In | The voice, 30 times a second: sound bands, loudness against the last second, pitch, voiced or not. All measured against the speaker's own usual, so it works with any voice and does not read words, so also with Arabic. |
| In | A style: how much the head, torso, brows and eyes move, and blinks a minute. |
| | The studio's presenter is calmer than the average person: 0.85 of the head and 0.8 of the torso. On 2026-12-24 Mostafa asked for calmer than 1, then saw no difference at 0.7 and 0.6, so it is between the two. |
| In | An emotion, neutral in the studio, because the studio adds [emotions](Motion-Capture.md#emotions) on top when it plays. |
| In | A take number. Another number is another performance of the same line; the same number is always the same one. |
| Out | An ordinary anim-v1 [animation script](Motion-Capture.md), 30 values a second, angles in radians: `head.*`, `body.*`, brows, `eyeBlink*`, `eyeLook*`, `eyeSquint*` and `cheekSquint*`. |

There are **no lips** in it: the shared mouth shapes own them. It draws nothing and knows nothing of
light: whatever draws the avatar follows the head's angles. Arms and hands come later.

The head is eased to within 15° of turn, 12° of nod and 8° of tilt, which is what a face made from one
photo holds (measured on Primary presenter). The limit is applied to the script, not learned.

## In the studio

**Cinema → Presenter → Movement comes from** sets it for a scene:

| Choice | What moves the head, torso, brows and eyes |
| --- | --- |
| The avatar's settings | What the avatar brings (Avatars → persona → **Movement with the voice**). Every scene whose acting is turned on from now on starts with this. |
| Learn Studio's motion model | This scene's own settings: head, torso, eyebrows and eyes from 0 to 200%, and blinks a minute. 100% is the usual presenter, calmer than the average person; 0% is still. |
| Simple movement | The quiet sway and timed blinks from before the model. |

- **Strength** sets every part in one press: **Usual** (100%), or **Lively** (head and torso 180%, eyebrows 160%). The parts can still be set one by one.
- The choice is part of the scene: the preview and the exported file both move by it.
- **Another take** moves the same voice another way. Each take is always the same one, in the preview and in the file.
- An avatar that was never set uses the simple movement. When the model is picked it starts at 100%, with the blinks a minute of the avatar's motion style.
- Scenes saved before this choice keep the simple movement until somebody picks another.
- A recording of your own face on the timeline (a Performance clip) plays instead of all three.
- **How much it moves** makes all of it larger or smaller; at 0 the presenter is still.
- In the **Natural** style the model moves everything but the lips and the hands. The other
  [acting styles](Cinematic-Animation.md#acting-styles) keep their own hands, poses and faces, and the model's
  movement goes on top, with its blinks and as much of its gaze as the style lets the eyes wander. In
  **News presenter**, the usual style, 70% of the poses' own head turns give way to it (`yields`), and the eyes stay on the viewer. Drawn pictures get the same movement on top of their softer poses.

The movement is worked out for a whole scene at once, from every voice clip on it, so it goes on
through the pauses. It is kept until the studio is closed, and made again when a voice clip, its place or a
setting changes. Until it is ready the preview plays the last movement, or the simple one, and the panel says so. An
export waits for it, and stops with a message if the model cannot run, so a file never differs from
the preview in silence.

What it does not do yet: the presenter inside an [acted scene](Acted-Scenes.md) still moves simply,
and choosing another version of a trained voice makes the pictures again, because the movement
follows the new sound.

| File | What it does |
| --- | --- |
| `frontend/public/motion-model/` | The two networks (6.3 MB, weights at half precision). |
| `lib/voiceMotion/network.json` | What the studio must know about them: sizes, the usual person, limits. Written by `export.py`. |
| `lib/voiceMotion/hear.ts` | What the network hears, the same numbers as `audio.py`. |
| `lib/voiceMotion/perform.ts` | A take: from random numbers to movements, and the blinks. |
| `lib/voiceMotion/worker.ts`, `motions.ts` | Runs it off the main thread and keeps the results. |
| `lib/voiceMotion/moves.ts` | The movement at a time, read by `lib/cinema/avatar.ts`. |
| `lib/voiceMotion/settings.ts` | The settings, their limits and what an avatar starts with. |

To put a newly trained network in the studio, run in `ml/motion-model`:

```bash
python -m motion_model.export data/base.pt ../../frontend/public/motion-model/motion \
  --studio ../../frontend/src/lib/voiceMotion/network.json \
  --example ../../frontend/src/lib/voiceMotion/heard.fixture.json
```

Only a network trained on open recordings may be put there: these files are in the public build.

## The network

- About 3 million weights, all random at the start. No ready-made model is inside it.
- A sentence can be performed in many good ways. Asked for one answer, a network gives their average,
  a face that hardly moves. This one learns the whole range (flow matching): it starts from random
  numbers, the take, and carries them in 8 steps to a performance that fits the voice.
- It is made of convolutions only, so a line of any length is one pass with no joins.
- Blinks are learned apart, as moments: the network says when a blink is likely, and one comes once
  enough likelihood has passed since the last, never closer than half a second.

## The data

First **BEAT** (English part, [Hugging Face](https://huggingface.co/datasets/haiyangliu0/BEAT),
Apache-2.0): people talking, with their body recorded by a motion-capture suit and their face by a
phone. It is 85 GB; the reader keeps only 30 rows of numbers a second and never stores the files.
Found while reading it:

- The face comes 3 to 4 pictures after the voice, so each clip is lined up by its lips.
- For some speakers the phone missed most blinks. A clip with under 7 blinks a minute does not teach blinking.
- Some files lack pictures. More than 2% missing, and the clip is left out.

Four people (5, 13, 23 and 28) are never trained on. All scores are on them.

Left out for their licence: Seamless Interaction (non-commercial) and NVIDIA's sample data. Cartoons
and films are never training data.

Then **Mostafa's own recordings**, on their Mac only and only when they turn it on:

- Training goes on from the finished network (`--from`), so minutes of recording are enough, not hours.
- A recording needs 30 pictures a second. Motion capture reads 15 by default.
- In a take read from the script, the eyes are reading, so gaze is not learned from it.
- A model trained on a person's recordings belongs to that person's account and is never shipped.

## Results of the first version (2026-12-24)

Trained for 40 minutes on a 4-core server from 52 hours of 26 people. Scored on 40 stretches of up to
a minute from the 4 people it never saw. `ml/motion-model/motion_model/evaluate.py` makes this table.

| | Difference from real movement (0 is the same) | Goes with the voice | Head speed, usual and fast (degrees a second) |
| --- | --- | --- | --- |
| The real people themselves | 0 | 96% | 12 and 39 |
| Other real people | 0.24 | | |
| **Our model**, hearing only the voice | **0.31** | **91%** | 16 and 44 |
| Our model, told how lively the person was | 0.25 | 91% | 12 and 35 |
| The studio's rules at full strength | 3.77 | 67% | 7 and 46 |

- The first column compares size, speed, jerkiness and which movements go together, over 4 seconds.
- In the second, a separate small network trained on real people hears a voice and must pick its
  movement over one from another moment of the same line. A guess is 50%.

What these numbers do not say:

- **English only.** The scores are on English speakers. Arabic is not measured, because there is no
  Arabic recording with movement to compare with yet.
- **Blinks.** It did not learn when a new person blinks: its guess on unseen people did not improve
  in training. The rate and the spacing are right, the moment is close to chance.
- **Numbers are not taste.** Mostafa judges the video.

Speed: a minute of voice takes under a second on that server. The two ONNX files are 12.5 MB
together and match PyTorch to 5 decimal places.

## Steps

1. **First version, from open data.** Done, see the results above.
2. **In the studio, as a setting.** Built, see [In the studio](#in-the-studio). Next to it: a head range for
   each avatar, and the presenter inside acted scenes.
3. **Learning from recordings.** Off until their owner turns it on; any recording can be left out;
   every trained version is kept, compared on recordings it did not see, and can be gone back to. It
   becomes the default only when it scores better.
4. **Hands and arms.** The reader already keeps all 75 joints of the open recordings. Mostafa will also
   record themself in the studio with their hands in the picture, reading a script on a black screen (planned, 2026-12-24).

Commands: `ml/motion-model/README.md`. Tests: [Testing](Testing.md#motion-model-mlmotion-model).
