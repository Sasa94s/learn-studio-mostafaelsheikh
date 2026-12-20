# AI Video Generator Kit / Bundle Specification (`.zip`)

Every time you click **Download Video Generator Kit (.zip)** from the Blueprint Studio or any Lesson/Concept, the app compiles a deterministic, self-contained archive ready for Blender, Remotion, After Effects, HeyGen/Runway/Veo pipelines, or local Mac mini M4 workflows.

## Archive Structure

```text
<preset-slug>_<lesson-slug>_v<version>.zip
├── manifest.json                  # Schema version, SHA-256 checksums, governance lock, timestamps
├── blueprint/
│   ├── preset.json                # Complete 5-domain parameter object (Primary, Secondary, BG, Dialogue, Drone)
│   ├── tokens.css                 # Verified brand-kit Light/Dark CSS tokens
│   └── tokens.json                # Raw hex tokens for Python/Blender/Remotion ingestion
├── prompts/
│   ├── primary-presenter.prompt.txt     # Deterministic visual prompt + negative constraints (no glasses, no blue neon)
│   ├── secondary-avatar.prompt.txt      # Deterministic cartoon-3D adult educator prompt
│   ├── background-light.prompt.txt      # Studio Light Theme prompt
│   ├── background-dark.prompt.txt       # Studio Dark Theme prompt
│   └── drone-overlay.prompt.txt         # Role Lens companion drone prompt + safe-zone coordinates
├── lesson/                        # Included when bundled with a Lesson or Concept
│   ├── lesson-metadata.json       # Governance badge, audio path declaration, active lens
│   ├── script.ar.md               # Egyptian Arabic + English tech terms timed script
│   ├── captions.ar.vtt            # Standalone WebVTT subtitles
│   ├── captions.ar.srt            # Standalone SRT subtitles
│   └── lipsync-cues.json          # ARKit-52 / Oculus-15 viseme & expression cue sheet
└── brand-assets/
    ├── original-role-lens.svg     # Exact unmodified active Role Lens SVG from brand-kit (d328f34)
    ├── wordmark-compact-light.svg
    └── wordmark-compact-dark.svg
```

## Governance & Provenance Guarantees
1. **Badge-to-Presenter Integrity:** If `contentSource === "ai-generated"`, the manifest flags `recommendedPresenter: "secondary-cartoon-3d"` and locks badge text to `"مولّد بالذكاء الاصطناعي"`.
2. **Voice Synthesis Disclosure:** `audioPath` explicitly distinguishes `path-a-human-recording` vs `path-b-synthesized-script`; `forbidUnauthorizedVoiceClone: true` is enforced in every manifest.
3. **SHA-256 Verification:** Every file inside the bundle is hashed and recorded inside `manifest.json` so downstream CI/render pipelines can verify tamper-free inputs.
