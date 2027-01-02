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
- Training pictures are drawn, not collected, except hands, which since version 4 also learn from
  [real photos](#real-hand-photos-for-training) with points from our own network. A 3D head wears an expression we chose, so the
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
| Lips on Mostafa's own recordings | Lips carry the lesson | Lower error on lip opening and width on real photos, and at least MediaPipe's steadiness on the recordings |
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
| Hands drawn from GNM Body | Train and test hands; the body is next | Apache-2.0 |
| [CMU hand labels](https://huggingface.co/datasets/Voxel51/hand-keypoints), 846 hands | Measuring only, never training or this repository | Part is non-commercial |
| [HaGRID](https://github.com/ai-forever/hagrid) photos, the [smaller copy](https://huggingface.co/datasets/cj-mills/hagrid-sample-120k-384p) | Train hands; its own hand points are never read, MediaPipe made them | [Its own share-alike licence](https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf) |
| 300-W test photos | Measuring only, never training | [Research use](https://ibug.doc.ic.ac.uk/resources/300-W/) |
| Mostafa's own recordings, on his Mac only | The real test, and later a small final training step | His own; only after he agrees |
| Microsoft FaceSynthetics | Not used | [Non-commercial research only](https://github.com/microsoft/FaceSynthetics) |

Drawn faces are a proven route: Microsoft trained face landmarks on
[100,000 drawn faces only](https://ar5iv.labs.arxiv.org/html/2109.15102) and beat the same network
trained on real photos. Its pictures were far more realistic than ours, so ours need better skin,
hair and light before the model can be trusted on a real camera.

## Design

- **Input:** a 128 x 128 face crop.
- **Network:** plain residual convolutions, 2.9 M weights, which suit Apple GPUs and WebGPU. Landmarks are
  read from a 32 x 32 map each.
- **Output:** the 52 face shapes (the 51 MediaPipe names in the app, plus `tongueOut`), head pitch,
  yaw and roll, and 70 landmarks (the usual 68 face points and the two irises) that place the
  next picture's crop.
- **In the app:** the names and units are those of the animation script (anim-v1), so scripts,
  avatars and the export do not change. The model will sit behind `loadMotionTracker()`
  (see [the tracker](Motion-Capture.md#the-tracker)), as an ONNX file on the device.
- **Per person:** a short calibration on Mostafa's neutral face, then an optional small training
  step on his own recordings. This is where a personal model can beat a general one.

## Results on real faces

Measured on 2026-12-30 by a script, with nobody marking anything. The photos are the 300-W test set:
600 indoor and outdoor pictures of people, with 68 points placed by people. The set is for
research, so it is only measured on. It never reaches training or this repository. Numbers are the
average error in percent of the distance between the eyes, on the 590 photos where MediaPipe found
the face. Our network is told roughly where the face is; MediaPipe finds it itself.

| | Version 1 | Version 5 | Version 6 | Version 7 | MediaPipe | Better now |
| --- | --- | --- | --- | --- | --- | --- |
| Lip opening | 11.8 | 4.6 | 4.7 | 4.2 | 3.9 | Tie |
| Mouth width | 9.5 | 6.3 | 5.7 | 5.9 | 8.3 | Ours |
| Eye opening | 3.3 | 2.5 | 2.5 | 2.5 | 2.7 | Tie |
| Lip position | 11.7 | 5.7 | 5.5 | 5.4 | 5.3 | Tie |

A tie means the difference is within the chance of which photos were picked (95%). On the lips
MediaPipe's numbers are still slightly lower. The indoor half was used to find what was wrong, so the
outdoor half is the cleaner test: there lip opening is a tie (4.3 against 3.8), MediaPipe is still
better on lip position (5.6 against 5.1), and ours on mouth width (6.4 against 8.1).

What changed after version 1:

- **Version 2:** 120,000 drawn faces that look less like a bare model: hair, fringes, hats, beards,
  lashes, skin folds, shadows, objects in front, grey and blurred pictures. 70 minutes on 4 CPU cores.
- **Version 3:** the six inner-lip points sat on the front of the lips instead of on their edge, so a
  closed mouth was taught as 7% open. The points were moved to the edge, and version 2 was trained
  for 35 more minutes with the right labels.
- **Version 4:** each point is read from its own 32 x 32 map instead of one flat layer over a 4 x 4 grid,
  and faces are moved and resized while training. 90 minutes from version 3.
- **Version 5:** every face is seen twice, tilted, moved and resized differently, and both looks have to
  give the same points and shapes. 90 minutes from version 4. It is steadier, not more accurate.
- **Version 6:** new faces with more laughs and grins, lips closer to the skin's colour, and twelve lip
  points moved to where people mark them. 90 minutes from version 5. Lip position and mouth width improved.
- **Version 7:** 37% of the mouths in the real photos are fully closed, but only 3% of ours were. Now 36%
  are, their inner lip points meet, and the gap between the lips has its own part in training.
  90 minutes from version 6. Closed mouths went from 3.9 to 1.7 off (MediaPipe 1.3).

**On Mostafa's recording**, on the Mac, without the video leaving it (60 pictures spread over it, and
four seconds of the start for the still face). Nobody marked it, so this measures steadiness, not
truth: the picture is moved, turned, enlarged and flipped, and the points should follow exactly.

| | Version 3 | Version 5 | Version 6 | Version 7 | MediaPipe |
| --- | --- | --- | --- | --- | --- |
| Lip position off after a known change | 3.4 | 1.5 | 1.4 | 1.4 | 1.0 |
| Lip opening off after a known change | 2.9 | 0.8 | 0.9 | 0.4 | 0.7 |
| Eye opening off after a known change | 0.7 | 0.2 | 0.3 | 0.2 | 0.3 |
| Movement between pictures while still | 1.3 | 0.8 | 0.7 | 0.8 | 0.7 |

Versions 5 to 7 are trained on this kind of change, so the last line, a real still face, is the fairer one.
Ours is now nearly as steady as MediaPipe. The two disagree on the mouth's width in this recording by
12% of the eye distance. On 120 of the photos MediaPipe read mouths 6.7% too narrow and version 5 2.3%, so
part of the difference is likely MediaPipe's.

## The face finder

A second, small network (1.2 M weights, 5 MB) looks at the whole picture, made 192 x 192, and says where every
face is. The first version was trained on one person in front of a plain pattern, so it lost faces that
were small or in a crowd. The second was trained from random weights for 50 minutes on 50,000 drawn
pictures of busy places, with up to 8 people, small faces, people hiding each other, and the black bars of
a wide or tall photo.

| Pictures | First version | Second version | MediaPipe |
| --- | --- | --- | --- |
| Whole 300-W photos: the marked face is among those found | 23% | 68% | 61% |
| ... face under 10% of the picture's side (188 photos) | 0% | 29% | 1% |
| ... 10% to 20% (168) | 5% | 75% | 74% |
| ... 20% to 35% (129) | 33% | 91% | 98% |
| ... over 35% (115) | 75% | 95% | 96% |
| 60 pictures over Mostafa's recording | Sure of a face in 98% | Sure of a face in 100% | Not measured |
| Drawn, never seen | Not comparable | 87% of faces; a false face in 0.9% of empty pictures | Not measured |

MediaPipe got the full photo, up to 10 faces, and a looser rule for the place, because its points cover the
forehead too. **For a person near the camera MediaPipe is still slightly better; ours is better at small
faces.** Only one person is marked in each photo, so these numbers do not say how many of the other faces
found are wrong; hands, arms and patterns are sometimes taken for a face. When there are several, the
largest one is followed.

## The hands

A third network, of the same kind as the face's but 1.6 times as wide (128 x 128 crop), gives the 21
points of a hand that MediaPipe also gives, with depth, and whether it is a left hand. It learns from drawn
hands and, since version 4, real photos. The drawn ones are GNM Body's right hand, bent by its bones, in signs, relaxed, holding things, clasped or gloved, and
mirrored for the left. [The hand finder](#the-hand-finder) tells it roughly where the hand is.

Measured on 2027-01-01 on 846 real hands from films and sign language lessons, with 21 points placed by people.
The numbers are the error in percent of the hand's size, on the 710 hands MediaPipe found. Ours gets a rough box
around the hand and MediaPipe finds it itself in the same cut-out.

| | Version 1 | Version 2 | Version 3 | Version 4 | Version 5 | Version 6 | MediaPipe | Better now |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| All points, average | 20.5 | 17.0 | 16.7 | 15.3 | 15.2 | 14.9 | 13.5 | MediaPipe |
| All points, the middle hand | 15.5 | 12.3 | 12.1 | 11.0 | 10.7 | 10.9 | 7.8 | MediaPipe |
| Fingertips, average | 24.8 | 21.0 | 20.4 | 18.7 | 18.3 | 17.8 | 15.3 | MediaPipe |
| Average on the half kept apart | 21.1 | 17.7 | 17.2 | 16.1 | 15.9 | 15.6 | 14.0 | MediaPipe |
| Average on hands from films | Not kept | Not kept | Not kept | 15.0 | 15.4 | 15.3 | 13.4 | MediaPipe |
| Points within a tenth of the hand, a hand not found counts as wrong | 33% | 43% | 44% | 48% | 48% | 48% | 56% | MediaPipe |
| Left told from right | 72% | 74% | 76% | 82% | 82% | 84% | Not measured | |

**On these harder photos MediaPipe is still better.** On the 136 hands it missed, ours is 24.9
off, which is too far to use. The half kept apart is the one the joint marks were not measured on; poses,
sharpness and failures were looked at in all the photos, so it is not wholly unseen.

- **Version 1:** 120,000 drawn hands, 90 minutes from the face network's weights.
- **Version 2:** 130,000 new ones, 150 minutes. Compared with real photos, drawn fingers were spread too far, the
  pictures were about four times too sharp, and several joints were not where people mark them. Held things,
  clasped hands and more gloves were added. After the first look the hand is turned so its fingers point up, and
  a look may no longer zoom in on points that gather because the network is unsure.
- **Version 3:** a network 1.6 times as wide, started from version 2's weights, 440 minutes on new hands drawn while
  it trained. Palm lines, more clasped hands, and the back of the hand with its cords and knuckles were added;
  real photos show the back in 74% of hands and the drawings did in 45%, now 68%.
  It brought only 0.3. On drawn hands it is 9.3 off (7.3 for the middle hand), so what held it back was how drawn
  hands differ from real ones, not computing.
- **Version 4:** the same network, going on for under three hours with real photos as half of every batch, in two
  rounds: 17,800 hands labelled by version 3, then 110,800 labelled by the result.
- **Version 5:** the same network, trained again from version 3 on new drawings and on HaGRID, without one person in
  ten. Drawn thumbs had stood too far from the hand and fingers were bent too often; both now follow the real photos.
  Two rounds: 18,500 hands, then 98,600. A network with twice the layers was tried and gained nothing (15.4).
- **Version 6:** the same network, going on from version 5 in two parts, 75 and 150 minutes, on 38,000 hands labelled by
  version 5. Half of the pictures are seen twice, a little moved, and both answers must be the same hand. Some are
  blurred as a fast hand is, and a third are cut by the edge of the camera's picture. Each part came from a fault
  seen on [moving pictures](#hands-in-a-moving-video).

### People in front of a camera

The photos above are film and sign language. This second test is nearer to how the studio is used: 4,000 HaGRID hands,
of people at a camera, none of them in training since version 5. Nobody placed points on them, so it counts what the photo
is known to show: whether every finger is up or folded as the gesture needs, and which hand it is.

| | Version 3, drawings only | Version 5 | Version 6 | MediaPipe | Better now |
| --- | --- | --- | --- | --- | --- |
| Fingers as the gesture needs | 71.0% | 96.0% | 98.6% | 92.6% | Ours |
| Left told from right | 82.5% | 98.6% | 99.5% | 94.2% | Ours |

Version 3 was scored on 1,500 of them. A hand that is not found counts as wrong, and MediaPipe does not find 4%.
What to keep in mind:

- Ours is given a rough box around the hand here; MediaPipe finds it itself, in a cut-out and then in the whole photo.
  [With its own finder](#the-hand-finder) ours is scored on the whole photo too.
- Our training photos were chosen with the same rule for fingers. With the rule's limit set at the best place for each
  tracker, version 5 leads by 96.2% to 93.1%, and by another rule, how straight each finger is, by 93.7% to 86.3%.
- It says nothing about how exact each point is. MediaPipe is better at that.
- Version 5 was behind on three raised fingers (83% against 91%).

### The hand finder

The same small network as the face finder, from random weights, trained for 60 minutes on 80,000 cuts of HaGRID's
photos and the boxes around their hands. Scored on whole photos of the people kept out of training:

| | Ours | MediaPipe |
| --- | --- | --- |
| Marked hands found (3,778 in 3,000 photos) | 92.1% | 83.3% |
| Photos with a hand seen where none is marked | 3.0% | 0.6% |

Some of those 3.0% are real hands that nobody marked; others are an elbow, a neck or a fold of cloth. How sure the
finder must be was chosen on these same photos. Both parts together (version 6), on the whole photo, 4,000 hands that make a gesture:

| The hand in the picture | Hands | Ours: fingers right | MediaPipe: fingers right |
| --- | --- | --- | --- |
| All | 4,000 | 94.0% | 85.0% |
| Under 10% of the picture's longer side | 932 | 83.3% | 56.4% |
| 10% to 20% | 2,209 | 97.2% | 93.2% |
| Over 20%, near the camera | 859 | 97.4% | 94.8% |

Left is told from right in 95.5% against 86.1%. **Most of the lead is on small, far hands; near the camera it is small.**
With the photo ending a fifth of the hand above its lower side, as when a hand rests at the bottom of a webcam's picture, it
is 69.4% against 64.9% (1,500 hands).

### Hands in a moving video

`tracker/hand_follow.py` follows up to two hands. A hand that was there a picture ago needs one look, placed by its last
points; the finder brings new hands and says when one has gone. MediaPipe runs in its own video mode.

**On Mostafa's recording**, on the Mac, without the video leaving it: 1,200 pictures, in eight parts of five seconds
between 8:40 and 10:10, where the hands are. Nobody marked it, so this is not about who is right:

| | Ours | MediaPipe |
| --- | --- | --- |
| Pictures with a hand | 54.9% | 54.3% |
| Hands MediaPipe saw that ours saw too | 96.4% | |
| Same side (left or right) on those | 99.5% | |
| Lost for one picture | 0.1% | 0.0% |
| Shaking, % of the hand's size | 0.75 | 0.46 |
| Time for a picture, one core of the Mac | 16 ms | 14 ms |

Shaking is how far a hand is off the straight way between the picture before and the one after. **Ours follows the hand
through the recording at the speed of the camera, and shakes more than MediaPipe.** It is worst where the
hand is partly below the picture's edge, 2.3 against 0.8. Version 5 gave 7.8 there, which is why version 6 learns from cut
hands. The follower's settings and the faults to train on were chosen on this same recording, so a
second one would be the cleaner test.

**On photos that are moved**, 60 of people kept out of training, 30 pictures each, with a camera's blur. How they were
moved is known, so points that are moved back should not change:

| Hand sizes a second | Ours: seen, jumps | MediaPipe: seen, jumps |
| --- | --- | --- |
| 0.3 | 95.3%, 0.36 | 91.6%, 0.41 |
| 1.5 | 94.2%, 0.55 | 91.6%, 0.53 |
| 5 | 80.6%, 1.87 | 75.8%, 2.29 |

Version 6 is trained on this kind of change, so the recording is the fairer test of steadiness.

**Hands do not change over yet:** they should be as steady as MediaPipe on a real video first, hands cut by the edge above all.

What is left in the film and sign language photos, measured on version 4:

- On the 15% of them where it takes the hand for the other side it is 35 off (MediaPipe 28 on the same hands); on
  the rest 12.0 against 11.0.
- On an ordinary hand its points are less exact. The picture's size is not why: shown at 64, 96 or 128 pixels it scores
  the same. About a third of the gap is that the drawn joints are not quite where people mark them: moving its points
  by a rule measured on one half of the photos brings the half kept apart from 16.0 to 15.2. That rule comes from
  photos that are for measuring only, so it is not used.
- The thumb's tip is the worst point.
- Clasped hands, held things and hands cut by the picture's edge are the other large misses.

### Real hand photos for training

Our own network looks at each photo six times, turned, moved and in a mirror. Its answer is used for training only
when the looks agree, the hand is the left or right one people gave, and the fingers that the gesture's name says are
up are up. 71% of the hands passed in version 4's second round and in version 5's. The photo is then made darker, smaller or partly covered, so
the network learns from a harder picture than the one it answered. MediaPipe has no part in it.

The licence asks for credit, and that work adapted from the photos is shared alike. Whether trained weights count as
such is not settled, so that is decided before the weights are given to anybody outside.

Sets checked on 2027-01-01. No open set with 21 points placed by people was found whose terms allow any use:

| Set | Points from | Terms | Can it train ours |
| --- | --- | --- | --- |
| [HaGRID](https://github.com/ai-forever/hagrid) | MediaPipe | [Its own share-alike licence](https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf), no ban on commercial use | Yes, the photos, without its points |
| [COCO-WholeBody](https://github.com/jin-s13/COCO-WholeBody) | Not stated on its page | Research and non-commercial use only | No |
| [Ultralytics hand keypoints](https://huggingface.co/datasets/pictograph/hand-keypoints) | A machine | Non-commercial in this copy | No |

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
  favours ours. On [real faces](#results-on-real-faces) MediaPipe is ahead.
- **Still weak:** brows, cheeks and nose as a group (0.33), `mouthPress` (0.25) and `jawForward` (0.21).
- **It shakes more.** On a still drawn face its lip points moved 2.3% of the eye distance between
  pictures, against 1.6% for MediaPipe, which smooths over time.
- **On one real photo** (the public-domain NASA portrait in scikit-image) version 0 found the smile
  and placed its points on the face without ever having seen a photo.
- **Speed:** 11 MB as ONNX. Not measured on the Mac.

## The real test

Both parts run by themselves; nobody marks pictures.

- `python -m tracker.realphotos` scores both trackers on photos whose points were placed by people.
  A side is named better only when the 95% range of the difference is all on its side.
- `python -m tracker.recording` measures steadiness on a real recording, on the computer that holds
  it. It needs only numpy, OpenCV and onnxruntime, and prints numbers, no picture.
  OpenCV runs MediaPipe's own landmark network there; on 40 photos its errors matched MediaPipe's.

`ml/motion-tracker/realtest/` still builds an offline page where a person can mark a recording by hand.
It is optional.

## Steps

1. **Face on drawn pictures.** Done, above.
2. **Real test.** Done, automatic. See [the real test](#the-real-test).
3. **Closer points.** Level with MediaPipe on the photos, except lip position outdoors. Next: more people's
   faces in training, half-open mouths, and fewer false faces from the finder.
4. **Hands.** Version 6 is ahead of MediaPipe on gestures in front of a camera and behind it on harder photos. It finds
   and follows hands in a moving video by itself, and shakes more there. Next: steadier points, then the harder photos.
5. **Body**, drawn from GNM Body with the same method.
6. **Change over in the app**, part by part, each only after it passes. MediaPipe stays for the
   parts that have not passed.

## Machines and cost

- Drawing faces runs on any CPU: about 100 a second on 4 cores.
- All trainings ran on a 4-core cloud machine with no GPU, for free.
- Training at full size can run on the Mac mini (M4 Pro, 24 GB) at no cost. Its speed has not been
  measured. The Mac's disk had only 22 GB free on 2026-12-22, and 1 million faces need about 50 GB
  if stored, so faces must be drawn as training goes or space must be freed.
- If the Mac is too slow, a rented RTX 4090 costs
  [about $0.89 an hour](https://www.runpod.io/gpu-models/rtx-4090). Nothing is rented without
  Mostafa's approval.

## Running it

See `ml/motion-tracker/README.md`.
