# Glossary

| Term | Meaning |
| --- | --- |
| `بإشراف مصطفى` (human-supervised) | The badge for lesson content an owner or reviewer approved, exactly as it is. Shown with the primary presenter. |
| `مولّد بالذكاء الاصطناعي` (AI-generated) | The badge for content without that approval: AI pipeline output, new drafts, and edited content awaiting review. Shown with the secondary avatar. |
| AI pipeline | The `ai_pipeline` role, for automated tools that draft content. Its lessons are always AI-generated. |
| Blueprint | The full description of how a lesson's video looks and sounds, in 5 domains. |
| Blueprint preset | A saved, versioned blueprint with a name and slug. |
| Brand kit | The `mostafaelsheikh.com` brand assets at commit `d328f34`, kept unmodified in `brand-kit/original/`. |
| Completion criterion | One weighted test for a code problem: `io-case`, `js-assertion`, `py-assertion`, `regex-required` or `regex-forbidden`. |
| Concept | One unit inside a lesson: reading, video with reading, exercise, quiz, code problem or project overview. |
| Content source | A lesson's `contentSource`: `human-supervised` or `ai-generated`. |
| Derived assets | Platform assets made for Learn Studio (wordmarks, drone, learn tokens), kept in `brand-kit/derived/`. |
| Domain (blueprint) | One of the 5 parameter groups: primary character, secondary character, background, dialogue theme, drone design. |
| Drone | The companion drone in the video, carrying the Role Lens mark. |
| Forced alignment | Matching recorded audio to the script to time captions and lip-sync (WhisperX, MFA or Rhubarb). |
| Golden fixture | `shared/fixtures/bundle-golden.json`: the manifest both kit builders must produce for the test input. |
| Guardrail | A schema rule that pins or caps a parameter (for example no glasses, exaggeration at most 0.25). |
| Hidden test | A criterion learners see only as "Hidden test N" with pass or fail. |
| Lesson | A unit of a course: `standard` or `project`. |
| Option A | Firebase Auth and Firestore: the chosen sign-in and storage. |
| Option B | FastAPI with Google OIDC and (later) PostgreSQL: the fallback. |
| Owner | The single administrator, set by the configured owner email. |
| Path A | Audio recorded by Mostafa. |
| Path B | Synthesized narration from the script, always disclosed. |
| Primary presenter | The human stylized 3D likeness of Mostafa, for human-supervised lessons. |
| Pyodide | Python compiled to WebAssembly, used to run Python code problems in the browser. |
| Role Lens | The three brand marks and perspectives: Complete Experience (`all`), Technical Lead and Solution Architect. |
| Safe zones | Frame areas kept clear for diagrams, captions and top chrome. |
| Secondary presenter / avatar | The cartoon 3D adult educator with the same likeness, for AI-generated lessons. |
| Sign-off | `reviewerSignoff`: who approved a lesson and when. In Firestore also stored with the content's SHA-256 in `lesson_signoffs`. |
| Studio | `studio.learn.mostafaelsheikh.com`, where staff author content. |
| Treatment | One of the four pilot renders: primary or secondary presenter, in light or dark theme. |
| Video Generator Kit | The deterministic `.zip` exported for a preset and lesson. |
