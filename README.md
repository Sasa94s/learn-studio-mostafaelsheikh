# Mostafa ElSheikh | Learn — Course Content & AI Video Blueprint Studio

A production-oriented web application and blueprint compiler built to deploy on a subdomain of **`mostafaelsheikh.com`** (e.g., `studio.learn.mostafaelsheikh.com` or `learn.mostafaelsheikh.com`).

It unites two core systems under the exact **`mostafaelsheikh.com` brand kit (`d328f34`)**:
1. **5-Domain AI Video Blueprint Studio & Preset Vault** — Fine-tune every visual, character, background, dialogue, and companion-drone parameter, save versioned presets, preview a live 16:9 stage (Light & Dark), and export a self-contained **AI Video Generator Kit (`.zip`)**.
2. **Modular Course Authoring & Interactive Learning Engine** — Read/write courses, modules, lessons (`standard` or `project`), and polymorphic concepts:
   - `reading` (Arabic/English technical reading + code blocks)
   - `video-reading` (Video explanation side-by-side with concept reading, script, VTT captions & lip-sync cues)
   - `exercise` (Hands-on guided checklist & self-check solution)
   - `quiz` (Multi-choice with explanations & instant grading)
   - `code-problem` (In-browser coding workspace with completion-criteria auto-evaluator)
   - `project-overview` (Project brief + video walkthrough + coding workspace submission OR manual artifact upload)

## Repository Structure

```text
learn-studio-mostafaelsheikh/
├── README.md
├── ANTIGRAVITY_HANDOFF.md         # Master prompt & engineering guardrails for Antigravity
├── docs/
│   ├── ARCHITECTURE.md            # Subdomain auth, RBAC matrix, storage adapters, security
│   ├── EXPANSION_ROADMAP.md       # Phased roadmap (Phases 1–5) for scaling into full LMS + AI render farm
│   └── VIDEO_BUNDLE_SPEC.md       # Exact schema for exported AI Video Generator Kits
├── frontend/                      # Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS
│   └── public/brand-kit/
│       ├── original/              # Unmodified brand-kit.zip (commit d328f34)
│       └── derived/               # Learn platform compact wordmarks & drone SVGs
└── backend/                       # Optional Python 3.12 + FastAPI API (auth, presets, courses, zip bundler, sandbox stub)
```

## Quickstart (Frontend Prototype — Zero Backend Required)

The prototype ships with a decoupled `StorageRepository` (`localStorage` by default) and `AuthAdapter` (`demo` role-switcher or Google/Firebase/FastAPI JWT), so you can run the full studio immediately:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. In `next dev` the studio uses demo sign-in; production builds refuse it (see `docs/DEPLOYMENT.md`). Use the top-right **Role Switcher** to test `Owner`, `Reviewer`, `Author`, `AI Pipeline`, and `Learner` permissions, edit the preloaded pilot lesson (**"إزاي نمنع تكرار عملية الدفع؟"**), tweak any of the 5 blueprint domains, and click **Download Video Generator Kit (.zip)**.

## Quickstart (Optional FastAPI Backend)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Set `NEXT_PUBLIC_STORAGE_MODE=api` and `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` in `frontend/.env.local` to persist presets, courses, and server-side SHA-256 video bundles via FastAPI (demo roles are sent as `X-Studio-*` headers; the backend accepts them only outside production).

## Checks

```bash
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
cd backend && pytest
cd firebase && npm run test:rules && npm run test:app   # Firestore rules + repository, needs Java
```

## Sign-in and deployment

- Option A (current): Firebase Auth + Firestore. Option B (fallback): FastAPI Google OIDC with an HTTP-only cookie.
- How they work: `docs/ARCHITECTURE.md`. Variables and Cloudflare Pages steps: `docs/DEPLOYMENT.md`.
