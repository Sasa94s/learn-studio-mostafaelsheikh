# Recording

The studio records the screen, the camera, the microphone and system audio, each as its own
track, plus a **cursor track**: where the pointer went, what was clicked and which keys were
pressed, kept as data next to the video instead of being burnt into it. This is PR F of
[Camtasia parity](Camtasia-Parity.md). Cursor effects and keystroke callouts (PR G) and
SmartFocus auto zoom (PR H) read the cursor track.

_Last reviewed: 2026-12-21._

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

1. Pick the sources: **Screen**, **Camera**, **Microphone**, **System audio** and **Cursor
   track**. Camera and microphone have a device menu when there is more than one.
2. In the Mac app, pick **what to record** from the thumbnails (a whole screen or one window).
   In the browser, the browser's own picker asks after you press Record.
3. Pick a **layout** (below) and whether to mirror it for an Arabic lesson.
4. Press **Record**. A 3 second countdown runs after the screen is chosen, so the picker is not
   in the take. A red bar at the top of the window shows the time, Pause, Resume and Stop; it
   stays there with the panel closed or the interface hidden.
5. Press **Stop** (or the browser's *Stop sharing*). The take is saved on the device and, when
   *Add each take to the timeline* is on, placed on the current scene at the playhead.

The **Takes on this device** list previews a take with its layout and the cursor drawn over the
screen, adds it to the timeline again, or deletes its files.

The red bar is part of the studio window, so it shows in a recording of the studio window
itself. Record another window or screen to keep it out.

### System audio

| Where | System audio |
| --- | --- |
| Chrome or Edge | Tick *Share audio* in the browser's picker. A tab shares its own sound. Sound for a whole screen depends on the system and the browser version; on a Mac, use the Mac app. |
| Firefox, Safari | Not offered by the browser. |
| Mac app | macOS 14.2 or later, through Electron's audio loopback. macOS asks once for *System Audio Recording*. If it is refused, the take has no system audio track. |

When system audio was asked for and not shared, the take says so.

## On the timeline

A take adds one track per source to the scene ([Timeline](Timeline.md)), back to front:

| Source | Track kind | Clip |
| --- | --- | --- |
| Screen | `video` | `media` clip, `recordingSource: "screen"` |
| Camera | `video` | `media` clip, `recordingSource: "camera"` |
| Microphone | `audio` | `audio` clip, `recordingSource: "mic"` |
| System audio | `audio` | `audio` clip, `recordingSource: "system-audio"` |
| Cursor | `data` | `data` clip with `schema: "cursor-v1"`, `recordingSource: "cursor"` |

All clips of a take share `groupId` (the take's id), so they move and trim together, start at
the same time and last as long as the take. Screen and camera clips carry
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

*Mirror for an Arabic lesson* flips the layout left to right. `applyLayout` in
`frontend/src/lib/recording/take.ts` changes the layout of a placed take.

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
| `frontend/src/lib/recording/cursorTrack.ts` | The cursor track type, recorder and helpers. |
| `frontend/src/lib/recording/layouts.ts` | The layout presets. |
| `frontend/src/lib/recording/take.ts` | Saving a take, placing it on a scene, changing its layout. |
| `frontend/src/components/recording/` | The Recording panel, the red recording bar, the take preview, the recorded clips on the stage (`RecordedMediaLayer`) and the controller that keeps a recording running when the panel closes. |
| `desktop/src/media.js` | The Mac app's media folder. |
| `desktop/src/recording.js` | The Mac app's source list and whole-screen cursor sampling. |

## Not yet

- Recording a region of the screen (crop the screen clip instead, with PR I).
- Very long takes are held in memory until Stop; a take of an hour of screen video at 6 Mbit/s
  is about 2.7 GB. Writing chunks to disk while recording is a follow-up.
- Rendering the cursor, clicks and keys on the stage is PR G; zooms from them are PR H.
