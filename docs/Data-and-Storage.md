# Data and Storage

All data goes through one interface, so the UI does not know or care where it is stored.

## The repository interface

`StudioRepository` in `frontend/src/lib/storage.ts`:

| Method | Returns |
| --- | --- |
| `listPresets()` | All blueprint presets. |
| `savePreset(preset)` | The updated list. Creates or replaces by `id`, sets `updatedAt`. |
| `deletePreset(id)` | The updated list. |
| `listCourses()` | All courses (with lessons and concepts embedded). |
| `saveCourse(course)` | The updated list. Creates or replaces by `id`, sets `updatedAt`. |
| `listSubmissions()` | Project submissions the user may see. |
| `saveSubmission(record)` | The updated list. |
| `listAvatars()` | The two read-only kit avatars, then the custom avatars, newest first. |
| `saveAvatar(avatar)` | The updated list. Refuses kit originals, blue or purple wardrobe and portraits over 700,000 characters. |
| `deleteAvatar(id)` | The updated list. Avatars carry `noGlassesEnforced` and `palette` settings; blue or purple wardrobe needs `palette: "neon"`. An optional `persona` holds how the avatar speaks, teaches and performs ([Avatar Persona](Avatar-Persona.md)). An optional `design` is the recipe of an avatar made in the [designer](Avatar-Designer.md). |
| `listPrivateAvatars()`, `savePrivateAvatars(avatars)`, `deletePrivateAvatar(id)` | The owner's [private avatars](Private-Avatars.md) with their archive. Empty for anyone but the owner. A save writes all of its avatars or none. |
| `listVoiceModels()` | Versions of the owner's own voice, newest first. Empty for anyone but the owner. |
| `saveVoiceModel(voice)` | The updated list. Refuses a version without own-voice consent, a `.pth` file name and its SHA-256. |
| `deleteVoiceModel(id)` | The updated list. |
| `listFonts()` | The read-only brand and catalog fonts, then the team's fonts by family name. |
| `saveFont(font)` | The updated list. Refuses built-in ids, unsafe family names, links that are not `https` font files or allowed font stylesheets, and uploads that are not font data URLs (at most 700,000 characters). |
| `deleteFont(id)` | The updated list. |
| `listMediaItems()` | Media bin and library records of every project, newest first. Empty for learners. |
| `saveMediaItem(item)` | The updated list. Refuses a file item not keyed by its SHA-256, a type that does not match its kind, a preview image over 60,000 characters, music without a reusable licence and source page, and an AI image not labelled AI-generated ([Media Bin and Asset Library](Media-Library.md)). |
| `deleteMediaItem(id)` | The updated list. The file on the device is removed by the media bin when no record uses it. |
| `resetDemoData()` | Restores the seed data (demo only). |

Storage follows the sign-in mode:

| Sign-in mode | Repository | Where data lives |
| --- | --- | --- |
| Demo, `NEXT_PUBLIC_STORAGE_MODE=local` (default) | `LocalStorageRepository` | This browser's `localStorage`. |
| Demo, `NEXT_PUBLIC_STORAGE_MODE=api` | `FastApiRepository` with the demo user's headers | FastAPI, in memory. |
| `firebase` | `FirestoreRepository` | Cloud Firestore. |
| `oidc` | `FastApiRepository` with the session cookie | FastAPI, in memory. |

Presets are **normalized** whenever they are read or saved from `localStorage` or Firestore:
fields missing from older saves are filled from the master preset, then every guardrail is
applied (see [Blueprint Studio](Blueprint-Studio.md#guardrails)).

## localStorage (demo)

| Key | Holds | Seeded with |
| --- | --- | --- |
| `me_learn_studio_presets_v1` | Presets | The two master presets |
| `me_learn_studio_courses_v1` | Courses | The payment APIs course |
| `me_learn_studio_submissions_v1` | Submissions | Empty |
| `me_learn_studio_avatars_v1` | Custom avatars, portraits and personas included | Empty |
| `me_learn_studio_voice_models_v1` | Voice versions (names, hashes, consent; never the model files) | Empty |
| `me_learn_studio_fonts_v1` | Fonts added to the library, uploads included | Empty |
| `me_learn_studio_video_quiz_results_v1` | In-video quiz results per learner, lesson and concept ([Interactive Player](Interactive-Player.md)); kept on the learner's device in every mode | Empty |
| `me_learn_studio_media_items_v1` | Media bin and library records (the files are in the local media store) | Empty |
| `me_learn_studio_reviews_v1` | Review comments, review links and verdicts ([Review and Collaboration](Review-and-Collaboration.md)) | Empty; cleared by the reset |

The canvas also keeps view and device-only data in the browser, in every storage mode:

| Where | Holds |
| --- | --- |
| `localStorage` `learn-studio.workspace.v1` | The panel layout |
| IndexedDB `learn-studio-projects` | Saved [projects](Projects.md) per signed-in user, and every open tab with its unsaved edits |
| `localStorage` `learn-studio.templates.v1` | Templates saved with **Save as template** |
| `localStorage` `learn-studio.backgrounds.v1` | Your own backgrounds in the template gallery (the files are in the local media store) |
| `localStorage` `learn-studio.voice-training.v1` | Recordings collected for a [trained voice](Voice-Creation.md#trained-voice): words, style and hash of each clip, and the agreement (the audio is in the local media store) |
| `localStorage` `learn-studio.narration-trained.v1` | The [trained voice](Voice-Creation.md#training) and version the narrator uses. The voice itself is in Applio's `logs` folder on the Mac |
| Local media store (Mac app disk or OPFS) + localStorage `learn-studio.asset-index.v1` | Imported images, SVGs and videos, stored once by SHA-256 like the media bin; the index maps each asset id to its hash, and presets keep only the asset id (`stageLayout.assets`). Files an older build left in IndexedDB `learn-studio-assets` move over the first time they are read. |

These stay on the device. A `.lstudio` project file carries a project, with its files and
recordings, to another device; see [Projects and the File Menu](Projects.md#project-files).

A key that is missing is written with its seed on first read. **Reset Local Prototype Data**
rewrites all three. Data stays in that browser only.

## Media on the device

Recordings and other large media are not stored in localStorage or Firestore. They are files on
the user's own device: the Mac app's `Media/` folder, or the browser's private file storage
(OPFS). A take that is still being recorded is in the folder `Media/Recording/` (`recording/` in the
browser) until it is saved. Files are named by SHA-256; lessons keep only a `LocalMediaRef` to them. Three small
localStorage keys go with them: `learn-studio.recording-takes.v1` (the takes on this device:
names, durations, media references, what each leaves out and the caption it says), `learn-studio.recording-options.v1` (the Recording
panel's choices) and `learn-studio.prompter.v1` (the script reader's settings and the user's own
text per lesson). See [Recording](Recording.md#where-recordings-are-kept). Animation scripts
from motion capture are kept the same way: the JSON in the media store and an index in
`learn-studio.animation-scripts.v1` ([Motion Capture](Motion-Capture.md#where-it-is-stored)). Each avatar's rigged model (`.glb`) is a file there too, with the avatar-to-file map in
`learn-studio.avatar-rigs.v1`.
The owner's private avatars are in the IndexedDB database `learn-studio-private-avatars`
([Private Avatars](Private-Avatars.md#where-they-are-kept)).
Reference voice clips are in `learn-studio-reference-clips`, on the device only
([Private Avatars](Private-Avatars.md#reference-voice-clips)).

## Firestore (Option A)

In the [Mac App](Mac-App.md#offline-use), Firestore also uses a persistent local cache
(`persistentLocalCache`), so opened courses stay readable offline and edits sync when the
network is back. The website keeps the default in-memory cache.

### Collections

| Collection | Document id | Contents |
| --- | --- | --- |
| `presets` | preset `id` | A full preset. |
| `avatars` | avatar `id` | A custom avatar, with its portrait as a data URL (kept small enough for Firestore's 1 MiB document limit, so no paid Cloud Storage is needed). Kit originals are never stored. |
| `private_avatars` | `private-...` | One of the owner's [private avatars](Private-Avatars.md), or an archived version of one (`archive.at`, `archive.versionOf`). Same fields as an avatar. |
| `voice_models` | voice `id` | One version of the owner's own voice: name, version label, `.pth` (and optional `.index`) file name and SHA-256, own-voice consent, notes, and an optional preview clip (16-bit mono WAV data URL, at most 10 seconds). The model files are not stored. |
| `media_items` | the file's SHA-256, or `title-...` for a title | One media bin or library item: name, kind, origin, project (preset id, or null for the library), library and favourite flags, folder, tags, licence, the AI-generated label, file size, type, length and pixel size, and a preview image of at most 60,000 characters. Never the file itself, which stays on the user's device ([Media Bin and Asset Library](Media-Library.md)). |
| `courses` | course `id` | A full course with lessons and concepts. |
| `lesson_signoffs` | lesson `id` | `{ lessonId, approvedBy, approvedAt, contentHash }` (see [Content Governance](Content-Governance.md#firestore-option-a)). |
| `submissions` | submission `id` | A `ProjectSubmissionRecord`; `learnerEmail` is always the signed-in user. |
| `studio_roles` | lower-case email | `{ role }`, one of `reviewer`, `author`, `ai_pipeline`, `learner`. |
| `lesson_reviews/{lessonId}/comments`, `/decisions`, `/guests` | comment, verdict or guest email | Review comments pinned to a time, owner and reviewer verdicts, and who opened a review link. See [Review and Collaboration](Review-and-Collaboration.md#storage). |
| `review_links` | 32-character random token | A review link: lesson, creator, `expiresAt` timestamp, `revoked`, `canComment`. |
| `docs_pages` | page name (file name without `.md`) | `{ slug, markdown, publishedAt, commit }`: the documentation wiki, written by `npm run docs:publish` (see [Documentation](Documentation.md#the-docs-in-the-studio)). |

Behavior worth knowing:

- An empty project shows the seed presets and course; saving stores them.
- Learners do not query `presets` (the rules refuse it), so they see the seed presets.
- Learners list only their own submissions (`where learnerEmail == their email`).
- Firestore is initialized with `ignoreUndefinedProperties`, because lessons and concepts have
  optional fields.
- A course save and the saver's new sign-offs are written in one batch.

### Firestore rules

`firebase/firestore.rules` holds a `<OWNER_EMAIL>` placeholder that the deploy script fills in.
Never commit a real address there. A signed-in user means `request.auth` with a verified email.

| Collection | Read | Write |
| --- | --- | --- |
| `studio_roles` | Own document, or the owner | Owner only; the document may hold only `role`, with an assignable value. |
| `presets` | Owner, reviewer, author, AI pipeline | Owner and author; the document `id` must match. |
| `avatars` | Owner, reviewer, author, AI pipeline | Owner only. The `id` must match and must not start with `kit-`; `locked` false, `noGlassesEnforced` a boolean, `palette` brand or neon, an `imageUrl` only under `/brand-kit/derived/presenters/`, a known `kind`, a hex wardrobe color, bounded text, and a portrait that is a PNG, JPEG or WebP data URL of at most 700,000 characters. An optional `persona` must have its three parts, at most 10 examples and 20 phrases per list, pace 115 to 165, English share 0 to 0.6, pitch -12 to 12, gesture intensity 0 to 1, a known dialogue role and a safe voice id. An optional `persona.delivery.motion` needs a known preset, 6 to 30 blinks a minute, a left or right main hand, every other value 0 to 1 and a note of at most 200 characters. An optional `persona.delivery.visibleParts` must be `face`, `face-hands`, `upper-body` or `full-body`. Delete: owner. |
| `private_avatars` | Owner only | Owner only. The avatar checks above, an `id` that starts with `private-`, a Cartoon `kind`, a portrait and no kit image. `presets` refuses a preset whose `avatars` name one, and `avatars` refuses the prefix. |
| `voice_models` | Owner only | Owner only. The `id` must match; engine `rvc-applio`, a `.pth` file name, hex SHA-256 hashes, `consent.ownVoice == true` with a date, bounded text, and an optional preview clip that is a `data:audio/wav` URL of at most 700,000 characters, 0 to 10 seconds, with a hex SHA-256. |
| `fonts` | Owner, reviewer, author, AI pipeline | Owner and author. The `id` must match and must not start with `brand-` or `catalog-`; `locked` false, a known `script`, a CSS-safe family name, and either an upload as a `data:font/...` URL of at most 700,000 characters or an `https` link to a font file or to a stylesheet on `fonts.googleapis.com`, `fonts.bunny.net` or `api.fontshare.com`. Delete: owner and author. |
| `media_items` | Owner, reviewer, author, AI pipeline | Owner, author and AI pipeline. The `id` is the SHA-256 for files or `title-...` for titles; known kind and origin; a project id or the library; bounded name, folder and up to 12 tags; a known licence with an `https` source; music and sound only with CC0, CC BY or Pixabay and a source page; AI images, and anything the pipeline saves, `aiGenerated: true`; a preview image only as an image data URL of at most 60,000 characters; files at most 4 GB. Delete: owner and author. |
| `courses` | Any signed-in user | Create and update: owner, reviewer, author, AI pipeline, with matching `id`. Delete: owner. |
| `lesson_signoffs` | Any signed-in user | Owner and reviewer, in their own name, only the four fields, a hex SHA-256 hash, `approvedAt` up to 40 characters. Delete: owner and reviewer. |
| `lesson_reviews/.../comments` | Owner, reviewer, author, AI pipeline, or a guest whose review link for that lesson is live | Create: owner, reviewer, author in their own name and role, or a guest through a live link that allows comments; open, at most 4,000 characters, a valid time anchor. Update: the author edits the body; staff or the author resolve and reopen in their own name. Delete: the author, the owner, or the author of the comment a reply answers. |
| `lesson_reviews/.../decisions` | Same as comments | Owner and reviewer, in their own name, `approved` or `changes_requested`, a hex hash; never updated or deleted. |
| `lesson_reviews/.../guests` | The guest, or review staff | The guest, for their own email, only while the link is live for that lesson. |
| `review_links` | Get: any signed-in user with the token. List: owner, reviewer, author | Create: owner, reviewer, author in their own name, 32-character token, expiring within 31 days. Update: `revoked: true` only, by the creator or the owner. Delete: the creator or the owner. |
| `docs_pages` | The owner only | Nobody from a browser; the Admin SDK publish script bypasses rules. |
| `submissions` | Own, or owner, reviewer, author | Create: owner, reviewer, author, learner, as themselves, with `status: "submitted"`, code up to 200,000 characters and notes up to 5,000. Update: owner and reviewer, `status` only. |

The rules are tested against the emulator in `firebase/tests/rules.test.mjs`, and the
repository class in `frontend/src/lib/session/firestore.emulator.test.ts` (see
[Testing](Testing.md)).

### Deploying the rules

```bash
cd firebase && npm ci
npx firebase login
OWNER_EMAIL=you@example.com FIREBASE_PROJECT=<project-id> npm run deploy:rules
```

The script checks the email, lower-cases it, fills it into a temporary copy of the rules,
refuses to deploy if the placeholder is still there, and deploys only `firestore:rules`.

## FastAPI (Option B)

The back end keeps presets, avatars, voice versions, fonts, media bin records, courses and submissions in Python dictionaries
(`routers/presets.py`, `routers/avatars.py`, `routers/voice_models.py`, `routers/fonts.py`, `routers/media.py`, `routers/courses.py`). Everything is lost on restart, and nothing is
shared between server instances. A PostgreSQL repository with Alembic migrations is the
remaining Option B step on the [Roadmap](Roadmap.md). Until then, FastAPI storage is for local
development only.

## On the device only: cloud connections

**Save in cloud** ([Cloud Storage](Cloud-Storage.md)) keeps two things outside the repository
interface, because they belong to the device and not to the project:

| Key | Holds | Where |
| --- | --- | --- |
| `me_learn_studio_cloud_connections_v1` | Linked clouds with their OAuth tokens, S3 keys or WebDAV passwords | Mac app: encrypted with the macOS keychain (`cloud-secrets.json`). Website: `localStorage`. |
| `me_learn_studio_cloud_settings_v1` | Connector settings: which connectors are on, OAuth client ids, the Mac app's Google desktop client | Same place as the connections |
| `me_learn_studio_media_locations_v1` | Cloud copies by SHA-256 (provider, connection id, remote id and path, size, type, time); no secrets | `localStorage` |

Neither is sent to Firestore or FastAPI, and **Reset Local Prototype Data** does not touch them.

## Shared files

| Path | What |
| --- | --- |
| `shared/blueprint-schema.json` | The blueprint schema, read by the front end and the back end. |
| `shared/fixtures/bundle-input.json` | A preset and lesson used to test both kit builders. |
| `shared/fixtures/bundle-golden.json` | The manifest both builders must produce for that input. |

The front end imports `shared/` through the `@shared` path alias, which is why the Cloudflare
Pages build runs from the repository root. The FastAPI Docker image copies `shared/` and
`frontend/public/brand-kit/` next to the back end.
