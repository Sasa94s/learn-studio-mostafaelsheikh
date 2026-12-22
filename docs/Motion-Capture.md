# Motion Capture

Mostafa records himself on camera, or picks a video, and the studio reads his face, lips, head,
hands and body into an **animation script**. Any avatar or skeleton can then play the script.
An avatar uses only the parts it shows (face only, face and hands, upper body or full body), so
it does no work for parts that are off screen. Everything runs on the device: no video leaves the
browser or the Mac app.

This is the third way to drive an avatar, next to the motion planner that works from text
([Avatar Motion](Avatar-Motion.md)) and recording while reading the script ([Recording](Recording.md)).

## How to use it

1. Open **Window > Motion capture**.
2. Choose **Record myself**. This records the camera and microphone with the same recorder as the
   Recording panel. You can also choose **Video or script file** to use a video from the device or
   import an `.anim.json` file.
3. Every camera take on the device is listed under **Camera takes on this device**. Choose
   **Make animation script** on a take. The same action is on each camera take in the Recording
   panel and on the script reader's review screen; it opens this panel and starts reading. The studio steps through the video at 15 frames a second
   and reads each frame. When the take was recorded while reading a script, the script's lines are
   saved with it as `spokenText`.
4. The new script opens in the preview:
   - **Apply to avatar** takes the parts from the avatar's persona.
   - **Parts it shows** overrides them for this preview.
   - The figure draws only those parts.
   - **Play** runs the script. **Rigged model (.glb)** plays it on a TalkingHead model loaded
     from the device; the model is not saved.
   - The status line shows how many channels the avatar uses, how many are left out and the
     keyframe count.
5. **Export script** downloads the script with only the chosen parts, as
   `<name>.<parts>.anim.json`. Scripts are listed under **Animation scripts**, and each can be
   opened again or deleted.

The avatar editor sets the default parts under **Persona > Delivery > Parts it shows**
(`persona.delivery.visibleParts`, `upper-body` by default).

## What it reads

The studio uses the MediaPipe tasks for the web (`@mediapipe/tasks-vision` 1.5.0, Apache-2.0) with
three models:

| Model | Gives | Becomes |
| --- | --- | --- |
| Face landmarker | 52 ARKit blendshapes and the face's transformation matrix | `face.<blendshape>` (lips, jaw, eyes, brows, cheeks, the same names TalkingHead, Ready Player Me and Apple ARKit rigs use) and `head.pitch`, `head.yaw`, `head.roll` |
| Hand landmarker | 21 points per hand, two hands | `hand.L|R.<finger>.curl` (0 open to 1 bent), `hand.L|R.spread`, `hand.L|R.fist` |
| Pose landmarker (full) | 33 body points in metres | `arm.L|R.raise`, `arm.L|R.forward`, `arm.L|R.elbow`, `body.lean`, `body.side`, `body.twist`, `leg.L|R.raise`, `leg.L|R.knee` |

All angles are in radians and measured in the body's own frame, so they do not depend on where
the camera stands. L and R are the person's own left and right. MediaPipe names hands as if the
picture were mirrored; camera takes are not mirrored, and the studio corrects for this.

## The animation script (anim-v1)

```json
{
  "version": 1,
  "schema": "anim-v1",
  "id": "anim_3f9c0a…",
  "name": "Lesson 3 intro - motion",
  "createdAt": "2026-12-22T09:00:00.000Z",
  "durationMs": 42000,
  "sampleFps": 15,
  "source": { "kind": "camera-take", "name": "Lesson 3 intro", "takeId": "…", "mediaId": "…", "sha256": "…", "width": 1280, "height": 720 },
  "coverage": { "face": 1, "hands": 0.62, "body": 0.98 },
  "channels": {
    "face.jawOpen": { "t": [0, 66, 133], "v": [0.02, 0.41, 0.12] },
    "head.yaw": { "t": [0, 2000], "v": [0.05, -0.1] }
  },
  "spokenText": "…"
}
```

- `channels` maps a channel name to its keyframes: times in ms (`t`) and values (`v`). Between
  keyframes, the value is a straight line.
- **Keyframe reduction:** each channel is smoothed. Then only the keyframes that a straight line
  cannot draw within a tolerance are kept (Ramer-Douglas-Peucker). The tolerance is 0.03 for the
  face, 0.015 rad for the head and torso, and 0.05 for the fingers. A still head becomes two
  keyframes.
- **Missing frames:** a frame where a part was not seen (for example a hand out of shot) holds the
  last value. A channel seen in under a fifth of the frames is dropped as noise.
- `coverage` is the share of frames where the face, a hand and the body were found.
- **Limits:** at most 30 minutes, at most 160 channels, and channel names that match
  `face|head|hand|arm|body|leg.<name>`. `parseAnimationScript` refuses anything else.

## Visible parts

| Setting | Parts used |
| --- | --- |
| `face` | face, head |
| `face-hands` | face, head, hands, arms |
| `upper-body` | face, head, hands, arms, torso |
| `full-body` | all, legs too |

`forVisibleParts(script, parts)` returns the smaller script and the counts kept and left out.
Applying the script is cheap, because only those channels are read and sent to the model.

## Playing it on a model

TalkingHead gets the values through `setFixedValue`:

- the ARKit blendshapes, by their own names;
- `headRotateX/Y/Z` from the head;
- `bodyRotateX/Y/Z` from the torso;
- `handFistLeft` and `handFistRight` from the hands.

The values are released when playback stops. TalkingHead has no targets for arms and legs. Those
channels drive the 2D figure, and other rigs read them from the file.

## Where it is stored

Scripts are kept the way recorded takes are:

- The JSON file goes into the local media store, which is OPFS in the browser and the app's data
  folder in the Mac app.
- A small index is kept in `localStorage` under `learn-studio.animation-scripts.v1`.

Nothing goes to Firestore, and no video leaves the device.

## Models and setup

The three models (about 21 MB) are not committed. `npm run models:fetch:capture` in `frontend/`
downloads them into `public/vendor/mediapipe/models/` and checks each SHA-256 (see
`public/vendor/mediapipe/NOTICE.txt`). `predev`, `prebuild` and the static export run the same
fetch once, as a best effort, so the local preview and the Mac app get the models without an
extra step. With no network the studio still works, and the panel says to run the command.
`LEARN_STUDIO_SKIP_MODEL_FETCH=1` skips the fetch.

## Speed

Reading is done frame by frame by seeking, so it works on any machine and on a hidden video:

- In the cloud test container, with CPU only and no GPU, a 4-second clip took about 37 seconds.
- On the Mac mini (M4 Pro) the GPU delegate is used and it should be several times faster. This
  is to be measured on the Mac.
- A recorded WebM often reports no length, so the length comes from the take.

## Code

| File | What it does |
| --- | --- |
| `frontend/src/types/animationScript.ts` | The script types. |
| `frontend/src/lib/avatars/animationScript.ts` | Channels from landmarks, smoothing, keyframe reduction, sampling, visible parts, checks. |
| `frontend/src/lib/avatars/motionCapture.ts` | Loads the three MediaPipe tasks and reads a video into a script. |
| `frontend/src/lib/avatars/animationLibrary.ts` | Saving, listing, loading and deleting scripts; TalkingHead values for a frame. |
| `frontend/src/components/avatars/MotionCapturePanel.tsx` | The panel and the figure. |
| `frontend/scripts/fetch-mediapipe-models.mjs` | The one-time model download. |

## Not built yet

- Applying a script to an avatar on the lesson **timeline**, and in the **MP4 export**. Today the
  script plays in the panel's preview and on a rigged model loaded from the device.
- **Retargeting the arms** onto a rigged skeleton's bones (TalkingHead has no arm targets). This
  needs the rigged Cartoon model.
- **Live capture** from the camera with no recording.
- Measuring speed on the Mac.
