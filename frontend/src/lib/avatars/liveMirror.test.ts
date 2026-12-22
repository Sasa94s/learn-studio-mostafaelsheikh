import { describe, expect, it } from "vitest";
import { FrameFollower, startLiveMirror, type LiveMirrorState } from "./liveMirror";
import type { MotionTracker } from "./motionTracker";

describe("FrameFollower", () => {
  it("steadies jumps, faster for eyelids than for the body", () => {
    const f = new FrameFollower();
    f.push({ "face.eyeBlinkLeft": 0, "body.side": 0 }, 0);
    const out = f.push({ "face.eyeBlinkLeft": 1, "body.side": 1 }, 33);
    expect(out["face.eyeBlinkLeft"]).toBeGreaterThan(0.85);
    expect(out["body.side"]).toBeLessThan(0.3);
    let last = out;
    for (let t = 66; t < 1500; t += 33) last = f.push({ "face.eyeBlinkLeft": 1, "body.side": 1 }, t);
    expect(last["body.side"]).toBeCloseTo(1, 2);
  });

  it("holds a part that goes out of sight, then lets go", () => {
    const f = new FrameFollower();
    f.push({ "head.yaw": 0.4, "arm.L.raise": 1 }, 0);
    expect(f.push({}, 300)["head.yaw"]).toBe(0.4);
    expect(f.push({}, 700)["head.yaw"]).toBeLessThan(0.1);
    expect(f.push({}, 1400)["arm.L.raise"]).toBe(1);
    expect(f.push({}, 1600)).toEqual({});
  });

  it("ignores values that are not numbers", () => {
    expect(new FrameFollower().push({ "head.yaw": Number.NaN }, 0)).toEqual({});
  });
});

describe("startLiveMirror", () => {
  function setup(read: MotionTracker["read"]) {
    const video = { readyState: 4, currentTime: 0 };
    let queued: (() => void) | null = null;
    let now = 0;
    let closed = 0;
    const states: LiveMirrorState[] = [];
    const errors: Error[] = [];
    const mirror = startLiveMirror(
      video as unknown as HTMLVideoElement,
      { read, close: () => void closed++ },
      (s) => states.push(s),
      (e) => errors.push(e),
      { now: () => now, next: (cb) => ((queued = cb), 1), cancel: () => (queued = null) }
    );
    const step = (ms: number, picture: boolean) => {
      now += ms;
      if (picture) video.currentTime += ms / 1000;
      const cb = queued;
      queued = null;
      cb?.();
    };
    return { step, states, errors, mirror, closed: () => closed };
  }
  const seen = { face: true, hands: false, body: false };

  it("reads each camera picture once, with a growing time", () => {
    const times: number[] = [];
    const s = setup((_v, t) => (times.push(t), { frame: { "face.jawOpen": 0.5 }, seen }));
    s.step(16, true);
    s.step(16, false);
    s.step(0, true);
    s.step(0.2, true);
    expect(times.length).toBe(2);
    expect(times[1]).toBeGreaterThan(times[0]);
    expect(s.states[0]).toEqual({ frame: { "face.jawOpen": 0.5 }, seen, fps: 1 });
    s.mirror.stop();
    s.mirror.stop();
    s.step(16, true);
    expect(times.length).toBe(2);
    expect(s.closed()).toBe(1);
  });

  it("stops and says why when reading fails", () => {
    const s = setup(() => {
      throw new Error("lost the GPU");
    });
    s.step(16, true);
    expect(s.errors.map((e) => e.message)).toEqual(["lost the GPU"]);
    expect(s.closed()).toBe(1);
  });
});
