# Number Beats

A number beat shows a number in a picture story: a number that counts up, a bar that grows, a timer
sector that fills, a day and night dial, or a diagram whose boxes and arrows draw themselves. It is
piece E of [Picture Stories](Picture-Stories.md#the-work-in-independent-pieces).

_Status: the drawings and their list are built (`frontend/src/lib/storyData/`). The Picture story
panel that places them in a shot is piece F and is not in this change yet._

## The five kinds

| Kind (id) | What it shows | What the shot gives |
| --- | --- | --- |
| `count` | A number counting from 0 to the value, with its unit | `value`, `unit`, `label` |
| `bar` | Two columns: "قبل" at 100 and the value, growing one after the other, with the number over each | `value`, `unit`, `label` |
| `timer` | A round timer whose sector fills in step with time, with the text in the middle | `value` and `unit` as the text, e.g. "15 دقيقة" |
| `dial` | A round dial with night on the left and day on the right, and a hand that turns from the top to the value in degrees | `value` (degrees), `label` |
| `diagram` | Boxes in a row (or a column when the picture is tall); each box fades in, then an arrow draws from one to the next | `label`, split at `|` into the boxes |

Every kind draws for the shot's `showMs`, and the picture holds its last state after that, so a
number is still readable when the shot ends.

## How it is drawn

- **Pure.** `beatStateAt(beat, localMs)` gives the state at one moment. The same moment always draws
  the same picture, whatever was drawn before, so the stage and the export agree.
- **Brand colours only.** The colour is one of `accent`, `ok`, `danger`, `ink` or `marker` (the
  studio's marker yellow). Each resolves to a brand token, so nothing brings in a free colour or neon.
- **Clamped data.** Every stored value is checked by `cleanBeat`: times between 0.3 s and 12 s, at most
  six bars, six boxes and ten arrows, and a wrong value gets its default. An unknown kind is not drawn.
- **Drawn inside the box.** The drawing clips to the box it is given and leaves the canvas as it found it.

## What the pieces agree on

The list is `storyNumbers` in `frontend/src/lib/storyData/parts.ts`. Its shape is the one the
picture-stories contract gives (`StoryNumbers` in `frontend/src/types/story.ts`):

- `kinds`: the five ids, each with its label, the sentence words that make the rules pick it, and
  how long its motion takes;
- `draw(ctx, t, params, box)`: `t` is in milliseconds from the moment the number comes in, and may be
  negative just before it; `params` is the shot's number (`kind`, `value`, `unit`, `label`, `showMs`).

While that contract is not yet in `main`, the same shape is written in `parts.ts`. When it lands, the
copy there is replaced by an import of the type.

The drawing takes the dark brand tokens and a system font, because the contract's `draw` gets no theme
or font. A picture story's frame is black, so dark is the default. If a light story is needed, the
contract needs a theme field; that is a question for piece F.

## Checks

`frontend/src/lib/storyData/beats.test.ts` (20 tests) checks: cleaning and its limits, the state at
each moment (counting, growing in order, the sector in step with time, the dial's angle, boxes before
arrows), the same state after a seek, that every colour drawn is a brand token or the marker yellow in
both themes, that a beat draws before its first moment without a crash, and that the list and the
shot's number build the right beat.

Nothing here runs on the Mac: the tests are pure and run in the frontend's test suite.

## What is left

- The Picture story panel (piece F) places a number in a shot, and the stage and the export draw it
  through the compositor list of piece F.
- Sounds on the motion of a number (piece H).
