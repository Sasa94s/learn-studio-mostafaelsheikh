import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdPlayback, playClock } from "./playbackGate";

describe("the playheads' time", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["performance"] }));
  afterEach(() => void vi.useRealTimers());

  it("stands still while the sound is prepared, whether or not a frame is drawn", () => {
    const start = playClock();
    vi.advanceTimersByTime(100);
    const [a, b] = [holdPlayback(), holdPlayback()];
    vi.advanceTimersByTime(3000);
    a();
    a();
    vi.advanceTimersByTime(500);
    expect(playClock() - start).toBe(100);
    b();
    // The next frame comes 2.5 s late and still counts all of it.
    vi.advanceTimersByTime(2500);
    expect(playClock() - start).toBe(2600);
  });
});
