/**
 * Listens to the microphone beside the recording: its level for the meter and the sound log, and
 * the last minute of sound, so the words before a mistake can be heard before saying it again.
 * The sound is read in an audio worklet, which keeps running while the window is hidden.
 */
import { toDb, type MicReading, type TakeRange } from "./sound";
import { keptPart, keptRanges } from "./redo";

const WORKLET = `registerProcessor("mic-monitor", class extends AudioWorkletProcessor {
  constructor() { super(); this.parts = []; this.n = 0; }
  process(inputs) {
    const c = inputs[0][0];
    if (c) {
      this.parts.push(c.slice()); this.n += c.length;
      if (this.n >= 2048) {
        const all = new Float32Array(this.n); let at = 0;
        for (const p of this.parts) { all.set(p, at); at += p.length; }
        this.parts = []; this.n = 0;
        this.port.postMessage(all, [all.buffer]);
      }
    }
    return true;
  }
});`;

const KEEP_MS = 60_000;

interface Block {
  atMs: number;
  samples: Float32Array;
}

export class MicMonitor {
  readings: MicReading[] = [];
  /** The latest loudness, 0 to 1. */
  level = 0;
  private blocks: Block[] = [];
  private context: AudioContext;
  private playing: AudioBufferSourceNode | null = null;
  private closed = false;

  /**
   * `takeTime` gives the time in the take now, or null while nothing is being recorded; `onLevel`
   * hears every block that belongs to the take.
   */
  constructor(
    stream: MediaStream,
    private readonly takeTime: () => number | null = () => null,
    private readonly onLevel: (takeMs: number, rms: number) => void = () => {}
  ) {
    this.context = new AudioContext();
    void this.listen(stream);
  }

  private async listen(stream: MediaStream) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try {
      await this.context.audioWorklet.addModule(url);
      if (this.closed) return;
      const node = new AudioWorkletNode(this.context, "mic-monitor", { numberOfOutputs: 0 });
      node.port.onmessage = (e: MessageEvent<Float32Array>) => this.hear(e.data);
      this.context.createMediaStreamSource(stream).connect(node);
    } catch {
      // No meter, then; the recording itself does not depend on it.
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private hear(samples: Float32Array) {
    let sum = 0;
    let peak = 0;
    for (const v of samples) {
      sum += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
    const rms = Math.sqrt(sum / samples.length);
    this.level = rms;
    const now = performance.now();
    this.readings.push({ atMs: now, rmsDb: toDb(rms), peakDb: toDb(peak) });
    while (this.readings[0].atMs < now - 10_000) this.readings.shift();
    const end = this.takeTime();
    if (end === null) return;
    const atMs = Math.max(0, end - (samples.length / this.context.sampleRate) * 1000);
    this.blocks.push({ atMs, samples });
    while (this.blocks[0].atMs < atMs - KEEP_MS) this.blocks.shift();
    this.onLevel(atMs, rms);
  }

  /** The last `lengthMs` that will be kept before `beforeMs`, or null when there is nothing to hear. */
  private clip(beforeMs: number, lengthMs: number, cuts: TakeRange[]): AudioBuffer | null {
    const kept = keptPart({ startMs: 0, endMs: beforeMs }, keptRanges(beforeMs, cuts));
    const wanted: TakeRange[] = [];
    let left = lengthMs;
    for (let i = kept.length - 1; i >= 0 && left > 0; i--) {
      const startMs = Math.max(kept[i].startMs, kept[i].endMs - left);
      left -= kept[i].endMs - startMs;
      wanted.unshift({ startMs, endMs: kept[i].endMs });
    }
    const blocks = this.blocks.filter((b) => wanted.some((r) => b.atMs >= r.startMs - 20 && b.atMs < r.endMs - 20));
    const length = blocks.reduce((n, b) => n + b.samples.length, 0);
    if ((length / this.context.sampleRate) * 1000 < 300) return null;
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    let at = 0;
    for (const b of blocks) {
      buffer.copyToChannel(b.samples as Float32Array<ArrayBuffer>, 0, at);
      at += b.samples.length;
    }
    return buffer;
  }

  /** Plays a clip of this microphone. Returns how long it takes. */
  play(buffer: AudioBuffer): number {
    this.stopPlaying();
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    source.start();
    this.playing = source;
    return buffer.duration * 1000;
  }

  /** Plays the last `lengthMs` that will be kept before `beforeMs`. Returns how long it takes, 0 when there is nothing to hear. */
  playBefore(beforeMs: number, lengthMs: number, cuts: TakeRange[]): number {
    this.stopPlaying();
    const clip = this.clip(beforeMs, lengthMs, cuts);
    return clip ? this.play(clip) : 0;
  }

  /** The last seconds as they were heard, for the test before recording. */
  lastClip(lengthMs: number): AudioBuffer | null {
    return this.clip(this.takeTime() ?? 0, lengthMs, []);
  }

  stopPlaying() {
    try {
      this.playing?.stop();
    } catch {
      // It had already ended.
    }
    this.playing = null;
  }

  close() {
    this.closed = true;
    this.stopPlaying();
    void this.context.close().catch(() => undefined);
  }
}
