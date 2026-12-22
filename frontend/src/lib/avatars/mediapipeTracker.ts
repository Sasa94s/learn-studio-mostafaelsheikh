/**
 * The motion tracker made of MediaPipe's face, hand and pose landmarkers (Apache-2.0), offline.
 * The library is the pinned npm package, its WebAssembly is copied into
 * public/vendor/mediapipe/wasm, and the three models are fetched once into
 * public/vendor/mediapipe/models with `npm run models:fetch:capture`, so nothing loads from the
 * network while it runs. Used through motionTracker.ts. See docs/Motion-Capture.md.
 */
import { faceChannels, handChannels, headChannels, personSide, poseChannels, type Frame } from "./animationScript";
import type { TrackedFrame } from "./motionTracker";

const BASE = (process.env.NEXT_PUBLIC_MEDIAPIPE_WASM_URL || "/vendor/mediapipe/wasm").replace(/\/+$/, "");
const MODELS = (process.env.NEXT_PUBLIC_MEDIAPIPE_MODELS_URL || "/vendor/mediapipe/models").replace(/\/+$/, "");

export const CAPTURE_MODELS = {
  face: "face_landmarker.task",
  hands: "hand_landmarker.task",
  pose: "pose_landmarker_full.task",
} as const;

export interface Landmarkers {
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

export async function loadLandmarkers(): Promise<Landmarkers> {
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

/** Reads one picture into channels. */
export function readFrame(lm: Landmarkers, video: HTMLVideoElement, timeMs: number, mirrored: boolean): TrackedFrame {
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
