# Motion Tracker Model

The plan and the first code for **our own tracking model**: a network trained from random weights
that reads the face, lips, tongue, hands and body from the camera, to replace MediaPipe in
[Motion Capture](Motion-Capture.md). Mostafa asked for it on 2026-12-22: built from scratch, and
stronger than the ready-made models.

The code is in `ml/motion-tracker/`. The app still uses MediaPipe. It changes over only when the
model passes the tests below.

## What "from scratch" means here

- Every weight starts random. There is no pretrained backbone.
- MediaPipe is not a teacher. It is only run on the same test pictures, to compare.
- Training pictures are drawn, not collected. A 3D head wears an expression we chose, so the
  right answer is known exactly, also for the tongue, the cheeks and closed lips.
- The 3D head is [GNM Head v3](https://huggingface.co/google/gnm-v3) from Google (Apache-2.0).
  It is geometry, not a tracker: a mesh with 126 identity shapes and 68 named expression shapes,
  with teeth and a tongue.

## What "stronger" means

MediaPipe is trained to work on anybody, on any phone. Beating it at that is not a goal. The goal
is to beat it on **Mostafa teaching in Arabic in front of his own camera**. Each line is measured
on the same pictures for both trackers.

| What | Why | Passes when |
| --- | --- | --- |
| Lips on Mostafa's own recordings | Lips carry the lesson | Lower error on lip opening and width, on hand-marked frames, in every recording |
| Full lip closure (ب م), lip on teeth (ف), tongue (ث ذ ظ) | Arabic sounds a viewer notices when they are wrong | Found in more of the marked frames, with no more false ones |
| Shapes MediaPipe barely reports: `tongueOut`, `cheekPuff`, `jawLeft`, `jawRight`, `jawForward`, `mouthDimple` | [Reported by developers](https://2026.droidkaigi.jp/en/timetable/1236039/) as always near 0 | Correlation with the truth above 0.7 |
| Hands near or over the face | Teaching gestures | Lower fingertip error on marked frames |
| Steadiness | A shaking face looks broken | Less jitter on a still face, with no added delay |
| Speed on the Mac mini (M4 Pro) | Live mirroring | 30 pictures a second or more for all parts |

**Drawn pictures alone never decide this.** They are the pictures our model learned from, so they
favour it. They show whether training works. Only real recordings can pass the model.

## Data

| Source | Use | Terms |
| --- | --- | --- |
| Faces drawn from GNM Head | Train and test the face | Apache-2.0 |
| Hands and body drawn from GNM Body | Train and test hands and body (next) | Apache-2.0 |
| Mostafa's own recordings, on his Mac only | The real test, and later a small final training step | His own; only after he agrees |
| Microsoft FaceSynthetics | Not used | [Non-commercial research only](https://github.com/microsoft/FaceSynthetics) |

Drawn faces are a proven route: Microsoft trained face landmarks on
[100,000 drawn faces only](https://ar5iv.labs.arxiv.org/html/2109.15102) and beat the same network
trained on real photos. Its pictures were far more realistic than ours, so ours need better skin,
hair and light before the model can be trusted on a real camera.

## Design

- **Input:** a 128 x 128 face crop.
- **Network:** plain residual convolutions, 2.8 M weights, which suit Apple GPUs and WebGPU.
- **Output:** the 52 face shapes (the 51 MediaPipe names in the app, plus `tongueOut`), head pitch,
  yaw and roll, and 70 landmarks (the usual 68 face points and the two irises) that place the
  next picture's crop.
- **In the app:** the names and units are those of the animation script (anim-v1), so scripts,
  avatars and the export do not change. The model will sit behind `loadMotionTracker()`
  (see [the tracker](Motion-Capture.md#the-tracker)), as an ONNX file on the device.
- **Per person:** a short calibration on Mostafa's neutral face, then an optional small training
  step on his own recordings. This is where a personal model can beat a general one.

## Results on drawn faces

**Version 1** (2026-12-22): 100,000 drawn faces, 60 minutes on 4 cloud CPU cores with no GPU. Scored
on 929 drawn faces it had never seen, from a set of 2,000. MediaPipe got the same faces at three
times the resolution (384 x 384), and each tracker's scale was fitted first, so a different scale
is not counted as an error. The number is the correlation with the truth: 1 is perfect, 0 is blind.

| | Ours | MediaPipe |
| --- | --- | --- |
| All shapes | 0.59 | 0.27 |
| Lips, jaw, tongue | 0.62 | 0.27 |
| Eyes | 0.71 | 0.42 |
| Brows, cheeks, nose | 0.33 | 0.07 |
| `jawOpen` | 0.89 | 0.57 |
| `eyeBlinkLeft` | 0.92 | 0.79 |
| `mouthPucker` | 0.79 | 0.46 |
| `mouthClose` | 0.76 | 0.32 |
| `mouthRollLower` | 0.61 | 0.20 |
| `cheekPuff` | 0.51 | -0.03 |
| `tongueOut` (MediaPipe has no such output) | 0.86 | 0.00 |
| Head pitch / yaw / roll, degrees off | 1.5 / 1.2 / 0.8 | 3.1 / 2.6 / 1.5 |

Version 0, the same day, had 0.16 for the tongue and 0.44 for lip closure. It was asked for a tongue hidden
behind closed lips, which no picture can show. Version 1 only asks for what is visible, sees more
closed lips and tongues, and learns from mirrored faces. Its test set is a new one with the same
changes, so the two versions' numbers are close to comparable, not exactly.

Ours is ahead on 52 of the 52 shapes **on drawn faces**. How to read that:

- **It is not proof that ours is stronger.** Ours learned from the same kind of picture, and
  MediaPipe learned from real people. The shapes are also defined by the head we draw, which
  favours ours. Only [the real test](#the-real-test) can decide.
- **Still weak:** brows, cheeks and nose as a group (0.33), `mouthPress` (0.25) and `jawForward` (0.21).
- **It shakes more.** On a still drawn face its lip points moved 2.3% of the eye distance between
  pictures, against 1.6% for MediaPipe, which smooths over time.
- **On one real photo** (the public-domain NASA portrait in scikit-image) version 0 found the smile
  and placed its points on the face without ever having seen a photo.
- **It needs to be told where the face is.** It has no face finder yet, while MediaPipe finds the
  face itself.
- **Speed:** 11 MB as ONNX. Not measured on the Mac.

## The real test

`ml/motion-tracker/realtest/` builds one HTML file that opens with a double click and needs no
network. It holds both trackers. On the Mac:

1. Pick the recording and draw a box around the face.
2. Both trackers read the video at 15 pictures a second, or fewer when it is longer than about
   four minutes.
3. Mark 8 points (mouth corners, inner lips, eyelids) on 60 pictures, one taken at random from
   each equal part of the video, and tick whether the tongue shows, the lip is under the teeth or
   a hand is in front. The trackers' answers are not shown, so they cannot influence the marks.
4. The page compares lip opening, mouth width, eye opening and lip position, as a share of the
   distance between the eyes. A side is named better only when the 95% range of the difference is
   all on its side; otherwise it says they tie.

The video stays on the Mac. The saved result has numbers only, no picture. One recording of one
person answers one question, which tracker reads Mostafa better in that light, and no more.

## Steps

1. **Face on drawn pictures.** Done, above.
2. **Real test set.** Mostafa agreed on 2026-12-22 to record about three minutes on the Mac: Arabic
   sentences, faces, and hands near the face. 60 pictures get marked by hand, in
   [the real test](#the-real-test). Nothing leaves the Mac.
3. **Better pictures and a face finder.** More realistic skin, hair, light and lenses, more faces
   (about 1 million), and a small network that finds the face in the full picture.
4. **Hands, then body**, drawn from GNM Body with the same method.
5. **Change over in the app**, part by part, each only after it passes. MediaPipe stays for the
   parts that have not passed.

## Machines and cost

- Drawing faces runs on any CPU: about 100 a second on 4 cores.
- Both trainings ran on a 4-core cloud machine with no GPU, for free.
- Training at full size can run on the Mac mini (M4 Pro, 24 GB) at no cost. Its speed has not been
  measured. The Mac's disk had only 22 GB free on 2026-12-22, and 1 million faces need about 50 GB
  if stored, so faces must be drawn as training goes or space must be freed.
- If the Mac is too slow, a rented RTX 4090 costs
  [about $0.89 an hour](https://www.runpod.io/gpu-models/rtx-4090). Nothing is rented without
  Mostafa's approval.

## Running it

See `ml/motion-tracker/README.md`.
