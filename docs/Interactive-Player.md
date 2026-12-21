# Interactive Player and SCORM

The lesson video player is interactive: it stops for quizzes inside the video, shows clickable
hotspots, lists chapters, and searches the transcript. A lesson can also leave the studio as a
SCORM 1.2 package for any learning management system (LMS). This is PR L of
[Camtasia Feature Parity](Camtasia-Parity.md).

_Last reviewed: 2026-12-21._

## What the learner gets

| Feature | How it works |
| --- | --- |
| **Quizzes in the video** | A quiz sits at a time in the video. When playback reaches it, the video pauses and the quiz shows under the stage. **Continue the video** unlocks once the learner checks the answers. A **required** quiz also stops seeking past it ("Answer the quiz at 0:12 to unlock the rest"); an optional one has **Skip**. Dots on the seek bar show where the quizzes are. |
| **Hotspots** | A labelled box on the stage, shown between two times. A click jumps to a time, jumps to a chapter, or opens an `http`/`https` link in a new tab (any other link, such as `javascript:`, is refused). **Pause until clicked** stops the video when the hotspot appears. |
| **Chapters** | A table of contents under the player; a click jumps there. The seek bar reads out the current chapter. |
| **Transcript search** | A search box over the timed script. Arabic is folded for search: tashkeel and tatweel are ignored, أ إ آ ٱ count as ا, ى as ي and ة as ه, so `الدالة` finds `الدّالة`. Every word of the query must match. |
| **Score** | "In-video quizzes: 1/2 answered, score 50%" under the player. |

Results are kept in the studio's own storage on the learner's device (localStorage key
`me_learn_studio_video_quiz_results_v1`, per learner, lesson and concept). TechSmith retired
Camtasia's quiz results service, so the studio does not rely on one; in an LMS the SCORM
package reports the score instead.

## Authoring

There are two places to edit, and they hold the same three lists (chapters, quizzes, hotspots):

- **Course & Concepts, Author view:** a video concept has an **Interactive video** box under its
  timed script. New items start at 0:00. A quiz uses the same question editor as a quiz
  concept. Problems (a time outside the video, a missing label, a box off the stage, a bad
  link, a question with no correct answer) are listed in red.
- **Stage Canvas, Interactions panel** (Window menu): the same editor for the current scene of
  the [Timeline](Timeline.md). New items start at the playhead, and every change is one undoable
  scene edit.

Once a lesson's scene for a concept (its `conceptId`) holds any chapter, quiz or hotspot, the
scene wins: the player and SCORM read the scene, and the concept's box shows the scene's items
read-only with a pointer to the panel.

Interactions are part of the lesson's reviewed content, so editing them goes through
[Content Governance](Content-Governance.md) like any other edit.

## Data

On a concept, `videoMeta.interactions` (times in seconds):

| Field | Shape |
| --- | --- |
| `chapters` | `{ id, atSec, title }` |
| `quizzes` | `{ id, atSec, title, required, questions: QuizQuestion[] }` |
| `hotspots` | `{ id, startSec, endSec, label, x, y, w, h, pauseUntilClicked, action }`; the box is in fractions of the stage (0 to 1); `action` is `{ kind: "seek", toSec }`, `{ kind: "chapter", chapterId }` or `{ kind: "link", url }`. |

On the timeline (`frontend/src/lib/interactive/timeline.ts`, times in milliseconds):

| Item | Timeline form |
| --- | --- |
| Chapter | The built-in `chapter` marker. |
| Quiz | A `quiz` marker; its payload holds `title`, `required` and `questions`. |
| Hotspot | A `hotspot` clip on an `interaction` track; its payload holds `label`, `box`, `pauseUntilClicked` and `action` (`toMs` or `markerId`). Hotspots that show at the same time go on separate interaction tracks, since clips on one track never overlap. |

`interactionsFromScene` and `sceneWithInteractions` convert between the two, keeping ids, so
links to a chapter still work; `sceneWithInteractions` keeps every other marker and track.
The `hotspot` kind is registered through `frontend/src/lib/timeline/kinds.ts`.

The player rules live in `frontend/src/lib/interactive/player.ts`, free of React:
`checkpointToStopAt`, `seekLimit`, `activeHotspots`, `resolveHotspot`, `safeHotspotUrl`,
`chapterAt`, `normalizeForSearch`, `searchTranscript`, `gradeQuiz`, `overallPercent` and
`interactionProblems`.

## SCORM 1.2 export

**Export SCORM 1.2 (.zip)** in the lesson header (owner, reviewer, author and AI pipeline, the
same roles as the kit export). **Pass mark** is optional: with a value the LMS gets
`passed` or `failed`; empty, it gets `completed`.

The zip (`<lesson-slug>_scorm12.zip`) holds:

| File | What it is |
| --- | --- |
| `imsmanifest.xml` | SCORM 1.2 manifest: one SCO (`index.html`), every file listed, the pass mark as `adlcp:masteryscore`. |
| `index.html` | The page the LMS opens. Its Content Security Policy allows only the package's own files; it makes no network calls. |
| `player.js` | The player, plain JavaScript with no dependencies. Lesson text goes in only as text, never as HTML. |
| `lesson.js` | The lesson as data (`window.LS_LESSON`), with `<` escaped so text cannot close the script. |
| `styles.css` | Brand token colors copied in, so it needs no network. |

The player shows each concept in turn: video concepts play their timed script on a dark stage
with the captions, quizzes, hotspots, chapters and transcript search above; quiz concepts are
asked directly; reading text follows. The **content-source badge** stays at the top:
`بإشراف مصطفى` for an approved lesson, `مولّد بالذكاء الاصطناعي` otherwise.

What it reports to the LMS through the SCORM 1.2 API (`window.API` in a parent or opener
frame):

| Element | Value |
| --- | --- |
| `cmi.core.lesson_status` | `incomplete` until every video concept reached its end and every quiz was answered; then `completed`, or `passed`/`failed` against the pass mark. |
| `cmi.core.score.raw` (`min` 0, `max` 100) | Correct answers over all questions in the lesson, in-video and quiz concepts, as a percentage. |
| `cmi.suspend_data` | Where the learner is in each video, the answered quizzes and the current concept, so a later visit resumes (kept under SCORM 1.2's 4096 characters). |
| `cmi.core.lesson_location`, `cmi.core.exit` | The current concept; `suspend` until finished. |

Without an LMS the page still plays and keeps nothing. Same lesson and options always give the
same zip bytes.

Limits: the package plays the timed script, not a rendered video file. Putting the MP4 from
[Video Export](Video-Export.md) inside the package is a follow-up. The ADL
schema files (`.xsd`) are not included; LMSs import the package without them, and the SCORM
conformance test suite is the only common tool that asks for them.

## Tests

- `frontend/src/lib/interactive/player.test.ts`: quiz stops (forward only, long seeks stop at
  the first unanswered quiz, a quiz at 0:00), the seek limit, grading, hotspot timing, link
  safety, chapter and time jumps, Arabic search folding, authoring problems, and the timeline
  round trip (overlapping hotspots on separate tracks, other markers kept, the scene winning
  over the concept).
- `frontend/src/lib/scorm/scorm.test.ts`: the manifest (escaping, the SCO, every file, the pass
  mark), the badge, lesson data that cannot close its script tag, identical bytes and the
  manifest at the zip root, and the SCORM player's own rules giving the same answers as the
  studio's (it runs `player.js` in a Node VM).
