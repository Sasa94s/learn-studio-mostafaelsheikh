# Annotations

Annotations are marks drawn over the stage at a time in a lesson's video: callouts, arrows,
lines, rectangles, ellipses, highlights, spotlights, and blur or pixelate boxes that hide
private details. They are PR C of the [Camtasia parity](Camtasia-Parity.md) work and sit on the
lesson video [Timeline](Timeline.md).

_Last reviewed: 2026-12-21._

## Using them

Open **Window → Annotations** on the Stage Canvas. The panel works on the current scene of the
lesson picked in Course & Concepts; a lesson with no scenes shows **Add the first scene**.

- **Playhead:** back to the start, **Play** and a time slider. The stage draws the scene at the
  playhead. While paused, each annotation on screen is drawn finished (no fade, fully
  sketched) so it is easy to place; **Play** shows the fades and sketch motion as they will be
  in the video. Reduced motion always shows the finished look.
- **Add at …:** one button per kind. A new annotation starts at the playhead, lasts 4 s and is
  centred on the stage.
- **List:** every annotation of the scene, back to front, with its start and end. Clicking one
  selects it and moves the playhead to it when it is off screen.
- **Inspector** for the selected one: name, start, duration, fade, opacity, color, fill,
  stroke, sketch motion and its draw-in time, callout text, style (speech bubble, box, pill,
  text only), tail corner and text size, blur strength or block size, and spotlight dimming.
  **Duplicate**, **Bring forward**, **Send backward** and **Delete**.
- **On the stage:** drag an annotation to move it, the corner handle to resize a box, or either
  end of an arrow or line. Arrow keys nudge by 1% (Shift: 5%), Alt + arrows resize, Delete
  removes, Esc deselects. Selecting an annotation clears the layer selection and the other way
  round.

Every change is one step in the timeline's undo history and is saved with the lesson. Owner and
author edit; other roles see the annotations but cannot change them. Like any lesson edit, a
change by anyone but the owner or a reviewer sends a supervised lesson back to
`مولّد بالذكاء الاصطناعي` ([Content Governance](Content-Governance.md)).

## Kinds

| Kind | What it draws | Sketch motion |
| --- | --- | --- |
| Callout | Text in a speech bubble, box, pill or as plain text. Right-to-left text and emoji work; an emoji such as 👨‍💻 counts as one character. At most 280 characters. | No |
| Arrow, Line | A straight line between two points; the arrow has a head at its end. | Yes |
| Rectangle, Ellipse | An outline around an area, with an optional light fill. | Yes |
| Highlight | A highlighter-pen mark (the brand marker yellow) blended over text. | No |
| Spotlight | Dims everything outside the box. | No |
| Blur | Blurs what is under the box. | No |
| Pixelate | Hides what is under the box in blocks. The preview draws a heavy blur under a block grid; the video renderer (PR M) draws real blocks. | No |

Sketch motion draws the outline in, hand-drawn, over its draw-in time. The wobble comes from a
seed made of the annotation's id, so the same annotation looks the same on every frame and in
every export.

## Rules

- **Colors are brand token names** (accent, ink, surface, danger, OK, edge, marker yellow),
  never free hex values, and are drawn from the stage's light or dark tokens. An annotation
  cannot bring blue or purple neon onto the Studio stage.
- **Everything is clamped when it is read:** a box stays on the stage, both ends of a line stay
  on the stage, sizes, strokes, fades and times stay in range, and unknown kinds are dropped.
  Hand-edited data cannot break the stage.
- **Sizes are percent of the stage** (box position and size, stroke, text size, blur), so
  annotations scale with the stage and look the same in 16:9, 9:16 and 1:1.
- At most 200 annotations per scene.

## Data

Each annotation is a clip of kind `annotation` on a track of kind `annotation` in
`lesson.video` ([Timeline](Timeline.md#adding-a-kind-or-a-setting)). The clip holds the timing
(`startMs`, `durationMs`) and its `label` is the annotation's name; the payload holds the rest:

| Field | Meaning |
| --- | --- |
| `kind` | `callout`, `arrow`, `line`, `rectangle`, `ellipse`, `highlight`, `spotlight`, `blur` or `pixelate`. |
| `x`, `y`, `w`, `h` | The box in percent of the stage. For arrows and lines, the line runs from (x, y) to (x + w, y + h). |
| `color`, `fill` | Brand token names; `marker` is the highlighter yellow. |
| `stroke`, `opacity`, `fadeMs` | Stroke width (percent of the stage width), 0.1 to 1, fade in and out in ms. |
| `text`, `calloutStyle`, `calloutTail`, `fontSize` | Callouts only. |
| `sketch`, `sketchMs` | Arrows, lines, rectangles and ellipses. |
| `amount` | Blur radius or block size (percent of the stage width). |
| `dim` | Spotlight only: how dark the rest gets, 0.2 to 0.9. |

Clips on one track never overlap, so annotations on screen together sit on separate
annotation tracks; track order is the stacking order. Adding or moving an annotation uses the
first annotation track it fits on and makes a new one on top when none fits.

## Code

| File | What it holds |
| --- | --- |
| `frontend/src/types/annotation.ts` | `AnnotationPayload` and the flattened `StageAnnotation`. |
| `frontend/src/lib/annotations/annotations.ts` | Cleaning, timing (fade, sketch), geometry and the sketch paths. |
| `frontend/src/lib/annotations/timeline.ts` | The clip and track kind (module augmentation and `registerClipKind`), and the scene edits: add, update, timing, duplicate, restack, remove. Loaded from `lib/timeline/kinds.ts`. |
| `frontend/src/components/annotations/AnnotationLayer.tsx` | Draws the annotations on the stage and handles dragging and keys. |
| `frontend/src/components/annotations/AnnotationsPanel.tsx` | The panel. |
| `frontend/src/components/annotations/SceneAnnotations.tsx` | Connects the layer and the panel to `useStudioScene()`. The layer goes into `StagePreview` through its `overlay` prop. |

## Not in this PR yet

- **Lottie layers** (animated vector files with colors mapped to the theme): a follow-up in the
  same group, since it adds the `lottie-web` dependency.
- **Annotations in the Video Generator Kit** and the exported video: with the renderer (PR M).
- **Keyframed motion** of an annotation (move or scale over time): with keyframes (PR H).
- **Right-click menu** on an annotation and multiple selection of annotations.
