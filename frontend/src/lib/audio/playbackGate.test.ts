import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followSound, holdPlayback, playClock } from "./playbackGate";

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

  it("follows the sound while it runs, without a jump either way", () => {
    let heard: number | null = 40;
    const start = playClock();
    const release = holdPlayback();
    vi.advanceTimersByTime(800);
    const unfollow = followSound(() => heard);
    release();
    // The page's clock runs fast; the sound decides.
    vi.advanceTimersByTime(1000);
    heard = 940;
    expect(playClock() - start).toBe(900);
    // The speakers went away: the page's clock takes over from the same moment.
    heard = null;
    expect(playClock() - start).toBe(900);
    vi.advanceTimersByTime(50);
    expect(playClock() - start).toBe(950);
    unfollow();
    vi.advanceTimersByTime(50);
    expect(playClock() - start).toBe(1000);
  });
});
