# Private Avatars

**Status: built.** Cartoons whose rights belong to others, kept for the owner's own previews and
experiments. Only the owner sees them, and nothing that uses one can be published or exported,
even by the owner (Mostafa's decision, 2026-12-23).

For cartoon characters that anyone may publish, see [Original Looks](Original-Looks.md).

_Last reviewed: 2026-12-24._

## Use them

In **Stage Canvas → Avatars → My private avatars** (owner only):

1. **New private cartoon**, then **Browse portrait…** and pick a picture from your computer. Save.
   To make the picture move its mouth, eyes and brows, use **Browse face pack…** instead: one
   `.json` file that holds the picture and the map of its face (see below). A picture without a
   face map moves as a whole picture.
2. **Put on stage** shows it in the Cartoon slot, like any other avatar. It is also in
   **Change avatar…** on the presenter's right-click menu, marked with a crossed-out eye.
3. A rigged 3D model (`.glb`) can be added in the **Motion capture** panel, as for any avatar.

**Face pack** (`learn-studio-face-pack`, version 1): one JSON file with the picture as a data URL
(PNG, WebP or JPEG), its width and height, and the face map measured on that exact picture. The
studio refuses a pack it cannot read and says why: not a face pack, an unknown version, a picture
not stored inside the file, a damaged map, a map measured on another size, or a picture larger than
768 px (the studio does not scale a picture under its map). Picking a plain picture after a pack
removes the map. A pack is read on this device and saved only with the private avatar, like its
picture; it is never in git, the kit library or the public build.

Pictures of existing characters never go into the repository, the public build, the installed app
or the shared project files. The studio has no list of them and downloads none.

## The archive

**Avatar archive**, under the private avatars, keeps what would otherwise be lost:

- saving an edit keeps the version before it;
- replacing or removing the 3D model keeps the avatar with the model it had;
- **Remove** moves the avatar to the archive.

**Bring back** returns a removed avatar as it was. An earlier version changes places with the one
in use, so that can be undone too. **Delete for good** is the only way to lose one, and it deletes
the model's file when no other avatar plays it.

## Reference voice clips

**Reference voice clips**, in the same place, keeps short recordings next to a private avatar: pick
the avatar, **Add clip…**, listen, and write what to notice in the delivery (pace, pauses, energy).
A clip is an audio or video file of up to 2 minutes and 50 MB, from the owner's own files.

They hold real actors' voices, so they are for listening only. They cannot be chosen as a voice or a
speaking style, are never sent to the voice engine and never enter voice training. They stay on the
device in the IndexedDB database `learn-studio-reference-clips`, also with Firestore or FastAPI, and
are not in the media bin, in project files or in any export. Removing an avatar keeps its clips;
**Delete for good** deletes them with it.

## Where they are kept

| Storage | Place | Who can read it |
| --- | --- | --- |
| Mac app and demo mode | IndexedDB `learn-studio-private-avatars` on the device | The owner role in the studio. A device is not a lock: whoever uses the same Mac account can switch role in demo mode. |
| Firestore | Collection `private_avatars` | The owner only; `firestore.rules` refuses reads by everyone else |
| FastAPI | `/api/private-avatars` | `avatar:manage`, which only the owner has |

They have a collection of their own, so a query over the shared `avatars` can never return one.
**Reset demo data** keeps them.

Their ids start with `private-`. Shared avatars may not use the prefix, private ones must, and a
copy of a private avatar is private. The id is enough to refuse a preset without loading the avatar.

## What is blocked

A project is blocked while either presenter slot holds a private avatar, shown at that moment or
not. **Use the studio's avatar instead**, in the Video export and Live panels, clears it.

| Way out | What happens |
| --- | --- |
| Video, GIF and picture export | Refused in `lib/export/encode.ts` |
| Social posts and scheduling | The project cannot be picked, and `lib/social/prepare.ts` refuses it, its own files included |
| Live | **Go live** is refused. If one is put on stage during a live, the picture that is sent shows the kit's Cartoon avatar |
| AI Video Generator Kit | Refused in `lib/bundleExporter.ts` and by `/api/bundles/compile` |
| Review links | **Create and copy** is off for the lesson |
| SCORM package of a lesson | Refused while a project on this device shows that lesson with one |
| Shared preset vault | Refused by the app, `firestore.rules` and FastAPI. The preset stays in the owner's project |

A project file (`.lstudio`) can still be saved as a backup. It holds the avatar's id only, never
its picture, name or model. Someone else who opens it sees the kit's Cartoon avatar, and the
project stays blocked until another avatar is chosen.

## What this cannot stop

- A screen recording or screenshot of the preview is an ordinary file: the studio does not know
  what is in it. The same goes for sharing the screen during a live, once another project is open.
- A picture uploaded as a normal avatar, or dropped on the stage, is shared like any other. Add
  others' characters through **New private cartoon** only.

## For developers

`lib/avatars/privateAvatars.ts` holds the rules: `assertPublishable(preset)` throws for a preset
that uses one. **Every new way to write a file or send a picture out of the studio must call it.**
The stage preview must not. `lib/avatars/privateStore.ts` is the device storage. `lib/avatars/referenceClips.ts`
holds the voice clips; a test fails when any code but its own panel and the avatar's deletion reads
it.
