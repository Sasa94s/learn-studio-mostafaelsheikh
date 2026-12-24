/**
 * Makes the melody of a spoken line wider or flatter. The voice stays the same person's: only how
 * far it rises and falls around its middle changes, and the words keep their times.
 *
 * The narrator copies a calm recording, so a line that should pull the listener in comes out level.
 * Its own rises and falls are in the right places, and this makes more of them (docs/Acted-Scenes.md).
 */
import { decodeWav, encodeWav } from "./voicePreview";

const HOP_SEC = 0.01;
const LOW_HZ = 65;
const HIGH_HZ = 420;
/** How alike two periods must be to count as voice. */
const VOICED = 0.55;
/** A move further than this starts to sound made. */
const MAX_SHIFT = 4;

/** The pitch every 10 ms, in Hz; 0 where there is no voice. */
export function pitchTrack(x: Float32Array, sampleRate: number): Float32Array {
  // The search runs on fewer samples: the pitch is far below them.
  const skip = Math.max(1, Math.floor(sampleRate / 8000));
  const rate = sampleRate / skip;
  const y = new Float32Array(Math.floor(x.length / skip));
  for (let i = 0; i < y.length; i++) {
    let sum = 0;
    for (let k = 0; k < skip; k++) sum += x[i * skip + k];
    y[i] = sum / skip;
  }
  const size = Math.round(rate * 0.032);
  const lo = Math.floor(rate / HIGH_HZ);
  const hi = Math.ceil(rate / LOW_HZ);
  const frames = Math.ceil(x.length / sampleRate / HOP_SEC);
  const raw = new Float32Array(frames);
  const levels = new Float32Array(frames);
  const score = new Float32Array(hi + 2);
  for (let f = 0; f < frames; f++) {
    const from = Math.round(f * HOP_SEC * rate - (size + hi) / 2);
    if (from < 0 || from + size + hi + 1 >= y.length) continue;
    let own = 0;
    for (let k = 0; k < size; k++) own += y[from + k] * y[from + k];
    levels[f] = own;
    if (own < 1e-5 * size) continue;
    let best = 0;
    for (let lag = lo - 1; lag <= hi + 1; lag++) {
      let dot = 0;
      let other = 0;
      for (let k = 0; k < size; k++) {
        const b = y[from + lag + k];
        dot += y[from + k] * b;
        other += b * b;
      }
      score[lag] = dot / Math.sqrt(own * other + 1e-12);
      if (lag >= lo && lag <= hi && score[lag] > best) best = score[lag];
    }
    if (best < VOICED) continue;
    // The shortest lag that is nearly as good: a longer one is two periods taken as one.
    for (let lag = lo; lag <= hi; lag++) {
      if (score[lag] < best * 0.9 || score[lag] < score[lag - 1] || score[lag] < score[lag + 1]) continue;
      const bend = score[lag - 1] - 2 * score[lag] + score[lag + 1];
      raw[f] = rate / (lag + (bend ? (score[lag - 1] - score[lag + 1]) / (2 * bend) : 0));
      break;
    }
  }
  const loudest = levels.reduce((a, b) => Math.max(a, b), 0);
  return raw.map((hz, f) => {
    if (!hz || levels[f] < loudest * 2e-3) return 0;
    const near = Array.from(raw.subarray(Math.max(0, f - 2), f + 3)).filter(Boolean).sort((a, b) => a - b);
    // A lone voiced frame is noise.
    return near.length < 3 ? 0 : near[near.length >> 1];
  });
}

const semitones = (hz: number, from: number) => 12 * Math.log2(hz / from);

/**
 * How many semitones each 10 ms moves by. The voice's middle stays, and what is above or below it
 * goes further. Quiet parts carry on between their neighbours, so nothing jumps.
 */
function movesFor(track: Float32Array, range: number): Float32Array {
  const voiced = Array.from(track).filter(Boolean).sort((a, b) => a - b);
  const moves = new Float32Array(track.length);
  if (voiced.length < 10) return moves;
  const middle = voiced[voiced.length >> 1];
  let last = -1;
  for (let f = 0; f < track.length; f++) {
    if (!track[f]) continue;
    const from = semitones(track[f], middle);
    // An octave away is the tracker's mistake, or a creak at the end of a word.
    moves[f] = Math.abs(from) > 11 ? 0 : Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, from * (range - 1)));
    for (let g = last + 1; g < f; g++) moves[g] = last < 0 ? moves[f] : moves[last] + ((moves[f] - moves[last]) * (g - last)) / (f - last);
    last = f;
  }
  for (let g = last + 1; g < moves.length; g++) moves[g] = moves[last];
  const smooth = new Float32Array(moves.length);
  for (let f = 0; f < moves.length; f++) {
    let sum = 0;
    let n = 0;
    for (let g = Math.max(0, f - 3); g <= Math.min(moves.length - 1, f + 3); g++, n++) sum += moves[g];
    smooth[f] = sum / n;
  }
  return smooth;
}

/**
 * The same speech with its melody `range` times as wide: 1 leaves it, 1.4 is livelier. Each period
 * of the voice is moved closer to or further from the next one (PSOLA), which keeps its colour.
 */
export function withRange(x: Float32Array, sampleRate: number, range: number): Float32Array {
  if (range === 1 || !x.length) return x.slice();
  const track = pitchTrack(x, sampleRate);
  const moves = movesFor(track, range);
  const frameAt = (i: number) => Math.min(track.length - 1, Math.round(i / sampleRate / HOP_SEC));
  const still = Math.round(sampleRate * 0.008);

  // Where each period is: on its strongest peak, and evenly spaced where there is no voice.
  const marks: { at: number; period: number; voiced: boolean }[] = [];
  for (let at = 0; at < x.length; ) {
    const hz = track[frameAt(at)];
    const period = hz ? Math.round(sampleRate / hz) : still;
    const before = marks[marks.length - 1];
    let peak = at;
    if (hz) {
      const reach = before?.voiced ? Math.round(period * 0.15) : Math.round(period / 2);
      for (let i = Math.max(before ? before.at + 1 : 0, at - reach); i <= Math.min(x.length - 1, at + reach); i++) if (x[i] > x[peak]) peak = i;
    }
    marks.push({ at: peak, period, voiced: hz > 0 });
    at = peak + period;
  }

  const out = new Float32Array(x.length);
  const weight = new Float32Array(x.length);
  let m = 0;
  for (let at = marks[0].at; at < x.length; ) {
    while (m + 1 < marks.length && Math.abs(marks[m + 1].at - at) <= Math.abs(marks[m].at - at)) m++;
    const { at: from, period, voiced } = marks[m];
    // A sound without voice is copied where it was: moving it would make it buzz.
    const to = voiced ? Math.round(at) : from;
    for (let k = -period; k <= period; k++) {
      const i = from + k;
      const o = to + k;
      if (i < 0 || i >= x.length || o < 0 || o >= x.length) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / period);
      out[o] += x[i] * w;
      weight[o] += w;
    }
    const next = marks[m + 1];
    if (voiced) at += (next?.voiced ? next.at - from : period) / Math.pow(2, moves[frameAt(at)] / 12);
    else if (next) at = next.at;
    else break;
  }
  for (let i = 0; i < out.length; i++) if (weight[i] > 0.3) out[i] /= weight[i];
  return out;
}

export function wavWithRange(wav: ArrayBuffer, range: number): ArrayBuffer {
  if (range === 1) return wav;
  const { samples, sampleRate } = decodeWav(new Uint8Array(wav));
  return encodeWav(withRange(samples, sampleRate, range), sampleRate).buffer as ArrayBuffer;
}
