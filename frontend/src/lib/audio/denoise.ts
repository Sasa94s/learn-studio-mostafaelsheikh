/**
 * Background noise removal with RNNoise (Xiph's recurrent network, BSD) compiled to WebAssembly
 * by @shiguredo/rnnoise-wasm (Apache-2.0). It runs on the user's own CPU in the browser or the
 * Mac app: no upload, no quota. The wasm (about 4.8 MB) loads only when someone first asks for
 * noise removal.
 *
 * RNNoise works on 10 ms frames of 48 kHz audio scaled like 16-bit PCM. This module resamples,
 * frames and scales; the denoiser itself is passed in, so the plumbing can be tested without
 * WebAssembly.
 */
import { resample } from "./voicePreview";

export const RNNOISE_RATE = 48000;
export const RNNOISE_FRAME = 480;
/**
 * How late RNNoise's output is, in samples at 48 kHz: two frames (20 ms), measured in the
 * browser against the input (docs/Audio-Editing.md#noise-removal).
 */
export const RNNOISE_DELAY = 2 * RNNOISE_FRAME;

/** One RNNoise state: cleans a 480-sample frame in place and returns the voice probability. */
export interface FrameDenoiser {
  processFrame(frame: Float32Array): number;
  destroy(): void;
}

export interface DenoiseResult {
  channels: Float32Array[];
  /** Share of frames RNNoise heard a voice in, 0..1. */
  voiceShare: number;
}

/**
 * Cleans each channel. `makeState` gives a fresh denoiser per channel. `mix` 1 is fully
 * cleaned; lower values blend some of the original back in, which sounds more natural on
 * light noise.
 */
export function denoiseChannels(
  channels: Float32Array[],
  fs: number,
  makeState: () => FrameDenoiser,
  opts: { mix?: number; onProgress?: (share: number) => void } = {}
): DenoiseResult {
  const mix = Math.min(1, Math.max(0, opts.mix ?? 1));
  let voiced = 0;
  let frames = 0;
  const out = channels.map((ch, ci) => {
    const x48 = fs === RNNOISE_RATE ? ch : resample(ch, fs / RNNOISE_RATE);
    const state = makeState();
    // Extra frames at the end so the delayed output can be cut back into line with the input.
    const padded = new Float32Array(x48.length + RNNOISE_DELAY);
    const frame = new Float32Array(RNNOISE_FRAME);
    try {
      for (let s = 0; s < padded.length; s += RNNOISE_FRAME) {
        for (let i = 0; i < RNNOISE_FRAME; i++) frame[i] = (x48[s + i] ?? 0) * 32768;
        const vad = state.processFrame(frame);
        if (vad > 0.5) voiced++;
        frames++;
        for (let i = 0; i < RNNOISE_FRAME && s + i < padded.length; i++) padded[s + i] = frame[i] / 32768;
        if (opts.onProgress && s % (RNNOISE_FRAME * 200) === 0) opts.onProgress((ci + s / padded.length) / channels.length);
      }
    } finally {
      state.destroy();
    }
    const cleaned48 = padded.subarray(RNNOISE_DELAY, RNNOISE_DELAY + x48.length);
    const cleaned = fs === RNNOISE_RATE ? cleaned48.slice() : resample(cleaned48, RNNOISE_RATE / fs);
    const y = new Float32Array(ch.length);
    for (let i = 0; i < y.length; i++) y[i] = mix * (cleaned[i] ?? 0) + (1 - mix) * ch[i];
    return y;
  });
  return { channels: out, voiceShare: frames ? voiced / frames : 0 };
}

let loading: Promise<() => FrameDenoiser> | null = null;

/** Loads RNNoise in the browser once and returns a state factory. */
export function loadRnnoise(): Promise<() => FrameDenoiser> {
  if (!loading) {
    loading = import("@shiguredo/rnnoise-wasm")
      .then(async ({ Rnnoise }) => {
        const r = await Rnnoise.load();
        if (r.frameSize !== RNNOISE_FRAME) throw new Error(`RNNoise frame size ${r.frameSize}, expected ${RNNOISE_FRAME}.`);
        return () => r.createDenoiseState();
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}
