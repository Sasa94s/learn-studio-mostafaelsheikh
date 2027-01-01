# Glossary

| Term | Meaning |
| --- | --- |
| `بإشراف مصطفى` (human-supervised) | The badge for lesson content an owner or reviewer approved, exactly as it is. Shown with the primary presenter. |
| `مولّد بالذكاء الاصطناعي` (AI-generated) | The badge for content without that approval: AI pipeline output, new drafts, and edited content awaiting review. Shown with the secondary avatar. |
| AI pipeline | The `ai_pipeline` role, for automated tools that draft content. Its lessons are always AI-generated. |
| Analysis layer | One of the fixed questions every line is described by in the [Egyptian Language Model](Egyptian-Language-Model.md): language, mood, logic, situation, goal, context, beat, delivery. |
| Animation style | How a stage layer moves in the preview: idle (default), none, float, pulse, fade in, slide in, or drone presents (the companion drone flies to a box and opens it). |
| Annotation | A callout, arrow, line, shape, highlight, spotlight, blur or pixelate box drawn over the stage for a time in a scene; a clip on an annotation track. See [Annotations](Annotations.md). |
| Avatar | A presenter look in the avatar library: a kind (primary or AI), a portrait, framing, look notes and wardrobe. |
| Avatar library | The kit's two read-only avatars plus the owner's custom avatars, created, edited and cloned in the studio's **Avatars** panel. |
| Blade | The timeline tool (`B`) that cuts a clip where you click it; `⌘B` cuts the selected clip at the playhead. |
| Ducking | Lowering music (and optionally sound effects) while someone speaks, so the voice stays clear. Done in the **Audio** panel as editable volume points. |
| Behavior | A ready-made animation for the start, middle or end of a clip (for example Fade in, Float, Fly out). See [Motion](Motion.md). |
| Blueprint | The full description of how a lesson's video looks and sounds, in 5 domains. |
| Blueprint preset | A saved, versioned blueprint with a name and slug. |
| Brand kit | The `mostafaelsheikh.com` brand assets at commit `d328f34`, kept unmodified in `brand-kit/original/`. |
| Camera clip | A zoom-and-pan animation on the scene's camera track: where to look, how far to zoom, and how long to ease in and out. |
| Canvas panel | A floating window over the stage on the **Stage Canvas** tab (Preset & export, Layers, Parameters, Animation, Typography, Effects, Avatars, Voices, Versions, Interactions, Cloud storage, Annotations, Video export, Motion, Cursor effects, Audio, Captions). Moved, resized, collapsed and hidden from the **Window** menu. The **Timeline** is not floating: it is docked under the stage. |
| Caption track | One language's captions for a scene: a `caption` track on the timeline with cues, optional word timings and a content source. See [Captions and Transcripts](Captions-and-Transcripts.md). |
| Cloud copy | A copy of a media file in a cloud the user linked, recorded as another location of the same SHA-256 (`CloudMediaLocation`), never a new media id. See [Cloud Storage](Cloud-Storage.md). |
| Cursor effects | Settings on a screen recording that change how its cursor is drawn: look, size, smoothing, highlight, click effects and path edits. The recording itself is not changed. See [Cursor Effects](Cursor-Effects.md). |
| Completion criterion | One weighted test for a code problem: `io-case`, `js-assertion`, `py-assertion`, `regex-required` or `regex-forbidden`. |
| Component template | A template for one part of the stage (background, text box, lockup and badge, presenter, drone), stored in `stageLayout.components`. |
| Concept | One unit inside a lesson: reading, video with reading, exercise, quiz, code problem or project overview. |
| Content source | A lesson's `contentSource`: `human-supervised` or `ai-generated`. |
| Context menu | The right-click menu on a stage layer or the empty canvas, with the options for that item (for example **Change avatar…** on the presenter). |
| Key phrase | A few words of the sentence shown large in the picture when the voice says them, in one of six looks (stamp, ribbon, tag, number, note, two colours); a `phrase` clip on the timeline. See [Cinematic Animation](Cinematic-Animation.md#key-phrases). |
| Keystroke callout | An on-screen label showing a shortcut (`⌘ S`) or the text being typed, made from a screen recording's keys; a `keystroke` clip on the timeline. |
| Derived assets | Platform assets made for Learn Studio (wordmarks, drone, learn tokens), kept in `brand-kit/derived/`. |
| Domain (blueprint) | One of the 5 parameter groups: primary character, secondary character, background, dialogue theme, drone design. |
| Drone | The companion drone in the video, carrying the Role Lens mark. |
| Drone link | The box the companion drone belongs to (`stageLayout.droneLink`): it moves with that box and presents it. |
| Drone style | A drone design with an image per Role Lens: the Studio sphere, the kit vector drone or the Concept quadcopter. |
| Effect stack | The ordered visual effects on a stage layer or a timeline clip (color, filters, background removal, frames, shadows), saved in the preset or the clip. See [Visual Effects](Visual-Effects.md). |
| Font library | The read-only brand and catalog fonts plus the fonts the owner and authors add from a link or an uploaded file, in the studio's **Typography** tab. |
| Forced alignment | Matching recorded audio to the script to time captions and lip-sync (WhisperX, MFA or Rhubarb). |
| Golden fixture | `shared/fixtures/bundle-golden.json`: the manifest both kit builders must produce for the test input. |
| Guardrail | A schema rule that pins or caps a parameter (for example exaggeration at most 0.25, or the human-supervised badge text). |
| Filler word | A hesitation such as "اممم" or "um", or "يعني" between pauses, found in the Whisper words and cut with **Remove fillers**. |
| Hand tool | Pans the canvas view: press **H**, or hold **Space**, then drag. |
| Hotspot | A clickable box on the video, shown between two times, that jumps to a time or chapter or opens a link. |
| Hidden test | A criterion learners see only as "Hidden test N" with pass or fail. |
| Imported item | An image, SVG or video placed on the stage by drop, paste or Import; the file stays in the device's asset library. |
| Keyframe | A value of a layer property (move, scale, rotate, opacity) at a time in its clip; the stage eases between keys. |
| Pose (of a simple figure) | How a [simple figure](Simple-Figures.md) holds its whole body: stand, sit, point, push and eleven more. A change of pose is a short move, never a jump. |
| Quiz checkpoint | A quiz inside the video: the player pauses at its time and asks its questions; a required one must be answered before the video goes on. |
| SCORM 1.2 | The packaging standard learning management systems import; the studio's export reports status, score and resume data through it. |
| Kit original | One of the two avatars described by the production kit. Read-only; edit a clone instead. |
| Layer (stage) | A box on the stage preview that can be selected, dragged, resized, hidden and reordered: diagram card, presenter, drone or captions. |
| Levelling | Setting a clip's or the mix's gain so its loudness hits a target in LUFS (EBU R128), with the true peak kept under a ceiling. |
| LUFS | Loudness units relative to full scale, the loudness measure of ITU-R BS.1770 and EBU R128. Online video aims at about −16 LUFS. |
| Lesson | A unit of a course: `standard` or `project`. |
| Lesson preview | Playing a lesson's video segments on the canvas with their subtitles and animations. |
| Mac app | The Electron app in `desktop/` that wraps the static export. **Learn Studio Preview** is its twin that shows the local web preview. |
| Media box | A picture (camera, screen, take, live) with its own minimize, maximize and full-screen buttons. See [Window controls](Blueprint-Studio.md#window-controls). |
| Media bin | The Stage Canvas panel listing a project's video, audio, images and titles; files stay on the device, records in Firestore `media_items`. See [Media Bin and Asset Library](Media-Library.md). |
| Media library | Media bin items kept for reuse in every project (`inLibrary`). |
| Motion path | A smooth curve a layer follows over time, from a template or its own points. |
| Options bar | The row under the stage toolbar with the common settings of the selection (text style, then animation), like Photoshop's options bar and Office's Home ribbon. See [Blueprint Studio](Blueprint-Studio.md#options-bar). |
| Option A | Firebase Auth and Firestore: the chosen sign-in and storage. |
| Option B | FastAPI with Google OIDC and (later) PostgreSQL: the fallback. |
| Owner | The single administrator, set by the configured owner email. |
| Path A | Audio recorded by Mostafa. |
| Path B | Synthesized narration from the script, always disclosed. |
| Performance track | The script as JSON beats: speaker, text, mood, gesture, what to point at and pauses. Voice, captions, lip-sync and gestures are all made from it. See [Avatar Persona](Avatar-Persona.md#performance-track). |
| Persona | How an avatar speaks, teaches and performs: rules, real examples of Mostafa's explanations, a voice version and a gesture style. Not a trained model. |
| Package (`.lspkg`) | A zip of library items and their files, checked by SHA-256 on import. |
| Primary presenter | The human stylized 3D likeness of Mostafa, for human-supervised lessons. |
| Playhead | The vertical line on the timeline that marks the current moment. The stage shows that moment, and `Space` plays from it. |
| Portrait reference file | The photo of Mostafa the 3D likeness is modeled on. Uploaded per avatar; named in the prompts. |
| Project | What the canvas has open: its own copy of a stage and a timeline, with a name, saved on this device. Several can be open, each in its own tab. See [Projects](Projects.md). |
| Project file | One `.lstudio` file (a zip) with a project, its template, its imported files and its recordings. |
| Pyodide | Python compiled to WebAssembly, used to run Python code problems in the browser. |
| Review link | A link (`?review=<token>`) that lets a signed-in person without a studio role read and comment on one lesson's review until it expires or is revoked. It never approves. See [Review and Collaboration](Review-and-Collaboration.md). |
| Ripple delete | Removing a time range from every unlocked track and closing the gap. Text-based editing uses it to cut words. |
| Role Lens | The three brand marks and perspectives: Complete Experience (`all`), Technical Lead and Solution Architect. |
| Safe zones | Frame areas kept clear for diagrams, captions and top chrome. |
| Final picture | The export's own drawing, shown on the stage while the Cinema panel is in front or a cinematic scene plays. See [Cinematic Animation](Cinematic-Animation.md). |
| Picture story | A scene made from a script: every sentence is a shot where a simple figure acts it, with a prop, key words or a number. See [Picture Stories](Picture-Stories.md#piece-f-story-scenes). |
| Shot (picture story) | One sentence of a picture story and its picture. Its kind says what it does in the story: hook, problem, two groups, rule, number, metaphor, story, to the viewer or steps. |
| Still-picture check | The warning in a picture story when nothing in the picture changes for longer than the set time while the narrator speaks. |
| Story frame | An upright page around a video: the series' name, the episode's name, the scene in a wide window and the part number on tiles. See [Picture Stories](Picture-Stories.md#a-story-frame). |
| Acted scene | A scene that teaches through people who act a short situation. Its lines say who speaks, in what mood, and which one is the joke and which the information. See [Acted Scenes](Acted-Scenes.md). |
| Reaction sound | A short recording of a real person laughing, gasping, sighing or clapping, that comes with the studio. See [Reaction Sounds](Reaction-Sounds.md). |
| Project manifest | The lesson's timeline compiled into one checked, versioned JSON that the stage and the export both draw from. Never stored beside the lesson. |
| Save in cloud | Linking your own OneDrive, Google Drive, Dropbox, S3-compatible store or WebDAV server and keeping cloud copies of media there. Media stays on the device by default. |
| Script reader | The full-screen teleprompter in the Recording panel: shows the lesson's script while the camera and microphone, or the microphone alone, record. See [Recording](Recording.md#reading-the-script). |
| Live bar | The bar at the bottom of the studio while a live runs: time, platforms connected, mute, Break and End. See [Live Streaming](Live-Streaming.md). |
| Script track | A `script-v1` file saved with a take from the script reader: which script line was at the reading mark when. |
| Secondary presenter / avatar | The cartoon 3D adult educator with the same likeness, for AI-generated lessons. |
| Selection window | The box drawn by dragging on empty canvas; it selects every layer it touches. |
| Side dock | A column at the left or right edge of the canvas holding groups of tabbed panels; drag a tab to move it between groups or float it. Can fold to icons. |
| Sign-off | `reviewerSignoff`: who approved a lesson and when. In Firestore also stored with the content's SHA-256 in `lesson_signoffs`. |
| Simple figure | A whole person drawn with a few flat shapes, made in the avatar designer, that acts out a sentence of a picture story with its body. A silhouette figure is one dark shape with no face. See [Simple Figures](Simple-Figures.md). |
| Sketch motion | An annotation outline that draws itself in, hand-drawn, when it appears. |
| SmartFocus | Zoom-and-pan clips made from the clicks and typing of a cursor track, editable afterwards. |
| Spoken form | A line written the way the narrator must be given it to say it in Egyptian, with marks where it needs them (بِالسَّنْيَة for بالثانية). Kept beside the script's own spelling in the [Egyptian Language Model](Egyptian-Language-Model.md) dataset. |
| Smart guides | Lines that appear while a layer is dragged and lines up with the stage, another layer or a zone; the layer snaps to them. ⌘ or Ctrl while dragging moves freely. |
| Snapping | Pulling a dragged layer onto a nearby guide (within about 6 screen pixels). Turned off with **Snap to guides** in the canvas menu. |
| Social queue | The posts waiting, sent or in trouble, one line per account, kept in the Mac app. See [Social Publishing](Social-Publishing.md#queue). |
| Stage layout | `preset.stageLayout`: positions with no domain field, layer order, hidden layers and animation styles. |
| Step capture | Screenshots in the media bin turned into image clips on a new timeline track. |
| Theme | A collection of presenters, drone style, badge style and palette. Each track picks one; Studio is the default. |
| Text layer | A stage text box the Typography panel styles: captions, diagram card, lockup or content-source badge. |
| Title template | Intro, outro, lower third or chapter: a reusable title whose look comes from the brand tokens. |
| Studio | `studio.learn.mostafaelsheikh.com`, where staff author content. |
| Subtitle edge | The stage edge the subtitles sit on; they move only along it and never reach the centre. |
| Timecode | A time shown as minutes:seconds:frames (MM:SS:FF, hours added past one hour) at the timeline's 25 frames per second. |
| Timeline dock | The bottom of the Stage Canvas where the timeline lives, across the whole width, as in video editors, or a column at its left or right edge: drag its header to move it, resize it from its inner edge, minimize it to its header or hide it (`Alt+9`). |
| Template | A starting stage: which layers show, where they sit, and their zones. **Lesson frame**, **Blank**, or one saved with **Save as template**. |
| Treatment | One of the four pilot renders: primary or secondary presenter, in light or dark theme. |
| Video Generator Kit | The deterministic `.zip` exported for a preset and lesson. |
| Voice version | One RVC model of Mostafa's own voice in the voice library, stored as names, hashes and consent only. |
| Window menu | The top-bar menu (and the Mac app menu-bar menu) that shows and hides the canvas panels; Alt+1 to Alt+9 toggle the first nine panels, `Ctrl+\` or `⌘\` hides the whole interface. |
| Workspace | A saved arrangement of the canvas panels for one kind of work (Edit, Design, Record, Audio, Review, Export, or your own), switched with Alt+Shift+1..6. |
| Zone | A named area of a template (portrait, text box, subtitles, drone, top chrome) where a layer belongs; drawn on the stage with **Zones on**. |
