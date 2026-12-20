# System Architecture — `learn.mostafaelsheikh.com` Studio

## 1. Brand Authority & Visual Tokens
- **Tier 1 (Immutable Source):** `frontend/public/brand-kit/original/` preserves `brand-kit.zip` (`origin/main d328f34`) verbatim. All 12 core CSS variables (`--ground`, `--surface`, `--raised`, `--ink`, `--ink-body`, `--ink-muted`, `--line`, `--edge`, `--accent`, `--accent-ink`, `--danger`, `--ok`) and exact `500x500` Role Lens SVG paths (`complete-experience`, `technical-lead`, `solution-architect`) are inherited without modification.
- **Tier 2 (Presenter Likeness):** Anchored to Mostafa ElSheikh's portrait (no glasses, trimmed short beard/mustache, short dark hair, understated dark charcoal crewneck).
- **Tier 3 (Platform Extensions):** Derived wordmarks, companion drone hardware shell, and proposed `330ms` lens-switch transition (`cubic-bezier(0.22, 1, 0.36, 1)`) live in `derived/` and are strictly isolated from original assets.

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

### Auth Adapter Pattern
`frontend/src/lib/auth.ts` isolates identity from UI components:
- `demo` mode: Local role switcher for rapid prototyping and QA across all 5 roles.
- `firebase` mode: Zero-cost Google Sign-In (`mostafaelsheikh.com` single-admin pattern) with Firestore custom claims / role registry.
- `fastapi` mode: Google OAuth / OIDC ID Token exchanged for signed HTTP-only subdomain cookie (`Domain=.mostafaelsheikh.com; SameSite=Lax; Secure`).

## 3. Decoupled Storage Repository
`frontend/src/lib/storage.ts` exposes an async `StudioRepository` interface (`listPresets`, `savePreset`, `deletePreset`, `listCourses`, `saveCourse`, `submitProject`, `logEvaluation`).
- Default prototype implementation: `LocalStorageRepository` pre-seeded with the Mostafa ElSheikh master presets and the Idempotency pilot course.
- Drop-in production implementations: `FastApiRepository` (included in `backend/`) or `FirestoreRepository` (zero-cost Firebase Spark tier).

## 4. Safe Auto-Evaluation Architecture
- **Prototype (Browser):** `frontend/src/lib/evaluator.ts` runs deterministic JavaScript/TypeScript test assertions in a restricted `Function` sandbox with execution-time checks, plus static AST/regex structural criteria for Python/SQL/pseudo-code problems.
- **Production (FastAPI / Worker):** `backend/app/routers/evaluator.py` defines the contract for ephemeral containerized grading (Firecracker / Judge0 / Pyodide WebWorker / isolated Docker container with `network=none`, `--memory=128m`, `--cpus=0.5`, 3s timeout).
