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

## Live from the camera

**Follow me live**, in the same panel, makes an avatar follow you while you are in front of the
camera:

1. Pick the avatar and choose **Follow me live**. The browser or the Mac app asks for the camera.
2. The kit's AI avatar, and any avatar with a rigged model on this device, follows with its face,
   hands and body. Another kit Cartoon picture follows with its lips, eyelids and head. Any other avatar shows the figure.
3. The line below says which parts the camera sees and how many pictures a second are read.
4. **Stop**, or closing the panel, turns the camera off.

Nothing is recorded and no picture leaves the device. To keep a motion, use **Record myself**.

The values are steadied before they reach the avatar (`FrameFollower`): eyelids and lips follow
almost at once, the body more calmly. A part that goes out of sight holds for a moment, then the
face, head and torso ease back to rest.

## The tracker

Reading a video and following the camera both use the `MotionTracker` interface in
`lib/avatars/motionTracker.ts`: `read(video, timeMs)` returns the anim-v1 channels of one picture
and which parts were seen, and `close()` frees it. A part that is not seen is left out, never sent
as 0. Players ignore channels they do not know. `loadMotionTracker` is the only place that picks
the tracker, which is MediaPipe today (`mediapipeTracker.ts`).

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
- `emotions` is optional and only in a script made for a lesson (`source.kind` is `generated`): the
  emotion of each phrase, as `{ "startMs": 0, "endMs": 1800, "emotion": "curious" }`, in time order.
  The channels do not hold the emotion; it is added when the script plays ([below](#emotions)).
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

The kit's **AI avatar** comes with a model of its own
([The Cartoon Avatar's 3D Model](Character-Model.md)). Any avatar can also be given a **rigged
model** (`.glb`) on this device:

1. Pick the avatar in **Apply to avatar**.
2. Choose **Rigged model (.glb)**. The panel says how many bones and face shapes it found.
3. The model is saved for that avatar. The stage and the export then use it instead of the
   picture. **Remove model** goes back to the kit's
   model or the picture.

The model works when it uses the Mixamo or Ready Player Me bone names (`mixamorig:` or none)
and the ARKit blend shape names (`browDown_L` and `browDownLeft` are both read). The file stays
on the device: it goes into the local media store, and the avatar's choice is kept in
`localStorage` under `learn-studio.avatar-rigs.v1`.

The model is posed with three.js (MIT), frame by frame (`lib/avatars/rigPose.ts` and
`rigPlayer.ts`). Only the parts the avatar shows are moved:

| Part | How it moves |
| --- | --- |
| Face | The 52 ARKit blend shapes, by name. |
| Head | Neck and head turn by pitch, yaw and roll, split 35/65. |
| Torso | `Spine`, `Spine1` and `Spine2` share lean, side tilt and twist. |
| Arms | Each upper arm is aimed along the captured direction (`raise`, `forward`, `out`), and each forearm along `foreDown`, `foreForward` and `foreOut`. These are measured in the body's own frame, so it works whatever the model's rest pose is (T-pose or A-pose). Older scripts without the forearm direction bend the elbow toward the front. |
| Wrists | `hand.L\|R.roll` turns the palm up (+) or down (-) about the forearm, `pitch` bends the hand back (+) or toward the palm (-), and `yaw` bends it toward the thumb (+). At 0 the thumb is up when the forearm points forward. Optional: without them the hand follows the forearm. |
| Fingers | Each joint of each finger bends toward the palm by its curl. |
| Legs | Thigh raise and knee bend. |

The camera frames the model by the parts it shows: the head for `face`, from mid-chest up for
`face-hands`, from the hips up for `upper-body`, and the whole body for `full-body`. The
picture has a transparent background, so the stage shows behind it.

### Whole hands

A hand of the model is never cut by the edge of the video while it moves. The avatar, its size, its
place, the camera and the set stay exactly as they are; only the arm gives way:

- The renderer tells the model how much of its box is on screen in this shot (`seenOf` in
  `lib/export/painters.ts`): a close shot, a push-in, half of a split screen or a narrow frame.
- After the pose is set, `lib/avatars/handsInFrame.ts` looks at the wrist and finger bones. When one
  would come closer to an edge than 3% of the model's height, the elbow bends more and the whole hand
  comes back in. The hand keeps its turn and its shape, and folded hands move together.
- The arm starts to give way just before the edge, so nothing stops or jumps, also while the camera moves in.
- Two cases are left alone, because raising the arm would look wrong: a shot of the face and shoulders
  only, where the hands are wholly out, and a person the frame is moving past, who goes out with it.
- The picture the model is drawn into has room for arms held straight out or up, on the stage as in the export.

A picture (a photo or a drawing) has no arms to bend. What a picture itself leaves out, or what a close
shot cuts from it, stays as it was.

## Lighting

A model is lit like a studio shot: a **key** light (the main one), a **fill** light that softens the
key's shadows, a **rim** light from behind that draws the edge, and a soft **ambient** light (a sky
colour from above and a ground colour from below). Each avatar keeps its own lighting on this
device, and the stage, **Follow me live**, the panel preview and the export all draw with it.

Open **Lighting for … 's model** under the model preview in the Motion capture panel. It shows when
the chosen avatar has a model:

| Setting | What it does |
| --- | --- |
| **Preset** | Starts from a look. Changing any value afterwards makes it **Custom**. |
| **Tone mapping** | **Film (ACES)** for a cinematic roll-off, **Neutral** for true colours, **None** for flat cartoon colours. |
| **Exposure** | Brightens or darkens the whole picture (0.3 to 2.5). |
| **Ambient** and its two colours | How much soft light reaches every side. |
| Each light: **Strength**, **Colour**, **Around**, **Height** | Strength 0 turns it off. **Around** is in degrees from the front (0), positive toward the model's left (the viewer's right), 180 behind. **Height** is degrees above level. |

| Preset | Look |
| --- | --- |
| Studio (the default) | Even and clean, neutral tone mapping. |
| Cinematic | Warm strong key, little fill, warm rim, film tone mapping. |
| Cartoon studio | Bright and flat, high ambient, no tone mapping. |
| Soft daylight | A large window to one side, gentle shadows. |
| Dramatic | One strong side light, almost no fill, a strong edge. |

No preset uses blue or purple light. Settings are kept in `localStorage` under
`learn-studio.avatar-lighting.v1`; values out of range are clamped and anything missing comes from
the preset (`lib/avatars/rigLighting.ts`). `RigPlayer.setLighting` applies them and only rebuilds
when they change.

## On the timeline and in the export

**Add to timeline** puts the open script on the current scene at the playhead, as a
**Performance** clip on a Performance track (clip kind `performance`, payload `script` as a
`LocalMediaRef`, `scriptId` and optional `visibleParts` and `emotions` overrides). Clips can be moved,
trimmed, split and sped up like any clip; the script time follows. When clips overlap, the
topmost visible track wins.

While a Performance clip plays, the presenter on the stage, and in the video export, plays the
script:

- **With a rigged model** for the avatar, chosen on this device or the kit's own, the posed model is drawn in the
  presenter's box, from its bottom edge like a cut-out.
- **Without one, for the kit's pictures**, Real and Cartoon, the lips, eyelids and head of the
  picture itself move ([below](#the-kit-pictures)), and the whole picture follows the body.
- **Without one, for an uploaded portrait**, the whole picture follows the script a little:
  - it tilts with the body's side lean and the head's roll (at most 8 degrees);
  - it slides with the head's turn and dips with a nod;
  - it grows slightly when leaning in.

  Its face is not changed yet: it has no measured face map.

The preview and the export use the same code: the export renders each frame at its exact time
(`lib/avatars/performer.ts`). A script that is not on this device leaves the presenter still.

### Emotions

A script from the Hybrid Agent OS connector says what each phrase feels like: calm, warm, happy,
excited, surprised, curious, thinking, serious, confident, doubtful, or sad or worried. How an
emotion looks, how strong it is and whether it is allowed are decided while the script plays
(`lib/avatars/emotions.ts`), so a changed setting shows at once and the lesson is not animated again.

| Mode | What it does |
| --- | --- |
| **Auto, for teaching** (default) | Plays the emotion chosen from the meaning of the words. Sadness is off: an error, a problem or a missing value looks serious. |
| **Custom** | A level for each emotion, from off to 150%. It starts from the Auto levels, so sadness is off until it is turned on. |

- **Overall strength** (0 to 150%) works in both modes.
- An emotion that is off is replaced by the nearest one that is on: sad by serious, excited by
  happy, doubtful by thinking, and so on down to calm.
- Only the sad look pulls the corners of the mouth down.
- **For the avatar:** the persona's **Motion style > Advanced: emotions** (`delivery.emotions`).
  Kit originals are read-only, so clone one first.
- **For one lesson scene:** select its Performance clip and pick **Emotions** in the timeline's tools
  (the clip's `emotions`). It wins over the avatar's setting. The connector can set it too.

The setting changes the face, the head's tilt and the body's lean to the side. Hand gestures and
the glances of a thinking phrase are part of the script and stay. Captured scripts have no
`emotions` and play as recorded.

## The kit pictures

**Primary presenter** and **Concept host** (the Real photos), **Concept AI avatar**, the [original looks](Original-Looks.md),
**AI avatar** when its 3D model cannot be loaded, and clones that keep their kit image, speak without
a 3D model (`lib/avatars/pictureFace.ts`). The picture itself is bent; no AI model is used, so the
skin and light of the picture stay as they are and nothing shimmers:

- **Lips:** the jaw and lower lip drop with `jawOpen`, `mouthLowerDown` and `mouthFunnel`, the
  mouth narrows with `mouthPucker` and widens with `mouthStretch`, the corners follow the smile,
  `mouthPress` or `mouthClose` shuts the lips fully (ب, م), and `mouthRollLower` brings the lower lip up
  under the upper teeth (ف), with a thin line of teeth showing. The inside of the mouth is drawn
  with teeth and tongue; a picture's own teeth are kept. The mouth shapes come from the shared list in
  `lib/cinema/avatar.ts`.
- **Eyelids:** `eyeBlinkLeft` and `eyeBlinkRight` pull the skin over each eye. A drawn look with
  flat colors gets a flat lid instead, with its own line along the edge.
- **Head:** it turns on the neck with roll, yaw and pitch (at most 5 degrees), while the shoulders
  stay.
- **Tongue:** for ل ن ت د the tip of the tongue rises behind the upper teeth (`tongueUp`), and for ث ذ
  it comes between the teeth (`tongueOut`), on every picture. Shut lips hide it.

An uploaded portrait has no face map, so it follows as a whole picture. A **private avatar** (owner only) can carry a face map of its own, measured on its own portrait: it comes in a **face pack** (one JSON file with the picture and its map, see [Private avatars](Private-Avatars.md#use-them)), and it is saved with the avatar on this device. Then its picture speaks like a kit picture does. The map is checked before it is used, and a private avatar with a map is still never published or exported. The map is never in git, the kit library or the public build.

A picture whose face map says more moves more. All three are optional, and a map without them plays
exactly as before:

| In the face map | What the face then does |
| --- | --- |
| `depth` (0 to 1) | The head turns and nods **in depth** with `head.yaw` and `head.pitch`. The whole head goes with the move (0.8 of it), so the face keeps its size, and the middle of the face travels a little further than its edge, as on a round head. Such a face also tilts further (2.2 times, at most 5.7 degrees), its chin drops the whole way with the jaw, and its cheeks come in by up to 3.5% as the mouth opens, so the face gets longer and narrower instead of squeezing: the squash and stretch of drawn animation. |
| `brows` (a line along each brow, and half its thickness) | Each brow rises with `browInnerUp` and `browOuterUp`, and lowers with `browDown`, one side apart from the other. The skin between the brow and the eye stretches; the eye stays. The brows also lift a little with an open mouth, as a speaker's do on a stressed word. |
| `iris` (middle and radius of each) | The eyes **glance** with `eyeLookIn`, `Out`, `Up` and `Down`: the iris slides inside the eye's opening and the lids' edges stay. |

A flat picture shows a small move less than a 3D model does, so these are played larger than the script
says (the turn 3 times, the brows 4 times, a glance 1.6 times), each with a limit: the nose travels at
most 0.3 of the head's half width, a brow 0.05 of it, and an iris 0.7 of its radius.

A drawn look also keeps its own colors inside the mouth, and narrows its mouth less, so its outline
does not bend. Its jaw moves over the neck, its shoulders stay still, and a
raised arm is a separate picture that sways by itself, whatever the face does.

A **photo** (`photo: true`, the two Real presenters) is treated as a real face:

- the lids close over the eye only, from the skin just above it, with soft corners, so the brows
  stay as they are;
- the mouth opens less than a drawing's (70%), and its inside is in shadow;
- its two hands are pictures of their own (`studio-primary-hand-right.webp` and `-hand-left.webp`,
  over `studio-primary-body.webp`, where the sweater under the resting hand is filled in). The
  raised hand turns at the wrist as it explains, never past the edge of the picture beside it; the one on
  the belly moves a little.

Where the lips, eyes, neck and hands are was measured once for each picture and is kept in the code
(`FACE_MAPS`): for the photo with MediaPipe's face, hand and pose landmarks. A new kit picture needs
its own entry; until then it follows as a whole. An uploaded portrait has no entry yet, so it moves
as a whole picture; measuring its face on the device when it is uploaded is the next step.

An avatar from the [designer](Avatar-Designer.md) needs no measuring: its drawing says where everything is.

Eyebrows and gaze do not move on a picture. The preview and the export call the same code.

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
| `frontend/src/lib/avatars/motionTracker.ts` | The tracker interface, and which tracker the studio uses. |
| `frontend/src/lib/avatars/mediapipeTracker.ts` | The MediaPipe tracker: loads its three tasks and reads one picture. |
| `frontend/src/lib/avatars/motionCapture.ts` | Reads a video into a script. |
| `frontend/src/lib/avatars/liveMirror.ts` | Follows the camera: reads each picture once and steadies the values. |
| `frontend/src/lib/avatars/animationLibrary.ts` | Saving, listing, loading and deleting scripts; TalkingHead values for a frame. |
| `frontend/src/lib/avatars/performance.ts` | The Performance clip kind, the clip at a time, visible parts of a frame, the pose of a flat picture. |
| `frontend/src/lib/avatars/emotions.ts` | How each emotion looks, the settings, and the emotion added to a frame. |
| `frontend/src/components/avatars/EmotionControls.tsx` | The emotion settings, for the avatar and for a clip. |
| `frontend/src/lib/avatars/pictureFace.ts` | The lips, eyelids and head of the kit's Cartoon pictures. |
| `frontend/src/lib/avatars/rigPose.ts`, `rigPlayer.ts` | Posing a rigged model from a frame, and drawing it. |
| `frontend/src/lib/avatars/handsInFrame.ts`, `rigFraming.ts` | Keeping the model's hands whole in the shot, and how much of the model its picture holds. |
| `frontend/src/lib/avatars/performer.ts` | The export's presenter at each frame. |
| `frontend/src/lib/avatars/rigStore.ts` | Each avatar's model: the one chosen on this device, or the one its kit picture comes with. |
| `frontend/src/lib/avatars/rigLighting.ts`, `components/avatars/RigLightingControls.tsx` | Lighting presets, limits and each avatar's lighting on this device, and the panel that edits it. |
| `frontend/src/components/avatars/usePresenterPerformance.tsx` | The stage preview's presenter at the playhead. |
| `frontend/src/components/avatars/MotionCapturePanel.tsx`, `LiveMirrorSection.tsx`, `ScriptFigure.tsx` | The panel, the live section and the figure. |
| `frontend/scripts/fetch-mediapipe-models.mjs` | The one-time model download. |

## Not built yet

- Measuring reading speed on the Mac, for videos and live. The cloud test container, with no GPU,
  followed the camera at only 3 pictures a second.
- **Our own tracking model** in place of MediaPipe: started, not in the app yet. See
  [Motion Tracker Model](Motion-Tracker-Model.md).
- **Motion made from the voice by our own model**, which later learns from these recordings: the
  first version is in the app: **Movement comes from** in the Cinema panel. See [Motion Model](Motion-Model.md).
- A model for the Concept AI avatar.
- Lip-sync from the voice blended with a captured face, and a model for the drone.
