# Production Kit

The production kit is the hand-built reference for the first lesson's video: the pilot lesson
**"إزاي نمنع تكرار عملية الدفع؟"** (How do we prevent duplicate payment charges?), about
idempotency in payment APIs, 55 seconds, Technical Lead lens. It defined the look, motion and
file formats that the studio now produces automatically. It lives in `docs/production-kit/`.

## Contents

| Path | What it is |
| --- | --- |
| `production-kit/HANDOFF.md` | The original visual and motion handoff guide. |
| `production-kit/pilot-preview.html` | A self-contained interactive preview of the four pilot treatments (primary or secondary presenter, light or dark). Open it in a browser. |
| `production-kit/pilot-lesson/script-and-timing.json` | The timed script: Egyptian Arabic with English technical terms, shots, visual notes, drone cues and the lens previews. |
| `production-kit/pilot-lesson/captions-ar.vtt` and `captions-ar.srt` | Arabic captions, independent of the audio. |
| `production-kit/pilot-lesson/lipsync-cues.json` | Lip-sync and performance cues at 30 fps (ARKit-52 and Preston-Blair viseme groups), re-timed by forced alignment when audio is attached. |
| `production-kit/pilot-lesson/lesson-metadata.json` | Lesson metadata with both content-source variants (human-supervised and AI-generated). |

The brand assets that came with the kit (original logos and tokens, derived wordmarks, drone
SVGs and learn tokens) are in `frontend/public/brand-kit/`, described on
[Brand and Guardrails](Brand-and-Guardrails.md).

## Missing files

The studio expects two kinds of images that were not in either uploaded zip
(`learn-studio-mostafaelsheikh.zip` and `learn-mostafaelsheikh-production-kit.zip`), nor in
the repository, the project files or the local `mostafaelsheikh.com` checkout:

| File | Why it matters |
| --- | --- |
| `88433858-F163-4683-85C2-78B6DB00058B.png` | The portrait reference that both master presets and both kit avatars name. Without it the stage shows **Portrait missing** and the prompts point at a file nobody has. |
| Approved presenter designs (human-style 3D presenter, AI cartoon avatar) | The kit describes them only in words ("no glasses, dark slate crew-neck", "dark charcoal zip hoodie"). |

**Update 2026-12-21:** Mostafa sent the presenter sheet, the drone role variants, the four
approved lesson frames, an older concept set and an ID-style portrait photo. Cut-outs are in
`brand-kit/derived/presenters/` and `derived/drone-renders/`, and the kit avatars use them (see
[Blueprint Studio](Blueprint-Studio.md#themes)). The full images are references in
`shared/presenter-references/`. Whether the ID photo is the file the presets name
(`88433858-...png`) is still open, so the presets keep that file name.

## How the studio replaces it

The studio's seeded lesson is the same pilot, and the
[Video Generator Kit](Video-Generator-Kit.md) produces the same kinds of files from any lesson:
`script.ar.md`, `captions.ar.vtt`, `captions.ar.srt`, `lipsync-cues.json` and
`lesson-metadata.json`, plus prompts and brand assets. Treat `docs/production-kit/` as a
historical reference; produce new lessons in the studio.

## Producing lesson 2 and later

1. **Pick the Role Lens** for the lesson's engineering perspective: Complete Experience,
   Technical Lead or Solution Architect. The lens never says whether content was reviewed.
2. **Pick the content source.** Human-written or human-reviewed content uses the primary
   presenter and `بإشراف مصطفى`, and needs an owner or reviewer sign-off in the studio. AI
   content without review uses the secondary avatar and `مولّد بالذكاء الاصطناعي`.
3. **Write the script first** as timed segments in a `video-reading` concept: Egyptian Arabic
   with English technical terms, following the preset's pedagogical structure (for example
   problem, why, example, result).
4. **Attach audio separately.** Path A is Mostafa's recording; Path B is synthesized narration,
   disclosed in the metadata. Never clone a voice without consent.
5. **Align.** Run forced alignment (WhisperX, MFA or Rhubarb, as set in the preset) to re-time
   captions and lip-sync cues without touching layout or drone cues. Automating this is Phase 2
   of the [Roadmap](Roadmap.md).
6. **Export** the lesson kit, or all four pilot treatments, from the studio and render light and
   dark versions, each with the animated drone and the static reduced-motion fallback.
