# Templates, Import and Project Files

The Stage Canvas works like a design tool's document: a stage starts from a **template**,
files are **imported** onto it by dropping, pasting or **File > Import**, the whole project
saves as **one file**, and the lesson can be **played** on the canvas before export. The code
is in `frontend/src/lib/stage/` (logic, with tests) and `frontend/src/components/stage/` (the
picker, the import hook and the preview bar).

## Templates

A template is a starting stage: which layers show, where each one sits, and the **zones**
where each layer belongs. **New from template…** (**Whole stage** tab; the template button in the stage toolbar,
the Layers panel, the canvas right-click menu, or `⌘N` in the Mac app's File menu) opens a
gallery with a live thumbnail of each template; **Create** applies it.

| Template | What it gives |
| --- | --- |
| **Lesson frame** | Today's approved lesson frame: presenter on the right, the API text box on the left with the companion drone that presents it, subtitles at the bottom. Stages made before templates existed use it. |
| **Studio dark** and **Studio light**, each with the **real** or the **cartoon** presenter | The four approved lesson frames: the studio photo background, the large text box in the same tone, the lockup and badge inset, the drone at the top right, subtitles at the bottom. They are made of [component templates](#component-templates), so every part can be changed after. |
| **Blank** | An empty stage: every built-in layer hidden, no imported items and no zones. Show layers from the Layers panel or import files. |
| Your own | Templates saved with **Save as template…** (below). Marked "yours" in the gallery, with a delete button. |

Applying a template replaces only the stage layout (positions, shown layers, imported items,
subtitle edge, drone link); looks, lighting, voices and typography stay. Nothing is saved until
**Save Preset**. The template id is kept in `stageLayout.templateId`.

### Component templates

The same dialog has a tab per part of the stage. Picking a card changes **only that part** and the
dialog stays open to change another:

| Part | Templates |
| --- | --- |
| **Background** | Studio dark, Studio light, Brand wall (the drawn wall), and your own (below) |
| **Text box** | Dark box, Light box, Compact box |
| **Lockup and badge** | For dark backgrounds, For light backgrounds, Corners |
| **Presenter** | Real, Cartoon |
| **Drone** | Sphere with the hard hat, crown or graduation cap |

They are also in the right-click menus: **Background** and **Lockup and badge** on the canvas, **Box
template** on the text box. So a light box on the dark studio is two clicks.

- The choice is stored in `stageLayout.components` (`background`, `box`, `chrome`). A missing part
  follows the **Light/Dark** setting, as every stage did before. **Save as template…** keeps them.
- The **Light/Dark** button turns the parts that have their own tone along with the rest, and a batch
  video export does the same for its light and dark treatments.
- **Presenter** changes only what the preview shows and is not stored. No template grants
  `بإشراف مصطفى`: a lesson's badge still comes from its review.
- Over a studio photo, the drawn wall's settings (texture, shelves, plants, blur, key and fill
  light) and the presenter's rim outline do not show; the vignette does.

The two studio backgrounds are in `brand-kit/derived/backgrounds/`. They are the approved lesson
frames with the presenter, box, drone and texts removed on a local machine (LaMa inpainting), so the
wall and the shelves behind the presenter are reconstructed. Code: `lib/stage/componentTemplates.ts`.

### Your own backgrounds

**Background > Browse…** (or **Browse backgrounds…** in the canvas menu) adds an image, SVG or video
from this computer. It goes on the stage at once, filling it behind every layer, and stays in the
gallery marked "yours" for every preset. **Save Preset** keeps it in the preset. Up to 60; the bin
button takes one off the list, and presets that use it keep it.

The list is on this device (`localStorage` key `learn-studio.backgrounds.v1`) with the files in the
asset library; nothing is uploaded, and a `.lstudio` project file carries the background its stage
uses. Image and SVG backgrounds are drawn in video exports; a video background is not yet, so the
export shows the studio background or the wall there. Code: `lib/stage/backgroundStore.ts`.

### Zones

A template (other than Blank) names where each layer belongs: **Portrait**, **Text box (API)**,
**Subtitles**, **Companion drone**, plus the **Top chrome** safe area for the badge and the
lockup. With **Zones on** (the default; toolbar or canvas menu), the stage draws them as dashed
outlines with their names. A layer dragged out of its zone turns its zone red and labels it
"moved out"; right-click the layer and pick **Fit to *template* zone** to put it back. The
Lesson frame's safe areas follow the preset's own `topChromeSafePercent` and
`captionSafeBottomPercent`. Code: `zoneChecks`, `layerAnchor` and `fitToZone` in
`lib/stage/templates.ts`.

Zones also guide moves: a dragged layer snaps to zone edges and centres, and the **X** and **Y**
fields in Parameters keep the layer inside its zone. See
[Smart guides, distances and exact positions](Blueprint-Studio.md#smart-guides-distances-and-exact-positions).

### Your own templates

**Save as template…** (canvas right-click menu, or the Mac app's File menu) names a template
made from the stage as it is now. It keeps where each built-in layer sits, which layers show,
the subtitle edge, the drone link, imported items (a background image or video, a logo) and
the brand lockup setting. Its zones are measured from the visible layers on the stage, with a
3% margin. To change a template's zones or background, change the stage and save it again under
the same or a new name.

Saved templates are kept on this device (`localStorage` key `learn-studio.templates.v1`, with
their files in the asset library) and travel inside project files.

- **Background:** right-click an imported image or video and pick **Use as background**. It
  fills the stage behind every layer, goes to the back, and is not dragged (a press on it draws a
  selection window). **Stop using as background** makes it a normal item again.
- **Logo:** import the logo and place it like any item. **Brand lockup** in the canvas menu hides
  the "Mostafa ElSheikh | Learn" lockup for a template with its own logo; the content-source badge
  (`بإشراف مصطفى` or `مولّد بالذكاء الاصطناعي`) always shows.

## Companion drone and its box

The companion drone **belongs to a box** (`stageLayout.droneLink`): in the Lesson frame it is
the API text box. Right-click the drone and pick **Presents** to link it to another box, an
imported item, or nothing.

- Moving the linked box carries the drone along, keeping its distance.
- The drone leans toward its box, and with zones on a dashed line joins them.
- **Drone presents** is an animation style for a box (Animation panel): the drone flies to the
  box's top-right corner with a lift and a lean, the box opens out from that corner, and the
  drone flies home (3.6 s, once; **Replay** plays it again). It is not offered on the drone or
  the presenter. In the lesson preview, a `concept_cue` segment plays it on the drone's box.

A stored `droneLink` that is missing means the template's link; `null` means none.

## Subtitles on an edge

Subtitles sit on one edge of the stage, **bottom** (default), **top**, **left** or **right**,
and move only along it: sideways on the top or bottom, up and down on a side. Drag them next to
another edge to move them there, or right-click them and pick **Subtitle edge**. They never
reach the centre of the stage:

| Edge | Distance from the edge | Width |
| --- | --- | --- |
| Bottom | 2 to 24% | 40 to 96% |
| Top | from the top chrome line to 24% | 40 to 96% |
| Left, right | 2 to 8% | 20 to 40% |

Stored in `stageLayout.captionEdge`, `captionAlongPercent` (centre along the edge),
`captionBottomPercent` (distance from the edge) and `captionWidthPercent`.

## Import

Import follows the design tools' habits (Adobe XD, Photoshop, Illustrator, Pixelmator):

- **Drag and drop** files anywhere on the app. A "Drop to import" overlay shows while dragging;
  images, SVGs and videos land where they are dropped.
- **Paste** (`⌘V`) a copied image onto the stage.
- **Import…** (`⌘⇧I`, the upload button in the toolbar, the canvas menu, or the Mac app's
  File menu) picks several files at once.

| File | Becomes |
| --- | --- |
| PNG, JPEG, WebP, GIF, AVIF (up to 40 MB), SVG | An image item on the stage |
| MP4, WebM, MOV (up to 1 GB) | A video item, muted and looping; it follows the lesson preview's clock |
| WOFF2, WOFF, TTF, OTF | A font in the font library (owner and author) |
| Preset `.json` | An imported preset, selected at once (owner and author) |
| `.lstudio` | Opens the project (below) |
| PSD, AI, XD, Pixelmator, Sketch, Figma | Refused with a hint to export the layers as PNG or SVG first |

A placed item fits in half the stage at most (never above its own size on a 1920 px stage),
keeps its aspect ratio, and several items cascade from the drop point. Items are layers like
any other: select, drag, resize from the corner (they grow from their centre), arrange, hide,
animate, delete (`⌫` or **Delete** in the menu and the Layers panel). They are stored in
`stageLayout.assets` (id, kind, name, position and width in stage percent, aspect) and in
`layerOrder` as `asset:<id>`.

The files themselves stay **on this device** in the local media store (the Mac app's disk or
the browser's OPFS, by SHA-256, shared with the [media bin](Media-Library.md);
`lib/stage/assetStore.ts` maps asset ids to hashes and moves files an older build kept in
IndexedDB); presets only keep the reference, so they
stay small and no paid storage is used. A preset opened on another device shows a placeholder
until the project file brings the files along.

## Project files

A whole project saves as **one file** with the extension **`.lstudio`**: a zip (as `.xd` and
`.sketch` files are) with `project.json` (the preset, the template it uses, and the list of
files) and the imported files under `assets/`.

- **Save Project As…** (`⌘⇧S`, or the Mac app's File menu) downloads `<slug>_v<version>.lstudio`.
  In the Mac app a save dialog asks where.
- **Open Project…** (`⌘O`), or drop a `.lstudio` file on the app, puts the files in this device's
  asset library, adds the template to your templates, and imports the preset (owner and author).

`lib/stage/projectFile.ts` checks the format and version (a newer file asks to update the app)
and only reads files under `assets/`. The extension is `PROJECT_EXT` in that file; `.lstudio` is temporary and may change.

## Lesson preview

**Preview** in the stage toolbar (or `K`, or **Play Preview** in the Mac app's File menu) plays
the selected lesson's video on the canvas: its script segments in time, each segment's spoken
text as the subtitles, its drone cue as the drone's motion, and the layers' animation styles.
Without a selected lesson it plays the sample lesson.

The bar above the status bar has back to start, play and pause, stop, the time, the video
picker (when the lesson has several video concepts) and a timeline with a block per segment
(click one to jump to it, drag to scrub, arrow keys step). The current segment's shot code,
drone cue and visual note show on the right.

| Drone cue | Drone in the preview |
| --- | --- |
| `calm_idle` | Its idle hover |
| `intro_lens_pulse`, `lens_switch_preview` | Pulse |
| `subtle_nod` | Float |
| `concept_cue` | Presents its box (or the box fades in when the drone has none) |

One-shot styles (fade in, slide in, drone presents) play when the first segment starts and hold
after. There is no audio yet: voice rendering is a separate step in the
[AI Media Plan](AI-Media-Plan.md). Code: `lib/stage/playback.ts` and
`components/stage/PlaybackBar.tsx`.
