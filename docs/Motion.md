# Motion

Keyframes, behaviors, motion paths, zoom and pan, and SmartFocus: the studio's version of
Camtasia's animations (PR H of [Camtasia Feature Parity](Camtasia-Parity.md)). Motion lives on
the lesson video [Timeline](Timeline.md), so it moves, splits and trims with its clips, and it is
part of the lesson's reviewed content like any other timeline edit.

_Last reviewed: 2026-12-23._

## Where it lives

| File | What it holds |
| --- | --- |
| `frontend/src/types/motion.ts` | The types: `ClipMotion`, `Keyframe`, `LayerBehavior`, `MotionPath`, `CameraClipPayload`, `MotionFrame`, `CursorEvent`. |
| `frontend/src/lib/motion/easing.ts` | Easing curves, including the brand curve `cubic-bezier(0.22, 1, 0.36, 1)` from the Role Lens switch. |
| `frontend/src/lib/motion/keyframes.ts` | Sampling, adding, removing and splitting keyframe tracks. |
| `frontend/src/lib/motion/behaviors.ts` | In, during and out behaviors. |
| `frontend/src/lib/motion/motionPath.ts` | Catmull-Rom paths walked at an even speed, and the path templates. |
| `frontend/src/lib/motion/camera.ts` | Zoom-and-pan clips, the camera at any time, and the stage transform. |
| `frontend/src/lib/motion/smartFocus.ts` | SmartFocus: zoom clips from a cursor track. |
| `frontend/src/lib/motion/layer.ts` | A stage-layer clip's motion: cleaning, sampling and edits. |
| `frontend/src/lib/motion/timeline.ts` | The timeline hookup: module augmentation, the `camera` clip kind, the split and trim hook, scene sampling and scene edits. |
| `frontend/src/components/motion/` | The **Motion** canvas panel and the stage that draws the scene at the playhead. |

## Rules

- **Times are whole milliseconds from the start of the clip** that carries them, so motion moves
  with its clip. A split divides keyframes between the two halves (each half gets a key at the
  cut, so nothing jumps), and trimming a clip's start edge shifts them. Both run through the
  timeline's `registerClipEditHook("motion", …)`.
- **Layer motion is a setting on a stage-layer clip** (`clip.motion`), with three parts that add
  up in this order: keyframes, then the motion path, then the behavior.
- **Moves are in percent of the stage**: `x` of its width, `y` of its height. Scale multiplies
  the layer's size, rotate is in degrees, opacity is 0 to 1. Values are clamped when stored:
  moves -100 to 100, scale 0.1 to 4, rotate -720 to 720, at most 200 keys per property and 32
  points per path.
- **The camera is a track of `camera` clips** (track kind `camera`, named "Camera", added on top
  the first time it is needed). The camera never shows anything outside the stage: a zoom near
  an edge slides inwards. Zoom is 1 to 4.
- **The badge, the lockup and the captions do not zoom.** The content-source badge must always
  be readable, so zoom and pan move the studio wall, the stage layers, imported items and
  annotations only.
- **Motion respects reduced motion.** With **Static** chosen on the stage toolbar the stage shows
  the still frame, as before.
- **Free and local.** Everything is computed in the browser; SmartFocus uses no AI service.

## Keyframes

Each property (Move X, Move Y, Scale, Rotate, Opacity) has its own sorted keys. Between two keys
the value follows the first key's easing: ease in and out (default), brand, ease out, ease in,
linear, spring (with its stiffness, damping and mass), a custom curve (two points, as in CSS
`cubic-bezier`), or hold (jump at the next key). Before the first key and after the last the value holds.

## Behaviors

Ready-made animations for the start, the middle and the end of a clip. They reuse the studio's
animation styles and add a few:

| Phase | Options |
| --- | --- |
| In | None, Fade in, Slide in, Pop in, Fly in |
| During | None, Float, Pulse, Sway |
| Out | None, Fade out, Slide out, Pop out, Fly out |

The in and out phases have their own lengths (0.6 s by default). A behavior is computed, not
turned into keys, so it stays right when the clip is trimmed. A split keeps the in phase on the
left half and the out phase on the right.

## Motion paths

A layer follows a smooth curve through two or more points, given as offsets from its stage
position. The curve passes through every point (Catmull-Rom) and is walked at an even speed, so
the path's easing alone sets how it speeds up and slows down. **Face along the path** turns the
layer to its heading. The selected layer's path is drawn as a dashed line on the stage.

Templates:

| Template | What it does |
| --- | --- |
| Deliver to the card | The drone rises, flies in an arc to just above the diagram card's top-right corner, and flies home. The same corner the canvas's "drone presents" animation style aims at. |
| Swoop in | Comes in from above the stage in a curve and lands in place. |
| Loop | A small loop around its place and back. |
| Wave | Drifts sideways in a gentle wave. |

## Zoom and pan

**Focus on a character**, in an [acted scene](Acted-Scenes.md), is a zoom that goes to a person: the camera
goes in until the frame itself has left the others outside, holds, and comes back. The clip starts on whoever
speaks at the playhead. **Look at the zoomed character** is an option on it, off until it is turned on: the
people picked under it turn their heads and eyes to that person first, and the camera sets off 0.34 s later.
The clip follows the person if the cast or the frame's shape changes (`focus` on the camera clip,
`lib/skits/focus.ts`). A split screen has no camera to move, so it is not offered there.

A camera clip eases the camera to look at a point with a zoom over its **In** time, holds, then
eases back to the whole stage over its **Out** time. **Out** set to 0 holds the zoom until the
next camera clip, which then pans straight from there. Zoom is eased in log space, so zooming in
and out feel even.

## SmartFocus

SmartFocus makes camera clips from a cursor track (from the recording feature, PR F):

1. Clicks and key presses that are close in time (1.5 s) and place (25% of the frame) form one
   focus. Mouse moves alone never zoom.
2. Each focus becomes a camera clip that starts zooming 0.4 s before the first event, holds 1.2 s
   after the last one, and zooms out, or pans straight to the next focus when it comes soon.
3. Running it again replaces only the clips it made (marked `smartfocus`); clips made by hand
   stay, and a SmartFocus clip that would overlap one is left out.

A cursor track recorded in a screen clip is mapped into stage percent with the clip's recording
layout first (`mapTrackToRect`). Until recordings exist, the panel's **SmartFocus (sample
track)** button uses a short built-in track.

## The Motion panel

On the **Stage Canvas**, open **Window > Motion**, or right-click a layer and choose **Motion
(keyframes, path)…**. The panel works on the selected lesson's current scene and the shared
playhead; **Add the first scene** appears when the lesson has none. Every change is one step of
the timeline's undo and redo.

- **Playhead:** play and pause, previous and next keyframe, and a slider with a diamond for each
  key of the selected layer and a bar for each camera clip.
- **Keyframes:** a slider per property shows its value at the playhead; moving it keys that
  property there. The diamond keys the property at its current value. **Key all**, **Delete keys
  here** and the easing of the keys at the playhead.
- **Behavior:** In, During and Out, with their lengths.
- **Motion path:** a template (starting at the playhead) and **Face along the path**.
- **Zoom and pan:** **Zoom here** adds a 3 s camera clip at the playhead; with the playhead on a
  camera clip, **Look at X / Y**, **Zoom**, **In**, **Out** and **Remove this zoom**.
  **SmartFocus** fills the camera track from the cursor track.

## Not yet

- Dragging path points and camera frames directly on the stage; editing is in the panel for now.
- Motion in the video export: the kit and the video export (PR M) will sample the same frames
  with `sampleSceneMotion`.
- Playing the canvas's "drone presents" reveal on the box when a delivery path ends.
