# Course Authoring

Courses are written and studied in the **Course & Concepts** tab. Staff switch between
**Author** view (edit) and **Learner view** (exactly what a learner sees); learners only get the
learner view. Types are in `frontend/src/types/course.ts`, and the authoring helpers and
validators in `frontend/src/lib/course.ts`.

## Content model

```mermaid
graph TD
  Course --> Lesson1[Lesson: standard]
  Course --> Lesson2[Lesson: project]
  Lesson1 --> C1[Concept: reading]
  Lesson1 --> C2[Concept: video-reading]
  Lesson1 --> C3[Concept: quiz]
  Lesson1 --> C4[Concept: code-problem]
  Lesson2 --> C5[Concept: project-overview]
  Lesson2 --> C6[Concept: exercise]
```

### Course

| Field | Notes |
| --- | --- |
| `id`, `slug` | Stable identifiers. |
| `titleAr`, `titleEn` | Arabic and English titles. |
| `domain` | `Software Engineering`, `Cloud Services`, `AI`, `Data Science` or `Data Engineering`. |
| `level` | `Beginner`, `Intermediate` or `Senior`. |
| `description` | Course summary. |
| `defaultPresetId` | The blueprint preset new lessons start with. |
| `updatedAt` | Set on every save. |
| `lessons` | Ordered list of lessons. |

The studio edits lessons and concepts inside a course. Creating, renaming or deleting whole
courses has no screen yet; the seeded course is **Designing Reliable Payment APIs**
(`reliable-payment-apis`), and new courses can be written to storage directly (for example
through `POST /api/courses`, see [Backend API](Backend-API.md)).

### Lesson

| Field | Notes |
| --- | --- |
| `titleAr`, `titleEn`, `slug` | The slug is lower-cased and limited to `a-z`, `0-9` and `-` as you type. |
| `kind` | `standard` (a normal lesson) or `project` (a project with a submission portal). |
| `activeLens` | Role Lens for the lesson: `all`, `technical-lead` or `solution-architect`. |
| `contentSource` | `human-supervised` (`بإشراف مصطفى`) or `ai-generated` (`مولّد بالذكاء الاصطناعي`). Governed, see [Content Governance](Content-Governance.md). |
| `reviewerSignoff` | `{ approvedBy, approvedAt }`, set only by an owner or reviewer. |
| `presetId` | The blueprint preset used for this lesson's videos and kit. |
| `summary` | Short description. |
| `concepts` | Ordered list of concepts. |
| `projectConfig` | Project lessons only: the submission rules (see below). |

New lessons start as unreviewed drafts (`ai-generated`), using the course's default preset and
the `technical-lead` lens. A new standard lesson gets one reading concept; a new project
lesson gets one project overview.

A lesson's video, when it has one, is a timeline of scenes in `lesson.video` ([Timeline](Timeline.md)).

### Concept

Every concept has `id`, `title`, `type`, `estimatedMinutes` and `readingMarkdown`, plus the
fields for its type. An optional `lensOverride` changes the lens for that concept's stage
preview (it is a data field; the editor does not set it yet).

## The six concept types

### Reading (`reading`)

Markdown explanation. The renderer is intentionally small and safe: headings, paragraphs,
lists, fenced code blocks, inline code and bold. Arabic and English text both work; direction
follows the text.

### Video with reading (`video-reading`)

A video explanation shown side by side with the reading.

- `videoMeta.durationSec`: the video length.
- `videoMeta.audioPath`: `path-a-human-recording` (Mostafa's recording) or
  `path-b-synthesized-script` (synthesized narration, always disclosed). New concepts default
  to Path A in human-supervised lessons and Path B otherwise.
- `videoMeta.scriptSegments`: the timed script. Each segment has a shot code, start and end
  seconds, spoken text, a visual note, a drone cue (`calm_idle`, `intro_lens_pulse`,
  `concept_cue`, `subtle_nod`, `lens_switch_preview`) and an expression
  (`neutral_approachable`, `warm_explaining`, `focused_problem`, `confident_solution`).
- `videoMeta.diagramSnippet`: a code or diagram card shown with the video.

The editor flags segments that end before they start, run past the video, or overlap the
previous one. In the learner view, a player steps through the segments and shows each one's
spoken text as a caption on the stage preview; it respects the reader's reduced-motion setting.
The same segments become the kit's `script.ar.md`, `captions.ar.vtt`, `captions.ar.srt` and
`lipsync-cues.json` ([Video Generator Kit](Video-Generator-Kit.md)).

`videoMeta.interactions` adds chapters, quizzes inside the video and hotspots, edited in the
**Interactive video** box under the script. The learner player pauses for quizzes, shows the
hotspots and chapters, and searches the transcript; see
[Interactive Player and SCORM](Interactive-Player.md). A lesson also exports as a SCORM 1.2
package from the lesson header.

### Guided exercise (`exercise`)

`exerciseSteps` (numbered steps), `exerciseHints` and `exerciseSolution`. Learners read the
steps, reveal hints one at a time ("Show hint 1 of N"), and open the collapsed solution when
ready.

### Quiz (`quiz`)

`quizQuestions`, each with a prompt, options (each with text and an explanation shown after
checking), `correctOptionIds` and `multiSelect`. Learners pick answers and press
**Check answers**; each option then shows "Correct:" or "Not quite:" with its explanation.

The editor requires, for each question: a prompt, at least two options, text on every option,
at least one correct answer, and exactly one correct answer for single-select questions.

### Code problem (`code-problem`)

`codeProblem` holds `language` (`javascript`, `typescript`, `python` or `sql`), `instructions`,
`starterCode`, `solutionCode` and the weighted completion `criteria`. Learners write code in the
workspace and run it; staff can also **Load reference solution**. How criteria are written,
run and scored is on [Code Evaluation](Code-Evaluation.md).

### Project overview (`project-overview`)

A project brief in Markdown, an optional video walkthrough (same `videoMeta` as video with
reading), and the submission portal. In a project lesson the submission rules come from the
lesson's `projectConfig`; a project overview placed in a standard lesson carries its own
`projectSubmission`.

## Project submissions

Submission rules (`ProjectSubmissionSpec`):

| Field | Notes |
| --- | --- |
| `mode` | `coding-workspace`, `manual-upload` or `both`. |
| `deliverableChecklist` | Items the learner ticks before submitting. |
| `acceptedFileExtensions` | For example `.zip`, `.pdf`, `.md`. |
| `maxUploadMb` | Upload size limit. |
| `rubricNotes` | Notes for reviewers. |
| `starterWorkspaceCode` | Optional starting code for the workspace. |

The learner submits either a workspace code snapshot, or an uploaded file and/or an `https://`
repository or pull request link, plus notes. The portal checks the file extension and size
before submitting. Today a submission records the file's **name and size**, not its contents;
file storage is not implemented yet ([Roadmap](Roadmap.md)).

A submission record (`ProjectSubmissionRecord`) holds the course and lesson ids, the
learner's email (always the signed-in user, whatever the client sends), the mode, the code
snapshot or file details or repo link, notes, `submittedAt`, and `status` (`submitted` or
`reviewed`). Learners see their own submissions; owner, reviewer and author see all of them.
Only an owner or reviewer may change a submission's status (Firestore rules).

## Editing and saving

- Every change in Author view saves immediately through the storage repository, after
  governance is applied to the lesson.
- Lessons and concepts can be reordered with move up and move down, and deleted after a
  confirmation.
- **Export lesson kit (.zip)** builds the Video Generator Kit for the lesson with its preset.
- Selecting a lesson also makes it the lesson used by the Blueprint tab's kit export.

## The seeded course

`frontend/src/lib/defaults.ts` ships **Designing Reliable Payment APIs** with:

1. **إزاي نمنع تكرار عملية الدفع؟ / How Do We Prevent Duplicate Payments? (Idempotency)**: a
   standard, human-supervised lesson with a video with reading, a quiz, a JavaScript code
   problem and a Python code problem.
2. **مشروع عملي: بوابة دفع مقاومة للتكرار / Capstone Project: Idempotent Payment Gateway
   Service**: an AI-generated project lesson with a project overview and a guided exercise.

Tests in `defaults.test.ts` check that every shipped code problem's solution passes all its
criteria and its starter code does not, that every quiz is answerable, and that every timed
script fits its video.
