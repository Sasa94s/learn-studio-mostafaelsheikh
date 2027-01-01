# Simple Figures

A simple figure is a whole person drawn with a few flat shapes: a round head, two short lines for
eyes, a thin body, clothes that tell people apart. It acts a sentence out with its whole body. It is
piece B of [Picture Stories](Picture-Stories.md#the-work-in-independent-pieces), and it is made in
the [avatar designer](Avatar-Designer.md), as a second base beside the detailed face.

**Status: built, first version** (`frontend/src/lib/figures/`, `frontend/src/components/figures/`).
The Picture story panel that puts a figure in a shot is piece F; until it lands, a figure is used as
an avatar from the library and through `STORY_FIGURES` in code.

_Last reviewed: 2027-01-01._

## Use it

**Stage Canvas → Avatars → Design an avatar → Simple figures.**

1. Pick a figure to start from: **Everyone**, **Professor**, **Learner**, **Researcher**, **Worker**,
   **Child**, **Elder** or **Scholar in silhouette**.
2. Go through the tabs: **Figure**, **Head**, **Face marks**, **Clothes**, **Pose**. Every choice shows
   a small picture of your figure with it, as for a detailed face.
3. In **Pose**, **Try the poses** plays the figure through every pose with the moves between them.
   Press a pose to hold it, and pick a feeling to see it on the face.
4. Name it and press **Save avatar**. It is a normal avatar in the library: it goes on the stage,
   talks and blinks, and is exported like the others. **Save recipe** and **Open recipe…** work too.

**Surprise me** keeps the base: on a figure it makes another figure.

## The settings

| Tab | Settings |
| --- | --- |
| Figure | Drawing (flat, outlined, **silhouette**), line color, silhouette color, shadow on the ground, height, build, limb thickness |
| Head | Shape (round, oval, wide, soft square), color, size, outline; hair (none, short, curly, long, bun, tuft) and its color; cover (none, cap, hijab, turban, taqiyah) and its color; beard or moustache; glasses (round, square) |
| Face marks | Eyes (lines, dots, ovals); brows and mouth (with the feeling, always, never); eye spacing and height; mark thickness |
| Clothes | Outfit (sweater, T-shirt, shirt, hoodie, jacket and tie, lab coat, robe, dress) with two colors; bottom (trousers, shorts, skirt) and its color; shoe color |
| Pose | The pose and the feeling the saved avatar stands in; facing the other way |

`npm run -s avatar -- list figure` prints every setting with its values. No swatch is blue or
purple; a free color goes through **Any color** as in the rest of the designer.

A **silhouette** figure is one dark shape with no face marks, for a person from history or someone
the story does not show. On a dark place it takes a light edge, so it is still seen.

## Poses

| Pose (id) | Use |
| --- | --- |
| `stand` | At rest, between two actions |
| `explain` | Says something with open hands |
| `point` | Shows something beside them |
| `present` | Points up at a board or a chart behind them |
| `push` | Pushes something away, or holds it back |
| `hold-head` | Overwhelmed, or cannot stand a thought |
| `hands-on-chest` | Speaks about themselves, or feels it |
| `sit` | Sits and listens, or waits (the stool is drawn) |
| `at-desk` | A teacher or a researcher at work (the desk is drawn) |
| `walk` | Goes somewhere; the shot moves its place while it walks |
| `wave` | Says hello or goodbye |
| `think` | Wonders, or weighs two things |
| `cheer` | It worked |
| `shrug` | Does not know, or does not mind |
| `slump` | Tired, sad or beaten |

A change of pose is a **move** of 460 ms: the body eases to the new pose, dips a little and goes
slightly past it before it settles. Hands travel in a straight line, so no move jumps. A figure at
rest still breathes, sways and blinks.

**Feelings** change the face marks only: calm, happy, pleased, sad, worried, angry, surprised,
thinking, proud, dizzy (rings over the head) and tired. Brows and mouth appear when the feeling needs
them, unless the figure's settings say always or never.

## A figure is never cut

The rule for every avatar ([Motion Capture](Motion-Capture.md#whole-hands)) holds by construction:

- `figureReach(look)` is the widest and tallest the figure gets in **any** pose at any moment, the
  same on both sides. The figure is sized so that this reach fits the box, so a raised hand or a
  step of the walk never passes the edge, and a change of pose never changes its size.
- `placeFigure` also shrinks a single frame that would pass the reach (a move's overshoot).
- The test draws every pose, every move and both directions into odd boxes and checks the points,
  and rasterizes the picture to check its pixels.

## In code

```ts
import { drawFigure, figureLook, STORY_FIGURES } from "@/lib/figures";

// One figure, one moment: a pure function of the time.
drawFigure(ctx, timeMs, { look: figureLook("figure-professor"), pose: "point", feeling: "happy", from: { pose: "stand" }, talk: 0.6 }, box);

// The value picture stories use (StoryFigures in types/story.ts).
STORY_FIGURES.draw(ctx, t, { look: "figure-researcher", pose: "at-desk", feeling: "thinking", side: "left", speaking: true, ground: "dark" }, box);
```

- `drawFigure` returns where the head, hands, chest and feet are in the box, so a prop can be put
  in a hand or a phrase beside the head.
- `STORY_FIGURES` gives `looks` and `poses` (each with its label and the Arabic and English words
  that make the rules pick it), `feelings`, `moveMs` and `draw`. `from` is the pose of the shot
  before; `side: "right"` turns the figure to face the middle; `speaking` moves the mouth;
  `ground: "dark"` gives the light edge. Piece F registers it with one line in `lib/story/parts.ts`.
- `look` is a ready figure's id or, with `figureLook(design)`, any figure saved from the designer.

## How it works

- **One list of shapes.** `buildFigure` turns a look, a pose and a face into a short list of flat
  shapes. `paintShapes` draws the list on a canvas and `shapesSvg` writes it as a picture, so the
  stage, the export and the library avatar are the same drawing. There is no second renderer.
- **A pose is numbers.** Hip, lean, the two hands, the two feet, and which way elbows and knees bend.
  Arms and legs are solved from those (two bones each). Lengths are hundredths of an adult's height.
- **In the library.** `figurePicture` gives the designer's usual picture, parts and face map, so a
  saved figure speaks, blinks and sways through the same player as a detailed face.

### Add a pose, a feeling or an option

- **A pose:** one entry in `POSES` (`lib/figures/poses.ts`) with `id`, `label`, `use` and `at(ms)`.
- **A feeling:** one entry in `FEELINGS` in the same file.
- **An option** (a hat, an outfit): add it to `lib/figures/settings.ts` and draw it in `build.ts`.

The tests in `figures.test.ts` go over the lists, so a new entry is checked for staying whole, for
moves without jumps and for changing the picture, with no new test.

## Limits

- One view, from the front. The figure faces left or right by mirroring; there is no side or back view.
- On the normal lesson stage the captions box covers a presenter's legs, a figure's too. The figure
  is made for the picture window of a story, where its whole body shows.
- Hands are mittens, fists or a pointing hand; there are no fingers.
- A figure does not hold a prop by itself yet: the shot places the prop at the hand `drawFigure` returns (pieces C and F).
- As a library avatar it stands in its saved pose; changing poses over time belongs to story shots.
