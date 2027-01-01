# Series

A series is videos that belong together and are told in order, as parts 1, 2, 3 and so on. Each
part is one video from a project, with its own title, caption and hashtags. The series is kept on
the device of the signed-in user, and the Publish tab takes a part's text when you ask for it.

**Status: first version.** The series library, part numbers, captions and hashtags, and the handoff
to the Publish tab are built. The shared frame of the series waits for the story frame (picture
stories, piece A; see [Picture Stories](Picture-Stories.md)).

## Where it is

Publish tab, **Series** (next to All posts). Code: `frontend/src/lib/series/` (rules and device
store) and `frontend/src/components/series/` (the view). Types: `frontend/src/types/series.ts`.

## What a series holds

| Part | Notes |
| --- | --- |
| Name | One line, up to 80 characters. |
| Shared frame | Not chosen yet; it will be one of the story frames ([Picture Stories](Picture-Stories.md)). |
| Parts | In order. Each has a number, a title, a video (optional), a caption and hashtags. |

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
signed-in user sees only their own. Damaged entries are dropped instead of failing the page. They
do not sync between devices on their own; see the backup below.

## Backup to your cloud

Off until the user turns it on (**Back up my series to one of my linked clouds**, in the Series
view, per signed-in user). Then:

- **Back up now** uploads the whole series list as one small JSON file to the chosen linked cloud
  (OneDrive, Google Drive, Dropbox, S3 or WebDAV, as in [Cloud Storage](Cloud-Storage.md)). Only
  series text goes: names, parts, captions and hashtags. Videos stay on the device.
- **Restore and merge** downloads that file, checks its SHA-256 against the record on this device,
  and merges it in. A series on both sides keeps the copy edited last; series on one side are kept.
- The device keeps a record of the last backup (which cloud, and the file's name there). Nothing is
  uploaded on its own, and no file appears in anyone's cloud until the user presses **Back up now**.

**Limit:** the connectors name a file by its hash, so another device cannot find a backup it did not
make. Restoring works on the device that made the backup. Finding it from any device needs a stable
file name in the connectors, which is not built yet.

The app works fully offline without this, and nothing in it needs a server of ours.

## Tests

`frontend/src/lib/series/series.test.ts` covers numbering, hashtags, captions, the handoff, the
private-avatar refusal and the storage. `backup.test.ts` covers the backup and merge against a
stand-in cloud in memory, never a real account. Run with `npm test` in `frontend/`.

## Not done yet

- The shared frame of a series (after the story frame, piece A).
- Syncing series between devices: a stable file name in the connectors, so any device finds the backup.
- The shared frame of a series (piece A, story frame; its settings will be kept as the series' frame).
- A series as a whole in one post (its parts are separate posts).
