# Recording

The studio records the screen, the camera, the microphone and system audio, each as its own
track, plus a **cursor track**: where the pointer went, what was clicked and which keys were
pressed, kept as data next to the video instead of being burnt into it. This is PR F of
[Camtasia parity](Camtasia-Parity.md). Cursor effects and keystroke callouts (PR G) and
SmartFocus auto zoom (PR H) read the cursor track.

Two things make it different from other recorders: a mistake is fixed **without stopping**
([Say it again](#say-it-again)), and a take is **on the disk from its first second**
([A take cannot be lost](#a-take-cannot-be-lost)). Why it works this way is in
[What the other tools taught us](#what-the-other-tools-taught-us).

_Last reviewed: 2027-01-01._

## Where recordings are kept

Recordings stay **on the user's own device** (decision of 2026-12-21, see the
[Platform Plan](Platform-Plan.md#decisions)):

| Where the studio runs | Where the files go |
| --- | --- |
| Mac app | `Media/` in the app's data folder (`~/Library/Application Support/Learn Studio/Media/`, or `Learn Studio Preview` for the preview app). |
| Browser | The browser's private file storage for the site (Origin Private File System, folder `media/`). The studio asks the browser to keep it (`navigator.storage.persist()`); a browser may still clear it when the user clears site data. |
| A browser without that storage | Memory only: the take plays until the page reloads. The panel says so. |

Files are named by their **SHA-256** (`<sha256>.<ext>`, with a `<sha256>.meta.json` record next
to each), so the same bytes are kept once. The lesson stores only a `LocalMediaRef` (id, hash,
duration, type, size) on each clip; Firestore never receives the bytes. A later *Save in cloud*
feature (OneDrive, Google Drive, Dropbox connectors) will copy files by the same hash.

The store is `frontend/src/lib/media/localStore.ts` (`getMediaStore()`), shared with the media
bin. In the Mac app, `desktop/src/media.js` refuses any name that is not `<sha256>.<ext>` and any
file whose bytes do not match its name.

## Recording a take

Open **Window > Recording** on the Stage Canvas.

1. Pick what the take is: **Screen lesson** (with *My camera too*, *Microphone* and *System
   audio*), **Me on camera** or **Voice only**. For the last two, *Read the script while I record*
   opens the [script reader](#reading-the-script).
2. In the Mac app, pick the screen or the window from the thumbnails. In the browser, the browser's
   own picker asks when you test the screen or press Record.
3. [Test every input](#test-before-recording), one at a time or with **Test all**.
4. Press **Record**. A 3 second countdown runs after the screen is chosen, so the picker is not in
   the take. The red bar shows the time that will be used, **Say it again**, **Pause**, **Mark** and
   **Stop**; it stays with the panel closed or the interface hidden.
5. Press **Stop** (or the browser's *Stop sharing*). The [review](#the-review) opens.

### Test before recording

The panel has a row for every input the take will use, with what its last test found: *Not tested*,
*Works* or *Needs a look*. **Test** shows or plays the input right there:

| Input | What you see or hear | What it says |
| --- | --- | --- |
| Screen | The shared screen or window, live, with its size. In the Mac app, picking another one shows it at once | The picture is black |
| Camera | Your picture, live | The picture is black (a closed cover), or too dark |
| Microphone | The level, with the part to aim for marked. **Record a 5 second test** plays you back by itself | Too quiet, too loud, a noisy room, no sound at all, or *Sounds good* |
| System audio | The level of the computer's sound, and five seconds of it played back. In the Mac app, **Play a test sound** gives it something to hear | No sound is coming in, or none was shared |

Nothing is saved, nothing opens by itself, and every test closes when the recording or the script reader
starts. A screen shared for its test is the one that is recorded: a browser does not ask for it again.
The system audio comes with the screen, so the two open and close together. The window for
[several takes of one caption](#several-takes-of-one-caption) has the same tests for the camera and the microphone.

While a take runs the bar warns when the microphone has been silent for 8 seconds or less than
2 GB is left. The take stops by itself, and is saved, when a device is unplugged or less than
300 MB is left.

**More options** holds: play the words before a retry, clean up the voice while recording, add takes
without a review, the cursor track, and the mirrored layout.

The red bar is part of the studio window, so it shows in a recording of the studio window
itself. Record another window or screen to keep it out.

### Say it again

Made a mistake? Press **Say it again** and carry on. The recording does not stop:

1. The take goes back to the start of the script line, or of the last sentence when there is no
   script. Sentences are found from the microphone's level on the device, not by an AI service.
2. The 3 seconds before that place play, so the new try starts in the same tone. This can be turned
   off. It plays while the take skips, so it is never in the result, with headphones or without.
3. The new try starts by itself. In the script reader the text is back at the start of the line.

Press it again before speaking to go back one more. Every try is kept: the review lists them and
any one can be used. Nothing is erased from the files; what is left out is written next to the
take as data (`take.edit`, below).

**Mark** (a moment to come back to) becomes a marker on the timeline.

| | In the script reader | Mac app, from any app |
| --- | --- | --- |
| Pause, resume | Space | ⌃⌥⌘P |
| Say it again | R or Backspace | ⌃⌥⌘R |
| Mark | M | ⌃⌥⌘M |
| Stop | | ⌃⌥⌘S |

In the Mac app the menu bar shows the time while a take runs, with the same four commands. In the
browser the ⌃⌥⌘ keys work while the studio's window is in front.

### The review

The review plays the take the way it will be used, skipping what is left out, over a drawing of its
sound where left-out parts are pale red. In it you can:

- pick which try to use for each thing said again, or hear one alone;
- **cut the silence at the start and the end** (on by default without a screen);
- **shorten long pauses** to 0.7 s, from their middle, so no word loses its edge (off by default);
- rename the take, and pick where it sits on the stage;
- **Add to the timeline**, **Keep for later**, **Record again** or **Delete**.

The same review opens from **Takes on this device**. Changes are kept with the take.

### Bigger and smaller pictures

Every picture has the [window controls](Blueprint-Studio.md#window-controls):

- **The camera and screen tests** in the Recording panel: maximize or full screen, to check the
  framing and the light.
- **The self view in the script reader** is a box over the script: drag it anywhere, resize it from
  any edge or corner, minimize it to its title, or maximize it, which puts your picture **behind the
  script** so you read over your own face. The reader itself has a full-screen button. All of it
  works while a take is recording and never touches the recording.
- **The review** is a window: move it, resize it (the picture grows with it), maximize it or take
  it full screen. **Minimize** puts it in a small bar and gives the studio back; the take waits,
  paused, until you restore it. The picture alone can be maximized too, and a click on it plays or
  pauses.
- **The takes of a caption** are a window too, with the same buttons for the picture in it. Maximized, the
  picture and the lanes both grow. It keeps its size from one caption to the next. Minimized while it
  records, the recording bar takes over and the take still lands in the window. Pressing a *Takes* button
  brings a minimized window back; while it records, it comes back with the caption being recorded.

Sizes and places are kept in this browser. **Esc** first makes a big picture small again; only then
does it close the review or the reader.

### A take cannot be lost

Each source is written to the device as it is recorded, about once a second: to `Media/Recording/`
in the Mac app, or the folder `recording/` of the browser's private storage. When the take is saved,
these working files go away. If the app or the Mac dies in the middle, the studio says so the next time it opens
and **Recover it** puts the take back together with its retries, marks and script times. The last
second or two, the cursor track and the drawing of the sound are lost.

At Stop each file is copied, without encoding it again, into one with its length and an index,
so a long take can be jumped in right away. A browser with no private storage records to memory, as before.

### Quality

| | Setting |
| --- | --- |
| Microphone | 192 kbit/s, with the browser's echo, noise and gain processing **off**, so the voice stays natural. *Clean up my voice while recording* turns it on. Noise can be removed later in [Audio](Audio-Editing.md). |
| Camera | 1080p where the camera has it |
| Screen and camera | 6 to 16 Mbit/s by picture size |

[Live streaming](Live-Streaming.md) keeps its own settings: 720p, with processing on.

### System audio

| Where | System audio |
| --- | --- |
| Chrome or Edge | Tick *Share audio* in the browser's picker. A tab shares its own sound. Sound for a whole screen depends on the system and the browser version; on a Mac, use the Mac app. |
| Firefox, Safari | Not offered by the browser. |
| Mac app | macOS 14.2 or later, through Electron's audio loopback. macOS asks once for *System Audio Recording*. If it is refused, the take has no system audio track. |

When system audio was asked for and not shared, the take says so.

## Reading the script

In **Window > Recording**, pick **Me on camera** or **Voice only** with *Read the script while I
record* on, then **Open the script**. The script reader (a teleprompter) covers the window with
the lesson's script. It records the camera and the microphone, or the microphone alone; no key press
is recorded.

1. Pick the **script**: one of the lesson's concepts (its [script segments](Course-Authoring.md)),
   the whole lesson, or **My own text**, which is kept in this browser per lesson and never
   added to the lesson.
2. Set the **pace** (50 to 220 words a minute) and the text **size**. **Rehearse** scrolls the
   text without recording.
3. Press **Record**. After the 3 second countdown the text starts moving.
4. After a mistake press **R** ([Say it again](#say-it-again)): the text goes back to the start of
   the line and waits for you.
5. Press **Stop**. The [review](#the-review) opens.

| Text moves | What happens |
| --- | --- |
| At a steady pace | The text scrolls at the chosen words per minute. |
| Only while I speak | The same, but the text waits while the microphone hears silence. It goes by loudness, not by the words, so it does not know which word was said. |
| When I press ↓ | The text stays until the next line is asked for. |

Keys: **Space** pauses and resumes (or rehearses before recording), **R** says the line again, **M** marks, **↑ ↓** change the line,
**+ −** change the pace, **Esc** closes the reader but never stops a running take. Clicking a
line reads from it, and the mouse wheel moves the text. **Mirror text** flips it for a glass
prompter in front of the lens, and **Visual notes** shows each segment's note above its line.

The line being read sits high on the screen, near the webcam, so the eyes stay close to the
lens. The self view is mirrored like a mirror; the recording is not. It can be [moved, resized or put behind the script](#bigger-and-smaller-pictures). The **framing guide** (waist
up with hands, or full body) is drawn on the self view only. It helps when the take will be used
to capture movement.

**On the timeline**, a take from the reader also:

- keeps the stage layers on screen to the take's end when it makes the scene longer;
- for a video that fills the stage, takes the avatar off while it plays
  (*Hide the avatar while I am on screen*), since stage layers are drawn in front of recordings;
- can add a caption track made from the script. Its times are estimates from the scrolling, so
  check them in the [Captions](Captions-and-Transcripts.md) panel. Like other captions it starts as
  `مولّد بالذكاء الاصطناعي` until an owner or reviewer approves it.

### The script track (`script-v1`)

A take made with the reader has `take.script`, a `LocalMediaRef` to a JSON file read with
`loadScriptTrack` (type `ScriptTrack` in `frontend/src/lib/recording/prompter.ts`):

```ts
{
  version: 1,
  language: string,                    // "ar-EG" when the script has Arabic, else "en"
  conceptId?: string,
  wordsPerMinute: number,
  lines: { segmentId?, text, startMs, endMs }[],
}
```

Times are ms from the start of the take, pauses left out. They say when the line was at the
reading mark, not when each word was spoken. Lines passed in under 300 ms are left out, and a line
read twice is listed twice. `cutScript(track, kept)` gives the track as the take is used, with each
line once.

### What is left out (`take.edit`) and the sound (`sound-v1`)

```ts
take.edit = {
  redos: { id, label?, tries: { startMs, endMs | null }[], use, dead: { startMs, endMs }[] }[],
  marks: { atMs }[],
  trimEnds: boolean,
  maxPauseMs: number | null,
}
```

Times are ms of the recording. `use` is the try that is used (-1 for none), `dead` is always left
out. `takeKept` in `take.ts` turns it into the parts that are used. `take.sound` is a JSON file with
the microphone's level in dB every 50 ms (`{ version: 1, stepMs, db }`), for the drawing and for
finding silence.

## On the timeline

A take adds one track per source to the scene ([Timeline](Timeline.md)), back to front:

| Source | Track kind | Clip |
| --- | --- | --- |
| Screen | `video` | `media` clip, `recordingSource: "screen"` |
| Camera | `video` | `media` clip, `recordingSource: "camera"` |
| Microphone | `audio` | `audio` clip, `recordingSource: "mic"` |
| System audio | `audio` | `audio` clip, `recordingSource: "system-audio"` |
| Cursor | `data` | `data` clip with `schema: "cursor-v1"`, `recordingSource: "cursor"` |

A take with nothing left out is one clip per source. Otherwise each part that is used is a clip, end
to end, with a 10 ms fade in the sound at the joins; drag a clip's edge to bring back what was cut.
The clips of one part share a `groupId` (the take's id for the first part, `<id>:<n>` for the next),
so they move and trim together. Screen and camera clips carry
`recordingLayout: { preset, rect, radius }`: where the box sits on the stage in percent.

### Layouts

| Layout | Screen | Camera |
| --- | --- | --- |
| Screen only | Fills the stage | Hidden |
| Screen focused (default with a camera) | Fills the stage | Small, bottom corner |
| Balanced | Large, left | Medium, right |
| Camera focused | Small, top corner | Fills the stage |
| Camera only | Hidden | Fills the stage |

When the scene plays (or the playhead is moved) in the [Timeline](Timeline.md) panel, the stage
shows the recorded screen and camera in their boxes, under the stage layers (presenter, drone,
diagram card, captions and the badge stay in front; hide or trim a layer's clip to show the
recording alone). The mic and system audio play through the audio mixer, with the levels, fades,
noise removal and effects set in the [Audio](Audio-Editing.md) panel. A hidden track is not shown and a muted track is not heard. The
files are read from the device, so this works offline.

*Mirror the layout for a right-to-left lesson* flips the layout left to right. `applyLayout` in
`frontend/src/lib/recording/take.ts` changes the layout of a placed take.

## Several takes of one caption

Any caption on the timeline can be recorded as many times as you like, by voice or on camera. The takes are then compared, and one of
them, or the best parts of several, says that caption in the lesson.

Open it from:

- the **Takes** button of the timeline, with the caption (or a recording of it) selected;
- the microphone beside a caption in the **Captions** panel, which also shows how many takes it has;
- **One caption at a time, several takes** in the Recording panel, for the caption at the playhead.

**Record.** Pick *My voice* or *Me on camera* and press *Record take 1* (R). It starts at once: the microphone and the camera are
[kept ready](#starting-at-once) while this window is open. Tick *Count 3, 2, 1* for a countdown. **Another take** (N) keeps
this one and starts the next at once; Space stops. *Next caption* goes on to the next line. The kinds can be
mixed: two takes by voice and one on camera, for example. Every take has the same safety as any other
recording: it is written while you talk and comes back after a crash.

A new take is read before it is shown beside the others, which takes a moment on a busy computer. Its place is kept while it
is read, the window grows downward only, and nothing in it moves while something is pressed (`lib/workspace/press.ts`), so a press always counts.

**What is recorded depends on what is picked:**

| | What *Record* does |
| --- | --- |
| A part of a take is picked (press it; it gets a red frame) | Records **only those words again, in their place in that take**. The words around it are not touched. The caption shows which words to say, and the recording stops by itself once they are said (Space stops it sooner). It is recorded the way its take was, by voice or on camera. It stays picked, so R tries it once more. |
| Nothing is picked (press the part again, *Unselect*, or Esc) | Adds a **new take in its own layer, right above the take you stand on**. You stand on the take you pressed or recorded last. |

A replaced part has a small round arrow. *Back to what it was* deletes the newest recording of that part; the take's own file is
never changed. Split the caption first (S) to replace fewer words.

Every take has a **number in the corner of each of its parts**, by when it was made: the first is 1. It keeps its number when it lies in
another layer and when other takes are deleted. The small numbers over the text show which take says the words from there on.

**Compare.** The text is on top and every take is under it, all on one scale: each word is as wide in every take as it is in the
text, even when one take said it faster. **One playhead crosses the text and all the takes**, so it is always at the same word in
each of them. The whole caption is in view at once; only a very long one scrolls, and the playhead stays in view. Drag it, press any word, or use the arrow keys to go word by word. Everything starts from it:

| At the playhead | Key | What it does |
| --- | --- | --- |
| Play the result, or one take | Space for the result | Plays from the playhead on |
| Compare this part | C | Plays the part under the playhead from each take, one after the other |
| Change the take | 1 to 9 | While a take plays, another one carries on **from the same word** |
| Split here, Join here | S | Cuts between the two words nearest to the playhead, or takes that cut away |
| Use here | | Says the part under the playhead with another take |

With two camera takes or more, *Watch the takes side by side* plays the pictures together. When one take pauses
longer than another, the picture that is ahead waits for its word; it never goes back. A take that crackles, has no voice, or
lost its file says so.

**Choose.** *Use all of it* takes one take. To mix, press a part of a take: it plays, and it is used for those words. The
caption is already split at commas, full stops and the pauses of the first take, so the parts stay the same when takes are added; *Split here* adds a cut or removes one.
Every join can be heard on its own, and either side of the cut moved by 40 ms a press. Takes that
are not equally loud are brought to one level (by 8 dB at most), and each join has a 10 ms fade.

**Use it in the lesson** puts the result in the caption's place as one step that can be undone:

- The AI voice of that line goes, and is not made again while the recording is there. Other lines keep it. When the
  caption is only part of a longer line, only its part of the AI voice is cut out.
- A longer result moves the rest of the scene back. Choosing a shorter one later takes that time back.
- The caption lasts as long as the recording, and its words light up when they are said.
- With a camera take the avatar can leave the stage while you are on it, and it comes back whole if you change your mind.
- *Back to the AI voice* takes the recording off the timeline. The takes stay on the device.

The choice can be opened and changed at any time, exactly as it was left. All captions share one voice
track and one camera track.

### Starting at once

Opening a microphone takes a moment and a camera about a second, so the window opens them before they are needed
(`lib/recording/devices.ts`). Each recording gets a copy of the open track, and the device stays open for the next one. Measured in the
app with stand-ins that open as slowly as real devices (0.3 s and 0.9 s):

| | Before | Now |
| --- | --- | --- |
| Press Record, by voice | 3.3 s (with the countdown) | about 0.02 s |
| Press Record, on camera | 4.2 s (with the countdown) | about 0.02 s |
| *Another take*: from the end of one to the start of the next | 3.3 s | about 0.2 s |

- **Only while this window is open**, and only when the camera and the microphone were already allowed; it never asks by itself.
  Nothing is recorded until you press Record. macOS shows its orange or green light, because the device is open.
- They close with the window, when it is minimized with nothing recording, when the page is hidden, and after two minutes with no key or mouse; the next move opens them again.
- A Bluetooth microphone is not kept open, because that makes everything heard in the same headset sound like a phone call.
- Turn *Keep the mic ready* off and they open when you press Record.

Everywhere else the camera and the microphone open together, not one after the other, and during the countdown, not before it.

### How the takes are lined up

`lib/recording/lineUp.ts` matches the sound of each take to the first one (dynamic time warping over a mel
spectrum, every 20 ms), so the same moment is found in all of them with no model and no network. Where
each word is comes from the voice engine's Whisper when the engine is running on this computer. Otherwise it is estimated:
the words are shared over the phrases that were heard, and commas and full stops are put on pauses. An estimate can
be a little off inside a long phrase with no pause; hear the join and move the cut. Cuts are placed in the
middle of a pause, or at the quietest moment near the word. A take that leaves words out, or says other words, cannot be
matched well there. The waveforms are drawn stretched to the words (`wordScale` in `lib/recording/montage.ts`), so their width is not
time: the length of each part is in its tooltip. Takes longer than 80 seconds are lined up by their pauses alone.

A take remembers its caption (`take.caption`: the clip's id and text, its `number`, and its `layer` when it is not on top of the older ones).
A part that was said again is a recording of its own with `take.caption.replaces` (the take and its words); `sourceOf` in
`lib/recording/montage.ts` finds the newest one that says a word, and `lineUpPart` matches it to the words it replaces. When captions are made again from the script, takes follow
the caption with the same words. On the timeline each clip has `captionTake`: the caption, the take, the words it
says, the stretch of the take, and on the first clip what the place was like before.

## The cursor track (`cursor-v1`)

The cursor track is a JSON file in the local store, read with `loadCursorTrack`. Type
`CursorTrack` in `frontend/src/lib/recording/cursorTrack.ts`:

```ts
{
  version: 1,
  width: number, height: number,       // recorded surface in px
  source: "window" | "screen",         // studio window, or a whole display (Mac app)
  scale?: number,                      // devicePixelRatio or the display's scale factor
  samples: { t, x, y }[],              // pointer positions
  clicks: { t, x, y, button: "left" | "middle" | "right", double?, up? }[],
  keys: { t, key, code?, ctrl?, alt?, shift?, meta?, redacted? }[],
}
```

- `t` is ms from the start of the take, with pauses and the countdown left out. Each list is
  sorted by `t`.
- Moves are kept at most about 60 a second and only when the pointer moved; the last point
  before a pause in movement is kept.
- `up` is when the button was released, for drag and hold effects.
- Helpers: `parseCursorTrack` (checks and sorts stored data), `cursorAt(track, t)` (the
  position at any time), `sliceCursorTrack` (a time range, shifted to 0) and `toCursorEvents`
  (seconds and percent, for SmartFocus).

**What is recorded where:**

| | Pointer position | Clicks | Keys |
| --- | --- | --- | --- |
| Browser | Inside the studio window | Inside the studio window | Inside the studio window |
| Mac app, recording a screen | The whole display | Inside the studio window | Inside the studio window |
| Mac app, recording a window | Inside the studio window | Inside the studio window | Inside the studio window |

Clicks and keys in other apps would need a system-wide keyboard and mouse hook (a native module
and the Accessibility permission). That is left out on purpose.

**Privacy rules:**

- Keys are only recorded while a recording runs and the red bar shows.
- A key typed in a password field, a payment or one-time-code field (`autocomplete` with
  `password`, `cc-`, `one-time-code`, `webauthn`), or inside anything marked `data-no-record`,
  is stored as `•` with `redacted: true` and no code.
- Bare modifier keys and auto-repeats are not stored.

## Mac app permissions

macOS asks once per app for the camera, the microphone, *Screen & System Audio Recording* and,
for system audio, *System Audio Recording*. The texts come from `extendInfo` in
`desktop/electron-builder.config.js`. If one was refused, turn it on in **System Settings >
Privacy & Security** and restart the app. The page asks for camera and microphone access through
`learnStudioDesktop.recording.permissions` before it records, and only the app's own pages may
use the camera, microphone or screen.

## Files

| File | What it does |
| --- | --- |
| `frontend/src/lib/media/localStore.ts` | The local media store (OPFS, Mac app folder, memory). |
| `frontend/src/lib/recording/session.ts` | One recording: a MediaRecorder per source, pause and resume, error messages, the page's cursor events. |
| `frontend/src/lib/recording/parts.ts`, `parts.worker.ts` | Files that are still being written (browser worker, Mac app, memory). |
| `frontend/src/lib/recording/journal.ts` | A running take on the disk, and recovering one that was cut off. |
| `frontend/src/lib/recording/seekable.ts` | The copy with a length and an index (mediabunny). |
| `frontend/src/lib/recording/redo.ts` | Say it again: the tries, the marks and what is left out. |
| `frontend/src/lib/recording/sound.ts`, `micMonitor.ts` | The microphone's level, sentences and advice; playing the last seconds. |
| `frontend/src/lib/recording/picture.ts` | Whether a camera or a shared screen is black or too dark, in words. |
| `frontend/src/lib/recording/prompter.ts` | The script reader's logic: scripts of a lesson, position and pace, the voice gate, the script track and captions from it. |
| `frontend/src/components/recording/ScriptReader.tsx` | The script reader's screen. |
| `frontend/src/lib/recording/cursorTrack.ts` | The cursor track type, recorder and helpers. |
| `frontend/src/lib/recording/layouts.ts` | The layout presets. |
| `frontend/src/lib/recording/take.ts` | Saving a take, placing it on a scene, changing its layout. |
| `frontend/src/lib/recording/devices.ts` | The camera and the microphone kept ready for the next take. |
| `frontend/src/lib/recording/lineUp.ts` | Finds the same words in every take of a caption. |
| `frontend/src/lib/recording/follow.ts` | Keeps the pictures of the other takes at the word that is heard. |
| `frontend/src/lib/recording/montage.ts` | Which take says which words, the splits, the moved cuts and the level. |
| `frontend/src/lib/recording/captionTakes.ts` | A caption's takes, and putting the choice on the timeline and taking it off. |
| `frontend/src/components/recording/CaptionTakes.tsx` | The screen where a caption's takes are recorded, compared and joined. |
| `frontend/src/components/recording/` | The Recording panel, the red recording bar, the review, the test of every input (`InputTests`, `useScreenTest`), the recorded clips on the stage (`RecordedMediaLayer`) and the controller that keeps a recording running when the panel closes. |
| `desktop/src/media.js` | The Mac app's media folder. |
| `desktop/src/parts.js` | The Mac app's folder for takes being recorded. |
| `desktop/src/recordingControls.js` | The menu bar item and the shortcuts from any app. |
| `desktop/e2e/recording.e2e.js` | The [end-to-end test](Testing.md#recording-end-to-end). |
| `desktop/src/recording.js` | The Mac app's source list and whole-screen cursor sampling. |

A camera take can be read into an animation script for the avatars with **Make animation
script**: the face button on a camera take here, the button on the script reader's review
screen, or the Motion capture panel ([Motion Capture](Motion-Capture.md)).

## What the other tools taught us

Looked at on 2026-12-23, from the makers' own pages and their users' requests.

| Tool | Good | Missing | What the studio does |
| --- | --- | --- | --- |
| Loom ([rewind](https://support.atlassian.com/loom/docs/trim-your-video-while-recording/)) | Goes back while recording | Only in the Chrome extension on paid plans, and you find the place by hand | Finds the start of the line or sentence by itself |
| Audacity ([punch and roll](https://manual.audacityteam.org/man/punch_and_roll_record.html)) | Plays the words before the retry | Erases what came after the splice, and you stop and click first | Plays them without stopping, and keeps every try |
| Descript ([retakes](https://www.descript.com/ai/remove-retakes)) | Drops retakes afterwards | Found after the fact, by an AI service; users ask for keep, discard or retake right after stopping | The choice is known while recording, and the review asks |
| OBS ([hybrid MP4](https://obsproject.com/kb/hybrid-mp4)) | A crash does not break the file | Its chapters are lost in a crash; no editor | Disk writing plus retries, marks and script times |
| Screen Studio ([changelog](https://screen.studio/changelog)) | Warns about silence, unplugged devices and low disk; marks with a shortcut | Mac only, paid, no script reader | The same warnings, and the browser too |
| Teleprompter apps | The text waits for the voice | Lose their place off the script | *Say it again* puts the text back |
| Camtasia ([recovery](https://support.techsmith.com/hc/en-us/articles/203728528)) | Separate tracks | Recovery may fail; silent microphones found afterwards | Recovery is offered by itself; the check speaks in words |

## Not yet

- Following the reader's actual words. That needs live speech recognition on the device.
- Showing the camera take inside the presenter's box; it fills the stage or sits in a corner.
- Recording a region of the screen (crop the screen clip instead, with PR I).
- [Motion capture](Motion-Capture.md) reads the whole take, with the parts left out.
- Rendering the cursor, clicks and keys on the stage is PR G; zooms from them are PR H.
