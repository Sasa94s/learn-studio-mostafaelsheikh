# Architecture

## Overview

Learn Studio is a static Next.js app. Every page is prerendered, and all data loads in the
browser from Firebase (Option A) or, as a fallback, from an optional FastAPI service
(Option B). The two subdomains are served by the same build:

- `learn.mostafaelsheikh.com`: the learner portal and interactive lessons.
- `studio.learn.mostafaelsheikh.com`: authoring, the Blueprint Studio, and this documentation
  at `/docs`.

```mermaid
flowchart TB
  subgraph Browser["Browser (static Next.js app)"]
    UI[Studio page<br/>tabs and editors]
    Session[Session<br/>authMode, useStudioSession]
    Repo[StudioRepository]
    Gov[Governance and guardrails]
    Kit[Kit compiler + JSZip]
    Runners[Code runners<br/>JS worker, Pyodide worker]
    Docs["/docs pages<br/>owner only"]
  end
  UI --> Session --> Repo
  UI --> Gov
  UI --> Kit
  UI --> Runners
  Repo -->|Option A| FS[(Cloud Firestore<br/>+ rules)]
  Session -->|Option A| FA[Firebase Auth<br/>Google]
  Repo -->|Option B / demo api| API[FastAPI<br/>auth, presets, courses,<br/>bundles, evaluator]
  Repo -->|demo| LS[(localStorage)]
  Runners -->|first Python run| CDN[Pyodide CDN]
  Docs -->|after owner sign-in| FS
  Schema[[shared/blueprint-schema.json]] --- UI
  Schema --- API
```

## Main parts

| Part | Where | Responsibility |
| --- | --- | --- |
| Studio page | `frontend/src/app/page.tsx` | Resolves the session, loads data, and renders the four tabs; Stage Canvas fills the window. Remounts when the user or role changes. |
| Projects | `frontend/src/lib/project/`, `frontend/src/components/project/` | The open project (its stage and lesson), the device library, the File menu, dialogs and start screen. See [Projects](Projects.md). |
| Stage templates and import | `frontend/src/lib/stage/`, `frontend/src/components/stage/` | Templates and zones (`templates.ts`), the drone link and subtitle edges (`layout.ts`), file import (`importFiles.ts`, `useFileImport.ts`), the device's asset files (`assetStore.ts`, stored in the local media store by SHA-256), `.lstudio` project files (`projectFile.ts`) and the lesson preview (`playback.ts`, `PlaybackBar.tsx`), smart guides and snapping (`snap.ts`) and the X/Y fields (`PositionFields.tsx`). |
| Canvas workspace | `frontend/src/lib/workspace/`, `frontend/src/components/workspace/` | The side docks with tabbed panel groups, the floating panels over the stage, the workspaces (`workspaces.ts`), the Window menu and its shortcuts, the saved panel layout, the window controls (`WindowButtons.tsx`, `WindowFrame.tsx`, `MediaBox.tsx`), pan and zoom (`viewport.ts`, `useCanvasView.ts`) and the right-click menus (`ContextMenu.tsx`). |
| Visual effects | `frontend/src/lib/effects/`, `frontend/src/components/effects/` | Effect stacks per layer and per timeline clip, their CSS, background removal (chroma key, MediaPipe) and animated backgrounds. See [Visual Effects](Visual-Effects.md). |
| Docs pages | `frontend/src/app/docs/`, `components/docs/`, `lib/docs/` | Shows this wiki to the signed-in owner, loaded from Firestore `docs_pages` (never part of the static build). See [Documentation](Documentation.md#the-docs-in-the-studio). |
| Components | `frontend/src/components/` | `blueprint/` (inspector, stage preview, diff), `stage/` (stage parts such as the options bar, `OptionsBar.tsx`), `course/` (workspace, editors, learner views), `presets/`, `governance/`, `auth/`, `layout/`, `brand/`. |
| Blueprint schema and guardrails | `shared/blueprint-schema.json`, `frontend/src/lib/blueprint/` | Field definitions, guardrails, normalization, contrast math. |
| Governance | `frontend/src/lib/governance.ts`, `lessonContent.ts`, `session/signoffs.ts` | Content-source rules and sign-off verification. |
| Sessions | `frontend/src/lib/session/` | Auth mode, Firebase and OIDC clients, roles, Firestore repository. |
| Storage | `frontend/src/lib/storage.ts` | `StudioRepository`, localStorage and FastAPI implementations. |
| Evaluation | `frontend/src/lib/evaluator.ts`, `lib/runners/`, `public/runners/` | Criteria, scoring, redaction, workers. |
| Kit builder (browser) | `frontend/src/lib/bundle/compile.ts`, `lib/bundleExporter.ts` | Pure file compilation, then zipping and download. |
| Seed data | `frontend/src/lib/defaults.ts` | Master presets and the pilot course. |
| FastAPI | `backend/app/` | Option B auth, in-memory storage, server-side kit builder, static grader. |
| Firestore rules | `firebase/firestore.rules` | The security boundary for Option A. |
| Captions | `frontend/src/lib/captions/`, `components/captions/` | Caption tracks on the timeline, VTT and SRT, word timings, text-based editing, translation, and the on-device models in a Web Worker (`localAi.worker.ts`). See [Captions and Transcripts](Captions-and-Transcripts.md). |

## Key flows

**Signing in (Option A).** The page decides the auth mode from build-time variables and the
host name. In Firebase mode it loads the Firebase SDK, signs in with a Google popup, reads the
user's `studio_roles` document, and builds a `FirestoreRepository` bound to that user. See
[Authentication and Roles](Authentication-and-Roles.md).

**Editing a lesson.** Each change goes through `applyLessonGovernance`, then
`repo.saveCourse`. Firestore stores the course and, for an approver, the matching sign-off in
one batch. On the next load, sign-offs are checked against the content hash. See
[Content Governance](Content-Governance.md).

**Editing a preset.** Each change goes through `applyGuardrails`; saving normalizes the preset
again in the repository. See [Blueprint Studio](Blueprint-Studio.md).

**Exporting a kit.** `compileBundleFiles` re-applies guardrails, compiles prompts, tokens,
lesson files and treatments, fetches brand assets from `/brand-kit/`, hashes every file, and
`bundleExporter.ts` zips them with fixed timestamps and downloads the result. FastAPI's
builder produces the same bytes. See [Video Generator Kit](Video-Generator-Kit.md).

**Reading the docs.** `npm run docs:publish` uploads `docs/*.md` to Firestore. The `/docs`
page signs the owner in, reads `docs_pages` (the rules refuse everyone else), renders the
Markdown, and sanitizes it. See [Documentation](Documentation.md#the-docs-in-the-studio).

**Running code.** Regex criteria run on the page; JavaScript runs in a worker stopped after
4 s; Python runs in a Pyodide worker. See [Code Evaluation](Code-Evaluation.md).

## Design decisions

| Decision | Why |
| --- | --- |
| Static export, data in the browser | Free hosting on Cloudflare Pages, no server to run or secure for Option A. |
| Firebase first, FastAPI as fallback | Matches the `mostafaelsheikh.com` admin setup; Firestore rules give a real security boundary without a server. A separate Firebase project keeps the two sites' rules independent. |
| One schema for the 5 domains | The editor, the preview, both kit builders and the docs never drift apart. |
| Guardrails re-applied at every boundary | Edits, loads, saves and exports all force the brand rules, so no path can skip them. |
| Sign-offs stored apart and hashed | Firestore rules cannot hash content, so verification on load makes a forged label useless. |
| Two identical kit builders with a golden fixture | Kits can be built in the browser for free or on a server for pipelines, with proof that they match. |
| Grading in browser workers | No server cost and no server-side code execution risk; timeouts stop runaway code. |
| Demo mode refused in production | The role switcher is for development and previews only, never on the real domains. |
| A Mac app from the same static export (Electron) | One codebase for web and Mac; the app adds browser sign-in, an offline cache and native file dialogs. See [Mac App](Mac-App.md). |
| Media on the device, cloud copies in the user's own cloud | Users run the app locally. **Save in cloud** goes straight from the device to the user's OneDrive, Google Drive, Dropbox, S3 store or WebDAV server, with sign-ins kept on the device, so we run no storage and hold no tokens. See [Cloud Storage](Cloud-Storage.md). |
| Docs content in Firestore, not in the build | A static site cannot hide its own files; owner-only rules can. |

## Security summary

- The real boundary is the Firestore rules (Option A) or the FastAPI permission checks
  (Option B). UI checks are for convenience.
- Only verified Google emails get a role. The owner comes from configuration, never from data.
- No secrets in the front end: all `NEXT_PUBLIC_*` values are public. The only secret is
  FastAPI's `SESSION_SECRET`.
- The OIDC cookie is HTTP-only, `Secure`, `SameSite=Lax`, signed, and expires; writes need an
  allowed origin because the cookie is sent across subdomains.
- Learner code runs only in browser workers, never on a server.
- Cloud storage sign-ins, S3 keys and WebDAV passwords stay on the device (macOS keychain in the
  Mac app), never in Firestore; OAuth asks only for an app folder or `drive.file`, and every
  cloud copy is checked against its SHA-256.
- Response headers (`frontend/public/_headers`): `nosniff`, `X-Frame-Options: DENY`, a strict
  referrer policy, no camera, microphone or geolocation, HSTS, and
  `Cross-Origin-Opener-Policy: same-origin-allow-popups` for the Google popup.

## Tech stack

| Layer | Technology |
| --- | --- |
| Front end | Next.js 15 (App Router, static export), React 19, TypeScript 5, Tailwind CSS 3, lucide-react, JSZip |
| Auth and data (A) | Firebase Auth (Google), Cloud Firestore, Firebase JS SDK 13 |
| Back end (B) | Python 3.12, FastAPI, Pydantic 2, google-auth, Uvicorn |
| Code runners | Web Workers, Pyodide 314.0.8 |
| Tests | Vitest, pytest, Firebase emulators with `@firebase/rules-unit-testing` |
| Hosting | Cloudflare Pages (front end); any container host for FastAPI |
