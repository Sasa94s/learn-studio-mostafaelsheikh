# AI Media Plan

**Status: proposed, waiting for Mostafa's review. Nothing on this page is built yet.**

This is the plan for Phase 2 of the [Roadmap](Roadmap.md): real audio, captions, lip-sync cues
and a stage preview for `video-reading` concepts, plus AI drafting of scripts, all on free
tiers and without running heavy work on Mostafa's own machines. Decisions it asks for are listed
in [Decisions to make](#decisions-to-make) and on the [Platform Plan](Platform-Plan.md).

_Last reviewed: 2026-12-21._

## Goals and limits

- **Free to run.** Every piece runs inside a provider's free tier at Learn Studio's expected
  volume (one author, a few lessons a week).
- **No local resources.** Nothing needs the Mac mini, a GPU, or a long-running server. Heavy
  work goes to hosted free tiers; light work (preview playback) runs in the studio tab.
- **Guardrails unchanged.** Script, audio, captions and lip-sync stay four separate, separately
  hashed tracks. `forbidUnauthorizedVoiceClone` stays `true`. Anything an AI produced, or
  anything `ai_pipeline` touches, is labelled `ai-generated` until a reviewer signs it off (see
  [Content Governance](Content-Governance.md)).
- **No secrets in the browser.** API keys live only in a Cloudflare Worker.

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
  Router --> TTS[Azure Speech F0<br/>ar-EG stock voices]
  Router --> STT[Workers AI Whisper<br/>word timestamps]
  Router --> Cache
  Cache --> Prev --> Exp
```

1. **Script.** Written by Mostafa, or drafted by a free LLM through the gateway. Stored as
   today in the lesson (`script.ar.md`).
2. **Audio.** Path A: Mostafa uploads his own WAV (Logic Pro / Shure SV200), stored in R2.
   Path B: the gateway calls Azure Speech with an **Egyptian Arabic stock voice**
   (`ar-EG-SalmaNeural` or `ar-EG-ShakirNeural`). Path B sets `synthesizedAudioDisclosed: true`.
   No custom or cloned voice is ever requested.
3. **Captions (alignment).** The gateway runs Whisper large-v3-turbo on Workers AI to get word
   timings, then matches them to the known script words (we know the text, so this is a light
   alignment, not open transcription). Output: `captions.ar.vtt` and `.srt`, wrapped at
   `maxCharsPerCaptionLine`.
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

## Free-tier budget

| Piece | Free allowance | What it covers |
| --- | --- | --- |
| Azure Speech F0 (TTS) | 500,000 neural characters a month | A 10-minute lesson is about 7,000 characters, so roughly 70 lessons a month. |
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
- The voice list is an allowlist of stock voices; any request naming another voice is refused.

## Delivery steps

| Step | Work | Size |
| --- | --- | --- |
| 0. Spike | Check Azure `ar-EG` voices on a real script; check Whisper word timings on Egyptian Arabic; render Arabic RTL text and the drone pass in Remotion's web renderer; re-check every free limit above. | 1 to 2 days |
| 1. `media-gateway` Worker | Auth, role checks, provider router with queue and ledger, R2 cache, secrets. Gated by `CI_ENABLED` like every workflow. | 3 days |
| 2. Script drafting | "Draft script" in the `video-reading` editor, saved as `ai-generated`. | 1 day |
| 3. Audio Studio | Path A upload and Path B synthesis in the editor, with the disclosure flag. | 2 days |
| 4. Captions and cues | Alignment to VTT and SRT, viseme cues, kit integration, golden fixture update in both builders. | 3 days |
| 5. Stage preview | Remotion Player composition for the four pilot treatments. | 3 days |
| 6. Optional MP4 export | Web renderer, behind a "Render MP4" button. | 1 to 2 days |

## Decisions to make

| Question | Recommendation |
| --- | --- |
| Accept "free within daily quotas across several providers" instead of a paid key? | Yes. At current volume the quotas are far above use. |
| TTS for Path B | Azure Speech F0 with `ar-EG` stock voices. Signing up needs an Azure account. |
| Where the gateway runs | A Cloudflare Worker on the free plan, next to Pages. FastAPI stays optional. |
| Renderer | Remotion Player for preview and its web renderer for MP4 (free for Mostafa as an individual). Alternative: our own canvas player with Mediabunny, more work but no telemetry. |
| Which LLM providers to sign up for | Start with Workers AI and Gemini; add Groq and Cerebras as fallbacks. |
