# Original Looks

**Status: built.** Five cartoon characters of our own, each in a different drawing style, that
anyone may put on stage, export and publish. They are the answer to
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
([Motion Capture](Motion-Capture.md#the-cartoon-pictures)). The neck meets shoulders that stay still while the
character talks; the Soft creature has no neck, so its body sways with its head. A raised
arm or hand is a picture of its own: it never follows the face, and sways a little by itself while a
script plays. It makes no gestures, which need a 3D model.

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
   [moves smoothly](Testing.md#motion-of-the-original-looks-end-to-end) after every build on the Mac.
6. Look at it talking and blinking before you show it. The tests check that the mouth opens and shuts,
   that the eyes close and that the motion is smooth, not that it looks right.

## Limits

- The Video Generator Kit's prompts still describe the Cartoon presenter as made from the main
  presenter's portrait, whichever cartoon is on stage, so a video made elsewhere from the kit does
  not show these characters.
