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
| Now | Works | Works, [not yet proven on a real voice](#what-is-tried-and-what-is-not) |

The quick copy uses less audio than ElevenLabs because the engine's model works best with a clip of
3 to 10 seconds. More ways of speaking come from more clips, not longer ones.

Open it from **Audio > Narration > Create a voice**. Owner only (`voice:manage`).

### Speaking and singing

Every way of speaking and every trained voice is for **speaking** or for **singing**, and the two never
mix: a voice trained on songs turns speech into something sung, and a lesson needs speech.

- Speaking is the default everywhere, and automatic ways of speaking never pick a singing one.
- With a singing style chosen, **Audio > Narration** offers trained singing voices only; with a speaking
  one, speaking voices only. A chosen voice of the other kind is left out until the style fits it again.
- The kind is set when a style or voice is made: **I am speaking / I am singing** in the quick copy, and
  **A speaking voice / A singing voice** before a training starts.
- **Trained on this Mac**, in the **Voices** panel, lists the wizard's voices and the
  other finished models in Applio with their kind, and changes it. A model made in Applio has no kind
  at first and is used for nothing until the owner sets one and confirms that the voice is their own.
- The trainer checks too: it refuses to use a voice for the other kind.

The kind only decides what may be used together. The narrator's model speaks, so a singing style does
not give it a melody; a sung line needs a sung recording for the singing voice to work on. A singing
style, a singing voice and the recording can be set for [one caption](Voice-Engine.md#advanced-settings-for-one-caption).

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
4. From 10 minutes on, [**Train my voice**](#training) starts the training, and **Save training files**
   gives a ZIP for training elsewhere.

Each clip is saved as it is made, so the set grows over many sittings. **Delete these recordings**
removes the set, the agreement and every clip. A voice trained on
them has to be deleted first, because Applio keeps its own pieces of the recordings with it.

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

Training runs on this Mac, in the background, with the [Applio](https://applio.org) that is already
installed. The studio downloads nothing for it, and nothing leaves the computer.

1. Start `voice-engine/start.sh`. When Applio is installed it also starts the **voice trainer**. Closing
   the window or restarting the engine does not end a training.
2. From 10 minutes of recordings on, pick a length under **Train the voice** and press **Train my
   voice**. The wizard shows the time it expects and refuses when less than 4.5 GB is free.
3. The wizard and the studio can be closed while it learns. The Mac has to stay on; the trainer keeps
   it from falling asleep.
4. A version is kept every 10 rounds. **Hear it** says one test sentence with a version, on the same
   speech each time, also while the training goes on. **Use in the narrator** picks one.
5. **Stop** waits for a version that is being written. **Continue the training** goes on from the last
   one, up to more rounds.

| Length | Rounds | 30 minutes of speech | 45 minutes |
| --- | --- | --- | --- |
| First try | 100 | about 3.5 hours | 5 |
| Full | 200 | about 6.5 hours | 10 |
| Long | 400 | about 13.5 hours | 20 |

The times are estimates from one earlier training on the Mac mini (36 minutes of speech, 24 minutes for
10 rounds). After two rounds the wizard uses the measured speed.

Recordings added after a training make a new voice beside the old one. **Keep only this** deletes the
other versions and everything only training needs, which frees most of the space; that voice cannot be
trained further. The training stops by itself when less than 1.5 GB is free, and can be continued.

### How the trained voice speaks

It does not read text. The narrator says the line first, with the chosen voice and way of speaking, and
the trained voice then says the same thing again: pace, pauses and tone stay, the sound of the voice
changes. So the best base for speech is your own quick copy, whose ways of speaking still pick themselves line by
line. **Trained voice** in **Audio > Narration** turns it on or off, and picking another one
says the scene's lines in it at once. With a voice of another pitch, the first line sets one shift for all lines.

### Versions of one voice

Each saved round of the training is a version, and all of them are in the **Trained voice** list. Of
`MostafaV2`, Mostafa heard rounds 150 and 200 on 2026-12-24 and called both good. On
2027-01-01 he kept both as options and called 150 the better one. So **Trained voice** lists 150 first, marked
"preferred", then 200, then every other version with the newest first. Preferred is not chosen: the trained
voice stays off until he picks one, and a saved pick stays as it is. Each is asked for the way he heard it (`HEARD_AS` in `frontend/src/lib/voice/trainer.ts`):

| Version | Pitch above the narrator | Index |
| --- | --- | --- |
| 150 rounds | 4 semitones | not used |
| 200 rounds | none | 0.4 |

Changing version is quick for three reasons:

- The narrator's speech and its word times are kept while the studio is open, so only the last step is done again.
- A version that was made before is on this device and comes back without the trainer.
- Every version is as long as the narrator's line, so the picture stays and [the export](Video-Export.md#exporting-again) only mixes the sound again.

**Make all again** starts from nothing, for a new take.

The voice is Mostafa's alone (his decision, 2026-12-24): it is no part of the product. Only the owner's
account has **Trained voice** (`voice:manage`), every other account gets the default narrator even on the
same Mac, and the model stays in Applio's folder on his Mac, never in the app or the repository. What
others hear of it is a finished video or lesson he shares.

An automatic test on the Mac switches between the two with the real voice and measures the lines
([Testing](Testing.md#the-real-trained-voice)).

### What is tried and what is not

The trainer was tried with Applio's current code on 25 seconds of synthetic speech on a Linux machine
without a graphics chip: preparing, training, versions, stopping, continuing and speaking. That says
nothing about how good a voice sounds. No voice has been trained from the wizard on the Mac yet, and no
settings are proven: 40 kHz, HiFi-GAN, RMVPE pitch, ContentVec, batches of 4, 40% index.

### The trainer

`voice-engine/trainer.mjs` is a server on `127.0.0.1:8179` without dependencies. It answers only the
studio's page (`http://localhost:3100`) and the Mac app, runs Applio's own scripts, and writes to
Applio's `logs` folder. It changes and deletes only voices it made, known by their
`learn-studio.json`. Other Applio models are listed by name and can be used once they have a
[kind](#speaking-and-singing), but nothing is written to their folders: their kinds are in
`learn-studio-voice-kinds.json` in Applio's data folder. Its log is
`~/Library/Logs/learn-studio-voice-trainer.log`. After an update of the studio, stop the old trainer
with `pkill -f voice-engine/trainer.mjs` (this ends a running training) and run `start.sh` again.
`LEARN_STUDIO_APPLIO_DATA`, `LEARN_STUDIO_APPLIO_CODE` and `LEARN_STUDIO_APPLIO_PYTHON` point it to an
Applio in another place.

## Where it is

| Piece | Where |
| --- | --- |
| The dialog and its two ways | `frontend/src/components/voice/VoiceWizard.tsx`, `QuickVoice.tsx`, `TrainedVoice.tsx` |
| The microphone, without call processing (echo, noise and gain control change the voice) | `frontend/src/components/voice/useMicTake.ts` |
| Checking, trimming, levelling and cutting recordings | `frontend/src/lib/voice/takes.ts` |
| Finding, naming and writing down ways of speaking in a recording | `frontend/src/lib/voice/autoStyles.ts`, `manner.ts` |
| The lines to read | `frontend/src/lib/voice/readingLines.ts` |
| The training set and its files | `frontend/src/lib/voice/trainingSet.ts` |
| The trained voices on this Mac and their kinds | `frontend/src/components/avatars/VoicesOnThisMac.tsx` |
| Training: the step in the wizard, the calls, the server | `frontend/src/components/voice/TrainingStep.tsx`, `frontend/src/lib/voice/trainer.ts`, `voice-engine/trainer.mjs` |

Recordings are in the device's [media store](Data-and-Storage.md); the list of sets is in
`localStorage` under `learn-studio.voice-training.v1`. The trainer gets a copy, and deletes it once
Applio has cut its own pieces, which stay with the voice until **Keep only this** or **Delete**. Nothing
is uploaded.

## Not offered

**Voice design.** The engine's model can make a voice from a description such as "male, middle-aged,
low pitch". Tried on 2026-12-23 with an Egyptian line, the pitch followed the description (about 150 Hz
for a low male voice, 240 to 260 Hz for female ones). It is left out because lessons use Mostafa's own voice.
