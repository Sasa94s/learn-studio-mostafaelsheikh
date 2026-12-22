/**
 * Motion capture from a video of a person, offline: MediaPipe's face, hand and pose landmarkers
 * (Apache-2.0) read each frame in the browser or the Mac app, and the result becomes an animation
 * script. The library is the pinned npm package, its WebAssembly is copied into
 * public/vendor/mediapipe/wasm, and the three models are fetched once into
 * public/vendor/mediapipe/models with `npm run models:fetch:capture`, so nothing loads from the
 * network while it runs. See docs/Motion-Capture.md.
 */
import type { AnimationScript, AnimationScriptSource } from "@/types/animationScript";
import {
  buildChannels,
  faceChannels,
  handChannels,
  headChannels,
  newScriptId,
  personSide,
  poseChannels,
  type Frame,
} from "./animationScript";

const BASE = (process.env.NEXT_PUBLIC_MEDIAPIPE_WASM_URL || "/vendor/mediapipe/wasm").replace(/\/+$/, "");
const MODELS = (process.env.NEXT_PUBLIC_MEDIAPIPE_MODELS_URL || "/vendor/mediapipe/models").replace(/\/+$/, "");

export const CAPTURE_MODELS = {
  face: "face_landmarker.task",
  hands: "hand_landmarker.task",
  pose: "pose_landmarker_full.task",
} as const;

export interface CaptureOptions {
  /** Frames a second to read, at most; 15 is enough for speech and gestures. */
  sampleFps?: number;
  /** True when the picture is mirrored like a selfie view. Takes are not. */
  mirrored?: boolean;
  /** Length to use when the file does not say (MediaRecorder WebM often reports Infinity). */
  durationMs?: number;
  name?: string;
  source?: Omit<AnimationScriptSource, "name">;
  spokenText?: string;
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
}

interface Landmarkers {
  face: { detectForVideo(v: HTMLVideoElement, t: number): FaceResult };
  hands: { detectForVideo(v: HTMLVideoElement, t: number): HandResult };
  pose: { detectForVideo(v: HTMLVideoElement, t: number): PoseResult };
  close(): void;
}
interface FaceResult {
  faceBlendshapes?: { categories: { categoryName: string; score: number }[] }[];
  facialTransformationMatrixes?: { data: ArrayLike<number> }[];
}
interface HandResult {
  worldLandmarks?: { x: number; y: number; z: number }[][];
  landmarks?: { x: number; y: number; z: number }[][];
  handedness?: { categoryName: string }[][];
  handednesses?: { categoryName: string }[][];
}
interface PoseResult {
  worldLandmarks?: { x: number; y: number; z: number; visibility?: number }[][];
}

async function loadLandmarkers(): Promise<Landmarkers> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL(BASE, window.location.href).href);
  const model = (f: string) => new URL(`${MODELS}/${f}`, window.location.href).href;
  const make = async (delegate: "GPU" | "CPU") => {
    const [face, hands, pose] = await Promise.all([
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: model(CAPTURE_MODELS.face), delegate },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      }),
      vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: model(CAPTURE_MODELS.hands), delegate },
        runningMode: "VIDEO",
        numHands: 2,
      }),
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: model(CAPTURE_MODELS.pose), delegate },
        runningMode: "VIDEO",
        numPoses: 1,
      }),
    ]);
    return {
      face: face as unknown as Landmarkers["face"],
      hands: hands as unknown as Landmarkers["hands"],
      pose: pose as unknown as Landmarkers["pose"],
      close: () => [face, hands, pose].forEach((x) => x.close()),
    };
  };
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

/** Reads one frame into channels. Exported for the live camera preview. */
export function readFrame(lm: Landmarkers, video: HTMLVideoElement, timeMs: number, mirrored: boolean): { frame: Frame; seen: { face: boolean; hands: boolean; body: boolean } } {
  const frame: Frame = {};
  const f = lm.face.detectForVideo(video, timeMs);
  const shapes = f.faceBlendshapes?.[0]?.categories;
  const matrix = f.facialTransformationMatrixes?.[0]?.data;
  if (shapes) Object.assign(frame, faceChannels(shapes));
  if (matrix) Object.assign(frame, headChannels(matrix));
  const h = lm.hands.detectForVideo(video, timeMs);
  const hands = h.worldLandmarks ?? h.landmarks ?? [];
  const sides = h.handedness ?? h.handednesses ?? [];
  hands.forEach((points, i) => {
    const label = sides[i]?.[0]?.categoryName ?? "Left";
    Object.assign(frame, handChannels(points, personSide(label, mirrored)));
  });
  const p = lm.pose.detectForVideo(video, timeMs);
  const world = p.worldLandmarks?.[0];
  if (world) Object.assign(frame, poseChannels(world));
  return { frame, seen: { face: !!shapes, hands: hands.length > 0, body: !!world } };
}

function waitFor(el: HTMLMediaElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = () => {
      el.removeEventListener("error", bad);
      resolve();
    };
    const bad = () => {
      el.removeEventListener(event, ok);
      reject(new Error("The video could not be read."));
    };
    el.addEventListener(event, ok, { once: true });
    el.addEventListener("error", bad, { once: true });
  });
}

/** Seeks and waits until the frame at `seconds` is ready to read. */
async function seekTo(video: HTMLVideoElement, seconds: number): Promise<void> {
  if (Math.abs(video.currentTime - seconds) < 1e-4 && video.readyState >= 2) return;
  const done = waitFor(video, "seeked");
  video.currentTime = seconds;
  await done;
}

/**
 * Steps through the video `sampleFps` times a second (seeking, so it works on a hidden video and
 * on any machine speed) and reads each frame. A recorded WebM often reports no length, so takes
 * pass theirs in `durationMs`.
 */
export async function captureMotionFromVideo(input: Blob | HTMLVideoElement, opts: CaptureOptions = {}): Promise<AnimationScript> {
  const sampleFps = Math.min(30, Math.max(5, opts.sampleFps ?? 15));
  let lm: Landmarkers;
  try {
    lm = await loadLandmarkers();
  } catch (e) {
    throw new Error(
      `The motion capture models could not load (${e instanceof Error ? e.message : String(e)}). Run "npm run models:fetch:capture" in frontend/ once, then reload.`
    );
  }
  const own = !(input instanceof HTMLVideoElement);
  const video = own ? document.createElement("video") : input;
  const url = own ? URL.createObjectURL(input) : null;
  try {
    if (url) {
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      await waitFor(video, "loadeddata");
    }
    const fileMs = Number.isFinite(video.duration) ? video.duration * 1000 : 0;
    const durationMs = Math.round(opts.durationMs || fileMs);
    if (!durationMs) throw new Error("The video's length is unknown.");
    const times: number[] = [];
    const frames: Frame[] = [];
    const counts = { face: 0, hands: 0, body: 0 };
    const step = 1000 / sampleFps;
    const total = Math.floor(durationMs / step) + 1;
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const t = Math.min(durationMs - 1, i * step);
      await seekTo(video, t / 1000);
      const { frame, seen } = readFrame(lm, video, Math.round(t), !!opts.mirrored);
      times.push(Math.round(t));
      frames.push(frame);
      if (seen.face) counts.face++;
      if (seen.hands) counts.hands++;
      if (seen.body) counts.body++;
      opts.onProgress?.((i + 1) / total);
    }
    if (!frames.length) throw new Error("No frames could be read from the video.");
    const n = frames.length;
    return {
      version: 1,
      schema: "anim-v1",
      id: newScriptId(),
      name: (opts.name ?? "Animation script").slice(0, 160),
      createdAt: new Date().toISOString(),
      durationMs: Math.max(durationMs, times[times.length - 1]),
      sampleFps,
      source: { kind: opts.source?.kind ?? "video-file", ...opts.source, name: (opts.name ?? "video").slice(0, 160), width: video.videoWidth, height: video.videoHeight },
      coverage: { face: counts.face / n, hands: counts.hands / n, body: counts.body / n },
      channels: buildChannels(times, frames),
      ...(opts.spokenText ? { spokenText: opts.spokenText.slice(0, 20000) } : {}),
    };
  } finally {
    lm.close();
    if (url) {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    }
  }
}
