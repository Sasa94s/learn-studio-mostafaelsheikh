# Visual Effects

The studio's visual effects (Camtasia parity, [PR I](Camtasia-Parity.md#visual-effects-animations-and-transitions)):
color adjustment, filters, blur, colorize, background removal, rounded corners, borders,
device frames, drop shadows, reflections and animated backgrounds. They run in the browser and
the Mac app, fully offline, and are saved as data in the preset (and on timeline clips), so
the same preset always draws the same way.

## Using the Effects panel

Open **Window > Effects**, or right-click a layer on the stage and pick **Effects…**.

1. Pick the **Layer** (Diagram card, Presenter, Companion drone or Captions). The number next to
   a layer is how many effects are switched on.
2. Choose an effect in **Add an effect…** and press **Add**. Picture effects are listed first,
   then edge and frame effects.
3. Each effect has a switch, **Move up**, **Move down**, **Remove** and its own settings. Changes
   show on the stage at once and are saved with the preset (**Save Preset**).
4. **Remove all** clears the layer.
5. **This clip only** appears when the timeline has a clip of the selected layer at the playhead.
   Its effects are drawn after the layer's effects, only while that clip plays, and are undone
   with ⌘Z like other timeline edits.
6. **Animated background** sets a motion for the stage wall, its speed, intensity and color.
   **Theme accent** goes back to the theme's accent color.

Owner and author can edit effects; other roles see the panel read-only.

## Effects

Effects apply in stack order. Picture effects change the layer's pixels; edge effects change its
outline and are applied around the finished picture, so a grayscale filter never greys the
device frame.

| Effect | Group | Settings | How it is drawn |
| --- | --- | --- | --- |
| Color adjust | Picture | Brightness, contrast, saturation (0 to 200 %), hue (−180° to 180°), temperature (cool −100 to warm 100) | CSS filters; temperature is an SVG color matrix |
| Filter | Picture | Look (grayscale, sepia, vintage, warm, cool, noir, faded, vivid, invert), amount | CSS filters |
| Blur | Picture | Radius 0 to 24 px | CSS `blur()` |
| Colorize | Picture | Color, amount | SVG color matrix: luminance times the color |
| Remove background | Picture (presenter only, one per layer) | Green screen (screen color, tolerance, edge softness, spill suppression) or AI (edge softness) | Canvas pixels; see below |
| Rounded corners | Edge (one per layer) | Radius 0 to 50 % | `border-radius` and clipping |
| Border | Edge (one per layer) | Width 1 to 24 px, color | CSS border |
| Device frame | Edge (one per layer) | Laptop, monitor, tablet, phone or browser window; dark or light finish | Drawn in CSS, no image files |
| Drop shadow | Edge | Offset X and Y, blur, color, opacity | CSS `drop-shadow()`, which follows the layer's shape |
| Reflection | Edge (one per layer) | Opacity, gap | `-webkit-box-reflect` (Chrome, Safari, the Mac app; Firefox shows no reflection) |

A layer holds at most 12 effects.

## Background removal

- **Green screen** keys out the screen color in YCbCr chroma, so the screen's shadows key out
  too. Tolerance sets how far from the screen color still counts as background, edge softness
  sets the soft band, and spill suppression pulls the screen color out of kept edge pixels.
- **AI** runs MediaPipe's selfie segmenter (Apache-2.0) in the browser, **with no network**.
  Everything ships with the app: the library is bundled from the pinned npm package
  `@mediapipe/tasks-vision` 1.5.0, its WebAssembly (about 14 MB) is copied into
  `frontend/public/vendor/mediapipe/wasm/` by `frontend/scripts/copy-mediapipe.mjs` before
  `npm run dev`, `npm run build` and `npm run build:static` (so the Mac app has it too), and the
  model (about 250 KB) is committed in `frontend/public/vendor/mediapipe/models/` with its
  source and SHA-256 in `NOTICE.txt`. Nothing is uploaded, and the code loads only on the first
  AI removal. `NEXT_PUBLIC_MEDIAPIPE_WASM_URL` and `NEXT_PUBLIC_MEDIAPIPE_SELFIE_MODEL_URL`
  can point elsewhere ([Configuration](Configuration.md)).
- Today it works on the presenter's image (an uploaded portrait or a kit image). Images are
  processed at up to 1280 px on the longer side and cached per setting. If removal fails, the
  original image stays on stage and the panel says why.
- Recorded camera video (PR F) uses the same functions frame by frame
  (`removeBackgroundFromFrame`).

## Animated backgrounds

Soft drift, Aurora, Waves, Bokeh and Grid, drawn in CSS over the studio wall and under every
layer. Speed runs from 0.25x to 2x and intensity from 0 to 1. With **Static** on, or when the
system asks for reduced motion, the background holds its first frame.

## Brand rules

- Blue or purple colors in a shadow, border, colorize or background are drawn only when the
  preset allows neon (the Concept theme or an avatar with the neon palette). Otherwise the stage
  draws a brand color instead (black shadow, edge-grey border, accent colorize and background)
  and the panel lists a warning. The color you picked is kept, so switching to a neon theme
  shows it.
- Device frames are drawn in CSS from neutral greys; nothing is added to or taken from
  `brand-kit/original/`.
- The lockup and the content-source badge take no effects.

## Data

Effects are stored in `preset.effects`:

```json
{
  "layers": {
    "diagram": [
      { "id": "device-frame-1", "kind": "device-frame", "enabled": true, "device": "laptop", "finish": "dark" },
      { "id": "shadow-1", "kind": "shadow", "enabled": true, "offsetXPx": 0, "offsetYPx": 14, "blurPx": 24, "colorHex": "#000000", "opacity": 0.4 }
    ]
  },
  "background": { "motion": "bokeh", "speed": 1, "intensity": 0.8 }
}
```

Every read cleans the data: unknown effects and keys are dropped, numbers are clamped to their
ranges, single-kind effects keep their first copy, and background removal stays on the
presenter. A preset with no effects has no `effects` key. The FastAPI back end stores the field
as it is.

On the [timeline](Timeline.md), every clip can carry `effects` (an `EffectStack`), added through
the timeline's `ClipExtensions` in `frontend/src/lib/effects/timeline.ts`. A stage-layer clip
draws the preset's stack for its layer first, then its own. Effects hold no times of their own,
so splits and trims copy them unchanged.

## Code

| File | What it does |
| --- | --- |
| `frontend/src/types/effects.ts` | Effect, stack and background types. |
| `frontend/src/lib/effects/effects.ts` | Effect kinds, ranges, cleaning, stack edits, CSS and brand warnings. |
| `frontend/src/lib/effects/backgrounds.ts` | Animated backgrounds. |
| `frontend/src/lib/effects/chromaKey.ts` | Pure pixel functions: chroma key and mask. |
| `frontend/src/lib/effects/removeBackground.ts` | Browser image processing and the MediaPipe loader. |
| `frontend/scripts/copy-mediapipe.mjs`, `frontend/public/vendor/mediapipe/` | The bundled WebAssembly (copied, not committed) and model (committed). |
| `frontend/src/lib/effects/deviceFrames.ts` | Device frame shapes. |
| `frontend/src/lib/effects/timeline.ts` | `clip.effects` and the effects at the playhead. |
| `frontend/src/components/effects/` | `EffectLayer` (draws a stack), `DeviceFrame`, `SceneStagePreview` (stage plus clip effects). |
| `frontend/src/components/blueprint/EffectsPanel.tsx` | The panel. |

Tests: `frontend/src/lib/effects/effects.test.ts` and `backend/tests/test_effects.py`.

Timed effects (camera moves, `.cube` looks, grain, glow, lower thirds, particles) are clips on the
timeline: see [Cinematic Animation](Cinematic-Animation.md).

## Not yet

- Effects that change over time (keyframes) come with PR H.
- Background removal on recorded video comes with recording (PR F).
