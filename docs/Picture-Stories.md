# Picture Stories

A picture story teaches one idea as a short upright video: a narrator speaks without stopping
while a simple drawn figure acts each sentence out with props, and the key words of the sentence
appear in the picture. Mostafa asked for it on 2027-01-01 from a reel, as "a new way of learning
or presenting ideas", and asked for the features to be built in parallel threads.

**Status: being built.** This page is the study of the reel and the split of the work. Each piece
below gets its own thread and pull request, and fills in its own section here when it lands.
Built so far: [A, the story frame](#a-story-frame), [B, simple figures](Simple-Figures.md), C, the
props and places (see below), E, the number beats (see [Number Beats](Number-Beats.md)), F, the story scenes ([their section](#piece-f-story-scenes)), and D, the key-phrase looks (see [its section](#piece-d-key-phrase-looks)). The other
pieces are not yet. Each piece below gets its own thread and pull request, and fills in its own section here when it lands.

## The reel that was studied

<https://www.facebook.com/reel/28306928748971492> (134 s, 720 x 1280, Arabic; part 4 of a
series that retells one book, this part about putting a worry off to a fixed daily time).

It was watched in the browser of the Mac app: one frame every 3 seconds for the whole video,
every 0.3 s from 11.6 to 17.3 s for the motion, and the sound's loudness every 0.1 s. **The
narration was not turned into text**, so the wording is known only from the words on screen.
Reference sheets (study only, never in the repository, the app or an export) are in the project
files under `learn-studio/story-explainer/`:

| Sheet | Shows |
| --- | --- |
| `reel-overview-1-132s.jpg` | The whole upright frame at 12 moments |
| `reel-shots-0-43s.jpg`, `reel-shots-45-88s.jpg`, `reel-shots-87-133s.jpg` | The picture window every 3 s |
| `reel-motion-11-17s.jpg` | Two shots every 0.3 s |

Nothing from the reel is reused: no drawing, font file, sound or sentence. Only the way of
teaching is followed, with figures, props and places of our own.

### The frame

The frame never changes for the whole video, and is the same in every part of the series:

- a black upright page;
- at the top the series name in white calligraphy and under it the episode's name in gold, in
  quotes;
- in the middle a wide 16:9 picture window with soft dark edges, about a third of the height;
- under it the part number as letter tiles, `p a r t` in white and the number in red;
- the lower third stays empty, where the platform puts its own caption and buttons.

### Part by part

| Seconds | Part | What is on screen | How it teaches |
| --- | --- | --- | --- |
| 0 to 8 | Hook | A professor figure at a chalkboard, "a clinical trial", a brain drawn in chalk, then a close-up and a tilted red stamp "turned the scales" | Opens on a surprising result, not on the topic |
| 8 to 14 | The problem | Two figures with dizzy rings, "chronic worry"; a black storm cloud over them, "dark scenarios", lightning and rain | Names the feeling and shows it as weather |
| 14 to 20 | Group 1 | A figure pushes a heap of black thought bubbles, which break free and swarm; a dark tag with an arrow "Group 1: suppress the thoughts"; a red ribbon "resisting failed" over a scribble | An experiment told as two groups; the first fails |
| 20 to 30 | Group 2 | A scroll unrolls beside the figure, small pictures appear on it, a green tick, a green note "worry is allowed!" | The second group gets a strange rule |
| 30 to 42 | The condition | A stopwatch, "the only condition", a sector fills, "15 minutes only"; then a chair under a light with a wall clock, "a set chair + a fixed time", red stamp "not outside it!" | One number and one place, each shown alone |
| 42 to 53 | The result | A bar grows, "worry fell 60%"; a researcher in a lab; a diagram that draws itself, "control of the triggers" | The number first, then the name of why it works |
| 53 to 75 | The metaphor | The brain becomes a character with boxing gloves and a red burst; the figure answers with a calendar, "put off to a set time"; grey puffs fly away from an alarm clock; "80% went out completely" | The idea as a small fight the viewer can retell |
| 75 to 100 | A story from heritage | A scroll "engineering..."; then a scholar in silhouette in an old arched room with scales and a book, a window that goes from day to night | Links the idea to a known story, in a different drawing style |
| 90 to 108 | Order against chaos | "Random free time" as scribbles around a figure holding his head, against "strict appointments" as calendars; a dial half night and half day, "night's work" and "day's work"; three boxes on a table | Two pictures side by side in time |
| 108 to 123 | To the viewer | A figure with hands on the chest; then alone on a stage in a light before a crowd, with a heart and sweat drops | Turns from the study to the viewer's own life |
| 123 to 134 | What to do | A calendar with a red cross, an anchor with a two-colour phrase, a 3-second timer with an on/off switch, a badge "Step 5" | Ends on numbered steps, and stops without an outro |

### What the parts have in common

- **Figure.** A round white head, two short lines for eyes, brows and a mouth only when the
  feeling needs them, a thin body. The same kind of figure plays everyone, told apart by
  clothes (jacket and tie, hoodie, glasses). Always the whole body or a clear bust, acting with
  the arms: pushing, pointing, holding the head, hands on the chest, sitting, standing at a desk.
- **Props.** One or two per shot, each a plain drawing that moves: it unrolls, fills, grows,
  turns, bursts or flies away. A thing can become a character (the brain).
- **Places.** Plain paper for most shots; a few real places for the story beats (classroom,
  lab, old room, stage).
- **Words.** At most one phrase a shot, three to five words, in one of six looks: a tilted red
  stamp, a red ribbon, a dark tag with an arrow, a big number with its unit, a green handwritten
  note, and a phrase with one word in a second colour. There are no running subtitles.
- **Pace.** About 45 shots in 134 s, so a new picture every 2 to 4 seconds, and something moves
  inside every shot.
- **Sound.** The narrator speaks almost without a break: the only silence longer than 0.3 s is
  at 80.8 s, where the heritage story starts. No music could be measured under the voice (the
  gaps between phrases fall to silence), and the sound is the same in both ears. Whether there
  are sound effects on the pictures was not heard.

## What the studio has, and what is missing

| In the reel | In the studio today | Missing |
| --- | --- | --- |
| Upright video | Vertical export ([Video Export](Video-Export.md)) | Nothing |
| Fixed frame with series name, episode name, picture window, part tiles | The [story frame](#a-story-frame) | Nothing |
| Simple whole-body figures | Drawn people and the avatar designer ([Original Looks](Original-Looks.md), [Avatar Designer](Avatar-Designer.md)), 23 acting styles | A simple figure with whole-body poses and clothes to tell people apart |
| Props that move, things as characters | Annotations with sketch motion, effects, particles ([Annotations](Annotations.md), [Visual Effects](Visual-Effects.md)) | A library of drawn props with their own motion |
| Places | Places of acted scenes ([Acted Scenes](Acted-Scenes.md)) | Paper, chalkboard, lab, old room and stage in the figure's style |
| Six looks of key phrases, on the spoken word | Moving subtitles and callouts ([Cinematic Animation](Cinematic-Animation.md)) | The six looks, and showing a phrase when its word is said |
| Numbers, a growing bar, a filling timer, a dial, a diagram | Nothing of this kind | Number and chart beats |
| A shot for every sentence | Timeline from the script; acted scenes from a script as text | A story scene: a script turned into shots with figure, prop, place and phrase |
| Series with numbered parts | Projects and the Publish tab ([Projects](Projects.md), [Social Publishing](Social-Publishing.md)) | A series that holds its parts, numbers them and shares the frame |
| Narration without a break | The voice engine and Egyptian pronunciation ([Voice Engine](Voice-Engine.md), [Egyptian Pronunciation](Egyptian-Pronunciation.md)) | A check that no picture stands still too long under the voice |
| Sounds on the pictures (not confirmed) | Reaction sounds; click and whoosh sounds of page walkthroughs (pull request 106, open) | Sounds tied to a prop's motion |

## The work, in independent pieces

Each piece is an extensible studio feature with its own settings, not a one-off sample. Each
keeps to its own folders so the threads do not meet in the same files. The only shared places
are the one-line registrations (Window menu, the compositor's list of drawers, the docs lists,
this page, the plan and the roadmap), so the pull requests merge one at a time.

| Piece | What it adds | Own folders | Needs |
| --- | --- | --- | --- |
| **A. Story frame** | An upright frame as a template: series name, episode name, picture window, part tiles; fonts, colours, tile style and window height as settings; any scene of the studio plays inside the window | `frontend/src/lib/storyFrame/`, `components/storyFrame/` | Nothing |
| **B. Simple figures** | A "simple figure" base in the avatar designer: head, face marks, body, clothes and colours as settings; a pose library (stand, sit, point, push, hold the head, hands on the chest, at a desk, walk) with moves between poses; a silhouette look | `frontend/src/lib/figures/`, `components/figures/` | Nothing |
| **C. Props and places** | A library of drawn props, each with its own motions (unroll, fill, grow, turn, burst, fly away, draw itself), a face option that makes a prop a character, and five places | `frontend/src/lib/storyProps/`, `frontend/public/story/` | Nothing |
| **D. Key-phrase looks** | The six looks as text presets in the compositor, with a setting for the word that brings the phrase in, read from the voice's word times | `frontend/src/lib/cinema/labels/` | Nothing |
| **E. Number beats** | A number that counts, a bar that grows, a timer sector that fills, a day and night dial, a diagram of boxes and arrows that draws itself | `frontend/src/lib/storyData/` | Nothing |
| **F. Story scenes** | A new scene kind and the **Picture story** panel: the script is split into shots, each with a figure and pose, props, a place and a phrase, chosen by rules and changed by hand; beat kinds taken from the reel (hook, problem, two groups, rule, number, metaphor, story, to the viewer, steps); a check that warns when a picture stands still longer than a set time | `frontend/src/types/story.ts`, `frontend/src/lib/story/`, `components/story/` | Starts now with stand-in drawings; joins A to E as each merges |
| **G. Series and parts** | A series in the project library: its parts, the number of each, the shared frame, and the caption and hashtags of a part passed to the Publish tab | `frontend/src/lib/series/`, `components/series/` | A, for the shared frame; the rest starts now |
| **H. Sounds on motion** | A sound on a prop's motion and between shots, from the studio's own sounds | `frontend/src/lib/story/sound/` | Pull request 106 merged (its sounds), C and F |

### What the pieces agree on

So that the pieces can be built apart and still fit:

- Every drawing is a pure function of the time, `draw(ctx, t, params, box)`, drawn by the
  compositor, so the stage and the export show the same thing
  ([Cinematic Animation](Cinematic-Animation.md)). No second renderer.
- A shot names its parts by id: `figure` (look id, pose id, feeling), `props` (prop id, motion
  id, start), `place` id, `phrase` (text, look id, word index) and `number` (kind, value, unit).
  Piece F owns this shape in `types/story.ts`; pieces B to E publish their lists of ids.
- The shape is in `frontend/src/types/story.ts` (in `main` since 2027-01-01, ahead of the rest of
  piece F, so every piece builds against the same file):
  - `StoryDraw<P> = (ctx, t, params, box)`. `t` is in milliseconds from the moment the part comes
    in, and can be negative just before it. The drawing stays inside `box`.
  - The start of a prop, a phrase and a number is the **word** of the shot's sentence it comes in
    on, counted from 0, so the picture follows the voice when the speech gets longer or shorter.
  - Each piece gives one value: `StoryFigures` (B), `StoryProps` and `StoryPlaces` (C),
    `StoryPhrases` (D), `StoryNumbers` (E). Every move says how long it takes (`ms`) and whether
    it keeps going (`loops`); the still-picture check reads that.
  - Every option can carry `words`: the words of a sentence that make the rules pick it.
  - `ground` in the params says whether the place behind is light or dark, so ink is picked from
    the place and not from the app's theme. A place says it is dark with `dark: true`.
  - Text parts get `font`, the open preset's font families.
- A figure is never cut by the window's edge, moving or still
  ([whole hands](Motion-Capture.md#whole-hands)), and is made in the avatar designer.
- Every export and publish path calls `assertPublishable` ([Private Avatars](Private-Avatars.md)).
- All drawings, fonts and sounds are our own or freely licensed, and work offline.
- The default Studio theme has no blue or purple neon.

### Order

A, B, C, D and E start together. F starts with them against stand-ins and is the last to merge.
G starts with the series library and takes the frame when A merges. H waits for pull request
106. A first whole sample (one idea, about 60 s, upright) is made through the Picture story
panel in the real app once A, B, C, D and F are in `main`.

Two of the pieces are near paused work, and do not change it: B is a new kind of figure, not a
change to the motion model ([Motion Model](Motion-Model.md)); F is a new scene kind beside
acted scenes, with its own files ([Acted Scenes](Acted-Scenes.md)).

## A. Story frame

**Built.** A project's videos can come out as an upright page: the series' name, the episode's
name under it, the scene playing in a wide window, and the part number on tiles. The bottom of
the page stays empty, where apps put their caption and buttons.

### In the studio

Open **Window > Story frame**.

| Part | What it does |
| --- | --- |
| **Put this project's videos in a story frame** | On: every export and every post of the project is upright (1080 x 1920 with the 1080p presets, 720 x 1280 with 720p), whatever the export preset's shape. Off: videos come out as before, and the settings are kept. |
| The picture | The frame as it is exported, drawn by the same code. Its window shows the stage's final picture when that is on, otherwise a stand-in. The stage itself keeps showing the scene, so it is edited as before. |
| **Names** | The series' name and the episode's name, each up to 60 and 80 letters, and whether the episode's name is in quotes («» for Arabic, “” otherwise). A name too long for the page is written smaller. |
| **Part tiles** | The word before the number (`جزء`, `PART`, anything up to 12 letters) and the number, 1 to 999. **A tile for each letter** or **One tile for the word**, which suits joined scripts. Four shapes: soft corners, sharp corners, round, outline only. Their size. **Tiles pop in one by one** brings them in during the first second; otherwise they are there from the first frame. |
| **Colours** | Four ready looks (Night and gold, Paper, Night with a red number, Forest) and a colour for each of the seven parts. |
| **Fonts and sizes** | A font for each name and for the tiles, from the brand's and the catalog's fonts, which ship inside the app; the size of each name. |
| **Picture window** | Its width, how high it sits on the page, round corners, soft dark edges, and how much of the bottom stays empty (15 to 40%, 30% from the start). |

The frame is kept with the project, so it is saved, undone and carried in a `.lstudio` file like
the rest of the project.

### Rules

- **Any scene plays in the window, whole.** The scene is drawn by the studio's own drawing, at the
  window's size, in its own shape (16:9, 1:1 or 9:16), and only then put in the window. The window
  is sized to the scene, so it never cuts into it: no figure loses a hand to the frame. The lockup
  and the content-source badge stay on the scene, inside the window, and cannot be hidden.
- **Nothing overlaps and nothing leaves the page.** The names sit over the window and the tiles
  under it. When the settings ask for more than fits above the empty bottom, the window gets
  smaller; a row of tiles wider than the page gets smaller tiles.
- **Arabic tiles are read from the right**, with the number last. A mark stays on its letter.
- **No blue or purple in the Studio theme.** None of the looks has one. A blue or purple pick is
  drawn in the first look's colour instead, and the panel says so; a theme whose owner allows neon
  keeps the pick.
- **The same picture for the same time**: no clock and nothing kept from the frame before.
- Every export path still calls `assertPublishable`: the frame is drawn inside the export's own
  `prepare`, after that check.

### How it fits together

| File in `frontend/src/` | What it holds |
| --- | --- |
| `lib/storyFrame/types.ts` | `StoryFrameSettings`, its colours, and the layout's boxes. |
| `lib/storyFrame/settings.ts` | Defaults, the looks, the limits, `cleanStoryFrame` (every value from a file brought into range), `storyFrameOf(preset)` (null while off), `withStoryFrame`, `frameForPart` for a series, and the colours that are drawn. |
| `lib/storyFrame/layout.ts` | `storyLayout(settings, page, ratio)`: where the names, the window and each tile sit; `sceneSize`, the size the scene is drawn at. |
| `lib/storyFrame/draw.ts` | `drawStoryFrame(ctx, t, settings, box)` with `t` in ms, as every picture-story piece draws; `drawInWindow`; `drawFramedScene`, which gives the scene a canvas of its own. |
| `lib/storyFrame/fonts.ts` | Loads the frame's fonts from the app's own files. |
| `components/storyFrame/StoryFramePanel.tsx` | The panel. |

Registered in: `preset.storyFrame` (`types/blueprint.ts`, and `storyFrame` in the back end's preset
model), the panel list (`lib/workspace/panels.ts`, the Mac app's Window menu, `BlueprintStudio.tsx`)
and `lib/export/encode.ts`, where an export's page becomes upright and the scene is drawn into the
window ([Video Export](Video-Export.md#story-frame)).

For [series and parts](#the-work-in-independent-pieces) (piece G): a series keeps one
`StoryFrameSettings` value and gives each part `frameForPart(frame, { seriesName, episodeName, partNumber })`.

### Not yet

- **Live streaming** sends the scene without the frame.
- **The stage** shows the scene, not the page around it; the whole frame is seen in the panel and
  in an export.
- **Your own fonts** (added by file or link) cannot be picked for the frame yet, and a frame cannot
  be saved under a name of its own; the series piece shares one frame between parts.
- The export's batch of light and dark treatments changes the scene, not the frame's colours.

## Piece F: story scenes

**Window > Picture story** turns a script into a scene of shots. Paste what the narrator says and
press **Make the shots**: the story comes as a new scene, each sentence is one shot with its own
picture, and the narrator's voice is made by itself, as for any lesson
([Voice Engine](Voice-Engine.md)). The script is the only thing the author has to write; the
rest is chosen by rules and changed by hand.

The stage and the export draw a story through the one compositor, so they show the same picture
([Cinematic Animation](Cinematic-Animation.md)). A story scene stands beside an acted scene and
shares no file with it ([Acted Scenes](Acted-Scenes.md)).

### From the script to the shots

- **Cutting.** A shot is a line or a sentence. A sentence longer than *Longest sentence in one
  shot* (5 to 20 words, usually 10) is cut at a comma, else before a joining word, else in the
  middle, never leaving fewer than three words on a side. A scrap of one or two words joins the
  sentence before it. A story holds up to 160 shots.
- **What a shot does.** The first shot is the *hook*. A sentence with a number in digits is a
  *number*. Words such as "خطوة", "مجموعة", "شرط", "زمان", "زي", "إنت", "قلق" (and their English
  ones) make it *steps*, *two groups*, *rule*, *story*, *metaphor*, *to the viewer* or *problem*.
  A sentence that says nothing of this goes on with the part it is in.
- **Who and what.** Each kind of shot has its usual poses, feeling, prop, place and phrase look.
  Words of the sentence win over the usual choice: each pose, prop, place, phrase
  look and number kind carries its own `words`, so a piece that brings more drawings brings
  their words with it. A word is found behind ال and the joining letters (وبالمخ finds مخ), and
  never inside another word. The same pose is not held two shots in a row. One figure plays
  the whole story (*The figure who plays everyone*), so words never swap who it is; only a
  *story* shot from the past has its own figure, in silhouette. Another figure is set by hand.
- **The key words.** Two to four words in a row that say the most, inside one clause, never
  starting or ending on a small word. They come in when their first word is said.
- **A number** is shown alone, with its unit and the key words of the rest as its label. A
  percent is a bar; a unit of time is a timer.
- **When.** A prop, a phrase and a number come in on a word of the sentence. With the narrator's
  word times the moment is exact; before the voice is made it is estimated from the sentence.
  When a sentence is said again and takes longer, the later shots move with it, and so does
  anything the author added on them.

The same script always gives the same shots.

### By hand

Every shot in the panel shows its sentence, its kind and its length, and opens to **Figure,
props, place and words**: up to two figures (look, what it does, feeling, side), up to three
props (motion, the word it comes in on, side, *Has a face*), the place, the key phrase (words,
look, word, the word in the second colour) and the number. A part changed by hand says *set by
hand* and the rules leave it alone from then on, also when the sentence changes; the arrow beside
it gives it back to the rules. Shots can be added, removed, moved, split after a word, and given a
quiet moment after them. Everything is one step of Undo.

**Whole script as text** shows the story as a script and reads it back. Two marks are optional:
a kind at the start of a line (`[هوك]`, `[مشكلة]`, `[مجموعتين]`, `[قاعدة]`, `[رقم]`, `[تشبيه]`,
`[حكاية]`, `[للمشاهد]`, `[خطوات]`, or the English names) and `« »` around the words to show in
the picture. A sentence that did not change keeps its shot and its voice. **Copy the writing
brief** copies a request for a script in this shape, for any writing assistant; the studio sends
nothing itself.

**Story** holds the choices for the whole story: the figure who plays everyone, the usual place,
a cut or a fade between shots, the narrator's pace (0.8 to 1.2; the speech is made again),
running subtitles (off: the key phrase is the text on the picture), and the two limits below.

### Follow-up: story frame in the panel

The Picture story panel does not offer the [story frame](#a-story-frame) yet. A picture story can already be framed
through **Window > Story frame** (the preset's frame, off by default). A switch in the panel is a follow-up, not part
of piece F.

### Upright layout

In an upright picture a shot with one figure (and up to three things) gives the figure the full width, and the things
stand in a band above its head. A number shot with up to three things puts the number big in the middle, with the
things in a band above it. Key phrases are at least 8.5% of the picture's width, and a tag has no arrow unless one is
asked for.

### The still-picture check

The reel changes its picture every 2 to 4 seconds. The check reads how long every move takes
from the pieces (`ms`, `loops`) and warns where nothing comes in, moves or changes for longer
than *Warn when the picture stands still longer than* (1 to 6 s, usually 2.5) while the narrator
goes on. The shot gets a mark, and **Advice** at the top says how long and offers **Go to shot**.
A talking mouth does not count as a move. Advice also says when no shot shows a number, none
speaks to the viewer, the story does not end on steps, or it is shorter than 45 s or longer than
150 s. Advice stops nobody.

### Where the parts stand

The key phrase has a band at the top. Under it the picture has three sides. A figure has its
whole side to itself, so no part of it is ever cut, in 16:9, 1:1 and 9:16
([whole hands](Motion-Capture.md#whole-hands)). Props on a side share it, and sit over the
figure's head when one stands there. A number takes the sides that are free.

### The pieces it draws with

`lib/story/parts.ts` is the one place that names the pieces: the figures from piece B ([Simple Figures](Simple-Figures.md)), the key-phrase looks from piece D, props and places from piece C, and numbers from piece E. Each is one line there, and a stored story keeps its choices: an id this build does not know is kept and drawn as the first of its list.

### In the code

| File | What it holds |
| --- | --- |
| `types/story.ts` | The stored story and the contract of the pieces |
| `lib/story/rules.ts` | Cutting, kinds, and the choice of every part |
| `lib/story/story.ts` | The stored story made safe, the edits, the script as text, the brief |
| `lib/story/scene.ts` | The story on the timeline: lines, lengths, the narrator |
| `lib/story/play.ts` | The state at a moment, the moves, the still-picture check, the advice |
| `lib/story/draw.ts` | Where the parts stand, and the drawing |
| `components/story/StoryPanel.tsx` | The panel |

The story is stored as `Scene.story`; its sentences are the captions of a track marked
`storyLines`, hidden unless running subtitles are on ([Timeline](Timeline.md)). A story adds no
export or publish path of its own: it goes through the studio's export, which calls
`assertPublishable`.

### Limits

- The story frame (A) and sounds on motion (H) are not part of a story yet.
- The rules read words; they do not understand the sentence. The author corrects a wrong choice
  by hand or with a mark in the script.

## Piece C: props and places

**Status: built** in `frontend/src/lib/storyProps/` (tests in `storyProps.test.ts`), waiting for
piece F's registration in `lib/story/parts.ts`. Nothing from the reel is used: every shape is ours.

### Props

| Prop | Shape | Motions that suit it |
| --- | --- | --- |
| `clock` | A dial at ten past ten | appear, fill, turn, burst, fly-away, draw |
| `stopwatch` | A stopwatch whose sector fills as time runs | appear, fill, turn, burst, fly-away, draw |
| `calendar` | A month with a red header | appear, unroll, turn, burst, fly-away, draw |
| `scroll` | A paper scroll with a roll at each end | appear, unroll, turn, burst, fly-away, draw |
| `cloud` | A cloud that can burst into puffs | appear, burst, fly-away, turn |
| `scales` | Scales with a level beam | appear, turn, fly-away, draw |
| `boxes` | Three boxes stacked | appear, grow, turn, burst, fly-away, draw |
| `brain` | Two lobes that can burst apart | appear, burst, turn, fly-away, draw |

The eight motions are `appear`, `unroll`, `fill`, `grow`, `turn`, `burst`, `fly-away` and `draw`.
Each takes its `ms` (600 to 2200) and holds its end state; none loops. A prop with `face` set is a
character: two eyes and a mouth, worried while it bursts.

### Places

`paper`, `board` (a chalkboard with a chart), `lab`, `old-room` (arched windows) and `stage` (a
spotlight and a crowd). Each fills the box it is given, and does not change with time.

### The contract with piece F

- `drawStoryProp(ctx, t, { prop, motion, face? }, box)` and `drawStoryPlace(ctx, t, { place }, box)`
  follow `StoryDraw<P>`: `t` is in ms from the prop's own start, and nothing is drawn before 0.
  The prop is drawn as a square of 80% of the box's shorter side, centred in the box, so F gives it the box of its side.
- `STORY_PROPS` and `STORY_PLACES` are the lists for the rules: each option has `id`, `label`
  and `words`, and each prop lists its motions with `ms`. They mirror F's `StoryOption` and
  `StoryMotion` until F's types land, and then they are switched to them.
- `public/story/catalogue.json` is the same list as JSON. A test fails when the two differ.

## Piece B: simple figures

**Status: built** in `frontend/src/lib/figures/` and `components/figures/` (tests in
`figures.test.ts`), waiting for piece F's registration in `lib/story/parts.ts`. The full page is
[Simple Figures](Simple-Figures.md).

- A second base in the avatar designer: eight ready figures, settings for the figure, head, face
  marks and clothes, and a silhouette look.
- Fifteen poses (the eight planned ones, and explain, at the board, wave, think, cheer, shrug and
  slump), eleven feelings, and a move of 460 ms between any two poses.
- `STORY_FIGURES` in `@/lib/figures` is the `StoryFigures` value of the contract. A figure is sized
  by the widest it gets in any pose, so it is never cut and never changes size between poses.

## Piece D: key-phrase looks

The six looks are in the studio as [key phrases](Cinematic-Animation.md#key-phrases): **Window >
Cinema > Key phrases** adds one to any scene, and it comes in when its word is said. For story
scenes, `STORY_PHRASES` in `frontend/src/lib/cinema/labels/story.ts` gives the look ids (`stamp`,
`ribbon`, `tag`, `number`, `note`, `two-tone`), how long each moves, the words of a sentence that
suggest it, and `draw(ctx, t, params, box)` with `t` in ms from the phrase's word, in the brand's colours for the shot's `ground` and the preset's `font`. Piece F registers it in `lib/story/parts.ts`. The `number`
look is only the number and its unit as words; a number that counts or a bar that grows is piece E.
