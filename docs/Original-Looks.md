# Original Looks

**Status: built.** Fourteen cartoon characters of our own that anyone may put on stage, export and
publish: five in different drawing styles, eight everyday people in one style, and one made in the
[avatar designer](Avatar-Designer.md). They are the answer to
[Private Avatars](Private-Avatars.md): what is worth learning from a cartoon is how it is drawn, not
who is in it.

_Last reviewed: 2026-12-24._

## The five

In **Stage Canvas → Avatars → Cartoon**, after the themes' own cartoons:

| Avatar | The style | The character |
| --- | --- | --- |
| **Bold line** | Flat colors, one thick even dark outline, a big head on a small body | A young teacher with a curly afro and green dungarees |
| **Cut paper** | Straight-edged pieces, paper grain, small shadows, heavy eyelids | An older man with a grey beard and an orange jacket |
| **Loose ink** | A thin uneven line, dot eyes, muted colors, a long head | A young man with headphones and a mustard hoodie |
| **Flowing line** | Long tapering curves, one darker shade for each color | A woman in a green hijab, waving |
| **Soft creature** | Soft 3D shading, one simple body shape, big eyes | An amber creature with two leaves on its head |

Mostafa chose these from six on 2026-12-24; the sixth, a painted face with angular planes, was
dropped. They are kit originals: read-only, and **Clone** makes one you can change. They have no
glasses and use the brand palette, so no neon.

The lips, eyelids and head follow an animation script, as on the other Cartoon pictures
([Motion Capture](Motion-Capture.md#the-kit-pictures)). The neck meets shoulders that stay still while the
character talks; the Soft creature has no neck, so its body sways with its head. A raised
arm or hand is a picture of its own: it never follows the face, and sways a little by itself while a
script plays. It makes no gestures, which need a 3D model.

## The everyday people

After the five, in the same list: **Teal tee**, **Full figure** (head to shoes), **Zip hoodie**, **Curls and
glasses**, **Curls and beard**, **Checked shirt**, **Denim jacket** and **Bow tie**. They share one style (a thick
even outline, flat colors with one darker shade) and one face; hair, beard, glasses and clothes tell them apart.

They started as drawings of Mostafa's looks. Mostafa found them good, but unlike him, and asked for them in the
general library (2026-12-24). So they are characters of their own: nothing calls them Mostafa. Like the other looks
they come with no voice of their own and speak with the voice the lesson uses; Mostafa's trained voice is never part of them.

Both hands are whole and in the picture, and the raised arm sways by itself. **Zip hoodie** and **Denim jacket** wear
blue, so they carry the neon palette setting; **Curls and glasses** and **Denim jacket** wear glasses.

`python3 scripts/looks/people.py` draws all eight from one table, `PEOPLE`, and writes the points of their faces to
`frontend/src/lib/avatars/peopleFaces.json`. To add a person, add a row, run it, and go on from step 2 below; step 4 is
already done. Do not edit their `.svg` files by hand.

## The narrator

**Narrator**, last in the list, is a man with cropped curls, a trimmed beard and a dark blue T-shirt. Mostafa liked the drawing and
asked for it in the general library (2026-12-25). It is nobody, and like the others it has no voice of its own.

It is a recipe, not a picture: `NARRATOR` in `frontend/src/lib/avatars/designer/libraryDesigns.ts`. Its T-shirt is blue, so it
carries the neon palette setting. **Clone** makes one you can open in the designer. To add another, add its design there and an entry
in `DESIGNED_LOOKS` in `frontend/src/lib/avatars/library.ts`, then do step 5 below; the other steps are for drawn files.

## The rule

- Take traits only: how thick the line is, how big the head is, the shape of the eyes, how colors are
  shaded. Never a character, a costume, a hairstyle or a set of features that people would recognise
  as somebody's.
- A picture of an existing character is never used as a starting point, traced or kept here. Those
  belong in the owner's [Private Avatars](Private-Avatars.md).

## Add or change one

1. Draw `scripts/looks/look-<name>.svg`, 900 x 930, on a transparent background. Close the lips, and leave
   plain skin between the brow and the eye for the lid.
   Put a raised arm in a group whose id starts with `move-`, clear of the head, with its joint hidden
   behind the body.
2. `node scripts/looks/render.mjs` writes `look-<name>.webp` in `frontend/public/brand-kit/derived/presenters/`, with
   `look-<name>-body.webp` (no raised arm) and one picture for each `move-` group. It needs Playwright with
   Chromium, and draws every look again.
3. Add it to `ORIGINAL_LOOKS` in `frontend/src/lib/avatars/library.ts`. Keep it after the themes'
   avatars, because the first of each kind is the fallback.
4. Add where its lips, eyes and head are to `FACE_MAPS` in `frontend/src/lib/avatars/pictureFace.ts`, with `drawn` for
   its colors: the lid, the line along it, its thickness, and the inside of the mouth. `chin` is the lower edge of the
   face, so the jaw moves over the neck, `body` is the line under which nothing follows the head, and `moving` lists
   each arm with its joint, how far it sways and how fast.
5. Add its name to `LOOKS` in `desktop/e2e/motion.e2e.js`, which measures that it
   [moves smoothly](Testing.md#motion-of-the-avatars-end-to-end) after every build on the Mac.
6. Look at it talking and blinking before you show it. The tests check that the mouth opens and shuts,
   that the eyes close and that the motion is smooth, not that it looks right.

## Limits

- The Video Generator Kit's prompts still describe the Cartoon presenter as made from the main
  presenter's portrait, whichever cartoon is on stage, so a video made elsewhere from the kit does
  not show these characters.
