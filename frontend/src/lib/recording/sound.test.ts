import { describe, expect, it } from "vitest";
import { SoundLog, micVerdict, parseSound, phrasesOf, waveform, type MicReading } from "./sound";

const run = (db: number, steps: number) => Array<number>(steps).fill(db);

describe("where someone talks", () => {
  it("finds sentences over the room's noise and joins the gaps inside them", () => {
    const db = [...run(-60, 20), ...run(-20, 20), ...run(-58, 4), ...run(-22, 16), ...run(-60, 30), ...run(-25, 20)];
    expect(phrasesOf(db)).toEqual([{ startMs: 1000, endMs: 3000 }, { startMs: 4500, endMs: 5500 }]);
  });
  it("does not call a knock or a silent room speech", () => {
    expect(phrasesOf([...run(-60, 40), -10, ...run(-60, 40), ...run(-20, 10)])).toEqual([{ startMs: 4050, endMs: 4550 }]);
    expect(phrasesOf(run(-70, 100))).toEqual([]);
  });
});

describe("the microphone check", () => {
  const readings = (voice: number, room: number, peakOver = 10): MicReading[] =>
    Array.from({ length: 60 }, (_, i) => {
      const rmsDb = i % 4 === 0 ? room : voice;
      return { atMs: i * 100, rmsDb, peakDb: Math.min(0, rmsDb + peakOver) };
    });
  it("says what is wrong in one word", () => {
    expect(micVerdict([], 0)).toBe("waiting");
    expect(micVerdict(readings(-100, -100), 6000)).toBe("silent");
    expect(micVerdict(readings(-25, -65), 6000)).toBe("good");
    expect(micVerdict(readings(-45, -70), 6000)).toBe("quiet");
    expect(micVerdict(readings(-6, -60), 6000)).toBe("loud");
    expect(micVerdict(readings(-25, -38), 6000)).toBe("noisy");
  });
});

it("logs the level over time and draws it", () => {
  const log = new SoundLog();
  for (let t = 0; t < 1000; t += 20) log.add(t, t < 500 ? 0 : 0.5);
  const sound = parseSound(JSON.parse(JSON.stringify(log.finish())))!;
  const [quiet, loud] = waveform(sound, 1000, 2);
  expect(quiet).toBeLessThan(0.1);
  expect(loud).toBeGreaterThan(0.8);
  expect(parseSound({ version: 2 })).toBeNull();
});
