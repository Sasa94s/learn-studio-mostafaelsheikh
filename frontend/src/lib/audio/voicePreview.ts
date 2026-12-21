/**
 * Voice preview helpers. A voice version can carry a short sample clip that Mostafa made with
 * that model in Applio. The studio stores it as a small mono WAV and plays it back with the
 * avatar's pitch restyle, all in the browser: no server, no GPU, no quota.
 *
 * When the voice worker exists, the same Preview button will ask it to say any line instead
 * (see docs/Avatar-Persona.md#voice-preview).
 */
import type { VoiceSample } from "@/types/persona";

/** Stored sample rate. Enough for speech, small enough for a Firestore document. */
export const PREVIEW_SAMPLE_RATE = 22050;
/** Longest stored sample. 10 s of 16-bit mono at 22.05 kHz is about 588,000 base64 characters. */
export const MAX_PREVIEW_SECONDS = 10;
export const MAX_PREVIEW_DATA_URL_CHARS = 700_000;
export const PREVIEW_DATA_URL = /^data:audio\/wav;base64,[A-Za-z0-9+/=]+$/;
export const ACCEPTED_PREVIEW_TYPES = ["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/ogg", "audio/webm", "audio/flac"];

/** Mixes channels to mono. */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0].slice();
  const out = new Float32Array(channels[0].length);
  for (const ch of channels) for (let i = 0; i < out.length; i++) out[i] += ch[i] / channels.length;
  return out;
}

/** Linear-interpolation resampling. `ratio` > 1 makes the signal shorter (and higher if played at the old rate). */
export function resample(input: Float32Array, ratio: number): Float32Array {
  const len = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const pos = i * ratio;
    const j = Math.floor(pos);
    const f = pos - j;
    const a = input[Math.min(j, input.length - 1)];
    const b = input[Math.min(j + 1, input.length - 1)];
    out[i] = a + (b - a) * f;
  }
  return out;
}

/**
 * WSOLA time stretch: `factor` 1.25 makes the signal 25% longer without changing its pitch.
 * Frames of `frame` samples overlap by half; each next frame is taken where it best matches the
 * previous output, which keeps voiced speech smooth.
 */
export function timeStretch(input: Float32Array, factor: number, frame = 1024, search = 256): Float32Array {
  if (Math.abs(factor - 1) < 1e-6 || input.length < frame * 2) return input.slice();
  const hop = frame / 2;
  const outLen = Math.round(input.length * factor);
  const out = new Float32Array(outLen + frame);
  const norm = new Float32Array(outLen + frame);
  const win = new Float32Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1));

  let prevInPos = 0;
  for (let outPos = 0; outPos < outLen; outPos += hop) {
    const nominal = Math.round(outPos / factor);
    let best = Math.min(nominal, input.length - frame);
    if (outPos > 0) {
      // The natural continuation of the last frame, to compare candidates against.
      const target = prevInPos + hop;
      let bestScore = -Infinity;
      const lo = Math.max(0, nominal - search);
      const hi = Math.min(input.length - frame, nominal + search);
      for (let c = lo; c <= hi; c += 4) {
        let score = 0;
        for (let k = 0; k < hop; k += 8) {
          const t = target + k < input.length ? input[target + k] : 0;
          score += input[c + k] * t;
        }
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
    }
    if (best < 0) break;
    for (let k = 0; k < frame && best + k < input.length; k++) {
      out[outPos + k] += input[best + k] * win[k];
      norm[outPos + k] += win[k];
    }
    prevInPos = best;
  }
  const result = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) result[i] = norm[i] > 1e-3 ? out[i] / norm[i] : 0;
  return result;
}

/** Shifts pitch by `semitones` and keeps the duration: stretch in time, then resample back. */
export function pitchShift(input: Float32Array, semitones: number): Float32Array {
  if (!semitones) return input.slice();
  const ratio = Math.pow(2, semitones / 12);
  const stretched = timeStretch(input, ratio);
  const shifted = resample(stretched, ratio);
  // Rounding can leave a sample or two either way; keep the original length.
  const out = new Float32Array(input.length);
  out.set(shifted.subarray(0, input.length));
  return out;
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

/** Reads a WAV written by encodeWav (16-bit PCM mono). */
export function decodeWav(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file.");
  let o = 12;
  let sampleRate = 0;
  while (o + 8 <= bytes.length) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      if (v.getUint16(o + 8, true) !== 1 || v.getUint16(o + 10, true) !== 1 || v.getUint16(o + 22, true) !== 16) {
        throw new Error("Only 16-bit PCM mono WAV is stored.");
      }
      sampleRate = v.getUint32(o + 12, true);
    } else if (id === "data") {
      const n = Math.floor(Math.min(size, bytes.length - o - 8) / 2);
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = v.getInt16(o + 8 + i * 2, true) / 0x8000;
      return { samples, sampleRate };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error("The WAV file has no audio data.");
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Mono, 22.05 kHz, at most 10 s, peak-normalized: what the studio stores for a sample. */
export function prepareSample(channels: Float32Array[], sampleRate: number): Float32Array {
  const mono = toMono(channels);
  const resampled = sampleRate === PREVIEW_SAMPLE_RATE ? mono : resample(mono, sampleRate / PREVIEW_SAMPLE_RATE);
  const trimmed = resampled.subarray(0, PREVIEW_SAMPLE_RATE * MAX_PREVIEW_SECONDS);
  let peak = 0;
  for (const s of trimmed) peak = Math.max(peak, Math.abs(s));
  const gain = peak > 0 ? 0.9 / peak : 1;
  return trimmed.map((s) => s * gain);
}


async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Decodes any audio file the browser can read and turns it into a stored sample. Browser only. */
export async function readVoiceSampleFile(file: File, text: string): Promise<VoiceSample> {
  if (file.size > 20 * 1024 * 1024) throw new Error("Pick a clip under 20 MB.");
  const ctx = new OfflineAudioContext(1, 1, PREVIEW_SAMPLE_RATE);
  let buffer: AudioBuffer;
  try {
    buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("The browser could not read this audio file. Try WAV or MP3.");
  }
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const samples = prepareSample(channels, buffer.sampleRate);
  const wav = encodeWav(samples, PREVIEW_SAMPLE_RATE);
  const dataUrl = `data:audio/wav;base64,${bytesToBase64(wav)}`;
  if (dataUrl.length > MAX_PREVIEW_DATA_URL_CHARS) throw new Error("The clip is too large to store.");
  return {
    dataUrl,
    durationSec: Math.round((samples.length / PREVIEW_SAMPLE_RATE) * 10) / 10,
    text: text.trim(),
    sha256: await sha256Hex(wav),
  };
}

let current: AudioBufferSourceNode | null = null;

/** Stops a preview that is playing. */
export function stopVoicePreview(): void {
  try {
    current?.stop();
  } catch {
    /* already stopped */
  }
  current = null;
}

/** Plays a stored sample with a pitch restyle. Resolves when playback ends. Browser only. */
export async function playVoicePreview(sample: VoiceSample, semitones: number): Promise<void> {
  stopVoicePreview();
  const { samples, sampleRate } = decodeWav(base64ToBytes(sample.dataUrl.slice(sample.dataUrl.indexOf(",") + 1)));
  const shifted = pitchShift(samples, semitones);
  const ctx = new AudioContext({ sampleRate });
  const buf = ctx.createBuffer(1, shifted.length, sampleRate);
  buf.getChannelData(0).set(shifted);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  current = src;
  await new Promise<void>((resolve) => {
    src.onended = () => {
      if (current === src) current = null;
      void ctx.close();
      resolve();
    };
    src.start();
  });
}
