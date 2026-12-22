# Content Governance

Every lesson says where its content comes from, and learners must be able to trust that label.
There are exactly two labels:

| Badge | Value | Meaning | Presenter |
| --- | --- | --- | --- |
| `بإشراف مصطفى` / Human-supervised | `human-supervised` | An owner or reviewer approved this exact content. | Primary stylized 3D presenter |
| `مولّد بالذكاء الاصطناعي` / AI-generated | `ai-generated` | Generated or edited without that approval. | Secondary cartoon 3D avatar |

The Role Lens never signals review status; only the badge does.

## The rules

1. Only an **owner** or **reviewer** can set a lesson to human-supervised. Doing so records
   their sign-off: `reviewerSignoff = { approvedBy: <their email>, approvedAt: <time> }`.
2. The **AI pipeline**'s lessons are always AI-generated. Any attempt to label them
   human-supervised is reverted.
3. When an **author** (or anyone who cannot approve) changes a human-supervised lesson, it goes
   back to AI-generated and loses its sign-off until an owner or reviewer approves it again.
4. When an **owner or reviewer** changes a human-supervised lesson, the change becomes their own
   new sign-off. If the content did not change, the original sign-off is kept.
5. An AI-generated lesson never carries a sign-off.
6. New lessons start as AI-generated drafts.
7. A lesson counts as human-supervised only with a sign-off. A lesson that claims
   human-supervised without one is shown and exported as AI-generated.

"Content" here means the whole lesson except its `contentSource` and `reviewerSignoff` fields,
serialized with sorted keys (`lessonContent.ts`), so formatting or key order never counts as
a change.

## Where the rules are enforced

The UI applies the rules for a good experience; each storage backend enforces them again, so a
direct write cannot fake approval.

### In the studio (all modes)

`applyLessonGovernance(prev, next, user)` in `frontend/src/lib/governance.ts` runs on every
lesson edit before it is saved. When it changes what you asked for, it returns a notice that
the studio shows, for example "Edited after review: the lesson is back to مولّد بالذكاء
الاصطناعي until an owner or reviewer approves it."

Caption tracks follow the same rules with `applyTrackGovernance` in
`frontend/src/lib/captions/track.ts`: Whisper, imports and translations start AI-generated,
only owner or reviewer approve a track, and anyone else's edit sends it back. A track's label
is stored inside `lesson.video`, so the storage backends enforce it through the lesson: a
change to the video by anyone but owner or reviewer sends the whole lesson back to
`مولّد بالذكاء الاصطناعي`. See [Captions and Transcripts](Captions-and-Transcripts.md#content-source).

### Firestore (Option A)

Firestore rules cannot hash a lesson, so sign-offs are stored apart from the course:

- `lesson_signoffs/{lessonId}` holds `{ lessonId, approvedBy, approvedAt, contentHash }`, where
  `contentHash` is the SHA-256 of the lesson content.
- The rules let only an owner or reviewer write a sign-off, only in their own name
  (`approvedBy` must equal the signed-in email), with a 64-character hex hash.
- When an owner or reviewer saves a course, the repository writes the course and their new
  sign-offs in one batch (`signoffsToWrite`).
- On every load, `applySignoffs` checks each human-supervised lesson: the sign-off record must
  exist, match the lesson's `approvedBy` and `approvedAt`, and match the SHA-256 of the current
  content. Otherwise the lesson is shown as AI-generated, and the studio says how many lessons
  were demoted.

### Review panel and review links

The Review panel's **Approve بإشراف مصطفى** goes through `applyLessonGovernance` and the same
sign-off write as the course editor; it also adds an `approved` entry to the verdict log
(`lesson_reviews/{lessonId}/decisions`). The verdict log never shows the badge by itself. A
review link lets a guest read and comment, never approve. See
[Review and Collaboration](Review-and-Collaboration.md).

So an author who writes `contentSource: "human-supervised"` straight into a course document
gains nothing: there is no matching sign-off, and they cannot create one.

### FastAPI (Option B)

`check_lesson_governance` in `backend/app/routers/courses.py` runs for every lesson on
`POST /api/courses`:

- `contentSource` must be one of the two values (422 otherwise).
- AI-generated lessons must not carry a sign-off (422).
- The AI pipeline may not save a human-supervised lesson (403).
- A human-supervised lesson needs a sign-off with `approvedBy` and `approvedAt` (422).
- If the lesson, its sign-off and its content are unchanged from the stored copy, anyone with
  `course:write` may save it again.
- Otherwise the caller needs `governance:approve_human` (403), and the sign-off must be in the
  caller's own name (403).

### In the exported kit

`lessonGovernance` in both kit builders labels a lesson human-supervised only when it declares
`human-supervised` **and** has a sign-off with `approvedBy` and `approvedAt`. Otherwise
`lesson/lesson-metadata.json` records the effective source as AI-generated, recommends the
secondary avatar, uses the AI badge, and explains why in `governanceNote`. See
[Video Generator Kit](Video-Generator-Kit.md#governance-and-provenance).

## Audio disclosure

Audio is governed separately from the badge:

- **Path A** (`path-a-human-recording`): Mostafa's own recording.
- **Path B** (`path-b-synthesized-script`): synthesized narration from the script. It must
  always be disclosed: `discloseSynthesizedAudioIfUsed` is locked on, and the kit sets
  `synthesizedAudioDisclosed` whenever Path B is used.
- `forbidUnauthorizedVoiceClone` is locked on: no voice cloning without consent. Only the owner
  can add a voice to the narrator, only their own, and each recording keeps the time they confirmed it
  ([Voice Engine](Voice-Engine.md#add-your-own-voice)).

## Tests

`governance.test.ts`, `session.test.ts` (sign-off checks), the Firestore rules tests and
`backend/tests/test_auth_rbac.py` cover these rules: only owner and reviewer approve, an
author's edit sends content back for review, a reviewer's edit becomes their sign-off,
unchanged content keeps its sign-off, AI pipeline output stays AI-generated, and nobody signs
off in someone else's name.
