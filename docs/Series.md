# Series

A series is videos that belong together and are told in order, as parts 1, 2, 3 and so on. Each
part is one video from a project, with its own title, caption and hashtags. The series is kept on
the device of the signed-in user, and the Publish tab takes a part's text when you ask for it.

**Status: first version.** The series library, part numbers, captions and hashtags, the handoff
to the Publish tab, the backup to your own cloud and the shared frame are built. The backup is
tested against stand-ins only, and the frame needs a look from Mostafa (see
[Picture Stories](Picture-Stories.md)).

## Where it is

Publish tab, **Series** (next to All posts). Code: `frontend/src/lib/series/` (rules and device
store) and `frontend/src/components/series/` (the view). Types: `frontend/src/types/series.ts`.

## What a series holds

| Part | Notes |
| --- | --- |
| Name | One line, up to 80 characters. |
| Shared frame | Off, or on: every part is upright in the series frame ([Story frame](Picture-Stories.md#a-story-frame)). |
| Parts | In order. Each has a number, a title, a video (optional), a caption and hashtags. |

## Shared frame

Turn on **Shared frame** in the series' view. The series keeps one story frame
(`lib/storyFrame`, the same as a picture story's): the series name on top, the episode name in
quotes and the part number as tiles. Each part gets its own copy with its title and its number
(`partFrame`), so the parts share the frame and differ only in their episode name and number.

- The preview in the view is drawn with the same code the export uses.
- **Put this part's frame on its project** writes the part's frame to the part's project, when that
  project is open in a tab (its edits are kept with the tab). Then its exports and posts come out
  upright in that frame. A project that uses a private avatar is refused ([Private Avatars](Private-Avatars.md)).
- The frame does not change the project's scene; it only frames it.

## Parts and numbers

- A new part takes the next number. Its video is one of the projects on this device; its name is
  kept with it, so the part still shows what it was when that project is removed.
- **Up** and **Down** move a part; the numbers follow the places.
- Removing a part renumbers the rest, so the numbers never have gaps.

## Caption and hashtags

- The caption is up to 2,000 characters.
- Hashtags are typed with spaces or commas between them. Each becomes `#tag` once, without repeats,
  and at most 30.
- **Use in New post** puts the part's text in the composer: the header (`Series · Part 4: Title`),
  the caption and the hashtags. If the composer already has text, it asks before replacing it.
- **Add its video to a post** opens the media picker on that part's project, as the other way to add
  a video does ([Social Publishing](Social-Publishing.md)).

## Safety

A part whose project uses a private avatar cannot be handed to the Publish tab. The handoff calls
`assertPublishable` ([Private Avatars](Private-Avatars.md)), the same check as every export and
publish path. Nothing is posted from the series itself; posting still happens only when a post is
published from the Publish tab.

## Storage

The series are kept in this browser's local storage under `learn-studio.series.v1.<user>`, so each
signed-in user sees only their own. Damaged entries are dropped instead of failing the page. To
reach another device, use the backup below.

## Backup to your cloud

Off until the user turns it on (**Back up my series to one of my linked clouds and restore them on
my other devices**, in the Series view, per signed-in user). Then:

- **Back up now** saves the whole series list as one small JSON file in the studio's own folder of the
  chosen linked cloud (OneDrive, Google Drive, Dropbox, S3 or WebDAV, as in
  [Cloud Storage](Cloud-Storage.md)). Only series text goes: names, parts, captions and hashtags.
  Videos stay on the device. A new backup replaces the last one.
- **Restore and merge** reads that file and merges it into this device. A series on both sides keeps
  the copy edited last; series on one side are kept.
- The file's name comes from the signed-in account, so every device of the same account that links
  the same cloud finds it. The name does not show the account.
- Nothing is uploaded on its own. No file appears in anyone's cloud until **Back up now** is pressed.
- The cloud must be linked on each device (the link is kept on the device, as in Cloud Storage).

Under the hood, each connector has two optional methods, `putNamed` and `getNamed`, which keep a
file under a fixed name in the studio's folder. Upload and download for videos are unchanged. A
cloud whose connector has no named files cannot back up series.

**Tested against stand-ins only.** The tests run each connector against a fetch stand-in that
answers the way that provider's API does for these calls, and two stand-in devices share one
stand-in cloud. No real service was called. Before this is relied on, it needs a real try with:

| Cloud | Account Mostafa links on both devices |
| --- | --- |
| OneDrive | A Microsoft account, with the studio's Microsoft app registered |
| Google Drive | A Google account, with the studio's Google desktop client |
| Dropbox | A Dropbox account, with the studio's Dropbox app |
| S3 or WebDAV | A bucket or a WebDAV folder the studio can write to |

The backup is at most one file of series text, so the free allowance of each cloud is enough.

## Tests

`frontend/src/lib/series/series.test.ts` covers numbering, hashtags, captions, the handoff, the
private-avatar refusal and the storage. `backup.test.ts` covers the backup, restore and merge
between two stand-in devices. `frontend/src/lib/cloud/namedFiles.test.ts` covers each connector's
named files against a fetch stand-in, never a real account. Run with `npm test` in `frontend/`.

## Not done yet

- The shared frame of a series (after the story frame, piece A).
- A series as a whole in one post (its parts are separate posts).
