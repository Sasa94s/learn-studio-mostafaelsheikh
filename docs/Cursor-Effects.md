# Cursor Effects

Cursor effects and keystroke callouts for screen recordings: group **G** of the
[Camtasia parity](Camtasia-Parity.md) work. They read the cursor track that the recorder makes
(group F) and draw over the recorded video, in the studio preview and in the video export. The
recording itself never changes: every effect, and every edit to the cursor path, is a setting on
the clip, so the same lesson always renders the same frames.

_Last reviewed: 2026-12-21._

## What it does

| Feature | How it works |
| --- | --- |
| Cursor look and size | Draw an arrow, a hand pointer or a dot over the recording, or hide the cursor. Size 50 to 300 percent; it shrinks a little while a button is held. |
| Smoothing | A time-based weighted average over up to 300 ms either side of each point, so a fast flick and a slow drift are evened out the same way. |
| Jitter removal | While the cursor stays within a few pixels of where it settled (0 to 20 px), it is held still. Real moves are kept. |
| Straight moves | Each move between two stops (a rest of 120 ms or more, or a click) becomes a straight, eased glide. Drags keep their recorded path. |
| Hide when idle | The cursor fades out after it has been still for a set time and comes back on the next move or click. |
| Cursor path editing | In the panel, while paused, drag on the preview to put the cursor somewhere else at that moment. The path blends back to the recording within 250 ms either side. |
| Highlight | **Halo** (a soft coloured circle), **Spotlight** (dims everything outside a circle) or **Magnify** (a round lens that enlarges the screen under the cursor, 120 to 400 percent). |
| Click effects | **Ring**, **Ripple** (three rings) or **Dot**, in a chosen colour, size and length. A double click draws two rings; a right or middle click draws a dashed ring. Optional click sound. |
| Keystroke callouts | Shortcuts (`⌘ ⇧ P`, `Ctrl + Shift + P`) and typed text as on-screen labels. See below. |

Clicks always land exactly where they were recorded, however much smoothing or straightening is
on, so a click never looks like it missed its button.

## Keystroke callouts

- A key pressed with Ctrl, Alt or Cmd, or a named key (Enter, Esc, Tab, arrows, F1 to F24), is a
  **shortcut** and gets its own callout. The same shortcut pressed again quickly shows a count
  (`⌘ Z ×2`).
- Plain typing within the join time (100 to 3000 ms) is one **text** callout that grows as the
  keys come in. Backspace takes back the last character. Arabic text is drawn right to left.
- Key names follow the Mac (`⌃ ⌥ ⇧ ⌘`, Apple's order) or Windows (`Ctrl + Shift + Alt`) style.
- **Privacy:** keys are recorded only while the recorder is visibly on. Keys typed in a password
  or other sensitive field reach the studio already **redacted** as `•`, so a callout shows dots,
  never the text. Turning off **Show typing too** shows only shortcuts.
- On the timeline, **Make keystroke callouts on the timeline** turns the keys of a screen
  recording into clips on a **Keystrokes** track. They can then be moved, trimmed, re-worded or
  deleted like any clip. Making them again replaces only the callouts made from that recording.

## Colours

Highlight and click colours come from a short list: the Studio accent (amber, the default), the
brand ink and success colours, a soft red, orange and white. Any stored colour that is a
saturated blue, indigo, violet or purple is replaced by the accent when the settings are loaded
(`isBlueOrPurple` in `settings.ts`), so the effects never add blue or purple neon to the Studio
theme ([Brand and Guardrails](Brand-and-Guardrails.md)).

## In the studio

Open **Window → Cursor effects** (no shortcut; Alt+9 is the timeline). The panel shows a live
preview with play, pause and a time slider, then the **Cursor**, **Highlight**, **Clicks** and
**Keystroke callouts** sections and **Reset to defaults**.

- When the current scene has a screen recording (a video clip on a video track; the one under
  the playhead, else the first), the panel edits that clip's settings through the shared scene,
  so **Undo** and **Redo** work.
- Without one, the panel edits the **defaults** that new screen recordings start with, kept in
  this browser, and previews them on a short demo track (a move, a click on a button, typing,
  `⌘ S` and a right click). The demo is generated and never goes into a kit.
- The preview has its own small play loop for trying settings; it is not the scene's playback
  clock, which the timeline owns.

Readers (reviewer, learner) see the panel read-only.

## Data

On the [Timeline](Timeline.md), a screen-recording clip carries `cursorEffects`
(`ClipExtensions`), and keystroke callouts are clips of kind `keystroke` on a `keystroke` track,
both added from `frontend/src/lib/cursor/timeline.ts` and loaded through
`frontend/src/lib/timeline/kinds.ts`.

```ts
cursorEffects: {
  version: 1,
  look: "arrow" | "pointer" | "dot" | "hidden",
  scalePercent: 100,        // 50–300
  smoothing: 40,            // 0–100 (0–300 ms window)
  jitterPx: 3,              // 0–20
  straightenMoves: false,
  hideIdleAfterMs: 0,       // 0 = never, up to 10000
  pins: [{ t, x, y }],      // path edits, recording time and pixels
  highlight: { kind: "off" | "halo" | "spotlight" | "magnify", radiusPx, opacityPercent, magnifyPercent, color },
  clicks: { kind: "off" | "ring" | "ripple" | "dot", color, radiusPx, durationMs, leftOnly, sound },
  keystrokes: { enabled, position, labelStyle: "mac" | "windows", showTyping, joinWithinMs, holdMs, fontSizePx },
}
// keystroke clip payload
{ label: string, kind: "combo" | "text", rtl: boolean, sourceClipId: string }
```

Path edits use **recording** time and pixels, so splitting, trimming or changing the speed of the
clip does not move them; no clip edit hook is needed. Every stored value is cleaned on load
(`sanitizeCursorEffects`): out-of-range numbers are clamped and unknown values fall back to the
defaults.

The cursor track itself is the recorder's `CursorTrack` (`frontend/src/lib/recording/cursorTrack.ts`,
group F): `samples`, `clicks` (with optional `up`), `keys` (with optional `redacted`), in recorded
pixels and milliseconds from the start of the take. Group G only reads it.

## Code

| File | What it holds |
| --- | --- |
| `frontend/src/lib/cursor/types.ts` | `CursorEffects` and the cursor track fields it reads. |
| `frontend/src/lib/cursor/settings.ts` | Defaults, ranges, option lists, colour guard, `sanitizeCursorEffects`. |
| `frontend/src/lib/cursor/path.ts` | Interpolation, jitter removal, smoothing, stops, straight moves, pins, idle fade. |
| `frontend/src/lib/cursor/keystrokes.ts` | Shortcut detection, key labels, callout building, the text typed so far. |
| `frontend/src/lib/cursor/frame.ts` | `prepareCursor` (path work once per settings change) and `cursorFrameAt` (cheap, per frame); click sound times for the export. |
| `frontend/src/lib/cursor/render.ts` | `drawCursorFrame`: draws a frame on a 2D canvas, shared by the preview and the export. |
| `frontend/src/lib/cursor/timeline.ts` | The timeline kinds and extension, recording-to-timeline time, callout clips. |
| `frontend/src/lib/cursor/demo.ts` | The demo track for the panel. |
| `frontend/src/components/cursor/CursorEffectsPanel.tsx` | The panel and its preview. |

## Not done yet

- **Loading a real cursor track into the panel.** The panel previews the demo track until the
  recorder's `loadCursorTrack` (group F, `recording/take.ts`) is merged; then it loads the cursor
  `data` clip with the same `groupId` (the take) as the screen clip, and the **Make keystroke
  callouts** button appears.
- **Drawing on the stage and in the export.** `drawCursorFrame` is ready; the stage playback (PR
  D + E) and the video export (PR M) call it over the screen clip.
- **Click sounds in the export** come from `clickSoundTimes` once audio mixing exists (PR J, M).
- **Replacing the cursor image** with an uploaded picture.
