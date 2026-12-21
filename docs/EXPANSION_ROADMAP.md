# Feature Expansion Roadmap — `learn.mostafaelsheikh.com`

This document defines the structured evolution from the working Next.js/FastAPI prototype into a full-scale bilingual engineering learning platform and automated AI video production pipeline.

---

## Phase 1 — Hardened Prototype & Subdomain Deployment (Weeks 1–2)
- [x] **Build health:** typecheck, ESLint (flat config), production build, vitest and pytest all pass; lockfile committed.
- [x] **Brand sync:** production kit imported; `original/` checksums unchanged; lens timing synced with `roleLens.motion.ts@d328f34`.
- [x] **Blueprint Studio:** all 119 parameters across the 5 domains editable, persisted, previewed and exported, from one shared schema (`shared/blueprint-schema.json`) with guardrails and WCAG contrast badges.
- [x] **Deterministic video kit:** identical zip and SHA-256 manifest from the browser and FastAPI, checked against a golden fixture.
- [x] **Preset versioning & diffing:** v1.0.0 vs v1.0.1 field and JSON diff; "Export all 4 pilot treatments".
- [x] **Course engine:** lesson (`standard`/`project`) and concept CRUD for all 6 concept types; quiz and completion-criteria editors (visible + hidden); JS worker and Pyodide runners.
- [x] **Persistence + auth, Option A:** Firebase Auth (Google) + Firestore repository and rules, tested against the emulators.
- [x] **Auth, Option B (fallback):** FastAPI Google OIDC with an HTTP-only `.mostafaelsheikh.com` session cookie.
- [x] **Demo auth guarded:** off in production builds unless explicitly allowlisted per host; never on the real domains.
- [ ] **Option B storage:** PostgreSQL repository with Alembic migrations (backend stores data in memory today).
- [ ] **Deploy studio subdomain:** Cloudflare Pages (free tier) at `studio.learn.mostafaelsheikh.com` and `learn.mostafaelsheikh.com`; steps in `docs/DEPLOYMENT.md`.
- [ ] **Brand Kit Sync CI:** GitHub Action that checks `original/` checksums against the `mostafaelsheikh.com` brand kit when it changes.
- [ ] **One-click preset rollback** (diff viewer is done).

## Phase 2 — Real Audio, Forced Alignment & Interactive Video Rendering (Weeks 3–6)
- **Decoupled Audio Studio:** Upload Path A (Mostafa's WAV recordings from Logic Pro / Shure SV200) or trigger Path B (authorized Arabic TTS API) directly inside the `video-reading` concept editor.
- **Forced Alignment Pipeline (FastAPI Worker):** Integrate WhisperX / MFA / Rhubarb Lip Sync to convert uploaded WAV + Egyptian Arabic script into exact millisecond `captions.ar.vtt` and `lipsync-cues.json` (ARKit-52 curves).
- **Remotion / FFmpeg Preview Renderer:** Add a server-side or local Mac mini M4 worker that ingests the exported `.zip` bundle and automatically composites:
  - Light & Dark video treatments
  - Role Lens companion drone animation pass + reduced-motion static pass
  - Animated diagram cards (`POST /pay`, sequence flows, code diffs)
  - Persistent content-source badge (`بإشراف مصطفى` / `مولّد بالذكاء الاصطناعي`)

## Phase 3 — Sandboxed Multi-Language Code Evaluator & Project Grading (Weeks 7–10)
- **In-Browser Runtime (Zero Server Cost):** Embed **Pyodide** (Python in WebAssembly) + **WebContainers / QuickJS** (JS/TS) + **SQLite-WASM** (SQL) inside `CodeProblemRunner.tsx` so learners run real code with zero backend cost.
- **Containerized Backend Grader (Heavy Languages):** Extend `backend/app/routers/evaluator.py` to dispatch Java, Go, C#, and Dockerized microservice labs to isolated Judge0 / Firecracker microVMs.
- **Completion Criteria DSL:** Support structured grading criteria:
  - Unit test suites (visible + hidden test cases)
  - Static assertions (e.g., must handle `Idempotency-Key` header, HTTP 409/200 semantics, time complexity bounds)
  - Rubric-based AI + human review for `project` submissions (GitHub PR URL, uploaded `.zip`, or in-browser workspace snapshot).

## Phase 4 — Role Lens Adaptive Learning & Learner Portal (Weeks 11–14)
- **True Role Lens Filtering:** Every concept supports optional lens overlays (`ALL`, `Technical Lead`, `Solution Architect`), allowing a learner to switch lenses mid-lesson using the exact `330ms` transition while keeping progress synced.
- **Learner Progress & Certificates:** Track concept completion, quiz mastery, code problem pass rates, and signed verifiable completion badges hosted on `learn.mostafaelsheikh.com/verify/<id>`.
- **Bi-directional `mostafaelsheikh.com` Integration:** Surface published courses and blueprints directly on the main portfolio site using shared static/edge feeds.

## Phase 5 — Autonomous AI Pipeline Governance & Analytics (Weeks 15+)
- **Scoped `ai_pipeline` API Keys:** Allow local Ollama / OpenCode / Antigravity agents to generate draft courses via FastAPI, strictly locked to `contentSource: "ai-generated"` and the Secondary Cartoon Avatar preset.
- **Human-in-the-Loop Promotion Workflow:** Review queue where Mostafa inspects AI-generated concepts line-by-line, edits code/script, and signs off to promote a lesson to `بإشراف مصطفى` with an immutable audit log (`reviewerId`, `reviewedAt`, `contentSha256`).
- **Telemetry & Pedagogical Insights:** Track drop-off timestamps on video concepts, failing test cases on code problems, and quiz distractor hit rates to continuously refine curriculum clarity.
