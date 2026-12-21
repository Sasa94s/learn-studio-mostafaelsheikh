# Video Generator Kit

The **AI Video Generator Kit** is the `.zip` the studio exports for a blueprint preset and, optionally, a lesson. It is deterministic and self-contained, ready for Blender, Remotion, After Effects, HeyGen, Runway or Veo pipelines, or local Mac mini M4 workflows.

Export it from the **5-Domain Blueprint** tab (**Download AI Video Generator Kit (.zip)** or **Export all pilot treatments**), from a preset card in **Preset Vault & Kits**, or from a lesson in **Course & Concepts** (**Export lesson kit (.zip)**). Owner, reviewer, author and AI pipeline can export.

## Archive Structure

Schema version `1.1.0`. The same input (preset, lesson, options, brand assets) always gives the same
zip bytes: entries carry a fixed 1980-01-01 timestamp and the manifest holds no wall-clock time.

```text
<preset-slug>_<lesson-slug|kit>_v<version>[_treatments].zip
├── manifest.json                  # Schema version, governance block, SHA-256 of every other file
├── blueprint/
│   ├── preset.json                # Complete 5-domain parameter object, guardrails applied
│   ├── tokens.css                 # brand-kit original/theme-colors.css, unmodified
│   └── tokens.json                # The 12 core tokens, light and dark
├── prompts/
│   ├── primary-presenter.prompt.txt     # Prose prompt + negative prompt + full parameter sheet
│   ├── secondary-avatar.prompt.txt      # Includes synced wardrobe/camera/rig values from primary
│   ├── background-light.prompt.txt      # When themeExportMode is light or dual-export
│   ├── background-dark.prompt.txt       # When themeExportMode is dark or dual-export
│   ├── dialogue-style.prompt.txt        # Register, persona, pacing, typography, audio path, captions
│   └── drone-overlay.prompt.txt         # Role Lens drone, safe-zone coordinates, synced lens timing
├── lesson/                        # When exported with a lesson
│   ├── lesson-metadata.json       # Effective content source, badge, presenter, audio path disclosure
│   ├── script.ar.md               # Timed script
│   ├── captions.ar.vtt            # When "vtt" is in exportSubtitleFormats; wrapped at maxCharsPerCaptionLine
│   ├── captions.ar.srt            # When "srt" is in exportSubtitleFormats
│   └── lipsync-cues.json          # Rig, viseme standard, alignment tool, per-shot cues
├── treatments/                    # Only for "Export all pilot treatments"
│   └── {primary,secondary}-{light,dark}.json   # Which prompts, tokens, badge and assets make each treatment
└── brand-assets/
    ├── original-role-lens.svg     # Exact unmodified active Role Lens SVG (hover variant) from brand-kit d328f34
    ├── drone-<lens>.svg           # Derived drone for the active lens
    ├── wordmark-compact-light.svg
    └── wordmark-compact-dark.svg
```

Every parameter in `shared/blueprint-schema.json` appears in a prompt's parameter sheet, so a
renderer never has to read `preset.json` to see a setting.

## Two builders, one output
- Browser: `frontend/src/lib/bundle/compile.ts` (pure) and `frontend/src/lib/bundleExporter.ts` (fetch, zip, download).
- API: `POST /api/bundles/compile` with `{ preset, lesson?, treatments? }`, built by `backend/app/services/bundle_builder.py`.
- Both must produce the manifest in `shared/fixtures/bundle-golden.json` for `shared/fixtures/bundle-input.json`.
  `npm test` and `pytest` check this. After an intended output change, run `npm run test:golden` in `frontend/`
  and make the same change in the Python builder until `pytest` passes. See [Testing](Testing.md#the-kit-golden-fixture).
- A missing brand asset fails the export; it is never skipped.

## Governance and provenance
1. **Badge-to-presenter integrity:** a lesson counts as human-supervised only when it declares
   `human-supervised` and carries a reviewer sign-off (`approvedBy`, `approvedAt`). Otherwise the kit
   labels it `ai-generated`, recommends `secondary-cartoon-3d`, uses the badge `مولّد بالذكاء الاصطناعي`,
   and records why in `lesson-metadata.json` (`governanceNote`).
2. **Voice synthesis disclosure:** `audioPath` distinguishes `path-a-human-recording` from
   `path-b-synthesized-script`; `synthesizedAudioDisclosed` is true whenever Path B is used.
   `forbidUnauthorizedVoiceClone` is always true: the guardrail forces it before building.
3. **Guardrails before export:** no-glasses locks, exaggeration cap (<= 0.25), brand-token lock, no blue/purple
   neon, decoupled tracks, exact Role Lens SVG and the synced 330ms lens timing are re-applied to the preset
   before any file is written, in both builders.
4. **SHA-256 verification:** every file except `manifest.json` is hashed (UTF-8 bytes) into `manifest.checksums`.

Related: [Content Governance](Content-Governance.md), [Brand and Guardrails](Brand-and-Guardrails.md), [Blueprint Parameter Reference](Blueprint-Parameter-Reference.md).
