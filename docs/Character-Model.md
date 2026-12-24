# The Cartoon Avatar's 3D Model

The kit's **AI avatar** has a rigged 3D model of its own:
`frontend/public/brand-kit/derived/models/studio-cartoon.glb` (5.7 MB). It is built for the studio
from the avatar's own Cartoon picture. No ready-made character is used: no Mixamo, Ready Player Me
or generated model.

During a Performance clip the model replaces the picture on the stage and in the video export, and
it follows the camera in **Follow me live**. There is nothing to set up. It plays by the same rules
as any rigged model ([Motion Capture](Motion-Capture.md#playing-it-on-a-model)), and a model chosen
for the avatar on this device wins over it. If it cannot be loaded, the picture speaks instead.

It is only for the Cartoon picture. A Real presenter and an uploaded portrait never get a model made
from their picture.

## What it can do

| Part | Detail |
| --- | --- |
| Face | The 51 ARKit blend shapes the studio reads, plus `tongueOut` and `tongueUp` (the tip behind the upper teeth, which ARKit does not have). Brows, lids, cheeks, lips and jaw are strong on purpose, so a feeling can be read at stage size. |
| Eyes | Separate eyeballs that turn; the lids ride on them. A shut lid is the few pixels above the open eye drawn out over the ball, so `clean_lids` in `head.py` paints them as plain lid skin with one even lash line: no pale streaks in a blink. |
| Mouth | Two rows of teeth on a curved arch almost as wide as the lips, with gums, a tongue and a dark inside. The lower teeth and tongue follow the jaw. The inside hangs on the back edge of the lips and moves with them in every shape, so a wide grin opens no gap in the corners. |
| Head | Hair, ears and neck; the neck and head bones share each turn. |
| Hands | Five fingers with three joints each, and a wrist that turns the palm. |
| Body | Hips, three spine bones, shoulders, arms, legs and feet, in the kit's dark crew-neck. |

Bones use the Mixamo names without a prefix, and rest in an A-pose with the arms 42 degrees out.

It is lit by the avatar's lighting settings (key, fill, rim, ambient, exposure; Studio by default), see [Lighting](Motion-Capture.md#lighting).

## How it is built

```bash
pip install numpy scipy scikit-image pillow
python3 scripts/character/build.py
```

It takes a few seconds and always gives the same file.

| File in `scripts/character/` | What it makes |
| --- | --- |
| `face_landmarks.json` | 468 face points, measured once on `studio-cartoon.webp`. |
| `head.py` | The face surface from those points, the skull behind it, the blend shapes, and the skin texture taken from the picture and carried on around the sides. |
| `body.py` | The skeleton, clothes and hands as smooth solid shapes turned into meshes, and how much each bone moves each point. |
| `build.py` | Eyes, mouth, hair, ears, neck and collar; puts everything together. |
| `glb.py` | Writes the `.glb`. Offsets are stored as small numbers (`KHR_mesh_quantization`). |

After a change, look at the face and hands from several sides and run
`src/lib/avatars/performance.test.ts`, which checks the bones, the face shapes and the file size, and
`src/lib/avatars/mouthModel.test.ts`, which checks that the inside of the mouth stays on the lips. For the mouth,
look at a grin, a wide open grin, a stretch, an "O", a frown and a one-sided smile, each also from the side: a fault there does
not show when the mouth is shut.

`mouthClose` brings the lips together while the jaw is open: it lifts the lower lip by a whole jaw opening. With
the jaw shut it pushed that lip up over the upper one on every م and ب, by about 30% of the mouth's width.
`poseRig` now gives a model no more of it than of `jawOpen`, whatever the shapes come from (words, a recorded
performance or a live camera). The same test talks in all 23 acting styles and allows 5%.

The lips have to make letters, so four shapes are drawn for that. `mouthPress` thins both lips (ب),
`mouthRollLower` takes the lower lip in under the teeth (ف), and `mouthPucker` and `mouthFunnel` level the
corners and take the teeth back with them (و), which used to come out through the lips. Before 2026-12-24 the
first two moved almost nothing, so ب looked like a mouth at rest and ف was hardly there. The resting face did not change.

A turned face shows the mouth from the side, where three things used to look wrong. So: the teeth follow the
curve of the lips and stay close behind them, so no hole opens at the far end of the row; the tongue stays
behind the lower lip in every letter; and the inside of the lips gets dark right behind the edge, with no
band of skin colour. In round letters (و, O) the upper teeth go up behind the lip, as in Mostafa's own
recordings, where none of the round mouths shows them. `mouthModel.test.ts` looks at every mouth shape from
seven sides, up to 45° to the left and right, and fails if a gap opens beside the teeth, if the upper teeth
show in a round letter, or if the tongue lies over the lip. The model before this fails it. It also
counts how much of the tongue is seen while the character talks: clearly in ل, less than half of that in ن ت د,
and almost none in the rest.

The picture shows the face from the front only, so `bake` paints the sides. Each row carries on the colour just
inside the picture's edge, evened out and without the brow, into skin above and beard below, and the beard climbs
to the sideburn. Before, the edge itself was stretched, which left pale and speckled patches on a turned head.
The dark lining that `rigPlayer.ts` draws inside the head lies a little behind the skin, or it shows as a dotted
line along the nose. Seen from the front the face is the same.

**Nothing shows through the skin.** A wall of the mouth seen exactly from its edge is narrower than a pixel, and
the graphics card has only a rough depth for it. It came through the skin as a dotted line from the corner of the
mouth to the chin. `keepInside` in `rigPlayer.ts` sets the mouth, teeth, tongue and neck back by their slope, for
every model whose parts carry such names, and the teeth are drawn from outside only. `desktop/e2e/face.e2e.js`
looks for such spots in the real app: every mouth shape, 13 directions from one profile to the other. Before the
fix most of 208 pictures had them, up to 34 in one; now three single spots are left in all of them.

## Limits

- The back and sides of the head are not in the picture, so they are a guess in the same style.
- Hair and clothes do not swing.
- The Concept AI avatar still uses its picture; it has no model yet.
