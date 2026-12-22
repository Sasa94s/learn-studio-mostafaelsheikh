# Voice Engine

The voice engine turns a lesson's script into speech on your own Mac. The studio's **Audio** panel
sends it the script line by line, puts the speech on the [timeline](Timeline.md), and plays it with
the scene, in the lesson preview and in the [video export](Video-Export.md). No text or audio
leaves the computer.

_Last reviewed: 2026-12-22._

## Rules

- **Local only.** The studio calls one fixed address, `http://127.0.0.1:8178`. The engine listens
  on this computer alone, and only the local studio may call it from a web page.
- **Always labelled.** Narration is `مولّد بالذكاء الاصطناعي`: on the clip, in the Audio panel, in
  the media bin, and as `synthesizedAudioDisclosed` in the kit, whatever the script's audio path
  says.
- **Draft voices are not for publishing.** VoiceTut's reference clips are recordings of real
  speakers. They are for hearing a draft. Published lessons use Mostafa's own voice
  (`forbidUnauthorizedVoiceClone` stays `true`).
- **Separate tracks.** Script, audio, captions and lip-sync stay apart. Making the voice never
  changes the script.

## Set it up

On a Mac with Apple Silicon, once:

```bash
voice-engine/setup.sh                    # the engine, the voice model and three draft voices
voice-engine/setup.sh --with-word-times  # the same, and Whisper to time every word (934 MB more)
```

Then keep it running while you work on audio:

```bash
voice-engine/start.sh
```

Everything goes in `~/Library/Application Support/Learn Studio Voice`; delete that folder to remove
it. Every download is checked against a SHA-256 written in the script.

| Part | What it is | Licence | Size |
| --- | --- | --- | --- |
| [audio.cpp](https://github.com/0xShug0/audio.cpp) v0.9.9 | The engine: C++, Metal, no Python | Apache-2.0 | 47 MB |
| [VoiceTut-TTS](https://huggingface.co/mohammedaly22/VoiceTut-TTS-GGUF) Q8 | Egyptian Arabic speech | See [licence](#licence-before-publishing) | 1.35 GB |
| [Whisper large-v3-turbo](https://huggingface.co/amx-community/whisper-large-v3-turbo-GGUF) Q8 (optional) | When each word is said | MIT | 934 MB |

Measured on the Mac mini (M4 Pro, 24 GB) on 2026-12-22 with one 8.8-second line: 6.3 seconds to make
it, 20 seconds for the first line because the model loads, and 1.9 GB of memory at the peak.

## Make a lesson's voice

1. Open the lesson on the canvas and the **Audio** panel (the Audio workspace, `⌥⇧4`).
2. Under **Narration**, pick a voice and press **Make the voice**. The panel can be closed while it
   works. **Stop** keeps the lines that are finished.
3. Press **Play** on the timeline, or **Preview** (`K`).

- Each script segment becomes one clip on the **Narration (AI voice)** track, where the segment
  starts. It is one undo step.
- Speech longer than its place pushes the rest of the scene back: clips, captions and markers move
  together and the stage layers stay on. Locked tracks do not move.
- When the script or the voice changes, **Update the voice** makes only the lines that changed.
  **Make all again** makes every line.
- The first play mixes the scene; the playhead waits for it, so no words are lost.
- With Whisper installed, every word gets its time, on the clip and on the caption of the same
  line, for word highlight and lip-sync.

## How it works

| Piece | Where |
| --- | --- |
| Egyptian text for speech: numbers, times, prices, `pay_9481` | `frontend/src/lib/voice/egyptianText.ts` |
| Calls to the engine | `frontend/src/lib/voice/engine.ts` |
| Lines, placing clips, word times, preview times | `frontend/src/lib/voice/narration.ts` |
| Background job and panel section | `frontend/src/components/voice/` |
| The Mac app's bridge (its pages cannot call the engine directly) | `desktop/src/voice.js` |

A narration clip is an ordinary audio clip with a `narration` field: the segment, the text that was
spoken, the voice, `contentSource: "ai-generated"` and `words` (`text`, `startMs`, `endMs` from the
start of the clip's audio). Lip-sync reads `words`.

The engine is asked with an OpenAI-style API, so another engine can take its place by serving the
model names `narrator` and `aligner` on the same address.

Word times come from Whisper listening to the speech and matching the script. When it does not
recognise the words, audio.cpp shares the time out by spelling instead of saying so; the studio
notices that pattern and keeps no times for that line. The engine also ignores the language in the
request, so `server.json` sets Arabic for the aligner.

## Licence before publishing

VoiceTut's page says Apache-2.0, but [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice), the
model it is trained from, changed to a non-commercial licence (CC-BY-NC) in July 2026, and
audio.cpp lists VoiceTut as not for commercial use. Until this is settled, use it for drafts only.
The alternative for lessons that are sold is NAMAA (Chatterbox, MIT).

## Not yet

- Mostafa's own voice: audio.cpp can run his Applio (RVC) model after the speech; not connected.
- Starting the engine from the Mac app, or at login.
- A voice per avatar from its [persona](Avatar-Persona.md), and the avatar's lips following `words`.
