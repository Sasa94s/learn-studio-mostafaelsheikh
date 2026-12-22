# Audio Editing

The **Audio** panel edits the sound of a lesson video's scene: narration, music and sound
effects on their own tracks, with waveforms, fades, volume points, levelling, background-noise
removal, ducking, effects, auto sync, a visualizer and WAV export. It is group J of
[Camtasia Feature Parity](Camtasia-Parity.md#audio) and builds on the shared
[Timeline](Timeline.md).

_Last reviewed: 2026-12-21._

## Rules

- **Everything runs on this device, offline.** Decoding, mixing, loudness, noise removal and
  sync are plain TypeScript and WebAssembly in the browser or the Mac app. No file is uploaded
  and no service is called, so nothing costs money and it works without a network.
- **Script, audio, captions and lip sync stay separate.** Editing audio never changes the
  script or the captions, and never changes where the narration came from: AI narration stays
  `مولّد بالذكاء الاصطناعي` until the owner or a reviewer signs it off
  ([Content Governance](Content-Governance.md)). Changing the lesson's video is a lesson edit,
  so the usual governance applies on save.
- **No one else's voice.** Pitch is a restyle of the same recording, limited to ±6 semitones;
  there is no voice conversion here, and `forbidUnauthorizedVoiceClone` stays true.
- **Deterministic.** The mixer does not use Web Audio's effects, so the same scene renders the
  same samples in every browser, ready for kit and video export.

## Where the audio lives

Audio files go into the shared local media store (`frontend/src/lib/media/localStore.ts`), the
same one recordings and the media bin use: the Mac app's disk, or the browser's private file
storage (OPFS). Files are named by their SHA-256, so the same file is stored once, and the
timeline stores only a `LocalMediaRef` (id, hash, length and type)
([Platform Plan](Platform-Plan.md#decisions)). Recorded mic and system-audio tracks show up in
the Audio panel like imported ones. A clip whose file is not on this device shows **Not on
this device** and is left out of the mix, with a message. If neither OPFS nor the Mac app is
there, files are kept in memory for the session and the panel says so.

The panel's **Narration** section makes the voice from the script, with settings for the voice, the way of speaking (for all lines or one) and the pace and pauses; see [Voice Engine](Voice-Engine.md).
When a scene starts to play, the playhead waits until its sound is mixed; playing it again, or
clicking elsewhere on the timeline, starts at once.

Scene-wide mix settings (ducking and the loudness target) are a per-browser setting in
`localStorage` (`learn-studio.audio-mix.v1`), keyed by scene id.

## The panel

Open **Window → Audio**. It works on the scene the [Timeline](Timeline.md) panel shows.

- **Add audio**: a WAV, MP3, M4A, AAC, OGG, FLAC or WebM file. It becomes a new audio track
  with one clip at the playhead. A file name with "music" (or "موسيقى") becomes a music track
  at a quarter of its level; anything else is a voice track.
- **Play / Stop**: plays the scene from the playhead, the same as the Timeline's Play. The
  processed mix is heard whenever the scene plays, with this panel open or closed
  (`AudioMixPlayer` on the canvas starts and stops with the scene provider's clock). A bar
  visualizer shows the mix while it plays.
- **Export WAV**: the whole scene's mix as 48 kHz 16-bit stereo, levelled to the target,
  with its loudness and peak in the message.
- **Tracks**: role (**voice**, **music**, **sfx**, **other**), **M** (mute, the timeline
  track's own mute), **S** (solo), track gain, and the waveform of each clip with its gain
  line. Ducked parts of music are drawn fainter. Click a waveform to select the clip and move
  the playhead there.
- **Mix**: **Duck music under the voice** (amount, release, and whether sound effects duck
  too) and the **loudness target**: −16 LUFS (online and podcasts, the default), −14 (YouTube),
  −19 (quiet speech) or −23 (EBU R128 broadcast). The true peak is kept under −1 dBTP.
- **Clip**:
  - **Level** measures the clip's loudness and sets its levelling gain to the target. Levelling
    is kept apart from the clip gain, so levelling again replaces it; **Reset** removes it.
  - **Remove noise** cleans the clip with RNNoise (see below) and toggles it on and off.
  - **Voice clarity** is a starting point for narration: 80 Hz low cut, a little presence,
    gentle compression and a noise gate.
  - **Auto sync** lines the clip up with the first clip of another voice track by their sound,
    for example a camera's audio against the microphone.
  - **Clip gain**, **Fade in**, **Fade out** and the **fade curve** (smooth equal-power or
    linear).
  - **Volume points**: **Add at playhead**, then set each point's level; the gain changes in a
    straight line between points. Points follow the clip through split and trim.
  - **Effects**: low cut, bass, presence and treble EQ, compressor (threshold, ratio), noise
    gate (level) and pitch.

Every change is one undoable step on the timeline (⌘Z / Ctrl+Z) and is saved with the lesson.

## How it works

| File | What it does |
| --- | --- |
| `frontend/src/lib/audio/mix.ts` | The model: `AudioProject`, tracks, clips, clip and track settings, ducking; gain at a time (clip gain, levelling, volume points, fades); mute and solo; cleaning loaded settings. |
| `frontend/src/lib/audio/timelineAudio.ts` | Reads a timeline scene into the mixer's model and writes edits back (see below); keeps volume points in step with splits and trims. |
| `frontend/src/lib/audio/render.ts` | The offline mixer and the WAV writer. |
| `frontend/src/lib/audio/dsp.ts` | Biquad filters (RBJ cookbook), the EQ, compressor and noise gate. |
| `frontend/src/lib/audio/loudness.ts` | ITU-R BS.1770-4 / EBU R128 loudness, true peak, levelling gain. |
| `frontend/src/lib/audio/analysis.ts` | Waveform peaks, speech detection, ducking points, auto sync, visualizer bars (FFT). |
| `frontend/src/lib/audio/denoise.ts` | RNNoise framing and the lazy WebAssembly loader. |
| `frontend/src/lib/audio/localAudio.ts` | Import into the local media store, decoding, and noise removal once per session. |
| `frontend/src/components/audio/AudioPanel.tsx` | The panel. |
| `frontend/src/components/audio/AudioMixPlayer.tsx` | Plays the mix with the scene; keeps the scene-wide mix settings. |

### On the timeline

The timeline already holds a clip's place and basic level: `startMs`, `durationMs`,
`sourceInMs`, `speed`, and the audio payload's `volume` (0 to 2) and `fadeInMs` and
`fadeOutMs`. Audio adds two optional fields with module augmentation
([Timeline](Timeline.md#adding-a-kind-or-a-setting)):

- `clip.audio`: volume points, levelling gain and target, noise removal, gate, EQ,
  compressor and pitch;
- `track.audioTrack`: role, track gain and solo. Mute is the track's own `muted`.

Where both could hold a value, the timeline's field wins. A clip gain above +6 dB does not fit
in `volume`, so the rest is stored as levelling gain. A clip at another speed is time-stretched
(WSOLA) so its pitch does not change.

### The mixer

Per clip: trim, resample to 48 kHz, speed, pitch, EQ, gate, compressor, then gain (clip gain,
levelling, volume points, fades) and track gain. Voice tracks are mixed first; speech is found
on that mix (20 ms frames louder than 30 dB under the voice's loud parts, gaps under 0.3 s
joined), and music, plus sound effects when asked, are ducked with editable points: down over
the attack before speech, held through it, back up over the release. The master is then
levelled to the target and kept under the true-peak ceiling.

### Loudness

Integrated loudness follows BS.1770-4: K-weighting for any sample rate, 400 ms blocks with 75%
overlap, the −70 LUFS absolute gate and the −10 LU relative gate. The tests check EBU Tech 3341
case 1 (a stereo 1 kHz sine at −23 dBFS reads −23.0 LUFS) at 48 kHz and 44.1 kHz. True peak
uses 4× oversampling with a windowed-sinc interpolator.

### Noise removal

[RNNoise](https://github.com/xiph/rnnoise) (Xiph, BSD) compiled to WebAssembly by
[@shiguredo/rnnoise-wasm](https://github.com/shiguredo/rnnoise-wasm) (Apache-2.0). The wasm is
inside the package's JavaScript (about 4.8 MB), so it is bundled with the app and needs no
network; it loads only the first time someone removes noise. Audio is resampled to 48 kHz,
cleaned in 10 ms frames and resampled back. RNNoise's output is 20 ms (two frames) late; the
module cuts that back off, which was measured in Chromium against the input (lined up within 3
samples). On a test narration, room noise between sentences dropped by about 18 dB. The
cleaned samples are kept for the session; the clip stores only that noise removal is on, and
it is redone after a reload.

### Auto sync

Onset envelopes (how fast the level rises) of both recordings at 200 frames per second are
cross-correlated over ±15 s, which finds the offset to 5 ms. A match is used only when its peak
is clearly above the next best one; otherwise nothing moves.

## Not yet

- A **visualizer layer on the stage** (waveform or bars in the video itself): the bars are
  computed by `visualizerBars`, ready for a stage layer, which comes with video export (PR M).
- Keeping noise-removed audio between sessions, and processing in a worker thread so long
  files do not pause the page.
- Recording a microphone straight into a track (PR F, recording) and filler-word removal from
  the transcript (PR K, captions).
