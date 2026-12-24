# Voice Engine

The voice engine turns a lesson's script into speech on your own Mac. The studio's **Audio** panel
sends it the script line by line, puts the speech on the [timeline](Timeline.md), and plays it with
the scene, in the lesson preview and in the [video export](Video-Export.md). No text or audio
leaves the computer.

_Last reviewed: 2026-12-23._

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
voice-engine/setup.sh                    # the engine, the voice model and its voices
voice-engine/setup.sh --with-word-times  # the same, and Whisper (934 MB more)
voice-engine/setup.sh --whisper <folder> # the same, with a Whisper that is already on this Mac
```

Whisper times every word, and writes what is said in a recording for the
[voice wizard](Voice-Creation.md#quick-copy). `--whisper` takes a Hugging Face folder of a Whisper
model or a fine-tune of it (`model.safetensors`, `config.json`, `generation_config.json`,
`tokenizer.json`, `tokenizer_config.json`) and downloads nothing. The model file gets a second name in the
engine's folder (a hard link), so it takes no more space. On Mostafa's Mac it is
[whisper-large-v3-turbo-egyptian-code-switching](https://huggingface.co/mohammedaly22/whisper-large-v3-turbo-egyptian-code-switching)
(MIT), which knows Egyptian and writes English words in English. Restart the engine after a change.

The **Learn Studio** Mac app starts the engine by itself when it needs a voice, and stops the one it
started when the app quits. For the web preview, or Learn Studio Preview, keep it running yourself:

```bash
voice-engine/start.sh
```

Running it a second time is fine: when the engine is already up, from another window or the Mac app,
it says so and ends without an error. When a different program holds the port, it says that instead.

Everything goes in `~/Library/Application Support/Learn Studio Voice`; delete that folder to remove
it. Every download is checked against a SHA-256 written in the script.

| Part | What it is | Licence | Size |
| --- | --- | --- | --- |
| [audio.cpp](https://github.com/0xShug0/audio.cpp) v0.9.9 | The engine: C++, Metal, no Python | Apache-2.0 | 47 MB |
| [VoiceTut-TTS](https://huggingface.co/mohammedaly22/VoiceTut-TTS-GGUF) Q8 | Egyptian Arabic speech | See [licence](#licence-before-publishing) | 1.35 GB |
| [Whisper large-v3-turbo](https://huggingface.co/amx-community/whisper-large-v3-turbo-GGUF) Q8 (optional) | When each word is said, and what a recording says | MIT | 934 MB |

Measured on the Mac mini (M4 Pro, 24 GB) on 2026-12-22 with one 8.8-second line: 6.3 seconds to make
it, 20 seconds for the first line because the model loads, and 1.9 GB of memory at the peak.

## The default voice

The narrator speaks with **VoiceTut-Mostafa** until you pick another voice. It is VoiceTut's built-in
speaker "Mostafa" (`spk_07_male`), a stock speaker who shares the name; it is not Mostafa ElSheikh.
Mostafa chose it by ear: it is the first VoiceTut sample of the
[listening test](AI-Media-Plan.md#open-source-candidates).

- **It changes only when Mostafa chooses another voice.** Its name is one constant, `DEFAULT_VOICE` in
  `frontend/src/lib/voice/engine.ts`, and the unit and end-to-end tests fail when it changes.
- **Nothing stands in for it.** When it is not installed the studio says so and speaks nothing. Until
  2026-12-23 it took the first voice in the engine's list, which nobody had chosen.
- Lines the studio had made with such a voice are made again by themselves. Lines in a voice you picked
  under **Voice**, or in your own, are kept, and so are locked tracks.
- The sample was made with VoiceTut's own Python package and its default settings (32 steps, guidance 2,
  speed 1). The engine says the same line in the same voice: three speaker-recognition models score the
  two recordings 0.87 to 0.92 alike, and 0.56 to 0.59 against the voice that was used before.
- An engine installed before 2026-12-23 lacks it: run `voice-engine/setup.sh` again (0.8 MB). The engine
  can stay on.

## Voice made by itself

Every project open in a tab gets its voice in the background, the shown tab first, so **Play** has
sound ready. Nothing has to be pressed. It uses the voice and the way of speaking last chosen under
**Narration**.

- Only lines without a voice, whose script changed, or in a [voice nobody chose](#the-default-voice) are spoken. A line that you deleted from the
  timeline stays deleted, a scene with your own recording is left alone, and so are locked tracks. A recording
  of [one caption](Recording.md#several-takes-of-one-caption) counts for its own line only: the AI voice still says the others.
- Changing the **Voice** or **Speaking** setting applies to lines spoken from then on. **Update the
  voice** renews the ones already there. Picking another **Trained voice** renews them at once
  ([versions of one voice](Voice-Creation.md#versions-of-one-voice)).
- **It is not an edit.** The speech appears on the timeline without marking the project as changed,
  without an undo step, and without touching the lesson's review. It is saved with the project at your next save after an
  edit, and is in every project file, export and post either way.
- The speech is kept on this device, so another tab with the same line, or the same project after a
  restart, has it at once without the engine.
- With a [trained voice](Voice-Creation.md#training) chosen, every line is said again with it, so the
  trainer has to be running too (`voice-engine/start.sh`). While a voice is being trained, nothing is
  spoken in the background, so the training keeps the graphics chip.
- It waits while the timeline plays and while you try a line or make a voice yourself. When the engine is off or
  busy it tries again later.
- Turn it off with **Make the voice of every open project by itself** in the **Narration** section.

The whole path is covered by an [end-to-end test](Testing.md#voice-end-to-end) that listens to what
the app plays.

## Make a lesson's voice

This is for making it at once, or again.

1. Open the lesson on the canvas and the **Audio** panel (the Audio workspace, `⌥⇧4`).
2. Under **Narration**, pick a [**Voice** and a way of **Speaking**](#voice-and-speaking), and press **Make the voice**. The panel can be closed while it
   works. **Stop** keeps the lines that are finished.
3. Press **Play** on the timeline, or **Preview** (`K`).

Playing a scene with lines nobody says shows a notice above the timeline, with **Make the voice** for
the missing lines in the last chosen voice. It does not show when the scene has your own recording on a
voice track.

- Each script segment becomes one clip on the **Narration (AI voice)** track, where the segment
  starts. It is one undo step.
- Speech longer than its place pushes the rest of the scene back: clips, captions and markers move
  together and the stage layers stay on. Locked tracks do not move.
- When the script, the voice or the way of speaking changes, **Update the voice** makes only the lines that changed.
  **Make all again** makes every line.
- The first play mixes the scene; the playhead waits for it and for the speakers to start, so no
  words are lost.
- With Whisper installed, every word gets its time, on the clip and on the caption of the same
  line, for word highlight and lip-sync.

## Voice and speaking

Separate settings in the Audio panel's **Narration** section:

- **Voice** is whose voice it is: a voice installed in the engine, or your own under **My voice**.
- **Speaking** is the manner. Your own voice holds as many ways of speaking as you like, such as
  Explaining, Storytelling and Excited, each from its own recording. A voice installed in the engine
  has only the manner of its recording, so it does not show this setting.
- **Pace and pauses** goes on top, with any voice: **Natural** (the model's own), **Calm, for
  explaining**, **Lively**, **Rapid, no breath**, **Slow burn**, **Heavy and slow**, **Dry, with long
  stops**, or **Custom** with **Pace** (75% to 125%) and **Pauses** between phrases (50% to 250%).

  | Setting | Pace | Pauses |
  |---|---|---|
  | Natural | 100% | 100% |
  | Calm, for explaining | 90% | 175% |
  | Lively | 110% | 75% |
  | Rapid, no breath | 120% | 50% |
  | Slow burn | 95% | 150% |
  | Heavy and slow | 80% | 225% |
  | Dry, with long stops | 90% | 250% |

  The last four follow deliveries measured in cartoons Mostafa named: only their pace and pauses, never
  a voice or a recording. Pauses stretch the stops the narrator already makes and add none, so a line
  said in one breath stays in one breath. Pitch movement and loudness come from the recording.

The narrator copies the manner of the recording along with the voice, and has no setting that changes
tone alone (its sampling settings were tried and made no steady difference). So a new tone is a new
recording: speak in it the way the lines should sound. The pace is set in the engine and the pauses in
the finished audio.

**Trained voice** shows once a voice was [trained](Voice-Creation.md#training). It says every finished line
again in your trained voice; everything above still decides how the line is spoken. **Try it** goes
through the same steps, so what you try is what **Play** says.
It lists voices of the chosen style's kind only: [speaking or singing](Voice-Creation.md#speaking-and-singing).

So to hear yourself in a manner: pick your voice, a way of speaking, and the trained voice. The way of
speaking brings its own recording, which takes the place of the default voice as the base; the narrator
cannot put a manner on the default voice, because it copies voice and manner from one recording together.
Without a way of speaking, the default voice is the base.

With two or more ways of speaking, **Speaking** starts on **Automatic, fits each line**: the studio reads
each line and picks the manner that suits it, by the names of your ways of speaking (Arabic or English).
A line that mostly asks gets the question, one that sets a scene the story, a summary the calm one, and
the rest the explanation. When the voice lacks that manner it takes the nearest one, or the first.

**Speaking for each line** (shown when the voice has two or more ways of speaking) gives a line its own
manner instead; every other line follows **Speaking**. The list shows what **Automatic** picked.
**Try it**, and the play button on each line, say the line at once without adding it to the timeline.
After a change, **Update the voice** makes only the lines it touches.

### Voices in an acted scene

In an [acted scene](Acted-Scenes.md) each person has a voice: the narrator of the lesson, or another voice of
the engine that the author picks, with its own pitch (8 semitones down to 10 up) and pace. The pitch is
changed on the device after the line is finished, so the words keep their times. Changing one person's voice
makes only their lines again.

### Advanced settings for one caption

Owner only. Under **Narration**, open **Advanced settings for one caption** and pick the caption. It then
has settings of its own, and the rest of the lesson stays as it is:

1. **Style** comes first: any of your ways of speaking or singing, also when the lesson itself uses the
   default voice.
2. **Trained voice** lists only the voices of that style's [kind](Voice-Creation.md#speaking-and-singing):
   speaking voices for a speaking style, singing voices for a singing one.
3. **Try this caption** plays it, and **Use it for this caption** puts it on the timeline. **Back to the
   lesson's settings** removes them.

**A sung caption** (a vocal exercise, for example) needs you to sing it. The narrator speaks and has no
melody, and a trained voice keeps the melody and timing of what it is given. Pick **I sing it myself**,
press **Sing the line** or **Use a file**, and pick a trained singing voice. While one of the two is
missing, the panel says so and the caption is spoken like the rest. A singing style without a recording
is spoken in the manner of its clip and then changed by the singing voice; do not expect a melody.

The settings and the sung recording are saved with the lesson and are in its project file. Tested with
stand-ins for the engine and the trainer; real singing has not been tried yet.

### Add your own voice

Owner only (`voice:manage`). **Create a voice** opens the [voice wizard](Voice-Creation.md). Its quick
copy finds your ways of speaking in one recording, names them and writes their words, or takes one
read line of 3 to 15 seconds for each; you confirm that it is your own voice. **Add a way of speaking** adds more recordings to the
chosen voice, with their own confirmation. No training and no other download is needed. Best is 5 to
10 seconds of you alone, without music or noise.

**Make one from settings** makes a way of speaking without a new recording. The slider from Calm to
Lively picks the closest of the voice's own recordings, by its pace, pauses and pitch movement, and
sets a pace and pauses to go with it. Both can be changed, **Try it** says a line with them, and the
name follows the slider until you write one. The tone always comes from a real recording, so a voice
with one recording changes only in pace and pauses.

**Save voice file** writes the chosen voice, all its ways of speaking and their recordings to one
`.lsvoice` file, and **Open voice file** brings it in after you confirm again that it is your own
voice. Use it as a backup and to move the voice between the preview and the Mac app. If the voice is
already there, only the missing ways of speaking are added. The file holds your recordings, so keep
it private.

- Each recording is saved as 24 kHz mono in this device's media store, and its names, words, SHA-256
  and consent time in this browser or Mac app. Nothing is uploaded, and the recording goes to the
  engine on this computer with each line. The preview at `localhost:3100` and the Mac app keep
  separate lists; a voice file moves a voice from one to the other.
- Removing a way of speaking, or the whole voice, deletes its recordings too, unless a way of speaking
  made from the settings still uses the recording. Speech already made
  stays on the timeline.
- A lesson keeps the voice's id, and the names of the ways of speaking picked for single lines. A name
  the voice does not have falls back to the one under **Speaking**. On another device the voice is
  not there, so its lines show as needing an update; the finished audio still plays where its file is.
- It is still AI speech: labelled and disclosed like any other narration.

## How it works

| Piece | Where |
| --- | --- |
| Egyptian text for speech: numbers, times, prices, `pay_9481` | `frontend/src/lib/voice/egyptianText.ts` |
| How Egyptian words are given to the narrator, and every mistake that was heard ([Egyptian Pronunciation](Egyptian-Pronunciation.md)) | `frontend/src/lib/voice/pronunciation.ts`, `frontend/src/lib/voice/grammar.ts`, `frontend/src/lib/voice/senses.ts` |
| The last letter of a phrase, kept close to its word | `withLightEndings` in `frontend/src/lib/voice/speaking.ts` |
| Calls to the engine | `frontend/src/lib/voice/engine.ts` |
| Pace and pauses, and what they send | `frontend/src/lib/voice/speaking.ts` |
| The way of speaking picked for a line | `frontend/src/lib/voice/autoStyle.ts` |
| A way of speaking from the settings: energy, nearest recording | `frontend/src/lib/voice/tunedStyle.ts` |
| The voice file | `frontend/src/lib/voice/voiceFile.ts` |
| The owner's own voices, their ways of speaking and consent | `frontend/src/lib/voice/ownVoices.ts` |
| Lines, placing clips, word times, preview times | `frontend/src/lib/voice/narration.ts` |
| Voice made by itself: which lines, the kept speech | `frontend/src/lib/voice/autoVoice.ts` |
| One caption's own style, trained voice and sung recording | `frontend/src/lib/voice/lineVoice.ts`, `frontend/src/components/voice/LineVoices.tsx` |
| The last chosen voice and way of speaking | `frontend/src/lib/voice/narrator.ts` |
| Background job and panel section | `frontend/src/components/voice/` |
| The Mac app's bridge (its pages cannot call the engine directly), and starting the engine | `desktop/src/voice.js` |

A narration clip is an ordinary audio clip with a `narration` field: the segment, the text that was
spoken, the voice, `voicePicked` (an engine voice picked instead of the default one), `style` (the id of the way of speaking, for your own voice), `speaking` (pace and pauses;
missing means Natural), `trained` (the trained voice and version, when one was used), `sung` (the SHA-256 of the sung recording it was made from), `contentSource: "ai-generated"` and `words` (`text`, `startMs`, `endMs` from the
start of the clip's audio). Lip-sync reads `words`. The manner picked for single lines is on the scene,
in `lineStyles`: segment id to the name of the way of speaking. Advanced settings are in `lineVoices` and win over it.

The engine is asked with an OpenAI-style API, so another engine can take its place by serving the
model names `narrator` and `aligner` on the same address.

Word times come from Whisper listening to the speech and matching the script. When it does not
recognise the words, audio.cpp shares the time out by spelling instead of saying so; the studio
notices that pattern and keeps no times for that line. The engine also ignores the language in the
request, so `server.json` sets Arabic for the aligner.

The engine keeps one model in memory. While one window's request uses it, a request that needs another
model is refused at once with a 503 of type `server_busy`, for example when the Mac app reads a line as
the preview asks for word times. The studio asks again every second for up to two minutes, so no line
loses its word times to another window. Any other refusal is reported straight away.

## Licence before publishing

VoiceTut's page says Apache-2.0, but [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice), the
model it is trained from, changed to a non-commercial licence (CC-BY-NC) in July 2026, and
audio.cpp lists VoiceTut as not for commercial use. Until this is settled, use it for drafts only.
The alternative for lessons that are sold is NAMAA (Chatterbox, MIT).

## Not yet

- Starting the engine from the web preview, or at login, and the voice trainer from the Mac app.
- A voice per avatar from its [persona](Avatar-Persona.md), and the avatar's lips following `words`.
