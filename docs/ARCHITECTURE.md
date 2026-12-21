# System Architecture — `learn.mostafaelsheikh.com` Studio

## 1. Brand Authority & Visual Tokens
- **Tier 1 (Immutable Source):** `frontend/public/brand-kit/original/` preserves `brand-kit.zip` (`origin/main d328f34`) verbatim. All 12 core CSS variables (`--ground`, `--surface`, `--raised`, `--ink`, `--ink-body`, `--ink-muted`, `--line`, `--edge`, `--accent`, `--accent-ink`, `--danger`, `--ok`) and exact `500x500` Role Lens SVG paths (`complete-experience`, `technical-lead`, `solution-architect`) are inherited without modification.
- **Tier 2 (Presenter Likeness):** Anchored to Mostafa ElSheikh's portrait (no glasses, trimmed short beard/mustache, short dark hair, understated dark charcoal crewneck).
- **Tier 3 (Platform Extensions):** Derived wordmarks and the companion drone shell live in `derived/`, isolated from original assets.
- **Lens transition:** `330ms` `cubic-bezier(0.22, 1, 0.36, 1)` is synced with `components/role-lens/roleLens.motion.ts` in the `mostafaelsheikh.com` repo at `d328f34` (`switchTransitionOrigin: "synced-roleLens.motion.ts@d328f34"`). Site lens ids `all`/`leader`/`architect` map to studio ids in `src/lib/brand/roleLensSync.ts`.

## 2. Subdomain Deployment & Auth + RBAC
Target subdomains:
- `learn.mostafaelsheikh.com` — Public learner portal + embedded interactive lessons
- `studio.learn.mostafaelsheikh.com` (or `/studio` route gated by RBAC) — Authoring & Blueprint Studio

### Role-Based Access Control (RBAC) Matrix

| Capability | `owner` | `reviewer` | `author` | `ai_pipeline` | `learner` |
| --- | :---: | :---: | :---: | :---: | :---: |
| View courses & interactive concepts | Yes | Yes | Yes | Read API | Yes |
| Submit quizzes, code problems & projects | Yes | Yes | Yes | No | Yes |
| Create/Edit courses, lessons & concepts | Yes | Yes | Yes | Drafts only | No |
| Edit 5-Domain Blueprints & Save Presets | Yes | Read/Clone | Yes | Read only | No |
| Export AI Video Generator Kit (`.zip`) | Yes | Yes | Yes | Yes | No |
| Approve `بإشراف مصطفى` (`human-supervised`) badge | **Yes** | **Delegated** | **No** | **Forbidden** | No |
| Assign `مولّد بالذكاء الاصطناعي` (`ai-generated`) | Yes | Yes | Yes | **Forced** | No |
| Manage users, roles & subdomain settings | **Yes** | No | No | No | No |

### Sign-in modes (`NEXT_PUBLIC_AUTH_MODE`)
`src/lib/session/` resolves the mode in the browser (`authMode.ts`) and gives the page a user and a repository (`useStudioSession.ts`).
- `demo`: role switcher with built-in users and `localStorage`. Available in `next dev`. A production build refuses it unless `NEXT_PUBLIC_ALLOW_DEMO_AUTH=1` and the host is in `NEXT_PUBLIC_DEMO_AUTH_HOSTS`; `learn.` and `studio.learn.mostafaelsheikh.com` are refused even then.
- `firebase` (**Option A, chosen first**): Google sign-in through Firebase Auth, set up like the `mostafaelsheikh.com` admin: public `NEXT_PUBLIC_FIREBASE_*` config, one owner email, verified emails only, emulators only on localhost. Staff roles live in `studio_roles/{email}`, which only the owner can write (Auth & RBAC tab). Everyone else is a learner.
- `oidc` (**Option B, fallback**): Google Identity Services gives the browser an ID token; FastAPI verifies it (`POST /api/auth/session`) and sets an HMAC-signed, HTTP-only cookie (`Domain=.mostafaelsheikh.com; Secure; SameSite=Lax`, 8 h). Roles are looked up on every request from `OWNER_EMAIL` and `ROLE_ASSIGNMENTS`. Because every `*.mostafaelsheikh.com` page sends that cookie, writes must carry an `Origin` from `CORS_ORIGINS`.
- FastAPI `dev_header` mode reads `X-Studio-Role`/`X-Studio-Email` for local work only; requests without them get 401, and the server refuses to start with `dev_header` when `APP_ENV=production`.

### Governance: `بإشراف مصطفى` vs `مولّد بالذكاء الاصطناعي`
- `src/lib/governance.ts` applies the rules on every lesson edit: only owner/reviewer can set human-supervised (recording their sign-off); the AI pipeline is always ai-generated; a non-approver's edit of reviewed content turns it back into an unreviewed draft; an approver's edit of reviewed content becomes their sign-off.
- **Firestore:** sign-offs are stored in `lesson_signoffs/{lessonId}` with the SHA-256 of the lesson content. Rules let only owner/reviewer write them, in their own name. On load (`signoffs.ts`), a lesson without a matching sign-off for its exact content is shown as ai-generated, so writing the course document directly cannot fake approval.
- **FastAPI:** `routers/courses.py` checks each lesson against the stored one: unchanged reviewed lessons can be resaved by anyone with write access; anything else labelled human-supervised needs an owner/reviewer whose email is the sign-off's `approvedBy`.

## 3. Decoupled Storage Repository
`frontend/src/lib/storage.ts` defines `StudioRepository` (`listPresets`, `savePreset`, `deletePreset`, `listCourses`, `saveCourse`, `listSubmissions`, `saveSubmission`, `resetDemoData`).
- `LocalStorageRepository`: demo mode, pre-seeded with the master presets and the idempotency pilot course.
- `FirestoreRepository` (`src/lib/session/firestoreRepository.ts`): Option A. Collections `presets`, `courses`, `lesson_signoffs`, `submissions`, `studio_roles`; rules in `firebase/firestore.rules`.
- `FastApiRepository`: Option B and demo `api` mode. Sends credentials (cookie) and, in demo mode only, the dev headers. The backend stores data in memory today; a PostgreSQL repository is the remaining Option B step.

## 4. Safe Auto-Evaluation Architecture
- **Browser:** `src/lib/runners/client.ts` runs JavaScript (and TypeScript without type syntax) in a Web Worker stopped after 4 s, and Python in a Pyodide module worker (`public/runners/python-worker.mjs`, 8 s per run, 60 s for the first load). Criteria kinds: `io-case`, `js-assertion`, `py-assertion`, `regex-required`, `regex-forbidden`. Each criterion runs in a fresh namespace. Hidden tests show to learners as "Hidden test N" with no label or message.
- **FastAPI:** `routers/evaluator.py` grades regex criteria and redacts hidden ones for learners; executable criteria are left to the browser runners until a sandboxed grader exists. SQL grading is not implemented yet.
- **Production (FastAPI / Worker):** `backend/app/routers/evaluator.py` defines the contract for ephemeral containerized grading (Firecracker / Judge0 / Pyodide WebWorker / isolated Docker container with `network=none`, `--memory=128m`, `--cpus=0.5`, 3s timeout).
