# Avatar Designer

**Status: built, first version.** Make a cartoon avatar in the studio: start from a ready face and
choose every part of it. The result is a normal avatar in the library. It goes on the stage, talks,
blinks, moves its head and arms, and is exported like the others. Everything is drawn on the device,
so it works offline.

New avatars are made here, not with a new drawing script each time. Claude uses the same designer
from the [command line](#from-the-command-line).

The designer has two bases: the **detailed face** described here, and the **simple figure**, a whole
body with poses for picture stories, which has its own page: [Simple Figures](Simple-Figures.md).

_Last reviewed: 2027-01-01._

## Use it

**Stage Canvas → Avatars → Design an avatar.**

1. Pick a **ready face**: Teacher, Lecturer, Student, Designer, Engineer, Grandfather, Presenter or Coach.
2. Go through the tabs. Each choice shows a small picture of **your** avatar with it. Colors have
   swatches and **Any color**. Sliders are under **Fine tuning**.
3. The preview talks and blinks while you work, and comes close to the part you are changing. The
   small picture in its corner switches between close and whole.
4. **Undo**, **Redo**, **Show before**, **Surprise me** (a random avatar).
5. Give it a name and press **Save avatar**. **Design** on its card opens it again.

**Save recipe** writes the choices to a small `.avatar.json` file, and **Open recipe…** reads one, on this
computer or another.

Blue and purple need **Allow blue and purple (neon palette)**, as everywhere in the studio. Eye colors are free.

## The settings

| Tab | What can be chosen |
| --- | --- |
| Face | 6 shapes; width, cheeks, jaw, chin; ear size, height and detail; dimple or cleft chin; soft or sculpted shading |
| Skin | Any tone; 5 textures with strength; freckles; beauty mark; vitiligo, birthmark, scar, pimples; lines |
| Eyes | 8 shapes; any color, or one for each eye; size, distance, height, tilt, iris |
| Lashes | Natural, full, doll, and three kinds of extensions; any color; length, curl, lower lashes |
| Brows | 8 shapes or none; color; thickness, height, tilt; fine hairs between them; slits |
| Nose | 8 shapes; width, length, height |
| Mouth | 6 lip shapes; width, height, smile |
| Make-up | Eyeshadow, eyeliner, lipstick and blush, each with styles, color and strength; contour; highlighter |
| Hair | 15 styles or none; any color; tips, fade, highlights, roots; volume; hairline height for short styles; hijab, turban, taqiyah, cap, beanie, headband |
| Beard | 8 styles or none; its own color |
| Accessories | Glasses, lenses, earrings, piercing, necklace, watch or bracelet, headphones |
| Outfit | 10 outfits; two colors; 5 patterns |
| Body | 4 hand poses, build, neck length and width, outline thickness |

`npm run -s avatar -- list` prints every setting with its values.

## From the command line

In `frontend/`:

```bash
npm run -s avatar -- list hair                       # the settings of a tab, or of all of them
npm run -s avatar -- new karim.avatar.json start=teacher name=Karim hair=curly glasses=round
npm run -s avatar -- check karim.avatar.json         # says what is wrong in a file written by hand
npm run -s avatar -- draw karim.avatar.json karim.png
npm run -s avatar -- list figure                     # the settings of the simple figure
npm run -s avatar -- new ali.avatar.json start=figure-worker name=Ali pose=push
npm run -s avatar -- draw ali.avatar.json ali.png pose=cheer feeling=happy   # try values without changing the file
```

Open the file in the designer with **Open recipe…** and save the avatar. In code,
`createDesignedAvatar(design, name)` makes the same avatar.

## How it works

- A design is a **recipe**, not a picture: `AvatarProfile.design = { version, base: "drawn", values }`. It is
  about 2 KB, so it fits in Firestore, a backup or a message.
- `frontend/src/lib/avatars/designer/settings.ts` is the list of tabs and settings. The screen, the check, the
  random avatar and the command line all read it.
- `face.ts`, `hair.ts` and `body.ts` draw the parts as SVG. `draw.ts` puts them together: the still picture, the
  body, each moving arm or earring, and where the lips, eyes and chin are.
- That goes to the same player as the kit's [pictures](Motion-Capture.md#the-kit-pictures), so the lips, eyelids, head and arms
  move with the voice. The lashes follow the lids. The body stands on the lower edge of the picture and does not tilt away from it.
- A picture's head slides and tilts instead of turning in depth, so a designed avatar goes to each pose of its
  [acting style](Cinematic-Animation.md#acting-styles) slowly (`softMoves` in `lib/cinema/talkStyles.ts`). `headMotion.test.ts` checks
  every style for a jump, and the default style for speed. The 3D model and the other pictures move as before.
- `lib/avatars/avatarPicture.ts` answers "which picture shows this avatar" for the whole studio.

Every part is our own drawing. No art was taken from another product.

### Add an option or a setting

1. An option: add it to its setting in `settings.ts`, and draw it in the file of its part.
2. A setting: add an entry to `SETTINGS` with its tab, type (`choice`, `color`, `slider`, `switch`) and default, and read
   it where the part is drawn. The default must leave existing avatars as they are.
3. Run `npx vitest run src/lib/avatars/designer`. The tests find it by themselves: each option must change the
   picture, no hand or hair may be cut, and the avatar must still speak and blink.

To make an avatar look like one person, measure the photo first (distances as a share of the face's width: eyes, brows, nose,
mouth, chin, hairline), set the sliders from it, then choose the shapes. **Hooded** eyes, **Full tapered** brows, a **Strong** nose, a
**Trimmed** beard, **Cropped curls**, **Detailed** ears and **Sculpted** shading were added for this. A recipe of a real person's
face stays out of this repository.

A file written before a setting existed gets that setting's default.

## What was studied

| Product | Taken from it |
| --- | --- |
| [Snapchat Bitmoji](https://support.bitmoji.com/hc/en-us/articles/360039138832-Find-Makeup-Options) | A bar of categories, make-up by kind, many skin and hair colors, hair dyes, the change seen at once |
| [Apple Memoji](https://www.macrumors.com/how-to/create-memoji-ios-12/) | The order of the parts, freckles, a face that moves while you design it |
| [inZOI](https://thegameswiki.com/inzoi/wiki/face-customization) | A strength for each make-up, a color for each eye, marks and scars, choices first and sliders after |
| [Meta Avatars](https://www.uploadvr.com/meta-avatars-deeper-body-face-customization-and-ai-outfit-assist/) | Ready faces as a start, sliders, lash styles and colors |

## Limits and what comes next

- The detailed face is drawn from the front, from the waist up. The arms sway and do not make gestures; that needs the 3D base. The [simple figure](Simple-Figures.md) is whole and has poses.
- An avatar in [Private Avatars](Private-Avatars.md) still needs an uploaded picture.

Planned, also shown in the designer under **Coming to the designer** (`PLANNED` in `settings.ts`):

- the same settings on the [3D cartoon model](Character-Model.md), with full hand gestures (`base: "3d"`);
- the detailed face on a whole figure, with trousers, skirt, shoes and height (the [simple figure](Simple-Figures.md) is whole already);
- more of each part, and a slider for each half of the face;
- hair extensions, fringe and parting as settings of their own;
- face paint, tattoos and henna; nail color and rings; teeth (gap, braces);
- age, from a child to an elder;
- outfits saved apart from the face;
- drawing styles: bold line, cut paper, loose ink.
