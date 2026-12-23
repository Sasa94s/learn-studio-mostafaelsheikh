import { describe, expect, it } from "vitest";
import { kindOfName } from "./autoStyle";
import { stylesFromRecording } from "./autoStyles";
import { KIND_NAMES, freeName, kindOfClip, measureManner, type MannerMeasure } from "./manner";

const RATE = 24000;

/** A voice-like tone: each part is [milliseconds, Hz at its start, Hz at its end]; 0 Hz is quiet. */
function voice(...parts: [number, number, number][]): Float32Array {
  const out: number[] = [];
  let phase = 0;
  for (const [ms, from, to] of parts) {
    const n = Math.round((ms * RATE) / 1000);
    for (let i = 0; i < n; i++) {
      const hz = from + ((to - from) * i) / n;
      phase += (2 * Math.PI * hz) / RATE;
      // Two harmonics on top, as a voice has. The faint hiss is the room.
      out.push((hz ? 0.3 * Math.sin(phase) + 0.15 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase) : 0) + 0.0005 * Math.sin(i * 1.7));
    }
  }
  return Float32Array.from(out);
}

const pcm = (samples: Float32Array) => ({ samples, sampleRate: RATE });

describe("how a clip is spoken", () => {
  it("measures pitch, pauses, speed and a rising end", () => {
    const flat = measureManner(pcm(voice([500, 0, 0], [2000, 110, 110], [1000, 0, 0], [2000, 110, 110], [500, 0, 0])), "واحد اتنين تلاتة أربعة");
    expect(flat.seconds).toBeCloseTo(5, 1);
    expect(flat.pitchHz).toBeGreaterThan(107);
    expect(flat.pitchHz).toBeLessThan(113);
    expect(flat.pitchSpread).toBeLessThan(0.3);
    expect(flat.pauseShare).toBeCloseTo(0.2, 1);
    expect(flat.wordsPerSec).toBeCloseTo(1, 1);
    const rising = measureManner(pcm(voice([3000, 110, 110], [500, 110, 150])), "");
    expect(rising.endRise).toBeGreaterThan(1.2);
  });

  it("finds the kind of Mostafa's six ways of speaking from their measurements", () => {
    const m = (wordsPerSec: number, pauseShare: number, pitchSpread: number, endRise: number): MannerMeasure => ({ seconds: 7, pitchHz: 100, wordsPerSec, pauseShare, pitchSpread, endRise });
    expect(kindOfClip(m(2.58, 0.236, 1.37, -0.07), "")).toBe("calm");
    expect(kindOfClip(m(3.3, 0.06, 1.45, -0.72), "")).toBe("lively");
    expect(kindOfClip(m(3.05, 0.155, 2.09, 1.45), "")).toBe("question");
    expect(kindOfClip(m(2.38, 0.1, 2.37, -0.67), "")).toBe("story");
    expect(kindOfClip(m(3.51, 0.204, 1.31, -0.23), "")).toBe("explain");
    expect(kindOfClip(m(2.56, 0.222, 1.85, -1.73), "")).toBe("explain");
    // The words decide when they are clear.
    expect(kindOfClip(m(3.3, 0.06, 1.45, -0.72), "ليه بيحصل كده؟")).toBe("question");
    expect(kindOfClip(m(3.3, 0.06, 1.45, 0.2), "طب ده بيحصل ليه")).toBe("question");
    expect(kindOfClip(m(3.51, 0.204, 1.31, -1.5), "إزاي نعمل ده هنشوف دلوقتي")).toBe("explain");
  });

  it("gives names that are read back as the same kind, and never one the voice has", () => {
    for (const [kind, name] of Object.entries(KIND_NAMES)) expect(kindOfName(name)).toBe(kind);
    expect(freeName("calm", ["CALM", "Calm 2"])).toBe("Calm 3");
  });
});

describe("ways of speaking from a recording", () => {
  const calm: [number, number, number][] = [[2500, 110, 110], [600, 0, 0], [2500, 110, 110], [2000, 0, 0]];
  const asked: [number, number, number][] = [[5000, 110, 110], [600, 110, 160], [2000, 0, 0]];
  const decode = async () => pcm(voice([500, 0, 0], ...calm, ...asked));

  it("returns a named draft for each delivery, with its words, and marks the ones it may have misheard", async () => {
    const say = async () => "واحد اتنين تلاتة أربعة خمسة ستة سبعة تمانية";
    const drafts = await stylesFromRecording(new Blob([]), { decode, transcribe: say, taken: ["Calm"] });
    expect(drafts.map((d) => d.name).sort()).toEqual(["Asking", "Calm 2"]);
    expect(drafts[0].file.type).toBe("audio/wav");
    expect(drafts[0].text).toBe(await say());
    expect(drafts.some((d) => d.doubtful)).toBe(false);
    let n = 0;
    const misheard = await stylesFromRecording(new Blob([]), { decode, transcribe: async () => (n++ ? "كان فيه مرة واحد راح السوق واشترى حاجات" : "") });
    expect(misheard.map((d) => d.doubtful)).toEqual([false, true]);
    expect(new Set(misheard.map((d) => d.name)).size).toBe(2);
    const sung = await stylesFromRecording(new Blob([]), { decode, transcribe: say, recorded: "singing", taken: ["Singing"] });
    expect(sung.map((d) => d.name)).toEqual(["Singing 2", "Singing 3"]);
  });

  it("says so when there is no clear speech, and stops when asked", async () => {
    await expect(stylesFromRecording(new Blob([]), { decode: async () => pcm(voice([4000, 0, 0])) })).rejects.toThrow(/No clear part/);
    await expect(stylesFromRecording(new Blob([]), { decode, transcribe: async () => "x", signal: AbortSignal.abort() })).rejects.toThrow();
  });
});
