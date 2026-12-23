# Media Bin and Asset Library

The **Media bin** panel holds a project's video, audio, images and titles, and the shared
**library** that every project can reuse. It is Camtasia parity group N
([Camtasia Feature Parity](Camtasia-Parity.md#library-templates-and-collaboration)).

Open it from **Window > Media bin** on the Stage Canvas (also in the Mac app's Window menu).

## Where files live

Mostafa decided (2026-12-21) that the app is used locally, so big media stays on the user's own
device:

| Where the studio runs | Where the files go |
| --- | --- |
| Mac app | The app's data folder, `Media/`, through the desktop bridge |
| Browser | The browser's private file storage (OPFS) |
| Neither available | Memory, until the page closes (tests and old browsers) |

The local media store (`frontend/src/lib/media/localStore.ts`, written for recording) names each
file by its SHA-256, so the same file is stored once however many projects use it. The bin saves
only a **record** of each item: name, kind, size, length, pixel size, SHA-256, folder, tags,
licence, and a small preview image (at most 60,000 characters). Records go to Firestore
`media_items` (or the backend's `/api/media`, or this browser's localStorage in demo mode). The
bin works offline: the files are local, and the records use Firestore's offline cache in the Mac
app or localStorage in demo mode.

A record whose file is not on this device (made on another computer) shows **file not on this
device**. Until the bin has its own **Save in cloud** and **Open from cloud** buttons
(planned, see [Platform Plan](Platform-Plan.md#open-items)), move files between computers with a
`.lspkg` package, or save and download a copy through the **Cloud storage** panel
([Cloud Storage](Cloud-Storage.md)); both check the SHA-256.

## Using the bin

- **Views:** *This project* (the selected preset's bin), *Library* (items kept for every project)
  and *Favourites*.
- **Import:** the Import button, or drop files on the panel. Video, audio, PNG, JPEG, WebP and
  GIF, up to 4 GB each. Dropping a `.lspkg` file imports a package.
- **Search, filter and sort** by name, folder, tag, kind, origin and licence author; sort by
  newest, name, size or length.
- **Folders and tags:** set in the item details (for example `Intro/Screens`).
- **Favourites:** the star on each item.
- **Library:** *Keep in library* in the details. Importing a file that another project already
  has makes it a library item, so both use one copy.
- **Add to timeline:** from the details, or pick several items and use *Add to timeline*. Each
  item goes after the last clip of the matching track (video and images on a video track, audio
  on an audio track, titles on a Titles track). Items can also be dragged from the bin onto a
  track row of the **Timeline** panel: the clip lands where it is dropped (snapped like a moved
  clip), or on a matching track when that row takes another kind of clip or the spot is taken.
- **Delete:** removes the record, and the file too when no other record uses it.

## Title templates

*New title* makes a title item from a template. A title stores only its text; the look comes from
the brand tokens (`--surface`, `--ink`, `--accent`, ...), so it follows the theme and never brings
in blue or purple neon. Arabic text reads right to left automatically.

| Template | Use | Default length |
| --- | --- | --- |
| Intro | Lesson title and track or module, centred | 4 s |
| Outro | Closing line and what comes next | 5 s |
| Lower third | Name and role, or a term and its meaning; sits above the caption band | 5 s |
| Chapter | A chapter number and name between parts | 3 s |

On the timeline a title is a `title` clip on a `title` track (see [Timeline](Timeline.md)). The
stage draws the titles playing at the playhead over the layers (`StageTitles`, through the stage
preview's `overlay`, under the annotations), with the clip's transition in. Video export does
not draw title clips yet; that is a follow-up for the export renderer. Whole
stage templates (layer placement, zones) are a different feature, in `lib/stage/templates.ts`.

## Music and sound effects

Laughs, gasps, applause and other [reaction sounds](Reaction-Sounds.md) come with the studio. No music does. *Music & sound* adds a file you downloaded, and the licence must
allow reuse in published lessons:

| Licence | Accepted | Needs |
| --- | --- | --- |
| Pixabay Content License | Yes | The page link |
| CC0 | Yes | The page link |
| CC BY | Yes | The page link, the author and the credit line |
| CC BY-NC, unknown, anything else | No | |

Suggested free sources: Pixabay Music and Sound Effects, and Freesound (CC0 or CC BY only). The
licence is kept with the item, and `creditLines()` collects the CC BY credits for a lesson. Other
video and audio without a cleared licence show **licence not set**.

## Step capture

Pick screenshots, then *Step capture*: they become image clips on a new **Step capture** video
track, starting at the playhead, each held for a set time (1 to 20 s) with a fade, slide or zoom
into the next one. They are ordered by name (Step 1, Step 2, ... with numbers sorted as numbers),
by when they were added, or as picked; a title item can open the sequence. Transitions play over
the start of the incoming clip and are stored as the clip's `transitionIn`.

Stage imports (dropping an image or video on the canvas) use the same local media store, so a
file imported on the stage and in the bin is kept once.

## Packages

*Export package* saves the picked items (or everything shown) as a `.lspkg` file: a zip with
`manifest.json` and the files under `files/<sha256>.<ext>`. *Import package* (or dropping the
file) checks every file against its SHA-256 and every record with the same rules as a save, then
adds the items to the library. A package is at most 1 GB and never carries a project; whole
projects travel as `.lstudio` files.

## AI images

An item with origin `ai-image` is always labelled `مولّد بالذكاء الاصطناعي`, in the app, the
backend and the Firestore rules, and so is anything the AI pipeline role saves. Generating AI
images is not built yet; following the offline decision it will use a local image model, with
cloud models optional ([AI Media Plan](AI-Media-Plan.md)).

## Who can do what

| Role | Read the bin | Add and edit items | Delete items |
| --- | --- | --- | --- |
| Owner | Yes | Yes | Yes |
| Author | Yes | Yes | Yes |
| AI pipeline | Yes | Yes, always AI-generated | No |
| Reviewer | Yes | No | No |
| Learner | No | No | No |

Adding and editing needs the `media:manage` permission ([Authentication and Roles](Authentication-and-Roles.md)).

## Code

| File | What it does |
| --- | --- |
| `frontend/src/types/media.ts` | `MediaItem`, licences, title content |
| `frontend/src/lib/media/bin.ts` | Records, checks, search, folders, sorting |
| `frontend/src/lib/media/licences.ts` | Licence rules, sound sources, credit lines |
| `frontend/src/lib/media/titleTemplates.ts` | The four title templates and their brand-token styles |
| `frontend/src/lib/media/stepCapture.ts` | Screenshots to a clip plan |
| `frontend/src/lib/media/timelineClips.ts` | `title` clip kind, `transitionIn`, items to clips |
| `frontend/src/lib/media/package.ts` | `.lspkg` export and import |
| `frontend/src/lib/media/probe.ts` | Size, length and preview image in the browser |
| `frontend/src/components/media/MediaBin.tsx` | The panel |
| `frontend/src/components/media/StageTitles.tsx` | Title clips over the stage at the playhead |
| `backend/app/routers/media.py`, `backend/app/models/media.py` | `/api/media` |
| `firebase/firestore.rules` | `media_items` rules |
