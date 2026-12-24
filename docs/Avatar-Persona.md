# Avatar Persona

**Status: the persona, the voice library and the performance track format are built. Voice
synthesis, lip-sync and gesture playback are planned in the [AI Media Plan](AI-Media-Plan.md#avatar-performance).**

Each avatar has a **persona**: how it speaks, how it teaches, and how it performs a script. The
persona is what lets the script writer (a local LLM on Mac, see the [offline plan](AI-Media-Plan.md#offline-plan)), the voice, and
the avatar's animation all follow the same model of Mostafa's way of explaining.

A persona is **not a trained model**. It is a set of rules, a few real examples of Mostafa's own
explanations, a version of his voice, and a gesture style. That keeps it free, works with any
of the free LLM tiers, and can be changed in the studio at any time. Fine-tuning a model is not
needed at Learn Studio's volume.

_Last reviewed: 2026-12-21._

## The three layers

| Layer | Fields | Used by |
| --- | --- | --- |
| **Speaking** | Dialect, share of English terms, sentence length, pace (words a minute), humor, phrases it says often, phrases it never says | Script prompt; the style check |
| **Teaching** | Role in the dialogue (expert, curious learner, summarizer), structure (problem, why, example, result; or concept, demo, pitfalls), analogies, how technical terms are introduced, how often it checks understanding | Script prompt |
| **Delivery** | Voice version from the [voice library](#voice-library), pitch restyle in semitones, default mood, gesture intensity, whether it points at the panel | Local voice service; lip-sync; gestures |
| **Examples** | Up to 10 short transcripts of Mostafa's own explanations, each with a source | Script prompt (few-shot: copy the voice, not the content) |

Defaults follow the avatar's section. A **Real** avatar is the expert: medium sentences, 138
words a minute, engineering analogies, calm gestures, his voice unchanged. A **Cartoon** avatar
is the curious learner who asks and sums up: short sentences, light humor, everyday analogies,
livelier gestures, and **Mostafa's own voice restyled** (+3 semitones by default). The preset's
`dialogueTheme` fields (`dialectStyle`, `teachingPersona`, `pacingWpm`,
`pedagogicalStructure`) stay as they are for the kit; an avatar's persona is more specific and
wins for that avatar's lines.

Edit a persona in **Blueprint Studio → Avatars → Edit** (owner only). Kit originals are
read-only, so give a kit avatar a persona by cloning it first. A clone keeps its source's
persona.

## Voice library

Mostafa can have several RVC voice models of his own voice, trained in Applio, for example one
per recording session or microphone. Each one is a **voice version** in the voice library
(**Blueprint Studio → Avatars**, under the avatar list), and each avatar picks the version it
speaks with in its persona.

- Only the owner sees, adds or removes voice versions (`voice:manage`). Nobody else can even
  list them.
- A version stores its name, version label, the `.pth` file name and SHA-256, the optional
  `.index` file name and SHA-256, notes, and the owner's consent that the model was trained only
  on his own voice. The hashes are computed in the browser; **the model files are not
  uploaded**. They stay on Mostafa's Mac, where the local media service uses them.
- Each version is for **speaking** or for **singing**. An avatar's persona offers speaking versions
  only. A version saved before kinds shows **Kind not set** and has to be given one before an avatar
  can use it. See [Speaking and singing](Voice-Creation.md#speaking-and-singing).
- A version without own-voice consent cannot be saved (Firestore rules, FastAPI and the app all
  check it). This is how `forbidUnauthorizedVoiceClone: true` holds: the only voices are
  Mostafa's own, with a recorded consent per model file.
- Deleting a version that an avatar uses leaves the avatar with no voice picked; its editor says
  so.

### Voice preview

Each voice version can carry a **preview clip**: a short line (up to 10 seconds) that Mostafa
made with that model in Applio, plus what it says. **Preview** plays it:

- in the voice library, as the version sounds;
- in an avatar's persona, next to **Restyle pitch**, with that avatar's pitch shift, so the
  cartoon's +3 semitones can be heard before saving.

Everything runs in the studio tab, free and without a server: the clip is decoded by the
browser, stored as 16-bit mono WAV at 22.05 kHz inside the voice document (at most 700,000
characters as a data URL, with its SHA-256), and shifted with a WSOLA time stretch plus
resampling, which changes the pitch and keeps the length
(`frontend/src/lib/audio/voicePreview.ts`).

The clip is fixed: Preview cannot say a new line yet. Saying any line needs the local media
service from the [offline plan](AI-Media-Plan.md#offline-plan): VoiceTut on the Mac, then
Applio with the version's `.pth` and `.index` files and the pitch. Preview will then send the
line, the voice version and the pitch to `127.0.0.1`, and fall back to the clip when the
service is not running.

## Performance track

The script LLM does not return plain text. It returns a **performance track**: the script split
into beats, each with what the avatar does while saying it. Voice, captions, lip-sync and
gestures are all made from this one file, so the avatar's face and hands follow what is being
said.

```json
{
  "version": 1,
  "beats": [
    { "speaker": "secondary", "text": "طب ليه الطلب بيتنفّذ مرتين؟", "mood": "curious", "gesture": "thinking", "pauseAfterMs": 400 },
    {
      "speaker": "primary",
      "text": "بص على الـ diagram ده، الـ client بيعمل retry لما الـ timeout يخلص.",
      "mood": "serious",
      "gesture": "point-at-target",
      "pointAt": "diagram",
      "gestureOnWord": "diagram",
      "pauseAfterMs": 0
    }
  ]
}
```

| Field | Values |
| --- | --- |
| `speaker` | `primary` (the Real presenter) or `secondary` (the Cartoon avatar) |
| `mood` | `neutral`, `happy`, `excited`, `serious`, `curious`, `concerned` |
| `gesture` | `idle`, `point-at-target`, `count-on-fingers`, `open-hands`, `emphasis-beat`, `thinking`, `thumbs-up`, `shrug` |
| `pointAt` | `diagram`, `drone` or `captions`; required for `point-at-target` |
| `gestureOnWord` | The word in `text` the gesture lands on; Whisper's word timings give its time |
| `motionPreset` | Optional: another motion style for this line only (`calm-teacher`, `lively-asker`, `formal`, `energetic`); see [Avatar Motion](Avatar-Motion.md#motion-styles) |
| `pauseAfterMs` | 0 to 3000 |

**Pointing at the panel** works because the target is a stage layer, not a guess from the audio.
The stage already knows where the diagram card is (`preset.stageLayout`), so the animation turns
the head and aims the hand at that box when the word is spoken. An audio-only model cannot know
what is on the panel, so it could not point at it reliably.

### Style check

`lintPerformanceTrack` (`frontend/src/lib/avatars/persona.ts`) checks a track before it goes to
voice and animation:

- **Errors** (the track is refused): an unknown speaker, mood or gesture; an empty or too-long
  line; a pointing gesture without a target or aimed at a hidden layer; a gesture word that is
  not in the line; a pause out of range.
- **Warnings** (shown to the author): a phrase the speaker avoids, a sentence longer than the
  speaker's sentence length, or clearly more English words than the speaker's share.

`buildScriptPrompt` writes the LLM instructions from both personas, the lesson notes and the
preset's `forbidSalesFiller`, and `parsePerformanceTrack` reads the answer. Everything an AI
writes is still saved as `مولّد بالذكاء الاصطناعي` until a reviewer signs it off.

## How the avatars will move

Each persona has a **motion style** (blinks, breathing, head, face, gestures, eye contact, lips)
and a **motion preview** that plays a line with it. The study of other tools, the motion layers,
the Arabic lip-sync and the motion planner are in [Avatar Motion](Avatar-Motion.md). **Parts it
shows** (`delivery.visibleParts`: face, face and hands, upper body or full body) says which
channels of a captured animation script the avatar plays ([Motion Capture](Motion-Capture.md)). **Advanced: emotions** (`delivery.emotions`) says which
emotions it may show and how strong ([Emotions](Motion-Capture.md#emotions)).

See [AI Media Plan → Avatar performance](AI-Media-Plan.md#avatar-performance) for the models,
where they run and what they cost. In short:

- **Cartoon:** a rigged 3D model played in the studio tab with
  [TalkingHead](https://github.com/met4citizen/TalkingHead) (MIT): moods, gestures (its `index`
  gesture is pointing), `lookAt`, and lip-sync from word timings. We add an Arabic
  letter-to-viseme module and an arm aim toward the target box. Free, no GPU.
- **Real:** a library of short gesture clips recorded in the studio (idle, point left, right and
  up, count on fingers, open hands) stitched per beat, then lips and face re-synced to the new
  audio by MuseTalk 1.5 on the Mac (MLX), only at export.

## Where it is stored

| What | Firestore | FastAPI | Demo (browser) |
| --- | --- | --- | --- |
| Persona | `avatars/{id}.persona` | `POST /api/avatars` body | `me_learn_studio_avatars_v1` |
| Voice versions and their preview clips | `voice_models/{id}` (owner only) | `/api/voice-models` (owner only) | `me_learn_studio_voice_models_v1` |
