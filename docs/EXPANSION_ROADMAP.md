# Feature Expansion Roadmap — `learn.mostafaelsheikh.com`

This document defines the structured evolution from the working Next.js/FastAPI prototype into a full-scale bilingual engineering learning platform and automated AI video production pipeline.

---

## Phase 1 — Hardened Prototype & Subdomain Deployment (Weeks 1–2)
- **Deploy Studio Subdomain:** Host `frontend/` on Cloudflare Pages or Vercel at `studio.learn.mostafaelsheikh.com` with Cloudflare Access / Google OAuth protection.
- **Persistence Upgrade:** Swap `LocalStorageRepository` for either:
  - **Option A (Zero-cost):** Firebase Auth + Firestore (matching the `mostafaelsheikh.com` admin adapter), OR
  - **Option B (SQL/Cloud):** Deploy `backend/` FastAPI + PostgreSQL (Neon/Supabase/Azure) with Alembic migrations.
- **Brand Kit Sync CI:** GitHub Action that pulls `brand-kit` from `mostafaelsheikh.com` repo whenever `d328f34` updates, verifying SVG checksums and WCAG contrast automatically.
- **Preset Versioning & Diffing:** Visual side-by-side JSON/visual diff between preset `v1.0` and `v1.1`, plus one-click rollback.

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
