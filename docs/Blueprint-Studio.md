# Blueprint Studio

A **blueprint preset** describes how every AI video for a lesson should look and sound: the
two presenters, the set, the dialogue style and the companion drone. The Blueprint Studio edits
presets, previews them, and exports them as [Video Generator Kits](Video-Generator-Kit.md).

## One schema for everything

`shared/blueprint-schema.json` is the single source of truth for the 5 domains. It lists every
field with its label, input kind, range or options, unit, guardrail and contrast rules, grouped
the way the editor shows them. It is read by:

- the parameter inspector (`frontend/src/components/blueprint/SchemaField.tsx`), which renders
  every field from it;
- the guardrail engine (`frontend/src/lib/blueprint/schema.ts`);
- both kit builders, which write every field into a prompt's parameter sheet
  (`frontend/src/lib/bundle/compile.ts` and `backend/app/services/bundle_builder.py`);
- the [Blueprint Parameter Reference](Blueprint-Parameter-Reference.md), generated from it.

TypeScript types for presets live in `frontend/src/types/blueprint.ts` and the Pydantic model
in `backend/app/models/blueprint.py`. A test (`schema.test.ts`) fails if the schema and the
shipped presets disagree: every preset field must be in the schema and every schema field in
the presets.

**To add or change a parameter:** edit the schema, the TypeScript type, both master presets in
`frontend/src/lib/defaults.ts`, then run both test suites, regenerate the golden fixture if the
kit output changes ([Testing](Testing.md)), and regenerate the reference page with
`python3 scripts/docs/blueprint_reference.py`.

## The 5 domains

| # | Domain (preset key) | Parameters | Covers |
| --- | --- | ---: | --- |
| 1 | Primary Char 3D (`primaryChar`) | 31 | Mostafa's stylized 3D likeness: face, skin and render target, wardrobe, camera framing, rig and performance, badge. |
| 2 | Secondary Cartoon AI (`secondaryChar`) | 17 | The cartoon 3D adult-educator avatar used for AI-generated lessons, and what it inherits from the primary. |
| 3 | Background (`background`) | 20 | Theme export mode, brand-token lock, set dressing, lighting, lens and the safe zones for diagrams, captions and top chrome. |
| 4 | Dialogue Theme (`dialogueTheme`) | 23 | Register and persona, pacing, fonts and direction, captions, diagram cards, badge placement, audio path and lip-sync. |
| 5 | Drone Design (`droneDesign`) | 28 | The Role Lens companion drone: lens, body, placement, motion, synced brand-kit motion and accessibility fallbacks. |

All 119 parameters, with their ranges and rules, are on the
[Blueprint Parameter Reference](Blueprint-Parameter-Reference.md).

## Guardrails

Some fields are not free to change. The schema marks them two ways:

- **`guardrail`**: `equals` pins a value (for example the primary badge is always `بإشراف مصطفى`), `max`
  or `min` caps a number (for example `exaggerationCap` is at most 0.25).
- **`readOnly`**: the value comes from the shipped master preset, such as the drone's synced
  brand-kit motion (`switchTransitionMs` 330, its easing and origin).

`applyGuardrails(preset, canonical)` forces every such field back to its required value and
returns the list of fields it had to change. It runs:

- on every edit in the inspector, so a locked field cannot be moved;
- when presets are loaded or saved (`normalizePreset`), which also fills fields missing from
  older saved presets;
- again in both kit builders, right before any file is written.

The locked fields and why they are locked are listed on
[Brand and Guardrails](Brand-and-Guardrails.md).

## Contrast checks

Color fields can carry `contrastAgainst` (the brand colors they sit on) and `minContrast`
(3:1 when not set). Next to each such color, the inspector shows its WCAG contrast ratio
against each background as **Pass** or **Fail**. `contrastAdvisory` fields (the garment colors)
show **Low** instead of **Fail**, as a warning. Any color that reads as blue or purple gets an
**Off-palette blue/purple** badge, because blue and purple neon is off-brand in the Studio
theme (see [Themes](#themes) for the neon palette setting).

## Stage editor

`StagePreview.tsx` draws a 16:9 frame from the active preset: brand-token background, the
avatar on stage, the production kit's drone for the active lens, the diagram card, captions,
lockup and content-source badge. The stage toolbar switches:

- **Theme:** light or dark brand tokens.
- **Presenter:** Primary 3D (`بإشراف مصطفى`) or Cartoon AI (`مولّد بالذكاء الاصطناعي`).
- **Motion:** animated, or the static reduced-motion frame.
- **Zones:** outlines the template's zones (portrait, text box, subtitles, drone, top chrome); on by default. See [Templates, Import and Project Files](Templates-and-Projects.md#zones).
- **Template**, **Import** and **Preview:** start the stage from a template, import files, and play the lesson on the canvas (see [Templates, Import and Project Files](Templates-and-Projects.md)).

The toolbar's last button opens it **full screen**; text and boxes scale with the stage.

What the stage shows:

- **Presenter:** the portrait of the avatar on stage (see [Avatar library](#avatar-library)),
  cropped by the avatar's framing, with the wardrobe color under it and the rim light from the
  primary domain. The AI avatar uses the same frame with a stylized filter. When no portrait
  has been uploaded, a neutral silhouette says **Portrait missing** and names the file; the
  studio never invents a face.
- **Drone:** `frontend/public/brand-kit/derived/drone/drone-<lens>.svg` from the production kit,
  shown unchanged except that the preview picks its light or dark colors, applies the preset's
  shell color, and lets the drone domain's hover drive the motion.

The preview warns when the drone is closer to the presenter's head than
`minHeadClearancePercent`, when a color is off-palette blue or purple, and when the portrait
is missing.

### Selecting, dragging and resizing

Owners and authors (`blueprint:write`) can edit the stage directly. Every box is a **layer**:
diagram card, presenter, drone, captions, and any imported image, SVG or video.

- **Hover** a box to see its outline; **click** to select it. The Parameters panel opens the box's
  domain tab and rings the parameters that move it. Hovering one of those parameters in the
  inspector outlines its box on the stage.
- **Drag** a selected box to move it, and drag its **corner handle** to resize it. With the
  stage focused, arrow keys nudge the selected box by 1% (Shift: 5%), Alt with arrows resizes,
  and Esc deselects.
- Every move is written to a preset field and **clamped to that field's schema range**, then
  the guardrails run again, so dragging cannot leave the brand's safe framing:

| Layer | Move writes | Resize writes |
| --- | --- | --- |
| Presenter | `primaryChar.subjectCenterXPercent`, `eyeLineYPercent` | `primaryChar.focalLengthMm` |
| Drone | `droneDesign.anchorXPercent`, `anchorYPercent` | `droneDesign.scalePercentOfFrame` |
| Diagram card | `background.diagramZoneXPercent`, `stageLayout.diagramTopPercent` | `background.diagramZoneWidthPercent` |
| Captions | `stageLayout.captionAlongPercent` along their edge; dragged next to another edge, `captionEdge` | `stageLayout.captionWidthPercent` |
| Imported item | `stageLayout.assets[].xPercent`, `yPercent` | `stageLayout.assets[].widthPercent` (grows from the centre) |

### Smart guides, distances and exact positions

Moving a layer follows the same keys as Figma, Adobe XD and Photoshop
(`frontend/src/lib/stage/snap.ts`):

| While dragging | What happens |
| --- | --- |
| Nothing held | **Smart guides**: the layer's left, centre and right (top, middle and bottom) snap to the stage's edges and centre, to the other layers and to the template's zones, and a red line shows each match. The stage's centre lines are drawn in the accent colour. |
| **Shift** | Moves along one axis only, the one you moved more (X or Y). |
| **⌘** (Mac) or **Ctrl** | Moves freely without snapping, and shows the distances. |
| **Alt** / **Option** | Shows the distance in video pixels from the layer to the stage edges, or to the nearest layer in each direction. Holding Alt with one layer selected shows them without dragging. |

Snapping is on by default; turn it off with **Snap to guides** in the empty-canvas right-click
menu. Distances are in pixels of the exported video (1920 wide), whatever the zoom.

With one layer selected, **Position** at the top of the Parameters panel shows its **X** and
**Y** (the top-left corner, in video pixels) and its size. Type a value and press Enter, or use
the arrow keys (1 px, Shift: 10 px). Values stay inside the layer's template zone (or the
stage when there is no zone), and each layer also stops at its own parameter's range from the
table above. Subtitles on the bottom or top edge only take X, and on a side only Y, so they stay
on their edge.

Moving the box the drone belongs to (`stageLayout.droneLink`, the text box in the Lesson frame) moves the drone too. Subtitles stay on their edge and never reach the centre; see [Subtitles on an edge](Templates-and-Projects.md#subtitles-on-an-edge).

Positions with no domain field live in `preset.stageLayout`, outside the 5 domains, so they
do not change the prompts. The logic is in `frontend/src/lib/stage/layout.ts`.

### Canvas and panels

The Blueprint Studio is the **Stage Canvas** tab, laid out like a video or photo editor: the
stage is the base of the view, panels sit in **docks** at its sides (as in Premiere Pro, After
Effects and Photoshop) or float over it, the timeline is docked under it or at a side, and a **workspace**
picks the arrangement for the kind of work.

- **Canvas** (`frontend/src/components/blueprint/BlueprintStudio.tsx`): a dotted canvas filling
  the window under the top bar. **Fit** sizes the stage to the free space between the side docks
  (for 16:9, 9:16 and 1:1 frames), so closing or folding panels makes the stage bigger. A
  floating panel parked within 40% of the width from an edge also keeps the stage clear of it;
  panels further in float over the stage, and floating panels give up their room when they
  would leave the stage less than 30% of the width (the docks always keep theirs). The toolbar wraps onto a second row when space is tight.
  See [Canvas navigation](#canvas-navigation) for pan and zoom.
- **Stage toolbar** at the top, centred in the free space: the **Select** (V) and **Hand** (H)
  tools, theme, drone style, light or dark,
  Primary 3D or Cartoon AI, animated or static, safe zones and full screen.
- **Options bar** under the stage toolbar: the common settings of what is selected, in one row,
  as in Photoshop's options bar and Office's Home ribbon. See [Options bar](#options-bar).
- **Status bar** at the bottom: the selection hint or the latest message, and the zoom
  (**−**, the zoom level, which goes to 100% when clicked, **+** and **Fit**).
- **Side docks** (`frontend/src/components/workspace/SideDock.tsx`): a column at the left and
  right edges holding **groups of tabbed panels**, one frame per group stacked top to bottom.
  - Click a tab to bring it to the front; **×** on a tab closes it, and the Window menu opens it
    again in the same group. Double-click the tab row to fold the group to its tabs (Photoshop).
  - **Drag a tab** onto another group's tab row to join that group, between two groups (or into
    an empty spot of a dock) to make a new group there, or out onto the canvas to float it.
    A highlight shows where it will land. The float button on a group floats its front tab.
  - Drag the dock's inner edge to resize it (240 to 640 px), and the line between two groups to
    share their height differently.
  - **Collapse to icons** (`«`/`»` on the dock's first tab row) folds the dock into a strip of
    icons; clicking an icon opens that panel beside the strip, and Esc or a click elsewhere
    closes it, as in Photoshop.
- **Floating panels** (`frontend/src/components/workspace/FloatingPanel.tsx`): a panel that is
  not docked is a window over the canvas. Move it by its title bar (or arrow keys on a focused
  title bar, Shift for bigger steps), resize it from any edge or corner, minimize it to its title or
  hide it. Clicking a panel brings it to the front. A panel is anchored to the nearer side, so one
  parked on the right stays on the right when the window gets wider. **Dock it** by dropping it
  on a dock's tab row, into a dock, or within 56 px of the canvas's left or right edge (Premiere
  Pro's drop zones), or with the **dock left** and **dock right** buttons in its title bar.

#### Window controls

Every panel, the timeline and the media boxes have the same buttons
(`frontend/src/components/workspace/WindowButtons.tsx`). Pressing a button again undoes it.

| Button | What it does | Key |
| --- | --- | --- |
| **Minimize** | A floating panel folds to its title, a docked group to its tabs, the timeline to its header (a narrow strip at a side), a dialog to a small bar in the corner. | |
| **Maximize** | Fills the canvas (a dialog fills the window). The panel stays open and keeps its work; nothing is loaded again. | `` ` `` |
| **Full screen** | Fills the whole screen. | ``Ctrl+` `` |

The keys act on the panel under the pointer, as in Premiere Pro, or else on the one with the
keyboard focus; they do nothing while you type. **Esc** goes back from both, and calls off a drag
or a resize that is under way. A maximized or full-screen panel is not saved with the layout, so
the studio always opens with its panels in place.

**Media boxes** are pictures you can watch bigger: the camera and screen checks, the script
reader's self view, a take in the review, the motion mirror and the live pictures
(`MediaBox.tsx`). The take review, the takes of a caption and the bigger dialogs (`WindowFrame.tsx`, `Modal` with `wide`)
have the buttons too. See [Recording](Recording.md#bigger-and-smaller-pictures).

For code: `useWindowMode` holds a window's state and full screen, `fullScreen.ts` is the only place
that asks the browser for full screen (one step at a time, as macOS needs; see [Mac App](Mac-App.md)), `ResizeHandles` gives grips on
every edge, `lib/workspace/windows.ts` has the size rules, and `remember.ts` keeps sizes in this
browser's localStorage under `learn-studio.windows.v1`. A dialog that listens for Esc itself
checks `mediaBoxIsBig()` and `pointerIsTracked()` first, so Esc shrinks a picture or calls off a
drag before it closes the dialog.

#### Workspaces

A workspace is a saved arrangement of the panels for one kind of work, like Premiere Pro's
Editing, Color and Audio workspaces, Photoshop's Essentials and Photography, or DaVinci Resolve's
pages (`frontend/src/lib/workspace/workspaces.ts`). Pick one from the **Workspace** button in the
top bar, with `Alt+Shift+1` to `Alt+Shift+6`, or from the Mac app's **Window ▸ Workspaces**.

| Workspace | Left dock | Right dock | Timeline |
| --- | --- | --- | --- |
| **Edit** (first) | Preset & export + Media bin; Layers | Parameters + Effects | Open |
| **Design** | Layers; Preset & export + Avatars | Parameters; Effects + Motion | Folded |
| **Record** | Media bin | Recording + Live stream; Cursor effects + Motion capture | Open |
| **Audio** | Media bin | Audio + Voices; Captions | Open, taller |
| **Review** | Layers + Versions | Review + Interactions; Captions | Open |
| **Export** | Preset & export | Video export; Cloud storage | Folded |

"+" joins tabs of one group; ";" starts the next group. Each workspace keeps your changes when
you switch away and back, as Premiere Pro does; **Reset to saved layout** brings back its saved
arrangement. **Save as new workspace…** keeps the current arrangement under a name; a saved one
can take later changes (**Save changes to "…"**) or be deleted. Workspaces are kept in this
browser's localStorage under `learn-studio.workspaces.v1`. Layouts saved before the docks
existed open in Edit.

| Panel | Alt key | Holds | In the Edit workspace |
| --- | --- | --- | --- |
| Preset & export | 1 | Preset picker, Save Preset, Clone Version, both kit exports | Tab, left dock |
| Layers | 2 | Stage layers, front first: show or hide, bring forward or send backward (`stageLayout.layerOrder`, `stageLayout.hiddenLayers`). The lockup and badge are always on top. | Left dock |
| Parameters | 3 | The 5-domain inspector; on Primary and Secondary, the avatar strip with **Browse portrait…** | Front tab, right dock |
| Animation | 4 | The [animation style](#animation-styles) of the selected layer (also in the [options bar](#options-bar)) | Closed |
| Typography | 5 | The font library and every text setting (see [Typography and fonts](#typography-and-fonts)); the common ones are in the [options bar](#options-bar) | Closed |
| Avatars | 6 | The [avatar library](#avatar-library) | No |
| Voices | 7 | The voice library (owner only, `voice:manage`) | No |
| Versions | 8 | The [version diff viewer](#presets-versions-and-diffs) | No |

The **Window** menu in the top bar (`frontend/src/components/workspace/WindowMenu.tsx`) shows
and hides each panel, and has **Show all panels**, **Close all panels**, **Hide interface
(canvas only)** (`Ctrl+\` or `⌘\`, which keeps the list of open panels for when it comes back),
**Timeline at the bottom**, **on the left** or **on the right**,
and **Reset workspace to saved layout**. Opening a panel that is docked behind another tab brings
it to the front instead of closing it. The Mac app has the same items in its menu bar **Window**
menu, which sends them to the page (see [Mac App](Mac-App.md)). The layout (open panels, side
docks and their groups with their heights, the timeline's edge and size, floating positions, sizes, front-to-back order) is saved in the browser's localStorage under
`learn-studio.workspace.v1`; it is a view setting, so it is not part of the preset or synced.
The panel list and layout logic are in `frontend/src/lib/workspace/panels.ts`.

### Canvas navigation

The canvas moves like Adobe XD, Photoshop, Illustrator or Pixelmator
(`frontend/src/components/workspace/useCanvasView.ts`, `frontend/src/lib/workspace/viewport.ts`):

| Do this | To |
| --- | --- |
| Hold **Space** and drag | Pan the view; the pointer turns into a hand |
| Tap **Space** | Play or pause the timeline from the playhead ([Studio Guide](Studio-Guide.md)) |
| **H** (Hand tool), then drag; **V** goes back to Select | Pan without holding a key |
| Drag with the **middle mouse button** | Pan from anywhere |
| Scroll, or two fingers on a trackpad (Shift + scroll for sideways) | Pan |
| **Ctrl** or **⌘** + scroll, or pinch on a trackpad | Zoom toward the pointer |
| `⌘ +` / `⌘ −` (Ctrl on Windows) | Zoom in or out a step (5% to 800%) |
| `⌘ 0` or `Shift 1` | Zoom to fit |
| `⌘ 1` or `Shift 0`, or click the zoom level | Actual size (100%) |

Zoom is the drawn stage against the video's real width (1920 px for 16:9, 1080 px for 9:16 and
1:1), so 100% shows the frame pixel for pixel. **Fit** follows the free space as panels open
and close; any other zoom or pan stays where you put it, and at least 80 px of the stage always
stays on the canvas. Keys are ignored while you type in a field, and scrolling over a panel
scrolls the panel. In the Mac app the **View** menu holds the zoom items with the same keys.

### Multiple selection

- **Drag on empty canvas** (or the stage background) to draw a **selection window**; every
  layer it touches is selected. Hold **Shift** or **⌘** while dragging to add to the selection.
- **Shift-click** or **⌘-click** a layer to add it to the selection or take it out.
- **Drag any selected layer** to move all of them together, as one edit; arrow keys move them
  together too. The resize handle shows only when one layer is selected.
- `⌘ A` selects every visible layer; **Esc** clears the selection.
- With several layers selected, the panels follow the last one selected.

### Right-click menus

Right-click any layer on the stage, or empty canvas, for its options
(`frontend/src/components/workspace/ContextMenu.tsx`). Arrow keys move through a menu, Right
opens a submenu, and Esc closes it. A menu is drawn above the whole page, and one taller than the
window scrolls, so nothing covers an option however long the list grows.

| Right-click on | Options |
| --- | --- |
| **Presenter** | **Change avatar…** (a picker with the Real and Cartoon avatars; a pick in the same section goes on stage at once, a pick in the other section first shows the confirmation that lists what changes), **Acting style** (how the character moves while it speaks, see [Acting styles](Cinematic-Animation.md#acting-styles)), **Preview the Real/Cartoon avatar**, **Open avatar library** |
| **Companion drone** | **Drone style**, **Presents** (the box it belongs to) and **Role lens** submenus |
| **Captions** | **Subtitle edge** (bottom, top, left, right) |
| **Diagram card**, **Captions** | **Text style…** (opens Typography for that layer) |
| A layer with a template zone | **Fit to *template* zone** |
| **Imported item** | **Use as background** / **Stop using as background**, **Animation…**, arrange, **Hide layer**, **Delete** (`⌫`) |
| Every layer | **Edit parameters**, **Animation…**, **Bring to front** (`⇧]`), **Bring forward** (`]`), **Send backward** (`[`), **Send to back** (`⇧[`), **Hide layer** |
| Several selected layers | Arrange the group, **Hide N layers**, **Delete imported items**, **Select none** |
| Empty canvas | **Snap to guides** (on or off), **Change template…**, **Save as template…**, **Import…**, **Play preview**; zoom in, out, to fit and to 100%; Select and Hand tools; **Select all layers**; **Show hidden layers**; dark preview, animated, template zones, **Brand lockup** and full screen; **Show all panels**, **Hide interface**, **Reset panel layout** |

Options that change the preset are disabled for roles that cannot edit it. The `[` and `]` keys
arrange the selected layers without the menu.

### Options bar

Under the stage toolbar, the **options bar** (`frontend/src/components/stage/OptionsBar.tsx`,
helpers in `frontend/src/lib/typography/optionsBar.ts`) shows the common settings of what is
selected, the way Photoshop's options bar follows the tool and Office's Home ribbon keeps the
Font and Paragraph groups in one row. Text and animation styles need no side panel, so the Edit
and Design workspaces no longer dock Typography and Animation; the Window menu still opens them.

- **Text:** which text the bar edits. Selecting the diagram or captions box picks its text; with
  any other selection it keeps the last one, and the list also reaches the lockup and the badge.
  A dot marks texts that have their own style.
- **Font** menu (as in Office's font list): _Preset default_, then the library grouped as Arabic,
  Latin and Monospace, each font drawn in its own face.
- **Size** in % of the layer's own size, with **−** and **+** in 5% steps (Office's Grow and
  Shrink Font), then **weight** and **Bold**.
- **Paragraph:** align to the start, centre or end, line height, letter spacing and direction
  (Auto, RTL, LTR). The lockup and badge keep these and their colors on brand, as in the panel.
- **Color**, the contrast and blue/purple **warning** sign, **Reset to brand** and **Fonts…**,
  which opens the Typography panel to add fonts from a file or a link.
- **Animation** of the selected layer: picking a style previews it on the stage, then **Apply**,
  **Revert** and **Replay**, as in the Animation panel.

The bar edits the same `preset.typography` and `stageLayout.animations` as the panels, so either
can be used. It hides in full screen and with the whole interface hidden (`Ctrl/Cmd+\`).

### Animation styles

Select a layer (in **Layers** or on the stage) and pick its animation style in the [options bar](#options-bar) or the **Animation** panel: **Idle** (default), **None**,
**Float**, **Pulse**, **Fade in**, **Slide in** or **Drone presents** (boxes and imported items: the companion drone flies to the box and opens it, see [Companion drone and its box](Templates-and-Projects.md#companion-drone-and-its-box)). The stage plays the choice right away as a
preview; **Apply** keeps it (`stageLayout.animations`), **Revert** drops it and **Replay**
plays one-shot styles again. Idle is each layer's own calm loop: the drone's hover from the
drone domain, a slow breathe for the presenter, and still cards and captions. Static mode and
the system's reduced-motion setting turn all of them off.

## Typography and fonts

The **Typography** panel (`frontend/src/components/blueprint/TypographyPanel.tsx`,
`frontend/src/lib/typography/`) styles the four text layers on the stage: **Captions**,
**Diagram card**, the **Lockup** (Mostafa ElSheikh | Learn) and the **Content-source badge**.
Selecting the diagram or captions box on the stage opens its style. The common settings are
also in the [options bar](#options-bar) over the stage, which is the quicker way to style text.

- **Typeface:** _Preset default_ uses the dialogue theme's brand fonts. Otherwise pick a font
  from the library, grouped as Arabic, Latin and Monospace, each with a sample line. The
  chosen font goes first in the layer's font stack, with the brand fonts after it as fallback.
- **Style:** size (0.6x to 2x the layer's default), weight (400 to 800), line height (1 to 2.2),
  letter spacing (-0.05em to 0.2em), alignment, direction and text color. **Reset to brand**
  drops the layer's overrides.
- **Brand layers:** the lockup and badge change only typeface, size and weight; their colors
  stay on brand.
- **Warnings:** a text color under 4.5:1 contrast on the caption box or on the light or dark
  card, and blue or purple text, are flagged.
- Overrides are saved in `preset.typography`, outside the 5 domains, so prompts and the golden
  fixture do not change. An empty style removes the layer's entry.

### Font library

- **Brand fonts:** IBM Plex Sans Arabic, Plus Jakarta Sans and JetBrains Mono. Read-only, the
  defaults, and loaded by the app layout from the app itself (`@fontsource` packages), so they
  work offline.
- **Catalog:** Cairo, Readex Pro, Tajawal, Almarai, Noto Kufi Arabic, Noto Naskh Arabic,
  IBM Plex Sans, Inter, Manrope, IBM Plex Mono and Fira Code, read-only. They ship inside the
  app (`lib/typography/bundledFonts.ts`) and load when first used, with no network.
- **Add from link** (needs the network): a direct `https` link to a `.woff2`, `.woff`, `.ttf` or `.otf` file, or a
  stylesheet link from `fonts.googleapis.com`, `fonts.bunny.net` or `api.fontshare.com`. The
  family name comes from the stylesheet link when left empty.
- **Upload font file:** `.woff2`, `.woff`, `.ttf` or `.otf` up to 520 KB. The browser checks the
  file's first bytes and stores it as a `data:font/...` URL with the font entry.
- The studio loads a font before adding it, so a link that does not work is refused. Owner and
  authors (`preset:manage`) add and delete fonts; everyone on staff can use them. Family names
  are limited to letters, digits, spaces, dashes and underscores so they are safe in CSS.

## Themes

A theme is a collection that goes together: a real presenter, a cartoon avatar, a drone style,
a badge style and a palette (`frontend/src/lib/themes/`). Each track (course) picks one in the
**Track theme** menu of Course & Concepts (`course.themeId`); the stage shows the selected
lesson's track theme, and the **Theme** menu above the stage tries another without changing the
track.

| Theme | Presenters | Drone | Badge | Palette |
| --- | --- | --- | --- | --- |
| Studio (default) | Grey crew-neck presenter and his cartoon version | Studio sphere drone | Brand pill | Brand |
| Concept | Navy-tee host and the cartoon avatar with glasses and hoodie | Concept quadcopter | Glow pill | Neon |

Both are read-only. A preset that put its own avatars on stage (`preset.avatars`) keeps them in
any theme; otherwise the theme's avatars are used.

### Drone styles

| Drone style | Kind | Images |
| --- | --- | --- |
| Studio sphere drone | Render | Crown (All), hard hat (Technical Lead), graduation cap (Solution Architect) |
| Kit vector drone | Vector | The production kit's SVGs, colored by the drone domain |
| Concept quadcopter | Render | One image for every lens |

The **Drone** menu above the stage overrides the theme's drone for the preset
(`stageLayout.droneStyleId`). Kit cut-outs are drawn whole from the head down, sized like the
approved lesson frames, and the diagram card now starts at 36% like the frames.

Editing themes (colors, logo motion timings, badge look) and adding drone styles with uploaded
role variants is the next step on the [Roadmap](Roadmap.md).

## Avatar library

The avatars a preset can put on stage, in the **Avatars** panel
(`frontend/src/components/avatars/`, `frontend/src/lib/avatars/`).

- **Sections:** **Real** avatars move with recorded studio video; **Cartoon** avatars use
  generated or rigged animation.
- **Kit originals:** the Studio theme's _Primary presenter_ and _AI avatar_ and the Concept
  theme's _Concept host_ and _Concept AI avatar_, and fourteen [original looks](Original-Looks.md),
  each with a cut-out image from `brand-kit/derived/presenters/`. They are **read-only** and are never stored, so nothing can
  overwrite them.
  The themes' presenters name the kit's portrait file, `88433858-F163-4683-85C2-78B6DB00058B.png`, which was not
  in the uploaded zips (see [Production Kit](Production-Kit.md#missing-files)).
- **Custom avatars:** the owner (`avatar:manage`) can create (**New presenter**,
  **New AI avatar**), **Clone** any avatar, **Edit** and **Delete** custom ones. A clone keeps
  `clonedFromId`. Deleting an avatar that a preset uses sends that preset back to the kit
  original.
- **Portrait:** **Browse portrait…** takes a PNG, JPEG or WebP up to 15 MB. The browser scales
  it to 768 px on the long side and stores it with the avatar as a data URL (at most
  700,000 characters) with its SHA-256. Choosing a new portrait for a kit original clones it
  first, so the original stays as it is.
- **Editor fields:** name, kind, portrait reference file, framing (zoom and offsets), look
  notes, wardrobe, wardrobe color, **Wears glasses** and **Palette** (brand or neon). Blue or
  purple wardrobe needs the neon palette. When the look says glasses and the kit image has
  none, the stage draws simple frames over the eyes; when the image wears glasses and the look
  says none, the stage says so.
- **Put on stage** writes `preset.avatars.primaryId` or `secondaryId`. A primary avatar also
  sets `primaryChar.portraitReferenceFile`, `garmentColorHex`, `noGlassesEnforced` and
  `background.forbidBluePurpleNeon` (from its palette); a cartoon avatar sets
  `secondaryChar.noGlassesEnforced`. The kit's prompts then describe the same look. Save the preset to keep the choice.
- **Put on stage** also shows that avatar's section in the preview (Real uses the
  human-supervised preview badge, Cartoon the AI one). When the avatar is in the other section
  from the one the preview shows, a confirmation dialog first lists every setting the switch
  changes, as *now* and *after*: the stage preview, the presenter, motion, the preview badge,
  glasses, palette, wardrobe color, portrait file, the neon background rule, and the avatar it
  replaces in its slot. Nothing changes until **Switch to Real** or **Switch to Cartoon**;
  **Cancel** or Escape leaves the stage as it was. A swap inside the same section applies at
  once. An avatar that already holds its slot but is not shown offers **Show on stage**, which
  goes through the same dialog and changes only the preview (`stageSwitchChanges` in
  `lib/avatars/library.ts` builds the list).
- **Persona:** the editor's **Persona** section sets how the avatar speaks, teaches and
  performs: speaking style, teaching style, voice version and pitch restyle, mood, gestures,
  pointing at the panel, and up to 10 real examples of Mostafa's explanations. Each card shows
  the avatar's dialogue role and pace. See [Avatar Persona](Avatar-Persona.md).
- **Motion style:** under the persona, pick a style (هادي وبيشرح, فضولي وحيوي, رسمي, حماسي) and
  tune blinks, breathing, head, face, gestures, main hand, eye contact and lips. The **motion
  preview** plays a typed line with the style (Play, New take), with a lane of mouth shapes,
  blinks, gestures and looks; **Rigged model (.glb)** plays it on a rigged model in TalkingHead.
  See [Avatar Motion](Avatar-Motion.md#what-is-built-phase-1).
- **Voice library:** under the avatars, the owner adds versions of his own voice (an Applio
  `.pth`, optional `.index`, and own-voice consent). Only hashes and names are saved, plus an
  optional preview clip. **Preview** plays the clip in the library and, with the avatar's pitch
  restyle, next to **Restyle pitch** in the persona ([Voice preview](Avatar-Persona.md#voice-preview)).

The portrait image itself is not in the Video Generator Kit yet; the prompts name its file.
Adding it is an open item on the [Platform Plan](Platform-Plan.md#open-items).

## Presets, versions and diffs

A preset has an `id`, `name`, `slug`, semantic `version`, `description`, `tags`, `createdBy`,
`updatedAt` and the five domain objects, plus two optional objects outside the domains:
`avatars` (which library avatars are on stage), `stageLayout` (dragged positions, layer
order, hidden layers, animation styles and the drone style) and `typography` (text styles per
text layer). Two master presets ship in `defaults.ts`:

| Preset | Slug | Use |
| --- | --- | --- |
| Mostafa Master — Technical Lead (Dual Theme) | `mostafa-master-tl` | Human-supervised lessons, primary presenter, light and dark. |
| AI Draft — Solution Architect (Dark Studio) | `ai-draft-sa-dark` | AI-generated drafts, secondary avatar, dark set. |

- **Save Preset** stores the edited preset under its id (owner and author).
- **Clone Version** copies the preset with a new id, the **same slug** and the next patch
  version (`1.0.0` to `1.0.1`), so the two are linked as versions of one preset.
- **Version diff:** under the inspector, the diff viewer compares the active preset with
  another version of the same slug (the older one on the left), or with the first preset when
  there is no sibling. It lists changed fields by domain and group, and shows the JSON side by
  side.
- **Import Preset JSON** in the Preset Vault loads a preset file and normalizes it.

One-click rollback to an earlier version is on the [Roadmap](Roadmap.md).

## Exports

- **Download AI Video Generator Kit (.zip):** the active preset, plus the lesson selected in
  the Course tab (if any).
- **Export all pilot treatments:** the same kit plus `treatments/` describing the four pilot
  treatments: primary or secondary presenter, light or dark theme.

Both are built in the browser and are byte-for-byte deterministic. See
[Video Generator Kit](Video-Generator-Kit.md).
