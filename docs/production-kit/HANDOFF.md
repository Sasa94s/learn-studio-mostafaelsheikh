# Handoff Guide — learn.mostafaelsheikh.com Visual & Motion System

## 1. Directory Structure (Originals vs. Derived)
- `originals/` — Unmodified export from `brand-kit.zip` (`origin/main d328f34`). Never overwrite.
- `tokens/` — `learn-tokens.css` & `learn-tokens.json` (core tokens verbatim + semantic extensions + WCAG contrast report).
- `derived/wordmarks/` — Editable vector SVGs (`wordmark-intro-{light,dark}.svg`, `wordmark-compact-{light,dark}.svg`).
- `derived/drone/` — Editable vector drone SVGs (`drone-all.svg`, `drone-technical-lead.svg`, `drone-solution-architect.svg`) + `drone-motion.css` (separating ORIGINAL keyframes from PROPOSAL transitions).
- `pilot-lesson/` — Script/timing JSON, decoupled captions (`captions-ar.vtt`, `captions-ar.srt`), lip-sync cue sheet (`lipsync-cues.json`), and lesson metadata (`lesson-metadata.json`).
- `preview/pilot-preview.html` — Self-contained interactive preview of all 4 pilot treatments.

## 2. How to Produce Lesson 2+
1. **Pick the Role Lens** (`complete-experience`, `technical-lead`, or `solution-architect`) based on the lesson's engineering perspective — never use the lens to indicate AI vs. human review.
2. **Pick the Presenter & Content-Source Label**:
   - Human-written/reviewed/supervised -> Primary Stylized 3D Presenter + badge `بإشراف مصطفى` / `Human-supervised`.
   - Fully AI-generated without review -> Secondary AI Avatar + badge `مولّد بالذكاء الاصطناعي` / `AI-generated`.
3. **Author Script First, Attach Audio Independently**:
   - Write Egyptian Arabic + English technical terms in `script-and-timing.json`.
   - Attach either Path A (Mostafa's recording) or Path B (AI narration, disclosed accurately in metadata).
   - Run forced alignment to update `captions-ar.vtt` and `lipsync-cues.json` without touching video layout or drone cues.
4. **Render Light & Dark Treatments**:
   - Apply `tokens/learn-tokens.css` (`data-theme="light"` / `data-theme="dark"`).
   - Export both animated drone and static reduced-motion still-frame fallback.
