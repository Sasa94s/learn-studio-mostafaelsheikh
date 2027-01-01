# Studio Guide

The studio is a single page with a top bar and five tabs; the first, **Stage Canvas**, is a full-screen canvas. What you can do on each tab depends
on your role; buttons you may not use are disabled or hidden, and the storage layer refuses the
same actions again on the server side (see [Authentication and Roles](Authentication-and-Roles.md)).

## Top bar

| Control | What it does |
| --- | --- |
| Wordmark and Role Lens mark | The brand header. The mark follows the active preset's lens. |
| Tabs | **Stage Canvas**, **Course & Concepts**, **Preset Vault & Kits**, **Publish** (owner only), **Auth & RBAC**. |
| Project name | Under the wordmark: the open project, with **not saved** or **unsaved changes**. |
| Project tabs | Stage Canvas only, under the bar: one per open project. See [Tabs](Projects.md#tabs). |
| **File** | New, open, recent, close, save, save as, rename, revert, import, export and templates. See [Projects and the File Menu](Projects.md). |
| **Window** | Stage Canvas only: the menu that shows and hides the canvas panels (see below). |
| Role switcher | Demo mode only. Switches between the five demo users: Owner (Admin), Technical Reviewer, Course Author, AI Pipeline Agent, Learner. |
| Name and **Sign out** | Shown with Firebase or OIDC sign-in instead of the role switcher. |
| **Docs** | Owner only, studio domain only: opens this documentation at `/docs`. |
| Theme toggle | Switches the studio between the light and dark brand themes. |

Any storage error (a refused write, a network failure) appears as a dismissible notice under
the top bar, starting with "Not saved:" or "Could not load studio data:".

## Stage Canvas

The studio is a canvas-first creator app: the stage fills the screen, settings are panels in
docks at its sides or floating over it, and a **workspace** (Edit, Design, Record, Audio, Review,
Export) arranges them for the job. Covered in depth on
[Blueprint Studio](Blueprint-Studio.md#canvas-and-panels).

- **Canvas:** the live stage, centred in the free space between the open panels. Close panels
  and the stage grows. Click a box on the stage to select it, drag it to move it, and drag its
  corner to resize it. Click the empty canvas to deselect, or drag on it to draw a selection
  window over several layers (Shift-click adds a layer); dragging one selected layer moves them
  all. Right-click a layer for its options, such as **Change avatar…** on the presenter.
- **Lining up layers:** a dragged layer snaps to the stage centre and edges, other layers and
  template zones, with red guides. Hold **Shift** to move on one axis, **Alt/Option** to see the
  distances in pixels, and **⌘/Ctrl** to move freely. **Position** in Parameters sets exact **X**
  and **Y** inside the layer's zone. See [Smart guides](Blueprint-Studio.md#smart-guides-distances-and-exact-positions).
- **Projects:** each open project has a tab above the canvas, and the house button shows the start
  screen with your saved projects. **Save** is `⌘S`. A lesson picked in Course & Concepts opens as a project when you come
  back to the canvas. See [Projects and the File Menu](Projects.md).
- **Templates and import:** the stage starts from a template (**Lesson frame**, one of
  the four **Studio** frames, **Blank**, or your own from **Save as template…**), with its zones drawn
  on the stage. The same dialog has templates for each part: background (with **Browse…** for your
  own), text box, lockup and badge, presenter and drone. Drop images, SVGs, videos,
  fonts, preset `.json` or `.lstudio` files anywhere on the app, paste an image with `⌘V`, or use
  **Import…** (`⌘⇧I`). See
  [Templates, Import and Project Files](Templates-and-Projects.md).
- **Lesson preview:** **Preview** (or `K`; then `Space` pauses and plays) plays the selected lesson's video on the canvas with its
  segments, subtitles and animations, with a timeline to jump between segments.
- **Moving the view:** hold **Space** and drag (or the **Hand** tool, **H**) to pan; **⌘** or
  **Ctrl** + scroll, or a trackpad pinch, zooms toward the pointer; `⌘ 0` fits and `⌘ 1` shows
  100%. See [Canvas navigation](Blueprint-Studio.md#canvas-navigation).
- **Stage toolbar (top):** the **Select** and **Hand** tools, then **Theme** sets the project's theme, **Drone** picks the drone style for
  the preset, then **Light**/**Dark**, **Primary 3D**/**Cartoon AI**, **Animated**/**Static**,
  **Zones** and **full screen**. Between them: the **template** button (Change template), **Import**
  and **Preview**.
- **Options bar (under the toolbar):** like Photoshop's options bar and Office's Home ribbon, the
  common settings of the selection in one row: which **Text**, the **Font** (each shown in its
  own face), size **−**/**+**, weight and **Bold**, alignment, line height, letter spacing,
  direction, color, **Reset to brand** and **Fonts…** (the font library), then the selected
  layer's **Animation** with **Apply**, **Revert** and **Replay**. Click the diagram card or the
  captions on the stage to style that text. See [Options bar](Blueprint-Studio.md#options-bar).
- **Status bar (bottom):** hints and messages, and the zoom: **−**, the zoom level (click for
  100%), **+** and **Fit**.
- **Panels:** **Preset & export** (preset picker, **Save Preset**, **Clone Version**,
  **Download AI Video Generator Kit (.zip)**, **Export all pilot treatments**, **Export video**), **Layers**
  (reorder, hide), **Parameters** (one tab per domain, with **Browse portrait…** on Primary and
  Secondary), **Animation** (style of the selected layer, with **Apply**, **Revert** and
  **Replay**; also in the options bar), **Typography** (the font library and every text setting), **Effects** (color, filters, background removal, device frames,
  shadows and the animated background of the selected layer and its timeline clip; see
  [Visual Effects](Visual-Effects.md)), **Avatars** (**[Design an avatar](Avatar-Designer.md)**, a detailed face or a [simple figure](Simple-Figures.md) with poses, **New real avatar**, **New cartoon avatar**, the owner's [private avatars](Private-Avatars.md),
  **Put on stage**, **Show on stage**, **Clone**, **Edit** with the **Persona**, **Delete**),
  **Voices** (owner only, **Add voice version**, **Preview**), **Versions** (the version diff viewer),
  **Timeline** (the lesson video's scenes and clips, docked under the stage; see below), **Video export** (**One file** or
  **Batch**: pick a preset such as MP4 1080p, WebM, GIF or Thumbnail, the treatments and one file per
  scene or concept, or **Only a short clip from the playhead**, then **Export**, with progress and **Cancel**; see [Video Export](Video-Export.md)), **Annotations** (callouts,
  arrows, shapes, highlights, spotlights, blur and pixelate on the current scene; drag them on
  the stage. See [Annotations](Annotations.md)), **Media bin** (import video,
  audio and images, **New title**, **Music & sound**, **Step capture**, **Export package** and
  **Import package**; see [Media Bin and Asset Library](Media-Library.md)),
  **Audio** (**Narration** with **Voice**, **Speaking** (for the lesson or each line), **Pace and pauses**, **Try it**, **Create a voice** ([Voice Creation](Voice-Creation.md)) and **Make the voice** ([Voice Engine](Voice-Engine.md)), **Add audio**, **Play**, **Export WAV**, tracks with mute and solo, ducking,
  loudness target, and per clip **Level**, **Remove noise**, **Voice clarity**, **Auto sync**,
  fades, volume points and effects; see [Audio Editing](Audio-Editing.md)),
  the stage. See [Annotations](Annotations.md)), **Captions** (**From script**,
  **Import VTT / SRT / JSON**, **Transcribe audio**, the **Captions** and **Transcript** tabs with **Cut**
  and **Remove fillers**, **Translate**, **Title & chapters**, **VTT**/**SRT** download and
  **Approve captions**; see [Captions and Transcripts](Captions-and-Transcripts.md)),
  **Cloud storage** (link OneDrive, Google Drive, Dropbox, an S3-compatible store or a WebDAV
  server; **Settings** to choose the connectors and paste OAuth client ids; **Choose a file** to save a copy; **Download** and **Delete** per copy; see
  [Cloud Storage](Cloud-Storage.md)), **Motion** (keyframes,
  behaviors, motion paths, zoom and pan, SmartFocus; see [Motion](Motion.md)), **Cinema** (the
  final picture on the stage, effects, the acting presenter, subtitle styles and scene changes; see
  [Cinematic Animation](Cinematic-Animation.md)), **Acted scene** (teach through a scene that people
  act: templates, cast, voices, script, places and camera; see [Acted Scenes](Acted-Scenes.md)), **Story frame** (an upright page around the video, with the series' and the episode's names and the part number on tiles; see [Picture Stories](Picture-Stories.md#a-story-frame)), **Picture story** (a pasted script becomes shots: a simple figure acts each sentence with props, key words and numbers; see [Picture Stories](Picture-Stories.md#piece-f-story-scenes)), **Reaction sounds** (hear a laugh, a gasp, a sigh or applause
  [Cinematic Animation](Cinematic-Animation.md)), **Page walkthrough** (explain web pages that move, step by step; see [Page Walkthrough](Page-Walkthrough.md)), **Acted scene** (teach through a scene that people
  act: templates, cast, voices, script, places and camera; see [Acted Scenes](Acted-Scenes.md)), **Story frame** (an upright page around the video, with the series' and the episode's names and the part number on tiles; see [Picture Stories](Picture-Stories.md#a-story-frame)), **Reaction sounds** (hear a laugh, a gasp, a sigh or applause
  and add it at the playhead; see [Reaction Sounds](Reaction-Sounds.md)), **Cursor effects**
  (cursor look, smoothing, highlight, click effects and keystroke callouts of the scene's screen
  recording, with a live preview; see [Cursor Effects](Cursor-Effects.md)), **Review**
  (comments pinned to a time, review files, review links and the verdict; owner, reviewer,
  author and AI pipeline; see [Review and Collaboration](Review-and-Collaboration.md)),
  **Recording** (a screen lesson, yourself on camera or your voice only, with the lesson's script to
  read from, a test of every input before it starts, several takes of one caption to compare and join, and the takes on this device; see [Recording](Recording.md)) and **Live stream** (go live on several
  platforms at the same time, in the Mac app; see [Live Streaming](Live-Streaming.md)).
  While a take records, a red bar near the bottom shows the time with **Say it again** (fixes a
  mistake without stopping), **Pause**, **Mark** and **Stop**. The take's review opens after it.

  The Edit workspace is open the first time.
- **Docks and tabs:** panels sit as tabs in groups in the left and right docks. Click a tab to
  show it, drag it onto another group's tabs, between groups, or out onto the canvas to float it,
  and drag a floating panel to the left or right edge (or onto a dock's tabs) to dock it again.
  `«`/`»` folds a dock to icons. See [Canvas and panels](Blueprint-Studio.md#canvas-and-panels).
  Drag the line between two groups to make one taller.
- **Minimize, maximize, full screen:** the same three buttons are on every panel, on the timeline
  and on the camera and take pictures, also while recording. `` ` `` maximizes the panel under the
  pointer, ``Ctrl+` `` takes it full screen, and **Esc** goes back.
  See [Window controls](Blueprint-Studio.md#window-controls).
- **Workspaces:** the **Workspace** button in the top bar (`Alt+Shift+1` to `Alt+Shift+6`) switches
  between Edit, Design, Record, Audio, Review and Export; each keeps your changes until **Reset to
  saved layout**, and **Save as new workspace…** keeps your own.
- **Moving floating panels:** drag a panel's title bar to move it, drag any edge or corner to resize
  it, double-click the title to minimize it to its title, and **×** to hide it.
  A panel dropped on the right half sticks to the right edge when the window resizes.
- **Window menu:** a check per panel to show or hide it, **Show all panels**, **Close all
  panels**, **Hide interface (canvas only)** and **Reset workspace to saved layout**. Shortcuts:
  `Alt+1` to `Alt+9` toggle the first nine panels in menu order (panels added later have no shortcut and open from the menu), and `Ctrl+\` (`⌘\` on a Mac)
  hides or shows the whole interface. In the Mac app the same items are in the menu bar's
  **Window** menu. The layout is kept per browser.

### Timeline

The **Timeline** is docked under the stage (or [at a side](#timeline)), across the whole canvas, as in video editors (Final
Cut Pro, Premiere Pro, DaVinci Resolve, CapCut). It is open by default; the stage, the floating
panels and the status bar keep to the room above it. It edits the selected lesson's video as
scenes on a timeline ([Timeline](Timeline.md)). A project over a course lesson edits
that lesson's video; any other project has a timeline of its own ([Projects](Projects.md)).

- **What it opens with:** a lesson whose video has no scenes yet opens with the timeline made
  from its script, the same one the stage preview plays: a scene per video concept, a subtitle
  track (`العربية (script)`) with each segment's spoken text, a marker per segment named after
  its shot code, and each stage layer cut where the script changes its animation (the drone's
  cue per segment, such as **Subtle nod · Float**, and the box the drone presents). It is not
  saved until you change something; the first edit saves it as the lesson's video. A blank
  lesson with no video concepts opens empty.
- **The dock:** drag its top edge to make it taller or shorter (or focus the edge and press the
  up and down arrows); double-click the edge, or use **Minimize** in its header, to
  fold it to the header and open it again; **×** or `Alt+9` (Window menu, **Timeline**) hides
  and shows it. Its height and state are kept with the panel layout. It is hidden in full screen
  and when the whole interface is hidden (`⌘\`).
- **At a side:** drag the header to the left or right edge of the canvas to make the timeline a
  column there, and back to the bottom the same way. The two dock buttons in the header and the
  Window menu do the same. If the stage would get too narrow, the panels on that side fold to icons.
- **Header:** a tab per scene and **+ Scene**; the transport (go to start, previous frame,
  play/pause, next frame, go to end); and the playhead and scene length as timecode
  (minutes:seconds:frames at 25 fps).
- **Tools:** **Select** (`A` or `V`), **Blade** (`B`, click a clip to cut it where you click) and
  **Slip** (`Y`, drag inside a clip to show another part of its file);
  **Snap** (`N`) and **Grid**; **Duplicate** (`⌘D`); **Undo** and **Redo**; **Split** the selected clip at the playhead (`⌘B` or
  `S`); **Delete** leaves a gap (`Delete`), **Ripple delete** closes it (`⇧Delete`); **Freeze**
  holds the frame at the playhead for 1 second (`⌥F`); **Marker** at the playhead (`M`); the
  clip's **Speed**; the stage-layer clip's **Animation** (or **Preset style** to follow the
  stage layout); **Scene in**, the transition this scene comes in with; the scene's title,
  order and bin; **Follow**, how the timeline scrolls with the playhead; and the zoom slider
  with **Fit** (`⇧Z`).
- **Following the playhead:** while playing, the timeline scrolls by itself so the playhead stays
  in view, as in Premiere Pro, Final Cut Pro and DaVinci Resolve. **Follow** sets how: **Page**
  (the default) turns a page when the playhead reaches the right edge, **Smooth** keeps the
  playhead in the middle and moves the clips under it, **Off** never scrolls. After a seek or a
  frame step the timeline also brings the playhead back into view (except with **Off**). The
  choice is kept per browser.
- **Ruler and tracks:** click or drag on the ruler to move the playhead; click a marker to jump to
  it. Drag a clip to move it, also onto another track of its kind, and its edges to trim it; moves and trims snap to clip edges,
  markers and the playhead, and holding `⌘` or `Ctrl` while dragging skips snapping. Each track
  header can hide, lock and (audio and video) mute its track. Drag an item from the media bin onto
  a track to add it at that time.
- **Space plays and pauses** from wherever the playhead (the vertical line) stands, whatever has
  the focus: the stage, a panel, the timeline or full screen. The key acts when you let go of it, so
  holding **Space** and dragging still pans the stage. While the lesson preview is open, `Space`
  plays and pauses the preview. It types a space in text fields, and keeps its normal use in open
  dialogs and menus. Buttons and dock tabs are pressed with `Enter`.
- **Keys while the timeline has focus** (click in it first): `K` pauses,
  `L` plays, the left and right arrows step one frame (with `Shift`, one second), `Home` and
  `End` go to the start and end, `⌘=` and `⌘−` (or `Ctrl` or `⌥` with the scroll wheel) zoom the
  timeline. Outside the timeline the same keys keep their canvas meaning (`K` plays the lesson preview).
  Undo and redo (`⌘Z`, `⇧⌘Z`) work anywhere on the canvas.
- **Stage:** while a scene is open the stage shows the moment at the playhead: a layer with no
  clip there is hidden, and a clip's animation style applies. Playing moves the playhead.

Timeline edits save the lesson as you make them and go through content governance, like
course edits.

### Interactions panel

The **Interactions** panel (Window menu) edits the current scene's chapters, quizzes inside the
video and hotspots, starting new ones at the playhead. Each change can be undone like a timeline
edit. See [Interactive Player and SCORM](Interactive-Player.md).

### Motion capture panel

The **Motion capture** panel (Window menu) records you on camera, or takes a camera take or a
video file, and reads your face, lips, head, hands and body into an animation script. It
previews the script with only the parts an avatar shows, and saves, exports and imports it. See
[Motion Capture](Motion-Capture.md).

Roles: owner and author edit and save, and drag boxes on the stage. Only the owner manages
avatars, personas and voice versions, and uploads portraits. Owner and author add and delete library fonts. Reviewer and AI pipeline see the Parameters panel as
"Read-only for current role" and can still export. Learners can look at the stage and
parameters but cannot save, clone or export.

## Course & Concepts

Course authoring and the learner experience, covered in [Course Authoring](Course-Authoring.md).

- **Curriculum (left):** the course picker, its lessons and each lesson's concepts, with move
  up, move down and delete actions, an **+ Add concept…** menu per lesson, and buttons to add a
  standard or project lesson. A badge on each lesson shows its content source. **Track theme**
  picks the course's theme (presenters, drone, badges, palette); see
  [Blueprint Studio](Blueprint-Studio.md#themes).
- **Lesson panel (right):** an **Author** / **Learner view** switch for staff. Author view
  edits the lesson fields and the selected concept; Learner view shows exactly what a learner
  sees. Learners only get the learner view.
- **Export lesson kit (.zip):** builds a Video Generator Kit for this lesson with its linked
  preset.
- **Pass mark** and **Export SCORM 1.2 (.zip):** packages the lesson for a learning management
  system; with a pass mark the LMS gets passed or failed, without one completed
  ([Interactive Player and SCORM](Interactive-Player.md#scorm-12-export)).
- **Interactive video** (Author view, video concepts): chapters, quizzes inside the video and
  hotspots. In Learner view the player pauses at quizzes, shows hotspots on the stage, lists
  chapters and has a transcript search box.

Every edit is saved as you make it and goes through content governance first, so a notice may
explain that a lesson went back to `مولّد بالذكاء الاصطناعي` (see
[Content Governance](Content-Governance.md)).

## Preset Vault & Kits

A card per preset showing its name, version, description, lens, theme mode, audio path and
rig standard, with:

- **Load into Studio** to make it the active preset and open the Blueprint tab;
- **Download Kit (.zip)** for that preset with the selected lesson;
- **Clone preset** and **Delete preset** (owner and author);
- **Import Preset JSON** at the top (owner and author). Imported presets are normalized: missing
  fields are filled from the master preset and every guardrail is applied.

## Auth & RBAC

- Your current user and role, with a card for each role and its summary. In demo mode the cards
  also switch roles.
- The **RBAC Permission Matrix**: every permission against every role, read from the same table
  the code enforces.
- **Studio roles** (Firebase mode, owner only): assign `reviewer`, `author`, `ai_pipeline` or
  `learner` to an email, or remove an assignment. Anyone not listed signs in as a learner.
- **Reset Local Prototype Data** (demo mode only): restores the seeded presets and course and
  clears submissions.

## What each role sees

| | Owner | Reviewer | Author | AI pipeline | Learner |
| --- | :---: | :---: | :---: | :---: | :---: |
| Edit blueprint parameters, save and clone presets | Yes | No | Yes | No | No |
| Export kits | Yes | Yes | Yes | Yes | No |
| Author view of courses | Yes | Yes | Yes | Yes | No |
| Approve `بإشراف مصطفى` | Yes | Yes | No | No | No |
| See all project submissions | Yes | Yes | Yes | See note | Own only |
| Assign studio roles | Yes | No | No | No | No |

Note: the studio shows the AI pipeline every submission, but the Firestore rules refuse it
that read. See [Troubleshooting](Troubleshooting.md#known-issues).

The full permission list is on [Authentication and Roles](Authentication-and-Roles.md).
