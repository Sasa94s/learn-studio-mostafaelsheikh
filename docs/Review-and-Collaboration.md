# Review and Collaboration

Reviewers leave comments pinned to a moment in the lesson video, people outside the studio
review through a link, and an owner or reviewer gives the verdict. This is group **O** of
[Camtasia Feature Parity](Camtasia-Parity.md). Shared collections and live presence, the rest
of group O, come later (see [Roadmap](Roadmap.md#camtasia-parity)).

Reviews work **fully offline** first, as Mostafa asked on 2026-12-21: in the Mac app and in
demo mode, comments and verdicts are kept on this device and travel between people as a review
file (see [Offline](#offline)). Review links and live comments are the online extra, for when
the studio runs with Firebase sign-in.

## Who can do what

| | Owner | Reviewer | Author | AI pipeline | Learner without a link | Anyone with a review link |
| --- | --- | --- | --- | --- | --- | --- |
| Read comments | Yes | Yes | Yes | Yes | No | Yes, while the link is live |
| Comment and reply | Yes | Yes | Yes | No | No | If the link allows comments |
| Resolve and reopen | Yes | Yes | Yes | No | No | Only their own comments |
| Edit a comment | Their own | Their own | Their own | No | No | Their own |
| Delete a comment | Any | Their own | Their own | No | No | Their own |
| Create and revoke review links | Yes (revoke any) | Their own | Their own | No | No | No |
| Approve بإشراف مصطفى or request changes | Yes | Yes | No | No | No | **Never** |

The AI pipeline reads feedback so it can act on it, but takes no part in the review. A review
link never lets anyone approve: بإشراف مصطفى still needs an owner or reviewer and a sign-off in
`lesson_signoffs` ([Content Governance](Content-Governance.md)). The app checks these rules in
`frontend/src/lib/review/comments.ts` (`reviewAccess`), and `firebase/firestore.rules` enforces
the same ones.

## In the studio

Open **Window → Review** on the Stage Canvas. The panel follows the selected lesson and the
shared playhead of the [Timeline](Timeline.md) (`useStudioScene()`):

- **Timeline strip.** The lesson's scenes (or, before a lesson has scenes, its video concepts'
  script segments) with a dot per comment, filled for open ones, and the playhead. Click the
  strip or use the arrow keys to pick a time.
- **Pin comment.** Type the time (`1:23`, `1:23.5`, `83` or `1:02:03`) or take it from the
  playhead, write the comment and pin it.
- **Comments.** Open, Resolved or All, in time order. Click a comment's time to jump there:
  the canvas selects its scene and moves the playhead. Reply, resolve, reopen, edit and delete
  follow the table above. A comment marked **moved** points at a scene or clip that was removed
  since it was written.
- **Review file.** **Export review** downloads this lesson's comments and verdicts;
  **Import review** merges a file someone sent you (see [Offline](#offline)).
- **Review links** (owner, reviewer, author, online studio only). Choose how many days the link lasts (1 to 30)
  and whether it can comment, then **Create and copy**. Live links can be copied again or
  revoked; revoking shuts the guest out at once.
- **Verdict** (owner, reviewer). **Approve بإشراف مصطفى** runs the same governance as the
  course editor and records the sign-off; if comments are still open it asks first. **Request
  changes** records the verdict and leaves the badge as it is. Both are kept in a log with the
  content hash they were made on.

## Offline

Nothing in the review needs a network. Offline (the Mac app, and demo mode in a browser) the
comments and verdicts live in this device's storage, and people review by passing a file:

1. The author exports the lesson's review (**Export review**), or sends the project file, and
   the reviewer opens the lesson on their machine.
2. The reviewer comments, resolves and gives the verdict on their copy, then exports the review
   and sends the file back.
3. The author imports it (**Import review**). Comments merge by id: new ones are added, and a
   comment that was edited or resolved later than the local copy replaces it. Nothing local is
   deleted, and verdicts are only ever added. Importing the same file twice changes nothing.

The file is JSON, `<lesson-slug>_review_<date>.lsreview.json`:
`{ format: "learn-studio-review", version: 1, lessonId, exportedAt, comments, decisions }`.
`parseReviewBundle` refuses other files and files from a newer app, and drops comments that
fail the same checks as the Firestore rules. The project file (`.lstudio`, see
[Templates and Projects](Templates-and-Projects.md#project-files)) holds a preset and its files
today; once it carries lessons, each lesson's review goes in it as `review/<lessonId>.json` in the same format (`reviewPathInProject`).

A verdict in a file is a record of what the reviewer decided. The badge itself still comes only
from approving in the studio, where governance and the sign-off check apply.

## Review links

Review links need the online studio (Firebase sign-in); offline they are hidden. A link looks like `https://studio.learn.mostafaelsheikh.com/?review=<token>`. The token is 32
random letters and digits from the browser's secure random source, and is the link's id.

1. The guest signs in (Google, so the email is verified) and opens the link.
2. The app reads the link and writes the guest's record for that lesson
   (`lesson_reviews/{lessonId}/guests/{email}`); the rules allow it only while the link is live.
3. Someone without a studio review role sees only the **Lesson review** page: the lesson's
   script and the Review panel. Review staff who open a link land on the canvas with the lesson
   selected and the Review panel open.

Every read and write a guest makes checks the link again, so an expired or revoked link stops
working straight away, even on a page that is already open.

## How comments are pinned

Times are whole milliseconds ([Timeline](Timeline.md) uses the same unit).

| Field | Meaning |
| --- | --- |
| `timeMs` | Lesson time when the comment was written. |
| `sceneId`, `sceneTimeMs` | The scene playing then and the time from that scene's start. A scene-pinned comment follows its scene when earlier scenes get longer or shorter. |
| `trackId`, `clipId` | The front-most clip under the playhead. |
| `conceptId`, `segmentId` | The video concept and script segment, for lessons with no scenes yet. |
| `endMs` | Optional end, for a comment on a range. |

Where a comment sits now is worked out by `anchorTime()`: from its scene when the scene still
exists, otherwise from `timeMs`. Transitions overlap scenes as in `sceneStarts()`; in the overlap
the later scene wins.

## Storage

| Collection | Holds | Rules |
| --- | --- | --- |
| `lesson_reviews/{lessonId}/comments/{id}` | Comments and replies (`parentId`), `status` open or resolved | Read: review staff, AI pipeline, guests with a live link. Create: in your own name and role, open, at most 4,000 characters. |
| `lesson_reviews/{lessonId}/decisions/{id}` | Verdicts: `approved` or `changes_requested`, by, at, content hash, note | Owner or reviewer, in their own name; never changed or deleted. |
| `lesson_reviews/{lessonId}/guests/{email}` | Which link a guest opened | Written by the guest for themselves, only with a live link for that lesson. |
| `review_links/{token}` | Lesson, creator, `expiresAt` (a Firestore timestamp), `revoked`, `canComment` | Get: any signed-in person with the token. List and create: review staff, at most 30 days. Update: only `revoked: true`, by its creator or the owner. |

Offline is the default: the Mac app and demo mode use the local store. In Firebase mode comments arrive live (`onSnapshot`), so everyone looking at a lesson sees new
comments without reloading. Demo mode keeps the same data in this browser's localStorage
(`me_learn_studio_reviews_v1`), shared between tabs; **Reset Local Prototype Data** clears it.
The FastAPI fallback (Option B) has no review storage yet, and the panel says so.

All of this fits in Firebase's free Spark plan: a comment is one small document, and a live
listener reads only the comments of the lesson on screen.

## Code

| Path | What |
| --- | --- |
| `frontend/src/types/review.ts` | Comment, anchor, link and verdict types |
| `frontend/src/lib/review/comments.ts` | Access, time codes, the review timeline, threading, links |
| `frontend/src/lib/review/bundle.ts` | Review files: export, checks, merge |
| `frontend/src/lib/review/store.ts` | `ReviewStore` and the demo `LocalReviewStore` |
| `frontend/src/lib/session/firestoreReviewStore.ts` | The Firestore store |
| `frontend/src/components/review/` | `ReviewPanel`, `CanvasReviewPanel` (canvas), `ReviewGuestView` (link guests) |
| `firebase/firestore.rules`, `firebase/tests/rules.test.mjs` | Rules and their tests |
