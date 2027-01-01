# Timeline

The lesson video timeline is the shared model behind the [Camtasia parity](Camtasia-Parity.md)
work: scenes, tracks, clips, markers and transitions. Every feature that places something in
time (annotations, recordings, cursor effects, motion, effects, audio, captions, quizzes in the
video, export, comments) builds on it. This page is the contract between those features.

_Last reviewed: 2026-12-23._

## Where it lives

| File | What it holds |
| --- | --- |
| `frontend/src/types/timeline.ts` | The types: `LessonVideo`, `Scene`, `Track`, `Clip`, `Marker`, `Transition`, `LocalMediaRef`. |
| `frontend/src/lib/timeline/registry.ts` | Clip kinds known at run time: which tracks may hold them and how a stored payload is cleaned. |
| `frontend/src/lib/timeline/model.ts` | Creating and cleaning timelines, scene order, what plays at a time, scene start times. |
| `frontend/src/lib/timeline/edit.ts` | Edits: add, append, move, split, trim, ripple delete, speed, freeze frame, snapping. |
| `frontend/src/lib/timeline/history.ts` | Undo and redo for any immutable value. |
| `frontend/src/lib/timeline/kinds.ts` | One import per module that registers clip kinds, so every place that opens a timeline cleans it the same way. |
| `frontend/src/components/timeline/useStudioScene.tsx` | The canvas's shared state: the selected lesson's video, the current scene, the playhead, playing, edits with undo and redo, and saving. |

A lesson keeps its video in `lesson.video`. It is part of the lesson's reviewed content, so a
change to it by anyone but the owner or a reviewer sends a supervised lesson back to
`مولّد بالذكاء الاصطناعي`, like any other lesson edit ([Content Governance](Content-Governance.md)).

## Rules

- **Times are whole milliseconds**, counted from the start of the scene. A clip's position is
  `startMs` and `durationMs` on the timeline, plus `sourceInMs` (where in the source it
  starts) and `speed` (0.1 to 10). A `freeze` clip holds the frame at `sourceInMs`.
- **Ids are strings** made by `newId(prefix)`, random enough that two devices never clash.
  Comments, keyframes and quiz links point at scene, track, clip and marker ids.
- **Clips on one track never overlap** and are sorted by start. An edit that would break this,
  or that touches a locked track, returns the same scene object, so callers can tell nothing
  changed (and history ignores it).
- **Media stays on the user's device.** Clips point at files with a `LocalMediaRef`
  (`mediaId`, `sha256`, `durationMs`, `mimeType`); only that reference is stored with the
  lesson. A cloud copy is another place for the same `sha256`, not a new id.
- **A scene is at least as long as its content.** `durationMs` grows to the end of the last
  clip or marker.
- **Transitions** come in to a scene from the one before (`transitionIn`), for the whole
  frame or only for chosen stage layers that carry over. A transition overlaps the two scenes
  by its length, which `sceneStarts` and `lessonDuration` count.
- **Lines with their own way of speaking** are on the scene in `lineStyles` (segment id to the
  way's name); see [Voice Engine](Voice-Engine.md#voice-and-speaking).

## Built-in kinds

| Clip kind | Track kind | Payload |
| --- | --- | --- |
| `stage-layer` | `stage-layer` | `layerId` (presenter, drone, diagram, captions) and an optional animation style. |
| `media` | `video` | A local video or image file. |
| `audio` | `audio` | A local audio file, `volume` 0 to 2, fade in and out. |
| `caption` | `caption` | Caption text and its language (`ar` or `en`). The captions module adds word timings (`words`) and track settings (`captions`); see [Captions and Transcripts](Captions-and-Transcripts.md#how-captions-sit-on-the-timeline). |
| `data` | `data` | Timed data that is not media, such as the recorded cursor track, as a local file with a `schema` name like `cursor-v1` (the cursor track's format is on [Recording](Recording.md#the-cursor-track-cursor-v1)). |

Added by features ([Motion](Motion.md)): the `camera` clip kind on a `camera` track (one
zoom-and-pan animation each), and the `motion` setting on stage-layer clips (keyframes,
behavior, motion path), which follows splits and start trims through a clip edit hook.

Added by features: `performance` clips on a `performance` track, an animation script the presenter plays ([Motion Capture](Motion-Capture.md#on-the-timeline-and-in-the-export)).

Added by features: `vfx` clips on `vfx` tracks, `acting` clips on an `acting` track, `mood` markers, `captionLook` on caption tracks and `mediaLook` on media clips ([Cinematic Animation](Cinematic-Animation.md)); `phrase` clips on `phrase` tracks ([Key phrases](Cinematic-Animation.md#key-phrases)).

Added by features: `Scene.skit`, `skitLines` on its caption track and `skitLine` on each of its captions ([Acted Scenes](Acted-Scenes.md)). The lines are placed from the script, so moving one of these captions by hand lasts until the script changes.

Added by features: `Scene.story`, `storyLines` on its caption track and `storyShot` on each of its captions ([Picture Stories](Picture-Stories.md#piece-f-story-scenes)). The shots are placed from the script and the speech, so moving one of these captions by hand lasts until the story changes.

Added by features: `skitSounds` on an acted scene's *Reactions* track and `skitSound` on each of its sounds ([Reaction Sounds](Reaction-Sounds.md#in-an-acted-scene)).

Added by features: `keystroke` clips on a `keystroke` track and the `cursorEffects` clip setting ([Cursor Effects](Cursor-Effects.md)).

Kinds added by other features:

| Clip kind | Track kind | Payload | Added by |
| --- | --- | --- | --- |
| `title` | `title` | A title template's text (`templateId`, `heading`, `subheading`, `direction`) and the bin item it came from. | [Media bin](Media-Library.md#title-templates) (`lib/media/timelineClips.ts`) |

Clip settings added by other features: `transitionIn` (`{ type: fade, slide or zoom, durationMs }`,
played over the start of the clip, from the clip before it), used by
[step capture](Media-Library.md#step-capture).

Markers: `marker` (a plain marker) and `chapter` (with a title).

## Adding a kind or a setting

A feature adds what it needs **in its own files**, without editing the timeline files, using
TypeScript module augmentation, and registers its clip kinds at run time:

```ts
// frontend/src/lib/annotations/timeline.ts
import { registerClipKind } from "@/lib/timeline";

declare module "@/types/timeline" {
  interface ClipPayloads { annotation: AnnotationPayload }   // a new clip kind
  interface TrackKinds { annotation: true }                   // a new track kind
  interface ClipExtensions { effects?: EffectStack }          // a setting on every clip
  interface TrackExtensions { audioTrack?: AudioTrackSettings } // a setting on every track
  interface MarkerPayloads { quiz: { quizId: string } }       // a new marker kind
}

registerClipKind("annotation", {
  trackKinds: ["annotation"],
  sanitizePayload: (raw) => cleanAnnotation(raw), // null drops the clip
});
```

Settings that keep their own times inside a clip (keyframes, word timings, volume points)
register an edit hook, so splits, start trims and ripple deletes keep those times with the
source:

```ts
registerClipEditHook("motion", {
  split: (left, right, offsetMs) => [left, right],   // divide the keys between the halves
  trimStart: (clip, deltaMs) => clip,                 // shift the keys by the cut amount
});
```

**The playhead follows the sound.** While audio plays, the time comes from the audio device's own
clock (`followSound` in `lib/audio/playbackGate.ts`); without sound it comes from
`performance.now()`. During playback the tracks are not redrawn, only the playhead
(`components/timeline/Still.tsx`), and `ClipWave.tsx` draws each audio clip's waveform.

Settings added so far: `clip.audio` and `track.audioTrack` from
`frontend/src/lib/audio/timelineAudio.ts`, with the `audio-volume-points` edit hook
([Audio Editing](Audio-Editing.md#on-the-timeline)). `kinds.ts` imports that module.

Clips of a kind that is not registered, and fields the model does not know, are kept as they
are when a timeline is cleaned, so data from a newer studio is never lost by an older one.

## On the canvas

The Stage Canvas wraps its panels in `StudioSceneProvider`, so any panel or stage layer reads
the timeline with `useStudioScene()`:

| Field | What it is |
| --- | --- |
| `lesson`, `video`, `scene`, `sceneId`, `selectScene(id)` | The selected lesson, its cleaned video and the current scene. |
| `timeMs`, `setTimeMs(ms)`, `playing`, `setPlaying(b)` | The playhead in ms from the scene start, and playback. |
| `editScene(fn)` | Applies an edit from the table below to the current scene as one undoable step, and saves. |
| `setVideo(next)` | Replaces the whole video (scene order, new scenes) as one step, and saves. |
| `ensureScene()` | Adds a first scene when the lesson has none. |
| `undo()`, `redo()`, `canUndo`, `canRedo`, `canEdit` | History, and whether the current role may edit. |

Saving goes through the same review governance as course edits: a timeline change by anyone
but the owner or a reviewer sends a supervised lesson back to `مولّد بالذكاء الاصطناعي`.

## Edits

| Function | What it does |
| --- | --- |
| `addClip`, `appendClip` | Put a clip on a track, or right after its last clip (with an optional gap). |
| `moveClip` | Move a clip in time, or onto another track that accepts its kind. |
| `splitClip` | Cut a clip in two at a time; the right half keeps its place in the source. |
| `slipClip` | Show another part of the source in the same place and length. |
| `duplicateClip` | Copy a clip right after itself. |
| `trimClip` | Move a clip's start or end edge, within the media's length and its neighbours. |
| `rippleDeleteRange` | Remove a time range on every unlocked track and close the gap; markers after it move left. Text-based editing uses it to cut words. |
| `rippleDeleteClip` | Remove a clip and pull the later clips on its track left. |
| `setClipSpeed` | Change speed; the clip keeps its source span, so its length changes. |
| `insertFreezeFrame` | Hold a frame for a while inside a clip and push the rest of the track right. |
| `snapTime` | The nearest clip edge, marker, playhead, scene edge or grid line within a threshold. |
| `createHistory`, `pushHistory`, `undo`, `redo` | Undo and redo, up to 200 steps. |

The **Timeline** (`frontend/src/components/timeline/TimelinePanel.tsx`) is the editor for all of
this; `SceneStage` shows the stage at the playhead. How to use it: [Studio Guide](Studio-Guide.md#timeline).

### What a lesson opens with

`seedProjectVideo(preset, lesson)` in `frontend/src/lib/stage/scriptScenes.ts` is the video the
studio shows: the lesson's own `video` when it has scenes, otherwise `videoFromScript`, which
builds one scene per concept with script segments from the same script the stage preview plays:

| Part | Made from |
| --- | --- |
| Stage-layer tracks | A track per stage layer, covering the scene with no gaps, cut where `playbackStyles` changes the layer's animation between segments. A clip carries `animation` only where the script differs from the preset's style; drone clips are labelled with their cue. |
| Subtitle track | A `caption` track (`العربية (script)`, `مولّد بالذكاء الاصطناعي` until signed off) with a cue per segment's `spokenText`. |
| Presenter acting | An `acting` clip over the whole scene with the usual choices, so the presenter on the stage speaks, blinks and moves with the voice from the start, whichever avatar it is. **Speak, blink, breathe…** in the Cinema panel turns it off. |
| Markers | One per segment, at its start, named after its `shotCode`. |

`StudioSceneProvider` uses it only to build the starting undo history, so showing it is not an
edit and nothing is saved; the first edit saves the whole video through the usual governance.
A lesson with no video concepts (a blank project) gets no scenes.

### The docked timeline

As in video editors, the timeline is not a floating panel: `TimelineDock` docks it under the
stage across the whole canvas, or as a column at the left or right edge. Drag its header out of
the dock towards an edge to move it (a highlight shows where it lands, Esc calls it off), use the
dock buttons in its header, or the **Window** menu. At a side it takes the canvas's outer edge and
the panel dock of that side stands beside it. In `frontend/src/lib/workspace/panels.ts` the timeline entry has
`docked: "bottom"`, so `panelInsets` leaves it out and the dock is laid out on its own:

| Piece | What it does |
| --- | --- |
| `layout.dock` | `{ edge, height, width, collapsed }`, saved with the panel layout; `height` is used at the bottom and `width` at a side. A layout saved before the edges opens at the bottom. A layout saved before the dock opens the timeline once. |
| `DOCK` | Default height 280 px, at least 150 px, header 36 px, at most 70% of the canvas. At a side: default width 440 px, at least 280 px, and it always leaves the stage 320 px. |
| `dockInset(layout, available, canvasHeight)` | The room the dock takes at the bottom: 0 when hidden, at a side or with the whole interface hidden, the header when collapsed. The stage's free area, the status bar, the lesson preview bar and the floating panels all keep above it. |
| `timelineInsets(layout, available, canvas)` | The same room for each edge; at most one is not 0. |
| `moveTimeline(layout, edge, available, canvasWidth)` | Moves it. If the stage would be left with less than 560 px, that side's panel dock folds to icons, and opens again when the timeline leaves. |
| `timelineEdgeAt(x, y, area)` | The edge a dragged header would dock to (`lib/workspace/windows.ts`). |
| `setDock(layout, patch)` | Resize or collapse; `Workspace.setDock` in `useWorkspaceLayout`. |

While the playhead moves, `followScroll(mode, playing, x, scrollLeft, viewPx)` in the same
`view.ts` gives the timeline's next scroll position: `page` turns a page at the right edge,
`smooth` keeps the playhead centred, `off` leaves the scroll alone (Premiere Pro's Timeline
Playback Auto-Scrolling options). The mode is kept in localStorage `learn-studio.timeline.follow`.

Timecode and zoom helpers are in `frontend/src/lib/timeline/view.ts`: `formatTimecode` (MM:SS:FF
at `EDIT_FPS` = 25, hours past one hour), `stepFrames`, `fitZoom`, `zoomStep`, `clampZoom`
(4 to 800 px per second) and `rulerTicks` (a readable tick step for the zoom, with a labelled
major tick every five).

The tools and keys follow the common ground of Final Cut Pro, Premiere Pro, DaVinci Resolve and
CapCut: Select `A`, Blade `B`, Slip `Y`, snapping `N`, duplicate `⌘D`, split at the playhead `⌘B`, `Delete` leaves a gap
and `⇧Delete` ripples, freeze frame `⌥F`, marker `M`, `K`/`L` to pause and play, the
arrows to step frames, `⌘=`/`⌘−`/`⇧Z` to zoom. They act only while the timeline has focus, and
stop there, so the canvas keeps its own keys elsewhere. `Space` is the exception: it plays and pauses
from the playhead anywhere in the studio (`components/timeline/SpacePlayback.tsx`; `spaceIsTaken` in
`lib/workspace/viewport.ts` names the text fields, dialogs and menus that keep it). It acts on release,
and a pointer press while it is held makes it a canvas pan instead.
