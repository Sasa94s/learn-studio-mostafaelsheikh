# Studio Guide

The studio is a single page with a top bar and four tabs. What you can do on each tab depends
on your role; buttons you may not use are disabled or hidden, and the storage layer refuses the
same actions again on the server side (see [Authentication and Roles](Authentication-and-Roles.md)).

## Top bar

| Control | What it does |
| --- | --- |
| Wordmark and Role Lens mark | The brand header. The mark follows the active preset's lens. |
| Tabs | **5-Domain Blueprint**, **Course & Concepts**, **Preset Vault & Kits**, **Auth & RBAC**. |
| Role switcher | Demo mode only. Switches between the five demo users: Owner (Admin), Technical Reviewer, Course Author, AI Pipeline Agent, Learner. |
| Name and **Sign out** | Shown with Firebase or OIDC sign-in instead of the role switcher. |
| **Docs** | Owner only, studio domain only: opens this documentation at `/docs`. |
| Theme toggle | Switches the studio between the light and dark brand themes. |

Any storage error (a refused write, a network failure) appears as a dismissible notice under
the top bar, starting with "Not saved:" or "Could not load studio data:".

## 5-Domain Blueprint

The Blueprint Studio, covered in depth on [Blueprint Studio](Blueprint-Studio.md).

- **Left column:** the live 16:9 stage preview with four toggles (theme light or dark,
  presenter Primary 3D or Cartoon AI, motion animated or static, safe zones on or off) and a
  **full screen** button in its corner, the **Active Blueprint Preset** picker,
  **Save Preset**, **Clone Version**, **Download AI Video Generator Kit (.zip)**, and
  **Export all pilot treatments (Primary/Secondary x Light/Dark)**. Above the stage, **Theme**
  tries another theme and **Drone** picks the drone style for the preset. Click a box on the stage
  to select it, drag it to move it, and drag its corner to resize it.
- **Right column:** a tab group. **Parameters** is the inspector, one tab per domain, with
  **Browse portrait…** on the Primary and Secondary tabs. **Layers** lists the stage layers
  to reorder, hide or animate (with **Apply**, **Revert** and **Replay**). **Typography** sets
  the typeface, size, weight, spacing, alignment, direction and color of each text layer, and
  adds fonts from a link or an uploaded file. **Avatars** is the
  avatar library: **New real avatar**, **New cartoon avatar**, **Put on stage** (switching
  between Real and Cartoon asks first and lists the settings it changes), **Show on stage**,
  **Clone**, **Edit** (with the avatar's **Persona**) and **Delete**, and for the owner the
  **Voice library** (**Add voice version**, **Preview**).
- **Under both:** the version diff viewer.

Roles: owner and author edit and save, and drag boxes on the stage. Only the owner manages
avatars, personas and voice versions, and uploads portraits. Owner and author add and delete library fonts. Reviewer and AI pipeline see the inspector as
"Read-only for current role" and can still export. Learners can look at the stage and
parameters but cannot save, clone or export.

## Course & Concepts

Course authoring and the learner experience, covered in [Course Authoring](Course-Authoring.md).

- **Curriculum (left):** the course picker, its lessons and each lesson's concepts, with move
  up, move down and delete actions, an **+ Add concept…** menu per lesson, and buttons to add a
  standard or project lesson. A badge on each lesson shows its content source. **Track theme**
  picks the course's theme (presenters, drone, badges, palette); see
  [Blueprint Studio](Blueprint-Studio.md#themes).
- **Lesson panel (right):** an **Author** / **Learner view** switch for staff. Author view
  edits the lesson fields and the selected concept; Learner view shows exactly what a learner
  sees. Learners only get the learner view.
- **Export lesson kit (.zip):** builds a Video Generator Kit for this lesson with its linked
  preset.

Every edit is saved as you make it and goes through content governance first, so a notice may
explain that a lesson went back to `مولّد بالذكاء الاصطناعي` (see
[Content Governance](Content-Governance.md)).

## Preset Vault & Kits

A card per preset showing its name, version, description, lens, theme mode, audio path and
rig standard, with:

- **Load into Studio** to make it the active preset and open the Blueprint tab;
- **Download Kit (.zip)** for that preset with the selected lesson;
- **Clone preset** and **Delete preset** (owner and author);
- **Import Preset JSON** at the top (owner and author). Imported presets are normalized: missing
  fields are filled from the master preset and every guardrail is applied.

## Auth & RBAC

- Your current user and role, with a card for each role and its summary. In demo mode the cards
  also switch roles.
- The **RBAC Permission Matrix**: every permission against every role, read from the same table
  the code enforces.
- **Studio roles** (Firebase mode, owner only): assign `reviewer`, `author`, `ai_pipeline` or
  `learner` to an email, or remove an assignment. Anyone not listed signs in as a learner.
- **Reset Local Prototype Data** (demo mode only): restores the seeded presets and course and
  clears submissions.

## What each role sees

| | Owner | Reviewer | Author | AI pipeline | Learner |
| --- | :---: | :---: | :---: | :---: | :---: |
| Edit blueprint parameters, save and clone presets | Yes | No | Yes | No | No |
| Export kits | Yes | Yes | Yes | Yes | No |
| Author view of courses | Yes | Yes | Yes | Yes | No |
| Approve `بإشراف مصطفى` | Yes | Yes | No | No | No |
| See all project submissions | Yes | Yes | Yes | See note | Own only |
| Assign studio roles | Yes | No | No | No | No |

Note: the studio shows the AI pipeline every submission, but the Firestore rules refuse it
that read. See [Troubleshooting](Troubleshooting.md#known-issues).

The full permission list is on [Authentication and Roles](Authentication-and-Roles.md).
