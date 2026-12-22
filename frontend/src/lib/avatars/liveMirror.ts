/**
 * Mirrors the camera on an avatar live: each camera picture goes through the motion tracker and
 * comes out as a steadied frame that a rigged model or a kit Cartoon picture can play at once.
 * Nothing is recorded or sent anywhere. See docs/Motion-Capture.md#live-from-the-camera.
 */
import type { Frame } from "./animationScript";
import type { MotionTracker, TrackedFrame } from "./motionTracker";

/** How fast a value follows, as a time constant in ms: lips and eyelids fast, the body calmly. */
const FOLLOW_MS = { face: 35, blink: 15, head: 80, hand: 70, arm: 100, body: 140, leg: 140 } as const;
/** How long a part that went out of sight keeps its last pose before it eases back to rest. */
const HOLD_MS = 400;
const FORGET_MS = 1500;

function followMs(channel: string): number {
  if (channel.startsWith("face.eyeBlink")) return FOLLOW_MS.blink;
  return FOLLOW_MS[channel.slice(0, channel.indexOf(".")) as keyof typeof FOLLOW_MS] ?? 80;
}

/** Steadies the tracker's frames. Pure apart from its own memory, so it is tested without a camera. */
export class FrameFollower {
  private values = new Map<string, { v: number; seenAt: number }>();
  private lastMs: number | null = null;

  push(frame: Frame, nowMs: number): Frame {
    const dt = this.lastMs === null ? 0 : Math.max(0, nowMs - this.lastMs);
    this.lastMs = nowMs;
    for (const [k, target] of Object.entries(frame)) {
      if (!Number.isFinite(target)) continue;
      const cur = this.values.get(k);
      if (!cur) this.values.set(k, { v: target, seenAt: nowMs });
      else {
        cur.v += (target - cur.v) * (1 - Math.exp(-dt / followMs(k)));
        cur.seenAt = nowMs;
      }
    }
    const out: Frame = {};
    for (const [k, c] of this.values) {
      const gone = nowMs - c.seenAt;
      if (gone > FORGET_MS) {
        this.values.delete(k);
        continue;
      }
      // Face, head and torso rest at 0. Arms and hands have no rest value here, so they hold.
      if (gone > HOLD_MS && /^(face|head|body)\./.test(k)) c.v *= Math.exp(-dt / 250);
      out[k] = c.v;
    }
    return out;
  }
}

export interface LiveMirrorState {
  frame: Frame;
  seen: TrackedFrame["seen"];
  /** Pictures read in the last second. */
  fps: number;
}

export interface LiveMirror {
  stop(): void;
}

/** Reads the playing video until stopped. Reading errors stop it and go to `onError`. */
export function startLiveMirror(
  video: HTMLVideoElement,
  tracker: MotionTracker,
  onState: (s: LiveMirrorState) => void,
  onError: (e: Error) => void,
  clock: { now(): number; next(cb: () => void): number; cancel(id: number): void } = {
    now: () => performance.now(),
    next: (cb) => requestAnimationFrame(cb),
    cancel: (id) => cancelAnimationFrame(id),
  }
): LiveMirror {
  const follower = new FrameFollower();
  const reads: number[] = [];
  let lastPicture = -1;
  let lastRead = -1;
  let stopped = false;
  let id = 0;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clock.cancel(id);
    tracker.close();
  };
  const tick = () => {
    if (stopped) return;
    // The camera is slower than the screen: read each of its pictures once.
    if (video.readyState >= 2 && video.currentTime !== lastPicture) {
      lastPicture = video.currentTime;
      const now = Math.max(lastRead + 1, Math.round(clock.now()));
      lastRead = now;
      try {
        const { frame, seen } = tracker.read(video, now);
        reads.push(now);
        while (reads[0] <= now - 1000) reads.shift();
        onState({ frame: follower.push(frame, now), seen, fps: reads.length });
      } catch (e) {
        stop();
        onError(e instanceof Error ? e : new Error(String(e)));
        return;
      }
    }
    id = clock.next(tick);
  };
  id = clock.next(tick);
  return { stop };
}
