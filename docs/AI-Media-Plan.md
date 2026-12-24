# AI Media Plan

**Status: offline plan proposed 2026-12-21, waiting for Mostafa's review. Nothing on this page
is built yet, except the persona, the voice library, the voice preview and captions, which run
on the device in the browser today: see [Captions and Transcripts](Captions-and-Transcripts.md).**

This is the plan for Phase 2 of the [Roadmap](Roadmap.md): AI drafting of scripts, real audio,
captions, lip-sync and avatar animation for `video-reading` concepts, and a stage preview.

**Mostafa decided on 2026-12-21 that the application must run totally offline on his own Mac.**
That replaces the earlier plan, which used free cloud tiers and no local machines. The
[offline plan](#offline-plan) below is the current one. The sections after it describe the
earlier cloud plan and are kept for reference; where they differ, the offline plan wins.

_Last reviewed: 2026-12-21._

## Offline plan

### Goals and limits

- **Offline.** After a one-time setup (installing the tools and downloading the models), no
  step needs the internet: no LLM API, no cloud GPU, no Cloudflare Worker, no R2.
- **Free.** Only open-source tools and open-weight models with licences that allow publishing
  the lessons. No accounts or keys at run time.
- **Runs on the Mac mini.** Heavy steps run on the Mac's GPU through MLX or PyTorch MPS. They
  run when Mostafa asks (draft a script, synthesize, render), one at a time, so the preview on
  `localhost:3100` stays usable.
- **Guardrails unchanged.** Script, audio, captions and lip-sync stay four separate, separately
  hashed tracks. `forbidUnauthorizedVoiceClone` stays `true`: the only voices are Mostafa's own
  versions in the [voice library](Avatar-Persona.md#voice-library). Anything an AI produced is
  labelled `مولّد بالذكاء الاصطناعي` until a reviewer signs it off.

### How it runs

_The voice part is built differently from this sketch: [audio.cpp](Voice-Engine.md) serves VoiceTut
and the word times without Python. The rest of the service is still planned._

A **local media service** (Python, FastAPI, bound to `127.0.0.1` only) runs on the Mac next to
the studio. The Mac app starts it; the web preview on `localhost:3100` talks to it too. It
holds the models and does every heavy step. Files go to a local folder, not to cloud storage.

```mermaid
flowchart LR
  subgraph Studio["Studio (Mac app or localhost:3100)"]
    Ed[video-reading editor<br/>persona, voice library]
    Prev[Stage preview<br/>TalkingHead + clip player]
  end
  subgraph Local["Local media service on 127.0.0.1"]
    LLM[Local LLM<br/>Ollama / MLX-LM]
    TTS[VoiceTut-TTS on MPS]
    RVC[Applio RVC<br/>voice version + pitch]
    ASR[Whisper on MLX<br/>word timings]
    LIP[MuseTalk 1.5 on MLX<br/>Real lip re-sync]
    FF[ffmpeg<br/>MP4 export]
  end
  Ed --> LLM --> Ed
  Ed --> TTS --> RVC --> ASR --> Prev
  ASR --> LIP --> FF
  Prev --> FF
```

| Step | Tool or model | Licence | Runs on | Notes |
| --- | --- | --- | --- | --- |
| Script and performance track | [Ollama](https://github.com/ollama/ollama) or MLX-LM with a 7B to 14B open model (Qwen3 or Gemma 3, 4-bit) | MIT; Apache-2.0 / Gemma terms | Mac GPU | Egyptian Arabic quality must be tested; the persona's examples help most here. A 14B model at 4 bits needs about 9 GB of memory. |
| Base voice | [VoiceTut-TTS](https://huggingface.co/mohammedaly22/VoiceTut-TTS) | Its page says Apache-2.0, but its base model OmniVoice is CC-BY-NC since July 2026: [drafts only until settled](Voice-Engine.md#licence-before-publishing) | audio.cpp on Metal | Built: [Voice Engine](Voice-Engine.md). Fallbacks: NAMAA (Chatterbox) on MPS, then Piper on CPU as a draft voice only. |
| Mostafa's voice | Applio (RVC), each [voice version](Avatar-Persona.md#voice-library) and its pitch restyle | MIT | Mac, already in use | The `.pth` and `.index` files stay on the Mac; the voice library keeps their hashes. |
| Word timings and captions | Whisper large-v3-turbo on MLX ([whispermlx](https://github.com/kalebjs/whispermlx) adds wav2vec2 forced alignment) | MIT (Whisper) | Mac GPU | We know the script, so this is alignment, not open transcription. |
| Lip-sync cues | Arabic letter-to-viseme table, Rhubarb as an option | Ours; MIT | CPU | Light. |
| Cartoon animation | [TalkingHead](https://github.com/met4citizen/TalkingHead), bundled with the app (no CDN) | MIT | The studio | Moods, gestures, pointing at the panel. |
| Real lip and face re-sync | [MuseTalk 1.5 for MLX](https://huggingface.co/mlx-community/MuseTalk-1.5-q8) | MIT | Mac GPU | Its page reports real time on M-series chips (about 34 faces a second, about 7 GB peak). Runs on the stitched gesture clips. |
| MP4 export | ffmpeg, or the studio's own canvas renderer | LGPL / GPL builds; ours | Mac | Remotion's in-browser renderer sends telemetry, which does not fit offline use. |

Dropped for offline use: InfiniteTalk, OmniAvatar and Kandinsky S2V (14B-class video models,
far too slow on a Mac), LatentSync (needs CUDA), Azure Speech, Workers AI, Gemini, Groq,
Cerebras, Modal and the `media-gateway` Worker.

### What it needs from the Mac

- **The Mac:** a Mac mini with an **M4 Pro and 24 GB** of memory (Mostafa, 2026-12-21).
- **Memory:** the LLM (up to about 9 GB), MuseTalk (about 7 GB) and the TTS model are loaded one
  at a time, so 24 GB fits a **14B model at 4 bits**, the default for script drafting; a 7B to
  8B model stays the faster option for quick rewrites.
- **Disk:** roughly 15 to 20 GB for all models, measured in the spike.
- **One-time download:** the models come from Hugging Face and Ollama once, at setup. Gated
  models need a Hugging Face token then, and never after.

### Voice settings in the studio

Mostafa asked on 2026-12-21 to choose the voice in the platform, not in code. Under the offline
plan this is an owner-only **Voice settings** panel next to the
[voice library](Avatar-Persona.md#voice-library):

- **Base voice model and fallback order**, all local: VoiceTut-TTS, then NAMAA (Chatterbox),
  then Piper as a draft voice only. Each has an on/off switch, its base speaker (for example
  VoiceTut's male or female voice) and whether its model files are installed on this Mac. The
  local media service follows this order when a model is missing or fails.
- **Voice versions** stay in the voice library, which already keeps Mostafa's Applio models
  with their hashes and his own-voice consent; one version is the default, and each avatar can
  pick its own.
- **Per-lesson override.** The `video-reading` editor can pick another base model, speaker or
  voice version for one lesson. The choice is written to `lesson-metadata.json`, so a lesson can
  be made again with the same voice.

Only the owner can change these settings (`voice:manage`). They live in Firestore
(`settings/voice`), readable and writable by the owner only, with an offline copy in the Mac
app. No cloud voice provider is listed: Azure, Modal and the `media-gateway` Worker are out
under the offline decision.

### Offline delivery steps

| Step | Work | Size |
| --- | --- | --- |
| 0. Spike on the Mac | Measure VoiceTut on MPS, Applio with each voice version and +3 semitones, Whisper MLX timings on Egyptian Arabic, MuseTalk MLX on a studio clip, and 2 or 3 local LLMs on a real lesson with the persona prompt. | 1 to 2 days |
| 1. Local media service | FastAPI on `127.0.0.1`, started by the Mac app; model download and setup script; local file store; one job at a time with progress. | 3 days |
| 2. Script drafting | "Draft script" with the local LLM, returning a performance track, saved as `مولّد بالذكاء الاصطناعي`. | 1 to 2 days |
| 3. Voice | VoiceTut, then Applio with the avatar's voice version and pitch; Preview says any line. | 2 to 3 days |
| 3a. Voice settings | Owner-only panel: local base model order and speaker, default voice version, per-lesson override; Firestore rules and tests. | 1 to 2 days |
| 4. Captions and cues | Whisper MLX alignment to VTT and SRT, viseme cues, kit integration. | 2 to 3 days |
| 5. Avatar performance | TalkingHead with Arabic visemes and aiming for the Cartoon; gesture-clip library, stitcher and MuseTalk re-sync for the Real presenter. | 5 to 7 days, plus recording the clips |
| 6. Stage preview and MP4 | Preview of the four tracks; MP4 export with ffmpeg. | 3 to 4 days |

## Earlier cloud plan (superseded)

The sections from here to [Decisions to make](#decisions-to-make) are the cloud plan from
before the offline decision. The research in them (voice samples, model licences, the
performance track) still holds; the hosting does not.

## The honest answer on "unlimited free LLMs"

There is no hosted LLM that is both free and unlimited. Every free tier has a daily or
per-minute cap, and the caps change often. What we can do is make the caps irrelevant at our
volume:

1. **Use several free providers behind one router.** When one provider's quota for the day is
   used up, the next one takes the request.
2. **Queue instead of failing.** A small queue paces requests under each provider's
   requests-per-minute limit. This is the idea behind
   [UnlimitedLLM](https://github.com/shivnathtathe/UnlimitedLLM) (MIT): it does not add quota,
   it only spreads requests out. We reuse the idea inside our Worker rather than run its Python
   server, because a server would need paid hosting.
3. **Cache by content hash.** The same prompt and the same model return the stored answer,
   so a re-export never spends quota twice.

Free text providers we would route between (limits as published in 2026; each must be
re-checked in the spike):

| Provider | Free allowance (approx.) | Role |
| --- | --- | --- |
| Cloudflare Workers AI | 10,000 neurons a day, shared with audio models | Default: same account as hosting, no extra key. Qwen3 30B A3B and Gemma models are cheap in neurons. |
| Google AI Studio (Gemini Flash) | Per-model daily caps, set in AI Studio | Best Arabic quality of the free tiers. Free-tier prompts may be used by Google to improve products, so only send lesson content that will be published anyway. |
| Groq | About 30 requests a minute, 1,000 a day | Fast fallback. |
| Cerebras | About 1 million tokens a day | Fallback for long scripts. |
| NVIDIA NIM | About 1,000 requests a day | Fallback (UnlimitedLLM's default). |
| OpenRouter `:free` models | 50 requests a day (1,000 after a one-off 10 USD top-up) | Last resort. |

What the text models are used for: drafting a `video-reading` script in Egyptian Arabic from
lesson notes, rewriting a script for a shot length, drafting quiz distractors, and suggesting
diagram cards. All of it lands as an `ai-generated` draft.

## Pipeline

```mermaid
flowchart LR
  subgraph Studio["Studio tab (browser)"]
    Ed[video-reading editor]
    Prev[Stage preview<br/>Remotion Player]
    Exp[Optional MP4 export<br/>in the browser]
  end
  subgraph Worker["media-gateway (Cloudflare Worker, free plan)"]
    Auth[Verify Firebase ID token<br/>and role]
    Router[Provider router<br/>queue + daily quota ledger]
    Cache[(R2: content-addressed<br/>audio, captions, cues, LLM cache)]
  end
  Ed -->|script draft| Auth --> Router
  Ed -->|"Path A: upload WAV"| Auth
  Ed -->|"Path B: synthesize"| Auth
  Router --> LLMs[Free LLM tiers]
  Router --> TTS[Voice gateway:<br/>open-source voices on Modal,<br/>Azure Speech F0]
  Router --> STT[Workers AI Whisper<br/>word timestamps]
  Router --> Cache
  Cache --> Prev --> Exp
```

1. **Script.** Written by Mostafa, or drafted by a free LLM through the gateway. Stored as
   today in the lesson (`script.ar.md`).
2. **Audio.** Path A: Mostafa uploads his own WAV (Logic Pro / Shure SV200), stored in R2.
   Path B: the [voice gateway](#voice-gateway) synthesizes the script, by default with an
   open-source Egyptian Arabic model converted to Mostafa's own voice. Path B sets
   `synthesizedAudioDisclosed: true`. No voice except Mostafa's own (with his recorded
   consent) or a provider's stock voice is ever used.
3. **Captions (alignment).** The gateway runs Whisper large-v3-turbo on Workers AI to get word
   timings, then matches them to the known script words (we know the text, so this is a light
   alignment, not open transcription). Output: `captions.ar.vtt` and `.srt`, wrapped at
   `maxCharsPerCaptionLine`. _Superseded for captions by the offline decision:_ Whisper now
   runs on the device ([Captions and Transcripts](Captions-and-Transcripts.md)). Matching the
   words to the script is still to come.
4. **Lip-sync cues.** Built from the word timings plus an Arabic letter-to-viseme table, in the
   browser or the Worker. No Rhubarb, no WhisperX, no GPU. Output: `lipsync-cues.json` in the
   existing format. Rhubarb on the Mac stays an optional higher-quality path.
5. **Stage preview.** A Remotion Player in the studio plays the four tracks together: light and
   dark treatment, Role Lens drone pass (and the reduced-motion static pass), diagram cards and
   the content-source badge. Playing a preview costs nothing and is not a render.
6. **Optional MP4.** Remotion's web renderer (stable since v4.0.491) encodes in the browser
   with WebCodecs. It uses the author's tab only while exporting, and only when asked.
7. **Kit.** The Video Generator Kit gains the audio file and the real captions and cues. Each
   track keeps its own SHA-256 in the manifest, so changing one never silently changes another.

## Voice gateway

Mostafa decided on 2026-12-21 that voices go through **our own gateway**, which routes either
to open-source voices we host for free or to free-tier services, and that open-source voices
come first. Building a speech engine from scratch was ruled out: a natural Egyptian voice needs
hundreds of hours of recordings and weeks of GPU training.

### Open-source candidates

Each model read the same line, generated in a cloud container (not on Mostafa's Mac), and
Whisper large-v3-turbo transcribed the result as a rough check of how understandable it is.
The line: `أهلاً بيكم! النهارده هنتعلم إزاي نخلّي الـ API بتاعة الدفع ما تنفّذش نفس الطلب مرتين.`
The samples are in the project files (`learn-studio/voice-samples/`).

| Model | Dialect | Licence | Where it can run free | Whisper heard | Verdict |
| --- | --- | --- | --- | --- | --- |
| [VoiceTut-TTS](https://huggingface.co/mohammedaly22/VoiceTut-TTS) (OmniVoice, Qwen3-0.6B) | Egyptian, Arabic and English code-switching, 19 voices | Apache-2.0 | GPU: Modal free credits; too slow for the browser | Every word, including "API" | **Best quality. Recommended base voice.** |
| [NAMAA-Egyptian-TTS](https://huggingface.co/NAMAA-Space/NAMAA-Egyptian-TTS) (Chatterbox) | Egyptian | MIT; Chatterbox adds an audio watermark | GPU only (5 minutes on CPU for 5 seconds of audio) | Several words wrong ("اكيف", "مردين") | Second choice; Mostafa rated it very good by ear. |
| [Nabra-82M Egyptian](https://huggingface.co/masterofaudio2077/Nabra-82M-Egyptian-da7ee7) (Kokoro) | Egyptian, one male voice, a little dull | Apache-2.0 (dataset licence not stated) | CPU, and the browser via ONNX like Kokoro.js | Many words wrong, "API" dropped | Browser fallback only after more work. |
| [Piper `ar_JO-kareem`](https://huggingface.co/rhasspy/piper-voices/tree/main/ar/ar_JO/kareem) | Jordanian / MSA, not Egyptian | Piper MIT; voice dataset licence unclear (source repo gone) | Browser (WASM), any CPU | Almost all, "API" dropped | Quota-free emergency fallback. |
| [Meta MMS-TTS `ara`](https://huggingface.co/facebook/mms-tts-ara) | MSA, robotic | CC BY-NC 4.0 (non-commercial) | CPU, browser | Many words wrong | Ruled out by licence. |

Not sampled: an Egyptian XTTS fine-tune (Coqui licence is non-commercial) and MasriSwitch-TTS
(experimental, and needs a reference voice of our own).

**Mostafa's listening test (2026-12-21):** the VoiceTut male, VoiceTut female and NAMAA samples
all sound very good to him. VoiceTut and NAMAA are therefore both acceptable base voices, with
VoiceTut first because it handles English terms and needs one model for male and female voices.

**Mostafa's choice (confirmed 2026-12-23):** the VoiceTut male sample is the studio's
[default voice](Voice-Engine.md#the-default-voice). It is the speaker "Mostafa" (`spk_07_male`), with the
package's default settings. No other voice replaces it unless Mostafa chooses it.

**Governance note.** VoiceTut's built-in voices are reference clips of real speakers from
Egyptian podcasts. We do not publish lessons in those voices. They are used only as the input
to the voice conversion step below, so what learners hear is Mostafa's own voice.

### Mostafa's own voice (Applio / RVC)

Mostafa has an RVC voice model of his own voice, trained in Applio (a `.pth` model and an
`.index` file). Voice conversion runs after the base TTS:

```mermaid
flowchart LR
  S[Script] --> T[VoiceTut-TTS<br/>Egyptian base voice] --> C[RVC conversion<br/>Mostafa's .pth + .index] --> A[audio.wav<br/>in Mostafa's voice]
```

- This is an **authorized** voice clone: it is Mostafa's own voice, so it fits
  `forbidUnauthorizedVoiceClone: true` as long as the consent is recorded. The gateway keeps a
  consent record (owner, model file SHA-256, date) and refuses any RVC model that has none.
- Only `owner` can upload or replace a voice model. The model files live in private storage,
  never in the public build or the kit.
- The audio is still synthetic: `audioPath` stays `path-b-synthesized-script`,
  `synthesizedAudioDisclosed: true`, and `lesson-metadata.json` records the base model and that
  the voice was converted to Mostafa's.
- RVC (Applio, MIT) runs on the same GPU worker; it is light, and it can also run on CPU.
- Next step: test with Mostafa's model files once he shares them.

### Routing

1. **Default:** VoiceTut-TTS plus Mostafa's RVC voice on a Modal GPU worker that scales to zero.
2. **If the Modal credits for the month run out:** Azure Speech F0 `ar-EG` stock voice, still
   labelled synthesized.
3. **If everything is out:** Piper in the browser, marked as a draft voice that cannot be
   exported as final audio.

## Avatar performance

> **Offline update (2026-12-21):** the Cartoon row is unchanged (TalkingHead in the studio).
> For the Real presenter, MuseTalk 1.5 on MLX runs on the Mac and replaces LatentSync and
> InfiniteTalk; the generated-video models are dropped. See the [offline plan](#offline-plan).

Mostafa asked (2026-12-21) for a model that fits the voice onto the avatar: the avatar should
follow what is being said, its feeling and how he explains, and point with its hand at what is
on the panel. The design, decided with him, is in [Avatar Persona](Avatar-Persona.md); this
section is how it runs on free tiers.

**The script carries the performance.** A model driven only by audio can lip-sync and move
naturally, but it cannot know what is on the panel, so it cannot point at it on cue. The
script LLM therefore returns a [performance track](Avatar-Persona.md#performance-track)
(speaker, text, mood, gesture, point target, the word the gesture lands on, pauses). Whisper's
word timings place each gesture on its word, and the stage layout gives the target's position.

```mermaid
flowchart LR
  N[Lesson notes] --> L[Script LLM<br/>both personas + examples] --> P[Performance track<br/>+ style check]
  P --> V[Voice worker<br/>VoiceTut + RVC voice version<br/>+ pitch restyle]
  V --> W[Whisper word timings]
  W --> C[Cartoon: TalkingHead in the tab<br/>visemes, mood, gesture, aim at target]
  W --> R[Real: gesture clips stitched per beat<br/>then lip and face re-sync on GPU]
  C --> S[Stage preview / export]
  R --> S
```

| Avatar | How it moves | Model | Licence | Runs on | Cost |
| --- | --- | --- | --- | --- | --- |
| Cartoon | A rigged 3D model (made once from the cartoon design) with moods, gestures, `lookAt`, and lip-sync from word timings; we add Arabic visemes and an arm aim toward the target box | [TalkingHead](https://github.com/met4citizen/TalkingHead) (Three.js) | MIT | The studio tab | Free |
| Real, preview | A library of short studio clips of Mostafa (idle, point left, right and up, count on fingers, open hands) stitched per beat; the panel is placed where the hand points | Our compositor | Ours | The studio tab | Free |
| Real, export (light) | Re-sync the mouth on the stitched clips to the new audio | [LatentSync](https://github.com/bytedance/LatentSync) (about 8 GB VRAM) or MuseTalk | Apache-2.0 / MIT | Modal GPU worker | Inside the Modal credits |
| Real, export (best) | Video-to-video: re-sync lips, head, expression and posture to the audio | [InfiniteTalk](https://github.com/MeiGen-AI/InfiniteTalk) (Wan2.1 14B; 480p, int8 or fp8, 4 to 8 step LoRA) | Apache-2.0 | Modal GPU worker | Heavy; measured in the spike |
| Experiment only | Whole video generated from a portrait, audio and a text prompt that sets emotions and actions | [OmniAvatar](https://omni-avatar.github.io/), [Kandinsky S2V](https://arxiv.org/html/2610.19290v1) | Kandinsky S2V: MIT | GPU | Heavy; cannot point at a given box |

Ruled out: Wav2Lip (non-commercial licence), V-Express (research-only weights) and LivePortrait's
bundled InsightFace models (non-commercial) for anything that is published.

**Voices for both avatars are Mostafa's own.** Each avatar's persona picks a version from the
[voice library](Avatar-Persona.md#voice-library); the Cartoon uses the same voice restyled
(pitch +3 semitones by default), as Mostafa decided on 2026-12-21. VoiceTut's built-in
reference voices are still never published.

## Free-tier budget

| Piece | Free allowance | What it covers |
| --- | --- | --- |
| Modal Starter (open-source voices + RVC) | 30 USD of compute credits a month | A T4 costs about 0.54 USD an hour, so about 55 GPU hours. VoiceTut runs near real time on a T4, so roughly 50 hours of audio a month. Scales to zero when idle. |
| Hugging Face ZeroGPU (not used) | 5 GPU minutes a day on a free account | Too small for lessons; fine for a public demo only. |
| Azure Speech F0 (TTS fallback) | 500,000 neural characters a month | A 10-minute lesson is about 7,000 characters, so roughly 70 lessons a month. |
| Workers AI Whisper turbo | About 46 neurons per audio minute | About 200 minutes of alignment a day if nothing else uses the 10,000 neurons. |
| Workers AI LLMs | Remainder of the 10,000 neurons | Script drafts; overflow goes to the other providers. |
| Cloudflare Workers | Free plan request and CPU limits | The gateway only waits on providers, which does not count as CPU time. |
| Cloudflare R2 | Free storage and operations allowance | Audio, captions, cues and cache. Firebase Storage is not used because new buckets need the paid Blaze plan. |
| Remotion | Free licence for individuals and teams of up to 3 | Preview and in-browser export. Client-side rendering sends telemetry that cannot be turned off. |

Each provider's daily use is kept in a small ledger (a Durable Object or KV key per provider
per day). When every provider is out for the day, the studio shows when quota resets instead
of failing silently.

Not used, on purpose: Edge "read aloud" TTS endpoints (not an official API; terms forbid it),
ElevenLabs free tier (non-commercial only, and its voice cloning conflicts with our guardrail),
Gemini TTS free tier (cut to about 10 requests a day in November 2026; kept only as a manual
fallback), Cloudflare MeloTTS and Deepgram Aura (no Arabic).

## Security and governance

- The Worker verifies the Firebase ID token and reads the caller's role. `owner`, `reviewer`
  and `author` can synthesize and align; `ai_pipeline` can only create `ai-generated` drafts;
  `learner` has no access.
- Per-user daily caps in the ledger stop one account from spending the whole quota.
- Provider keys are Worker secrets. The static site never sees them.
- Every generated artifact records `provider`, `model`, `voice`, and the input hash in
  `lesson-metadata.json`, so provenance survives export.
- The voice list is an allowlist: Mostafa's own RVC voice (with a consent record) and provider
  stock voices. Any request naming another voice, or uploading another person's voice model, is
  refused.

## Cloud delivery steps (superseded)

See [Offline delivery steps](#offline-delivery-steps) for the current plan.

| Step | Work | Size |
| --- | --- | --- |
| 0. Spike | Test Mostafa's Applio model on VoiceTut output, plus a +3 semitone restyle for the cartoon; time LatentSync and InfiniteTalk (480p) on a Modal GPU per minute of video; check Azure `ar-EG` voices on a real script; check Whisper word timings on Egyptian Arabic; render Arabic RTL text and the drone pass in Remotion's web renderer; re-check every free limit above. | 1 to 2 days |
| 1. `media-gateway` Worker | Auth, role checks, provider router with queue and ledger, R2 cache, secrets. Gated by `CI_ENABLED` like every workflow. | 3 days |
| 2. Script drafting | "Draft script" in the `video-reading` editor, saved as `ai-generated`. | 1 day |
| 3. Voice worker | VoiceTut-TTS and RVC conversion on Modal, consent record, routing and fallbacks in the gateway. | 3 days |
| 3b. Audio Studio | Path A upload and Path B synthesis in the editor, with the disclosure flag. | 2 days |
| 4. Captions and cues | Alignment to VTT and SRT, viseme cues, kit integration, golden fixture update in both builders. | 3 days |
| 5. Stage preview | Remotion Player composition for the four pilot treatments. | 3 days |
| 4b. Avatar performance | Script LLM returns a performance track; Arabic viseme module and target aiming for TalkingHead; a rigged cartoon model; the Real gesture-clip library and stitcher; LatentSync on the voice worker, InfiniteTalk if the spike shows it fits the credits. | 5 to 7 days, plus recording the clips |
| 6. Optional MP4 export | Web renderer, behind a "Render MP4" button. | 1 to 2 days |

## Decisions to make

| Question | Recommendation |
| --- | --- |
| Run everything offline on the Mac? | **Decided 2026-12-21 by Mostafa:** yes. The [offline plan](#offline-plan) replaces the cloud routing, the Worker and Modal below. |
| Which Mac, how much memory? | **Answered 2026-12-21:** Mac mini, M4 Pro, 24 GB. A 14B LLM at 4 bits fits, loaded one model at a time. |
| One-time model download | Models are downloaded once at setup (Hugging Face, Ollama); after that nothing goes online. |
| Real presenter lip re-sync | MuseTalk 1.5 on MLX, after the spike confirms quality on a studio clip; recording the Real lines on camera (Path A) stays the fallback. |
| Accept "free within daily quotas across several providers" instead of a paid key? | Yes. At current volume the quotas are far above use. |
| TTS for Path B | **Decided 2026-12-21:** our own voice gateway, open-source voices first. Recommended: VoiceTut-TTS converted to Mostafa's voice with his Applio model, on Modal's free credits; Azure F0 and Piper as fallbacks. |
| Modal account | Needed for the GPU worker. Check at sign-up whether the Starter plan asks for a card. |
| Where the gateway runs | A Cloudflare Worker on the free plan, next to Pages. FastAPI stays optional. |
| Renderer | Remotion Player for preview and its web renderer for MP4 (free for Mostafa as an individual). Alternative: our own canvas player with Mediabunny, more work but no telemetry. |
| Which LLM providers to sign up for | Start with Workers AI and Gemini; add Groq and Cerebras as fallbacks. |
