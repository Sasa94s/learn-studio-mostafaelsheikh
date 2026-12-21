# Studio Guide

The studio is a single page with a top bar and four tabs; the first, **Stage Canvas**, is a full-screen canvas. What you can do on each tab depends
on your role; buttons you may not use are disabled or hidden, and the storage layer refuses the
same actions again on the server side (see [Authentication and Roles](Authentication-and-Roles.md)).

## Top bar

| Control | What it does |
| --- | --- |
| Wordmark and Role Lens mark | The brand header. The mark follows the active preset's lens. |
| Tabs | **Stage Canvas**, **Course & Concepts**, **Preset Vault & Kits**, **Auth & RBAC**. |
| **Window** | Stage Canvas only: the menu that shows and hides the canvas panels (see below). |
| Role switcher | Demo mode only. Switches between the five demo users: Owner (Admin), Technical Reviewer, Course Author, AI Pipeline Agent, Learner. |
| Name and **Sign out** | Shown with Firebase or OIDC sign-in instead of the role switcher. |
| **Docs** | Owner only, studio domain only: opens this documentation at `/docs`. |
| Theme toggle | Switches the studio between the light and dark brand themes. |

Any storage error (a refused write, a network failure) appears as a dismissible notice under
the top bar, starting with "Not saved:" or "Could not load studio data:".

## Stage Canvas

The studio is a canvas-first creator app: the stage fills the screen, and every setting is a
floating panel over it that you show and hide as you need. Covered in depth on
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
- **Templates and import:** the stage starts from a template (**Lesson frame**, one of
  the four **Studio** frames, **Blank**, or your own from **Save as template…**), with its zones drawn
  on the stage. The same dialog has templates for each part: background (with **Browse…** for your
  own), text box, lockup and badge, presenter and drone. Drop images, SVGs, videos,
  fonts, preset `.json` or `.lstudio` files anywhere on the app, paste an image with `⌘V`, or use
  **Import…** (`⌘⇧I`). **Save Project As…** (`⌘⇧S`) saves the project as one `.lstudio` file and
  **Open Project…** (`⌘O`) opens one. See [Templates, Import and Project Files](Templates-and-Projects.md).
- **Lesson preview:** **Preview** (or `K`) plays the selected lesson's video on the canvas with its
  segments, subtitles and animations, with a timeline to jump between segments.
- **Moving the view:** hold **Space** and drag (or the **Hand** tool, **H**) to pan; **⌘** or
  **Ctrl** + scroll, or a trackpad pinch, zooms toward the pointer; `⌘ 0` fits and `⌘ 1` shows
  100%. See [Canvas navigation](Blueprint-Studio.md#canvas-navigation).
- **Stage toolbar (top):** the **Select** and **Hand** tools, then **Theme** tries another theme, **Drone** picks the drone style for
  the preset, then **Light**/**Dark**, **Primary 3D**/**Cartoon AI**, **Animated**/**Static**,
  **Zones** and **full screen**. Between them: the **template** button (New from template), **Import**
  and **Preview**.
- **Status bar (bottom):** hints and messages, and the zoom: **−**, the zoom level (click for
  100%), **+** and **Fit**.
- **Panels:** **Preset & export** (preset picker, **Save Preset**, **Clone Version**,
  **Download AI Video Generator Kit (.zip)**, **Export all pilot treatments**, **Export video**), **Layers**
  (reorder, hide), **Parameters** (one tab per domain, with **Browse portrait…** on Primary and
  Secondary), **Animation** (style of the selected layer, with **Apply**, **Revert** and
  **Replay**), **Typography**, **Effects** (color, filters, background removal, device frames,
  shadows and the animated background of the selected layer and its timeline clip; see
  [Visual Effects](Visual-Effects.md)), **Avatars** (**New real avatar**, **New cartoon avatar**,
  **Put on stage**, **Show on stage**, **Clone**, **Edit** with the **Persona**, **Delete**),
  **Voices** (owner only, **Add voice version**, **Preview**), **Versions** (the version diff viewer),
  **Timeline** (the lesson video's scenes and clips, see below), **Video export** (**One file** or
  **Batch**: pick a preset such as MP4 1080p, WebM, GIF or Thumbnail, the treatments and one file per
  scene or concept, then **Export**, with progress and **Cancel**; see [Video Export](Video-Export.md)), **Annotations** (callouts,
  arrows, shapes, highlights, spotlights, blur and pixelate on the current scene; drag them on
  the stage. See [Annotations](Annotations.md)), **Media bin** (import video,
  audio and images, **New title**, **Music & sound**, **Step capture**, **Export package** and
  **Import package**; see [Media Bin and Asset Library](Media-Library.md)),
  **Audio** (**Add audio**, **Play**, **Export WAV**, tracks with mute and solo, ducking,
  loudness target, and per clip **Level**, **Remove noise**, **Voice clarity**, **Auto sync**,
  fades, volume points and effects; see [Audio Editing](Audio-Editing.md)),
  the stage. See [Annotations](Annotations.md)), **Captions** (**From script**,
  **Import VTT / SRT**, **Transcribe audio**, the **Captions** and **Transcript** tabs with **Cut**
  and **Remove fillers**, **Translate**, **Title & chapters**, **VTT**/**SRT** download and
  **Approve captions**; see [Captions and Transcripts](Captions-and-Transcripts.md)),
  **Cloud storage** (link OneDrive, Google Drive, Dropbox, an S3-compatible store or a WebDAV
  server; **Settings** to choose the connectors and paste OAuth client ids; **Choose a file** to save a copy; **Download** and **Delete** per copy; see
  [Cloud Storage](Cloud-Storage.md)), **Motion** (keyframes,
  behaviors, motion paths, zoom and pan, SmartFocus; see [Motion](Motion.md)), **Cursor effects**
  (cursor look, smoothing, highlight, click effects and keystroke callouts of the scene's screen
  recording, with a live preview; see [Cursor Effects](Cursor-Effects.md)), **Review**
  (comments pinned to a time, review files, review links and the verdict; owner, reviewer,
  author and AI pipeline; see [Review and Collaboration](Review-and-Collaboration.md)) and
  **Recording** (screen, camera, microphone, system audio and the cursor track, layouts,
  **Record**, **Pause**, **Stop** and the takes on this device; see [Recording](Recording.md)).
  While a take records, a red bar near the bottom shows the time with **Pause**, **Resume** and
  **Stop**.

  Preset & export, Layers and Parameters are open the first time.
- **Moving panels:** drag a panel's title bar to move it, drag its bottom-right corner to resize
  it, double-click the title (or the arrow) to collapse it to its title, and **×** to hide it.
  A panel dropped on the right half sticks to the right edge when the window resizes.
- **Window menu:** a check per panel to show or hide it, **Show all panels**, **Close all
  panels**, **Hide interface (canvas only)** and **Reset panel layout**. Shortcuts:
  `Alt+1` to `Alt+9` toggle the first nine panels in menu order (panels added later have no shortcut and open from the menu), and `Ctrl+\` (`⌘\` on a Mac)
  hides or shows the whole interface. In the Mac app the same items are in the menu bar's
  **Window** menu. The layout is kept per browser.

### Timeline panel

The **Timeline** panel (Window menu or `Alt+9`) edits the selected lesson's video as scenes on a
timeline ([Timeline](Timeline.md)). Pick the lesson in Course & Concepts first.

- **Scenes (top row):** a tab per scene; **+ Scene** adds one after the current scene, the
  arrows reorder it, the box renames it, and the bin deletes it. **Add the first scene** appears
  when the lesson has none; a new scene has one clip per stage layer for its whole length.
- **Transport and tools:** **Play**/**Pause** and the playhead time; **Undo** and **Redo**
  (`⌘Z` and `⇧⌘Z`, or `Ctrl+Z` and `Ctrl+Shift+Z`, anywhere on the canvas); **Split** the
  selected clip at the playhead (`S`); **Ripple delete** it and close the gap (`Delete`);
  **Speed** of a media or audio clip; **Freeze 1s** to hold the frame at the playhead;
  **Marker** at the playhead; **In**, the transition this scene comes in with; and **Zoom**.
- **Tracks:** click the ruler to move the playhead, drag a clip to move it, drag its edges to
  trim it; moves and trims snap to clip edges, markers and the playhead. Each track can be
  hidden, locked, and (audio and video) muted.
- **Stage:** while a scene is open the stage shows the moment at the playhead: a layer with no
  clip there is hidden, and a clip's animation style applies. Playing moves the playhead.

Timeline edits save the lesson as you make them and go through content governance, like
course edits.

### Interactions panel

The **Interactions** panel (Window menu) edits the current scene's chapters, quizzes inside the
video and hotspots, starting new ones at the playhead. Each change can be undone like a timeline
edit. See [Interactive Player and SCORM](Interactive-Player.md).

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
