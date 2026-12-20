# ANTIGRAVITY MASTER HANDOFF PROMPT — `learn.mostafaelsheikh.com` Studio

> Copy-paste this prompt directly into **Antigravity** inside the extracted `learn-studio-mostafaelsheikh/` workspace.

---

## MISSION
Audit, refine, and deploy the **Mostafa ElSheikh | Learn Studio** web application (`studio.learn.mostafaelsheikh.com` / `learn.mostafaelsheikh.com`) built in **Next.js 15 (App Router) + TypeScript + Tailwind CSS** with an optional **Python 3.12 / FastAPI** backend.

## NON-NEGOTIABLE GUARDRAILS
1. **Brand Authority (Tier 1 Immutable):**
   - `frontend/public/brand-kit/original/` contains the exact unmodified `brand-kit.zip` (`origin/main d328f34`). **Never overwrite, recolor, or simplify** the 12 core CSS tokens (`--ground` `#f3f2eb`/`#0e0f0c`, `--surface`, `--raised`, `--ink`, `--ink-body`, `--ink-muted`, `--line`, `--edge`, `--accent` `#7a4e0d`/`#e4b15a`, `--accent-ink`, `--danger`, `--ok`) or the exact `500x500` Role Lens SVG paths (`complete-experience`, `technical-lead`, `solution-architect`).
   - Strictly forbid blue/purple neon backgrounds or lighting in any preview or prompt compiler.
   - Keep `derived/` assets clearly separated from `original/`.
   - Mark the `330ms cubic-bezier(0.22, 1, 0.36, 1)` lens-switch transition as a `proposal` until synced with `components/role-lens/roleLens.motion.ts` from the main `mostafaelsheikh.com` repo.
2. **Presenter & Governance Integrity:**
   - Primary Presenter (Human Stylized 3D) and Secondary Presenter (Cartoon 3D Adult Educator) MUST share facial likeness (portrait-locked, **no glasses**), wardrobe, camera framing, and ARKit-52/Oculus-15 rig compatibility.
   - Content-source badge governance:
     - `بإشراف مصطفى` (`human-supervised`) may ONLY be assigned by `owner` or `reviewer` roles.
     - `مولّد بالذكاء الاصطناعي` (`ai-generated`) is mandatory for `ai_pipeline` and unreviewed drafts.
   - Keep script, audio (Path A human recording vs Path B synthesized narration), captions (`.vtt`/`.srt`), and lip-sync cues completely decoupled. Enforce `forbidUnauthorizedVoiceClone: true`.
3. **Execution & Pipeline Discipline:**
   - Do **not** block waiting on long-running pipelines; kick off build/test tasks and tail logs on completion.
   - Run `npm run typecheck` and `npm run build` in `frontend/` and `pytest` / `py_compile` in `backend/` before opening a PR.

## ARCHITECTURE & FEATURE REQUIREMENTS TO AUDIT / EXTEND

### 1. Authentication & Role-Based Access Control (Subdomain-Ready)
- Keep `frontend/src/lib/auth.ts` decoupled so `NEXT_PUBLIC_AUTH_MODE=demo` works zero-config locally, while supporting drop-in **Firebase Google Auth** (single-admin pattern matching `mostafaelsheikh.com`) or **FastAPI OIDC/JWT** with `.mostafaelsheikh.com` subdomain cookie scope.
- Enforce the 5-role RBAC matrix (`owner`, `reviewer`, `author`, `ai_pipeline`, `learner`) in both UI controls and FastAPI `require_permission(...)` dependencies.

### 2. 5-Domain AI Video Blueprint Studio & Preset Vault
Ensure every fine-tuning parameter across all 5 domains is editable, persisted in presets, reflected in the live 16:9 `StagePreview`, and serialized into the downloadable **AI Video Generator Kit (`.zip`)**:
1. **Primary Char Model Settings** (likeness lock, no-glasses lock, facial grooming, SSS/warmth, Cycles/MetaHuman/Keyframe target, realism, roughness, rim light, crewneck wardrobe, camera focal length/X/Y framing, ARKit-52 rig, expression, gesture/blink/nod, governance badge).
2. **Secondary Cartoon Char Model Settings** (proportion inheritance, stylization, eye scale, silhouette simplification, adult educator exaggeration cap `<= 0.25`, shader model, synced wardrobe/rig/camera, AI badge).
3. **Background** (Light/Dark/Dual export, strict brand-token lock, no blue/purple neon, studio preset, lighting Kelvin & angle, fill/AO, f-stop/blur, diagram/caption/top-chrome safe zones).
4. **Dialogue Theme Design** (Egyptian Arabic + English tech terms register, colleague-engineer persona, WPM pacing, IBM Plex Sans Arabic / Plus Jakarta Sans / JetBrains Mono, RTL/LTR, captions VTT/SRT, badge placement, Audio Path A/B, forced-alignment tool, decoupled tracks).
5. **Drone Design Settings** (exact Role Lens SVG `all` / `technical-lead` / `solution-architect`, ceramic shell & bronze trim, scale, safe upper-right anchor & head clearance, calm hover physics, concept cue nod, return-to-calm-idle, reduced-motion static lens & still-frame fallback).

### 3. Modular Course Authoring & Interactive Concepts
Support full Read/Write CRUD for `Course -> Lesson -> Concept`:
- **Lesson kinds:** `standard` (normal lesson) and `project` (project lesson with readings/video overviews + coding workspace submission AND/OR manual file/repo upload).
- **Polymorphic Concept types:**
  1. `reading`
  2. `video-reading` (video explanation side-by-side with concept reading + timed script segments)
  3. `exercise` (steps, hints, collapsible solution)
  4. `quiz` (multi-choice single/multi-select with explanations & scoring)
  5. `code-problem` (coding workspace + weighted completion criteria auto-evaluator)
  6. `project-overview` (brief + video walkthrough + submission portal)

### 4. Downloadable AI Video Generator Kit (`.zip`)
Verify both client-side (`frontend/src/lib/bundleExporter.ts`) and optional FastAPI (`backend/app/services/bundle_builder.py`) produce a deterministic `.zip` containing `manifest.json` (with SHA-256 checksums), `blueprint/preset.json`, `blueprint/tokens.{css,json}`, `prompts/*.prompt.txt`, `lesson/{lesson-metadata.json,script.ar.md,captions.ar.vtt,captions.ar.srt,lipsync-cues.json}`, and `brand-assets/*.svg`.

## IMMEDIATE NEXT TASKS FOR ANTIGRAVITY
1. Install dependencies in `frontend/` (`npm install`), run `npm run typecheck && npm run build`, and fix any strict TypeScript or Tailwind issues.
2. Add unit tests for `evaluator.ts`, `bundleExporter.ts`, and RBAC guards (`auth.ts` + `backend/app/core/auth.py`).
3. Wire `NEXT_PUBLIC_AUTH_MODE=firebase` (or FastAPI Google OAuth) using the exact single-admin pattern from `mostafaelsheikh.com`, keeping `demo` mode behind an explicit env guard.
4. Implement Phase 1 & Phase 2 milestones from `docs/EXPANSION_ROADMAP.md` (preset diff viewer, Pyodide WebAssembly Python runner for `code-problem`, and WhisperX/FFmpeg local worker hook).
5. Open a clean documented PR with verification logs and WCAG contrast checks.
