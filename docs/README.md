# Learn Studio Wiki

**Mostafa ElSheikh | Learn Studio** is the course and AI video authoring platform for
`learn.mostafaelsheikh.com` (learners) and `studio.learn.mostafaelsheikh.com` (authoring).
This wiki is the full English documentation for the project. It lives in the repository's
`docs/` folder and changes in the same pull request as the code it describes. The owner can
read it inside the studio at `/docs`, and it can be published as a GitHub Wiki or a static
site at any time (see [Documentation](Documentation.md)).

## What the studio does

The studio joins two systems under the `mostafaelsheikh.com` brand kit (commit `d328f34`):

1. **AI Video Blueprint Studio and Preset Vault.** Tune 119 parameters across 5 domains
   (primary presenter, secondary AI avatar, background, dialogue theme, companion drone),
   preview a 16:9 stage in light and dark themes, save versioned presets, and download a
   deterministic **AI Video Generator Kit** (`.zip`) with a SHA-256 manifest.
2. **Course authoring and interactive learning.** Write courses made of lessons (`standard`
   or `project`) and six kinds of concepts: reading, video with reading, exercise, quiz,
   code problem and project overview. Learners study the same content, answer quizzes, run
   JavaScript and Python code against completion criteria in the browser, and submit projects.

Content-source governance runs through both: a lesson carries the `بإشراف مصطفى`
(human-supervised) badge only with an owner or reviewer sign-off on its exact content.
Everything else is labelled `مولّد بالذكاء الاصطناعي` (AI-generated).

## Start here

| If you want to | Read |
| --- | --- |
| Run the studio on your machine | [Getting Started](Getting-Started.md) |
| Learn the screens and what each role can do | [Studio Guide](Studio-Guide.md) |
| Understand how the pieces fit | [Architecture](Architecture.md) |
| Ship it to the real domains | [Deployment](Deployment.md) |
| Use the studio as a Mac app | [Mac App](Mac-App.md) |
| See the plan, decisions and open items | [Platform Plan](Platform-Plan.md) |
| Change code and keep the docs in sync | [Contributing](Contributing.md) |

## All pages

**Using the studio**

- [Getting Started](Getting-Started.md): install, run, and try every role locally.
- [Studio Guide](Studio-Guide.md): a tour of the five tabs, the canvas panels and the role switcher.
- [Blueprint Studio](Blueprint-Studio.md): the 5 domains, guardrails, contrast checks, presets, versions and diffs.
- [Projects and the File Menu](Projects.md): new, open, recent, save, save as, revert and close; the start screen; where projects are kept; `.lstudio` files.
- [Social Publishing](Social-Publishing.md): write once, publish or schedule to eleven platforms for free, manage old posts and comments. One page each: [Facebook](Social-Facebook.md), [Instagram](Social-Instagram.md), [YouTube](Social-YouTube.md), [LinkedIn](Social-LinkedIn.md), [Threads](Social-Threads.md), [Telegram](Social-Telegram.md), [Discord](Social-Discord.md), [Mastodon](Social-Mastodon.md), [Bluesky](Social-Bluesky.md), [WordPress](Social-WordPress.md), [DEV](Social-DEV.md), [X](Social-X.md).
- [Series](Series.md): videos told in numbered parts, each with its own caption and hashtags, handed to the Publish tab.
- [Templates, Import and Project Files](Templates-and-Projects.md): stage templates and zones, the drone and its box, subtitle edges, drag-and-drop import, `.lstudio` project files and the lesson preview.
- [Blueprint Parameter Reference](Blueprint-Parameter-Reference.md): every parameter, generated from the schema.
- [Course Authoring](Course-Authoring.md): courses, lessons, the six concept types, and the learner view.
- [Code Evaluation](Code-Evaluation.md): completion criteria, hidden tests, and the JavaScript and Python runners.
- [Content Governance](Content-Governance.md): the two badges, sign-offs, and how each storage backend enforces them.
- [Video Generator Kit](Video-Generator-Kit.md): the exported `.zip`, file by file.
- [Production Kit](Production-Kit.md): the pilot lesson assets and how to produce lesson 2 and later.

**How it works**

- [Architecture](Architecture.md): components, data flow, and the main design decisions.
- [Brand and Guardrails](Brand-and-Guardrails.md): brand tiers, tokens, Role Lens, and the rules no change may break.
- [Authentication and Roles](Authentication-and-Roles.md): sign-in modes, the 5 roles and their permissions.
- [Data and Storage](Data-and-Storage.md): the repository interface, localStorage, Firestore and FastAPI storage.
- [Cloud Storage](Cloud-Storage.md): Save in cloud: link your own OneDrive, Google Drive, Dropbox, S3-compatible store or WebDAV server and keep media copies there.
- [Backend API](Backend-API.md): the optional FastAPI service, endpoint by endpoint.

**Running it**

- [Configuration](Configuration.md): every environment variable, front end and back end.
- [Deployment](Deployment.md): Firebase, Cloudflare Pages, and the FastAPI fallback.
- [Mac App](Mac-App.md): the Electron app, browser sign-in, offline use, updates and the live preview app.
- [Testing](Testing.md): every check, test suite and fixture.
- [CI Switch](CI-Switch.md): GitHub Actions is off by default; how to turn it on ([Arabic](CI-Switch.ar.md)).
- [Troubleshooting](Troubleshooting.md): common problems and their fixes.

**Project**

- [Platform Plan](Platform-Plan.md): vision, decisions, current status, open items and costs.
- [Avatar Persona](Avatar-Persona.md): how each avatar speaks, teaches and performs, the library of Mostafa's voice versions, and the performance track that drives voice, lip-sync, gestures and pointing at the panel.
- [Private Avatars](Private-Avatars.md): the owner's own archive of existing cartoons, for previews only, and everything that is blocked from being published with one.
- [Avatar Designer](Avatar-Designer.md): make a cartoon avatar in the studio from ready faces and more than 80 settings, by hand or from the command line.
- [Original Looks](Original-Looks.md): our own cartoon characters, five drawing styles, eight everyday people and one made in the avatar designer, free to publish, and how to add one.
- [Avatar Motion](Avatar-Motion.md): study of how avatar products and animation tools move hands, lips and eyes, and the proposed offline design: motion layers, configurable motion styles, gestures on words and pointing at the stage.
- [Motion Capture](Motion-Capture.md): record yourself or pick a video, read face, lips, head, hands and body into an animation script, and play it on any avatar using only the parts it shows.
- [The Cartoon Avatar's 3D Model](Character-Model.md): the kit AI avatar's own rigged model, what it can move, and how it is built from its picture.
- [Motion Tracker Model](Motion-Tracker-Model.md): the plan and first results for our own tracking model, trained from scratch to replace MediaPipe.
- [Motion Model](Motion-Model.md): our own network that moves an avatar's head, brows, eyes and torso from the voice, trained from scratch, and later from recordings made in the studio.
- [Media Bin and Asset Library](Media-Library.md): the project media bin, shared library, title templates, music and sound licences, step capture and packages.
- [Timeline](Timeline.md): the lesson video timeline (scenes, tracks, clips, markers, transitions), its edits and how features extend it.
- [Annotations](Annotations.md): callouts, arrows, shapes, highlights, spotlights and blur or pixelate boxes over the stage, on the timeline.
- [Video Export](Video-Export.md): MP4, WebM, GIF and thumbnail export on the author's device, presets, batch export, and how the badge is kept.
- [Cinematic Animation](Cinematic-Animation.md): subtitles that follow the voice, an acting presenter, effects, particles and transitions, drawn the same on the stage and in the export.
- [Acted Scenes](Acted-Scenes.md): teach through a scene that people act, with templates, a cast, a voice for each person, places and camera.
- [Page Walkthrough](Page-Walkthrough.md): explain web pages that move, with typed addresses, zooms, framed parts, clicks, cards, a presenter, words on screen and sounds.
- [Picture Stories](Picture-Stories.md): one idea as a short upright video where a simple figure acts out each sentence; the study of the reel and the planned pieces.
- [Simple Figures](Simple-Figures.md): a whole simple figure made in the avatar designer, with clothes, 15 poses, moves between them and a silhouette look, for picture stories.
- [Number Beats](Number-Beats.md): counting numbers, growing bars, filling timers, a day and night dial and drawn diagrams for picture stories.
- [Reaction Sounds](Reaction-Sounds.md): laughs, gasps, sighs and applause that come with the studio, by hand or by themselves in acted scenes.
- [Egyptian Pronunciation](Egyptian-Pronunciation.md): every pronunciation mistake that was heard, the rules that fix them, and how they stay fixed.
- [Egyptian Language Model](Egyptian-Language-Model.md): the research project for our own Egyptian model: rule base, analysis layers, dataset and the models to train.
- [Cartoon Studies](Cartoon-Studies.md): what was watched in each cartoon, what the studio took from it, how Egyptian is spoken there, and what is still missing.
- [Recording Studies](Recording-Studies.md): how Mostafa moves, speaks and shapes his lips in his own recordings, and which of them can train a model or make an avatar.
- [Motion](Motion.md): keyframes, behaviors, motion paths, zoom and pan, and SmartFocus on the timeline.
- [Visual Effects](Visual-Effects.md): color, filters, background removal, device frames, shadows and animated backgrounds, per layer and per clip.
- [Cursor Effects](Cursor-Effects.md): cursor highlight, spotlight, magnify, click effects, smoothing, path edits and keystroke callouts for screen recordings.
- [Interactive Player and SCORM](Interactive-Player.md): quizzes inside the video, hotspots, chapters, transcript search, and the SCORM 1.2 export for learning management systems.
- [Review and Collaboration](Review-and-Collaboration.md): comments pinned to a time in the lesson video, review links for people outside the studio, and the owner or reviewer verdict.
- [Recording](Recording.md): screen, camera, microphone and system audio recording, the cursor track (`cursor-v1`) and where recordings are kept on the device.
- [Live Streaming](Live-Streaming.md): going live on YouTube, Facebook, Instagram, X and other platforms at the same time from the Mac app, what each platform needs, and the upload speed it takes.
- [Voice Engine](Voice-Engine.md): speech from the script on this Mac: setup, making a lesson's voice, word times and licences.
- [Voice Creation](Voice-Creation.md): the wizard that makes a voice from your own speech: a quick copy or a training recording.
- [Audio Editing](Audio-Editing.md): the Audio panel, the offline mixer, loudness levelling, noise removal, ducking and auto sync.
- [Captions and Transcripts](Captions-and-Transcripts.md): caption tracks, the transcript editor (text-based editing, fillers), translation, AI titles and chapters, all on the device with no network.
- [Camtasia Feature Parity](Camtasia-Parity.md): every Camtasia feature, what the studio has, and the pull request that adds the rest.
- [AI Media Plan](AI-Media-Plan.md): proposed offline plan (open models on the Mac) for AI scripts, audio, captions, lip-sync, avatar animation and stage previews (Phase 2).
- [Roadmap](Roadmap.md): the phased feature plan, ticked off as work lands.
- [Contributing](Contributing.md): workflow, checks, and the documentation rule.
- [Documentation](Documentation.md): how this wiki is organized, kept in sync, and published.
- [Glossary](Glossary.md): the terms used across the project.

## Repository layout

```text
learn-studio-mostafaelsheikh/
├── frontend/            Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
│   ├── src/app/         The studio page and the /docs page
│   ├── src/components/  Blueprint, course, presets, governance, auth and layout UI
│   ├── src/lib/         Schema, guardrails, governance, storage, session, runners, bundle compiler
│   ├── src/types/       Blueprint, course and auth types
│   └── public/          brand-kit/ (original and derived), runners/, _headers
├── backend/             Optional FastAPI service (Python 3.12)
├── desktop/             The Mac app: Electron shell around the static export
├── firebase/            Firestore rules, rules tests, deploy, emulator and docs publish scripts
├── shared/              blueprint-schema.json and the bundle golden fixtures
├── docs/                This wiki (and production-kit/ pilot assets)
├── scripts/docs/        Documentation tooling (parameter reference, wiki publisher)
├── mkdocs.yml           Static-site build of this wiki
└── .github/             Workflows and the pull request template
```
