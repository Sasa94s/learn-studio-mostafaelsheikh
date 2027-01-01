# Contributing

## Workflow

1. Branch from `main` (`feature/<topic>` or similar). Do not push to `main` directly.
2. Make the change **and** update the docs and the plan it affects (below).
3. Run the checks for what you touched ([Testing](Testing.md)), once per change: a run whose code did
   not change is not repeated ([how](Testing.md#no-test-runs-twice)).
4. Open a pull request into `main`. The pull request template has the docs checklist; fill it in.
5. CI is off by default. Run the **Check** workflow by hand from the Actions tab, or rely on
   local runs and say so in the pull request ([CI Switch](CI-Switch.md)).
6. Merge after review.

Commits are authored by Mostafa ElSheikh only, with no co-author or tool attribution lines.

## Keep the docs and the plan in sync

Documentation and the platform plan are part of the development process. **Every change that
affects behavior, configuration, data, the API, the UI, the brand rules, the plan or the
roadmap updates the matching pages in the same pull request.** A pull request that changes one
without the other is not finished.

| If you change | Update |
| --- | --- |
| Any decision, status, open item or cost | [Platform Plan](Platform-Plan.md) |
| Anything that finishes or adds roadmap work | [Roadmap](Roadmap.md) |
| AI providers, quotas, audio, captions, lip-sync or preview rendering | [AI Media Plan](AI-Media-Plan.md) |
| Captions, `frontend/src/lib/captions/` or the on-device models | [Captions and Transcripts](Captions-and-Transcripts.md) |
| Avatar personas, the voice library or the performance track | [Avatar Persona](Avatar-Persona.md) |
| `frontend/src/lib/avatars/private*.ts`, `private_avatars` rules, or a new way to export or publish | [Private Avatars](Private-Avatars.md) |
| `scripts/looks/` or the original looks in the avatar library | [Original Looks](Original-Looks.md) |
| `frontend/src/lib/avatars/designer/`, `frontend/src/components/avatars/designer/` or `frontend/scripts/avatar.ts` | [Avatar Designer](Avatar-Designer.md). Run the [end-to-end test](Testing.md#motion-of-the-avatars-end-to-end) |
| `shared/blueprint-schema.json` | Run `python3 scripts/docs/blueprint_reference.py`; update [Blueprint Studio](Blueprint-Studio.md) if behavior changed |
| Guardrails, brand assets, tokens, Role Lens timing | [Brand and Guardrails](Brand-and-Guardrails.md) |
| `frontend/src/types/timeline.ts` or `frontend/src/lib/timeline/` | [Timeline](Timeline.md) |
| `frontend/src/lib/annotations/`, `frontend/src/components/annotations/` or `frontend/src/types/annotation.ts` | [Annotations](Annotations.md) |
| `frontend/src/lib/figures/` or `frontend/src/components/figures/` (simple figures) | [Simple Figures](Simple-Figures.md). Run the [end-to-end test](Testing.md#motion-of-the-avatars-end-to-end) |
| `frontend/src/lib/storyData/` (number beats of picture stories) | [Number Beats](Number-Beats.md) |
| `frontend/src/lib/story/`, `frontend/src/components/story/` or `frontend/src/types/story.ts` (story scenes) | [Picture Stories](Picture-Stories.md#piece-f-story-scenes). Run the [end-to-end test](Testing.md#picture-stories-end-to-end) |
| `frontend/src/lib/storyProps/` or `frontend/public/story/` (picture-story props and places) | [Picture Stories](Picture-Stories.md#piece-c-props-and-places) |
| `frontend/src/lib/cinema/`, `frontend/src/components/cinema/` or `frontend/src/types/cinema.ts` | [Cinematic Animation](Cinematic-Animation.md). Run the [end-to-end test](Testing.md#cinematic-animation-end-to-end) |
| `frontend/src/lib/skits/`, `frontend/src/components/skits/` or `frontend/src/types/skit.ts` | [Acted Scenes](Acted-Scenes.md). Run the [end-to-end test](Testing.md#acted-scenes-end-to-end) |
| `frontend/src/lib/walk/`, `frontend/src/components/walk/`, `frontend/public/walk-sounds/`, `scripts/walk/` or `frontend/src/types/pageWalk.ts` | [Page Walkthrough](Page-Walkthrough.md). Run the [end-to-end test](Testing.md#page-walkthroughs-end-to-end) |
| `frontend/src/lib/reactions/`, `frontend/src/components/reactions/`, `frontend/public/reactions/` or `scripts/reactions/` | [Reaction Sounds](Reaction-Sounds.md). Run the [end-to-end test](Testing.md#acted-scenes-end-to-end) |
| `frontend/src/lib/export/` or the Video export panel | [Video Export](Video-Export.md) |
| `frontend/src/lib/storyFrame/` or `frontend/src/components/storyFrame/` | [Picture Stories](Picture-Stories.md#a-story-frame). Run the [end-to-end test](Testing.md#story-frame-end-to-end) |
| `frontend/src/lib/effects/` or the Effects panel | [Visual Effects](Visual-Effects.md) |
| `frontend/src/lib/media/` (bin, titles, packages), `components/media/`, `/api/media`, `media_items` rules | [Media Bin and Asset Library](Media-Library.md) |
| `frontend/src/lib/review/`, `frontend/src/components/review/` or the review rules | [Review and Collaboration](Review-and-Collaboration.md) |
| `frontend/src/lib/recording/`, `frontend/src/lib/media/localStore.ts` or `frontend/src/components/recording/` | [Recording](Recording.md) |
| `frontend/src/lib/live/`, `frontend/src/components/live/` or `desktop/src/live/` | [Live Streaming](Live-Streaming.md) |
| `frontend/src/lib/voice/`, `frontend/src/components/voice/`, `voice-engine/` or `desktop/src/voice.js` | [Voice Engine](Voice-Engine.md); for the voice wizard, its takes or training files, [Voice Creation](Voice-Creation.md). Run the [end-to-end test](Testing.md#voice-end-to-end) |
| `frontend/src/lib/audio/` (except the voice preview) or the Audio panel | [Audio Editing](Audio-Editing.md) |
| Course, lesson or concept types and editors | [Course Authoring](Course-Authoring.md) |
| Criteria, runners, timeouts, the grader | [Code Evaluation](Code-Evaluation.md) |
| Governance or sign-off logic | [Content Governance](Content-Governance.md) |
| Roles, permissions, sign-in | [Authentication and Roles](Authentication-and-Roles.md) and the matrix in all three places |
| Storage, collections, `firestore.rules` | [Data and Storage](Data-and-Storage.md) |
| FastAPI routes or settings | [Backend API](Backend-API.md) and [Configuration](Configuration.md) |
| Any environment variable | [Configuration](Configuration.md) |
| Kit files or their format | [Video Generator Kit](Video-Generator-Kit.md) and the golden fixture |
| Build, hosting, headers, release steps | [Deployment](Deployment.md) |
| `desktop/` or `frontend/src/lib/desktop.ts` | [Mac App](Mac-App.md) |
| `ml/motion-tracker/` | [Motion Tracker Model](Motion-Tracker-Model.md) |
| `ml/motion-model/`, `lib/voiceMotion/`, or `naturalStateAt` in `lib/cinema/avatar.ts` (the rules it is compared with) | [Motion Model](Motion-Model.md) |
| `ml/egyptian-lm/`, or `HEARD`, `APPROVED` or the acted scene templates (run `node ml/egyptian-lm/scripts/export_studio.mjs`) | [Egyptian Language Model](Egyptian-Language-Model.md) |
| Tests or checks | [Testing](Testing.md) |
| Workflows | [CI Switch](CI-Switch.md) (and its [Arabic version](CI-Switch.ar.md)) |
| `frontend/src/lib/project/`, `components/project/`, the File menu or `.lstudio` files | [Projects and the File Menu](Projects.md) |
| Stage templates, zones, import, project files or the lesson preview | [Templates, Import and Project Files](Templates-and-Projects.md) |
| `desktop/src/social/`, `frontend/src/lib/social/`, `frontend/src/components/social/`, or a platform's limits | [Social Publishing](Social-Publishing.md) and the platform's own page (`Social-<Platform>.md`). Run the [end-to-end tests](Testing.md#social-publishing-end-to-end) |
| `frontend/src/lib/series/`, `frontend/src/components/series/` or `frontend/src/types/series.ts` | [Series](Series.md) |
| A cartoon or film watched for its motion, delivery or speech | [Cartoon Studies](Cartoon-Studies.md) |
| One of Mostafa's own recordings studied for motion, lips, speech or avatars | [Recording Studies](Recording-Studies.md) |
| A new screen or button | [Studio Guide](Studio-Guide.md) |
| A new term | [Glossary](Glossary.md) |
| A new page | Add it to `docs/README.md`, `docs/_Sidebar.md` and `mkdocs.yml` |

Mostafa also follows the plan on a private page in Claude: one item per piece of work, with its
state, what is left, what it waits for and how to resume it. Update your item there when work
starts, finishes, pauses or gets blocked, and when a pull request opens or merges. The link and
the steps are in `CLAUDE.md`. This wiki stays the detailed record; the page is the status view.

The checks catch part of this automatically: the parameter reference must match the schema,
and `mkdocs build --strict` fails on broken links. The rest is on the author and reviewer.

After a pull request that changes `docs/` merges, publish the docs to the studio
([Documentation](Documentation.md#publishing-to-the-studio)).

## Rules that never bend

- Nothing in `frontend/public/brand-kit/original/` changes. New assets go in `derived/`.
- The 12 core tokens and the 500 x 500 Role Lens paths stay as they are.
- No blue or purple neon in the default Studio theme; other themes only through the owner's neon palette setting.
- Only owner and reviewer grant `بإشراف مصطفى`; the AI pipeline stays AI-generated.
- `forbidUnauthorizedVoiceClone` stays on; audio, captions and lip-sync stay separate.
- Demo sign-in never works on the real domains.
- Every new workflow job carries the `CI_ENABLED` condition, and every workflow has
  `workflow_dispatch:`.
- No secrets in the repository. `NEXT_PUBLIC_*` values are public by design; the owner email
  is filled into the Firestore rules at deploy time, never committed.

See [Brand and Guardrails](Brand-and-Guardrails.md#review-checklist) for the review checklist.

## Code style

- TypeScript strict mode; `npm run typecheck` and `npm run lint` must pass.
- Keep the RBAC table identical in `frontend/src/lib/auth.ts`, `backend/app/core/auth.py` and
  `firebase/firestore.rules`.
- Keep the two kit builders identical in output; the golden fixture proves it.
- UI colors come from the brand tokens through Tailwind classes.
- Prefer adding a test next to the code (`*.test.ts`, `backend/tests/test_*.py`).
