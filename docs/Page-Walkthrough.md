# Page Walkthrough

Explain something on web pages the way short tutorial videos do: an address is typed, the page
opens, the picture moves to the part that matters and frames it, a click opens the next page, and
a card sums it up. The studio adds the movement, the words on screen, the voice and the sounds.
Everything runs on the device, offline.

_Last reviewed: 2027-01-01._

## Make one

1. Open **Window > Page walkthrough**.
2. Pick a template. It comes as a new scene after the open one, with a full script in Egyptian
   Arabic and drawn pages that stand in for yours. The steps get their voices by themselves.
   **Start your own** gives one page and the step that opens it.
3. Under **Pages**, give each page its picture: a screenshot of the whole page, as long as the page
   is. Then change the steps. Press Play.

Every change is one Undo step. The tips at the top of the panel say what is still missing: a step
that opens no page, a step with no part of the page, a page with no picture, a step that says too
much at once. They never stop anything.

### Templates

| Template | Good for |
| --- | --- |
| **Tricks in the address bar** (حيل في عنوان الصفحة) | Several short tricks, each a numbered part: change the address, see what opens |
| **Setting up a service, step by step** (تجهيز خدمة خطوة بخطوة) | A setup guide through a dashboard, with a key that is hidden and a card of code |
| **A tour of one page** (جولة في صفحة واحدة) | The shortest one: open a page, show its important part, click once |

The pages in the templates are made up and live on `example.com`. Nobody's real site is shown until
the author gives their own pictures.

## Pages

A page is a picture of it, with a name and the address that is shown and typed. PNG, JPEG or WebP,
up to 40 MB, kept on this device like all other media. **Add pages from pictures** takes several at
once. A page without a picture is drawn as a plain stand-in, so a walkthrough can be written before
the screenshots exist.

**Take the picture of this address** (Mac app only) appears under a page whose address is a web
address (http or https). Press it and the app opens that address once, in a hidden window with its
own empty session (no cookies, no saved logins, no downloads, no permissions), takes one picture of
the whole page at 1280 pixels wide, and throws the window away. Before the picture, the window goes
down the whole page once, so that parts which load only on a scroll are in it, then back to the top.
The picture is stored on this device like the others. Nothing is crawled, and nothing is captured unless a person presses the button for
an address they typed. The window is shown almost transparent and cannot be clicked for the length
of the capture, because a hidden window is not painted and a tall page would come back empty.

**Hidden parts:** drag over anything nobody should read, such as a name, an email or a key. It is
blurred in every frame, in the preview and in the export, wherever the picture moves.

## Steps

Each step does one thing and may say one thing.

| A step | What is seen | What is heard |
| --- | --- | --- |
| **Open a page** | The window comes in, or the next page takes the place of the last | A whoosh for the window, a soft chime for a page |
| **Type its address** | The part of the address that differs is marked and typed letter by letter, then the page opens | A click, keys while the letters come, a click for Enter, the chime |
| **Move to a part** | The picture glides and zooms to the part | |
| **Frame a part** | The rest of the page dims, a frame is drawn around the part, and a tag can name it | A pop when the tag comes |
| **Click a part** | The pointer glides to the part and presses, with a ring; it can open another page | A click, and the chime if a page opens |
| **Show a card** | A card covers the page: title, list, flow, two columns, big number, bars, code or a recap of all pages | A whoosh |
| **Only talk** | Nothing moves | |

The part of a page is picked by dragging over the page's picture in the step. **How close** zooms
in further than the part needs. A part taller than the window at its widest cannot be shown whole;
frame a smaller part.

**What is said** is the step's line. It is spoken by the narrator and shown beside the presenter,
word by word as it is said. Words between `*stars*` are the key words: they are marked in the
colour of the frames, and the stars are never read aloud. A step lasts as long as its movement or
its speech, whichever is longer, then its **Quiet after it**.

**A numbered part of the video** starts at any step that is given a part name. The number and the
name show above the window, with the numbers of all parts, and a new part is heard as a whoosh. The
line under the window shows how far the video is.

## Look and sound

| Setting | Choices |
| --- | --- |
| **Layout** | By the video's shape, Reel (upright: title, window, then presenter and words under it), or Wide (presenter at the side, words under the window) |
| **Page shown in** | A browser window with an address bar, or a plain frame |
| **Who explains** | Nobody, the presenter's moving Cartoon version, or the picture on the stage |
| **Acting style** | How the presenter moves while speaking, from [Cinematic Animation](Cinematic-Animation.md) |
| **Frames and key words** | The theme's accent and its other allowed colours. No blue or purple neon in the default Studio theme. |
| **Sounds** | On or off, and one level for all of them |

The five sounds (whoosh, click, typing, page opens, pop) are made by the studio's own script,
`scripts/walk/sounds.py`, and come with the app in `frontend/public/walk-sounds/`. They sit on a
**Page sounds** track of the scene. A sound turned up or down by hand keeps its own level; what the
author adds to the track stays; a locked track is left alone. There is no music unless the author
adds some from the [media library](Media-Library.md).

The presenter stands on the bottom edge of the frame in every layout, beside the words and clear of
the window. A walkthrough scene has a plain wall: the stage's shelves and plants are left out, and a
background picture of the author's stays.

## How it works

Only the pages and the steps are stored, on the scene as `scene.walk` (`types/pageWalk.ts`).
Everything seen is worked out from them:

| File in `frontend/src/lib/walk/` | What it does |
| --- | --- |
| `walk.ts` | The choices, the limits, how long each movement takes, when each sound comes, cleaning of stored values, the tips |
| `layout.ts` | Where the window, the title, the presenter and the words are, for each shape of video |
| `play.ts` | When each step plays (`walkTimes`), and what is on screen at any moment (`walkStateAt`): a pure function of the time, so a seek and an export agree |
| `scene.ts` | Puts the steps on the timeline: a hidden caption track for the lines, speech for each spoken step, and what the author added moves with its step |
| `sounds.ts` | The bundled sounds as media, and the Page sounds track |
| `draw.ts` | Draws the window, the page, the blur, the frame, the pointer, the cards, the words and the progress line on the shared canvas |
| `templates.ts`, `edit.ts` | The templates and the edits the panel makes |

The scene goes through the same path as every other: `compileManifest` puts the timed steps in the
project manifest, `evaluateProjectAtTime` returns the state, and the compositor draws it for the
stage, the final picture and the export. No new export path was added.

## Sample

`site-in-a-minute.mp4` (33 s, upright; project files, `learn-studio/page-walkthrough/`) was built through
the panel in the real app from three pages of mostafaelsheikh.com, spoken by the real voice engine in
the default voice, and exported by the studio. The email and the phone number on the pages are
hidden parts. The script that builds it is beside it (`film.js.txt`).

## Limits and what is next

- A page is a picture: nothing on it is live, and a video of a page cannot be used yet.
- A page is captured once, as it is at that moment; its picture is not refreshed later.
- Capture runs only in the Mac app; in the browser, use pictures of pages.
- Only the narrator speaks. A step cannot be given to another voice.
- Next: parts picked from the page's own elements, and saving an own walkthrough as a template.

Rights: use pictures of pages you may show. The reels this feature was learned from were only
watched; none of their footage, sounds or branding is in the studio.
