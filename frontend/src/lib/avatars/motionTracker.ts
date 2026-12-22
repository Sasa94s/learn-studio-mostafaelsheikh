/**
 * What reads a person's motion from a video frame. Reading a recording (motionCapture.ts) and
 * mirroring the camera live (liveMirror.ts) both go through this, so the tracker behind them can
 * be replaced here without changing either. See docs/Motion-Capture.md#the-tracker.
 */
import type { Frame } from "./animationScript";

export interface TrackedFrame {
  /** anim-v1 channels. A part that is not seen is left out, never sent as 0. */
  frame: Frame;
  seen: { face: boolean; hands: boolean; body: boolean };
}

export interface MotionTracker {
  /** Reads the video's current picture. `timeMs` must grow with every call on one tracker. */
  read(video: HTMLVideoElement, timeMs: number): TrackedFrame;
  close(): void;
}

export interface TrackerOptions {
  /** True when the picture is mirrored like a selfie view. The camera's own stream is not. */
  mirrored?: boolean;
}

/** Loads the studio's tracker. Fails with a message that says how to fix it when its models are missing. */
export async function loadMotionTracker(opts: TrackerOptions = {}): Promise<MotionTracker> {
  const { loadLandmarkers, readFrame } = await import("./mediapipeTracker");
  try {
    const lm = await loadLandmarkers();
    return { read: (video, timeMs) => readFrame(lm, video, timeMs, !!opts.mirrored), close: () => lm.close() };
  } catch (e) {
    throw new Error(
      `The motion capture models could not load (${e instanceof Error ? e.message : String(e)}). Run "npm run models:fetch:capture" in frontend/ once, then reload.`
    );
  }
}
