# Voice Creation

The voice wizard makes a voice for the [narrator](Voice-Engine.md) out of the owner's own speech.
It offers a quick way and a slow way, as ElevenLabs does, and both run on this computer.

_Last reviewed: 2026-12-23._

## How ElevenLabs does it

ElevenLabs is the reference for the experience. The studio does not use its service.

| Way | What you give | What happens | Ready | Result |
| --- | --- | --- | --- | --- |
| [Instant clone](https://elevenlabs.io/docs/eleven-creative/voices/voice-cloning/instant-voice-cloning) | 1 to 2 minutes of clear speech and your consent | Nothing is trained. The general model follows the sample each time it speaks | At once | Close; it copies the sample's pace, accent, breath and noise too |
| [Professional clone](https://elevenlabs.io/docs/eleven-creative/voices/voice-cloning/professional-voice-cloning) | At least 30 minutes, better 2 to 3 hours, then a line read live to prove the voice is yours | A model is fine-tuned on your recordings | Usually 3 to 6 hours | The closest |
| [Voice design](https://elevenlabs.io/docs/eleven-creative/voices/voice-design) | A written description | Three new voices to choose from | At once | Nobody's voice |
| [Remix](https://elevenlabs.io/docs/overview/capabilities/voice-remixing) | A voice you own and a change in words | Three variations | At once | A variant; the original stays |

Three habits of its wizard are worth keeping: it shows how much good audio you have and how much is
enough, it lets you hear the voice before you use it, and it asks for one consistent manner in the
recordings, because the voice learns the manner too.

## What the studio offers

| | Quick copy | Trained voice |
| --- | --- | --- |
| Like | Instant clone | Professional clone |
| You record | A minute or two of talk, or one line of 3 to 15 seconds per way of speaking | 30 minutes of clean speech (10 is the least) |
| How it works | The engine imitates the clip with every line it says | A model is trained on all of it |
| Ready | At once | After training |
| Now | Works | Recording works. Training from the wizard is [next](#training) |

The quick copy uses less audio than ElevenLabs because the engine's model works best with a clip of
3 to 10 seconds. More ways of speaking come from more clips, not longer ones.

Open it from **Audio > Narration > Create a voice**. Owner only (`voice:manage`).

### Quick copy

**From one recording** (the default) makes the ways of speaking by itself:

1. Press **Record** and talk for a minute or two as in a lesson, or **Use a recording** of you alone.
2. The studio cuts it between phrases, keeps the clean clips that differ most in delivery, writes
   their words with Whisper on this computer and names each: Explaining, Storytelling, Asking, Lively
   or Calm. Two of the same kind get a number. Clips whose words do not fit their length come last,
   marked **Check the words**.
3. Correct the name and the words. The words have to match the clip, because the narrator reads
   them against it. The names are guesses from pitch, pace, pauses and words.
4. **Hear the narrator with it** says one test sentence with a clip, the same sentence every time, so
   ways of speaking can be compared. **Discard** drops one.
5. Name the voice, confirm it is yours and save. Nothing is saved before that.

The words come from the [voice engine's Whisper](Voice-Engine.md#set-it-up) when it is running with one.
Without it they come from the Whisper files that the [Captions](Captions-and-Transcripts.md) panel uses
(`npm run models:fetch` in `frontend/`), in the page itself, which is slower.

**Line by line** needs neither:

1. Pick **Explaining**, **Storytelling**, **Excited** or **Calm**. Each has lines written to be said
   that way. **Your own words** takes any name and text, read aloud or in a file.
2. Press **Record**, read the line, press **Done**. The wizard cuts the quiet ends, sets the level
   and says what to fix: too short, too long, too quiet, distorted, or noise behind the voice.
3. Hear it, repeat for other ways of speaking, and save.

Each way becomes one style of the voice. **Add a way of speaking** adds more to an existing voice
later; a name it already has gets a number, such as "Explaining 2".

### Trained voice

1. Read the agreement aloud. It is recorded and kept with the set; there is no set without it.
2. Fill the bar to 30 minutes. **Read lines** offers the four ways of speaking in turn, then the
   open lesson's script, then more lines. **Talk freely** records for as long as you like.
   **Add recordings** takes files.
3. Long recordings are cut into clips of 3 to 15 seconds between phrases. Clips that are distorted,
   too quiet or less than 20 dB above the room's noise are left out, and the wizard says why.
4. From 10 minutes on, **Save training files** gives a ZIP.

Each clip is saved as it is made, so the set grows over many sittings. **Delete these recordings**
removes the set, the agreement and every clip.

The wizard cannot tell one speaker from another, so a clip with someone else in it is not caught.
Nor does it compare the agreement with the recordings yet.

## The training files

| File | Content |
| --- | --- |
| `clips/0001.wav` … | Speech only: mono, 16-bit, 48 kHz, one level. Applio takes this folder as its dataset |
| `metadata.csv` | `file, text, language, style, seconds, source, recorded_at, sha256`. `text` is exact for read lines and empty for the rest, and so is `language` (`ar`, `en` or `mixed`). `style` is the way of speaking the line was written for |
| `agreement.wav` | The recorded agreement. Outside `clips/`, so it is not trained on |
| `about.json` | Name, minutes, clip count, sample rate and the agreement's text and time |

## Training

Next, in its own change: a trainer on this Mac, started from the wizard, and the finished model
speaking in the narrator. The engine can already run a trained Applio (RVC) model after the speech;
its base model is a 1.26 GB download. No method is proven yet: Applio is tried first, on
speech only, and chosen by ear.

## Where it is

| Piece | Where |
| --- | --- |
| The dialog and its two ways | `frontend/src/components/voice/VoiceWizard.tsx`, `QuickVoice.tsx`, `TrainedVoice.tsx` |
| The microphone, without call processing (echo, noise and gain control change the voice) | `frontend/src/components/voice/useMicTake.ts` |
| Checking, trimming, levelling and cutting recordings | `frontend/src/lib/voice/takes.ts` |
| Finding, naming and writing down ways of speaking in a recording | `frontend/src/lib/voice/autoStyles.ts`, `manner.ts` |
| The lines to read | `frontend/src/lib/voice/readingLines.ts` |
| The training set and its files | `frontend/src/lib/voice/trainingSet.ts` |

Recordings are in the device's [media store](Data-and-Storage.md); the list of sets is in
`localStorage` under `learn-studio.voice-training.v1`. Nothing is uploaded.

## Not offered

**Voice design.** The engine's model can make a voice from a description such as "male, middle-aged,
low pitch". Tried on 2026-12-23 with an Egyptian line, the pitch followed the description (about 150 Hz
for a low male voice, 240 to 260 Hz for female ones). It is left out because lessons use Mostafa's own voice.
