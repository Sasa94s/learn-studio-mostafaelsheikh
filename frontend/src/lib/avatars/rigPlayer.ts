/**
 * Draws a rigged model (.glb) in the pose of an animation script frame, on a transparent canvas,
 * one frame at a time, so the stage preview and the video export show the same picture. Uses
 * three.js directly (MIT), not TalkingHead, because the export needs exact frames and TalkingHead
 * has no arm targets. See docs/Motion-Capture.md#playing-it-on-a-model.
 */
import * as THREE from "three";
import type { VisibleParts } from "@/types/animationScript";
import { ARKIT_BLENDSHAPES, type Frame } from "./animationScript";
import { keepHandsIn, type Seen, type View } from "./handsInFrame";
import { TONGUE_SHAPES, poseRig, resetRig, rigModel, type RigModel } from "./rigPose";
import { FRAMING, WIDTH_SHARE, type Room } from "./rigFraming";
import { DEFAULT_LIGHTING_PRESET, lightDirection, lightingKey, presetLighting, type RigLighting } from "./rigLighting";

const TONE_MAPS = { aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, none: THREE.NoToneMapping } as const;

/** The camera's vertical angle, in degrees. */
const FOV = 22;

/** The camera's picture of a model, given its box at rest, in a view of this shape. */
export function cameraView({ min, max }: THREE.Box3, visible: VisibleParts, aspect: number): View {
  const tall = max.y - min.y || 1;
  const { from, to } = FRAMING[visible];
  // Width from the height, not the rest pose: a T-pose's arm span would zoom the camera out.
  const height = Math.max(tall * (to - from), (tall * WIDTH_SHARE[visible]) / aspect);
  const dist = height / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  // glTF models face +Z, so the camera stands in front of them.
  return { x: (min.x + max.x) / 2, y: min.y + (tall * (from + to)) / 2, width: height * aspect, height, dist, cameraZ: (min.z + max.z) / 2 + dist + (max.z - min.z) / 2 };
}

/**
 * Draws the inside of the head dark. A wide open grin can pull the lips past the model's own mouth
 * lining, and the background would show through the corners. It lies a little behind the skin, or it
 * would draw a dotted line along the nose and the cheek of a turned head.
 */
function lineMouth(rig: RigModel): void {
  for (const { mesh } of rig.morphs.get("jawOpen") ?? []) {
    if (Array.isArray(mesh.material) || mesh.material.side !== THREE.FrontSide) continue;
    const lining = mesh.clone(false);
    lining.material = new THREE.MeshBasicMaterial({ color: 0x2b0f0d, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 8, polygonOffsetUnits: 400 });
    lining.morphTargetInfluences = mesh.morphTargetInfluences;
    mesh.parent?.add(lining);
  }
}

/** Parts that lie behind the skin of the face, by the names models give the mesh or its material. */
const INSIDE = /mouth|teeth|tongue|gum|neck/i;

/**
 * Keeps the parts inside the head behind the skin. A wall of the mouth seen exactly from its edge is
 * narrower than a pixel, and its depth there is only a rough number: it came through the skin as a
 * dotted line from the corner of the mouth to the chin. The offset grows with the slope, so a wall seen
 * from its edge goes back and one that faces the viewer hardly moves. More than one step would also push
 * the edge of a tooth behind the tooth's own back.
 */
export function keepInside(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!INSIDE.test(m.name) && !(INSIDE.test(mesh.name) && !/head|face|skin/i.test(m.name))) continue;
      m.polygonOffset = true;
      m.polygonOffsetFactor = 1;
      m.polygonOffsetUnits = 40;
    }
  });
}

export class RigPlayer {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  private framed: VisibleParts | null = null;
  private view: { w: number; h: number; side: number; top: number } | null = null;
  private box: THREE.Box3;
  private ambient = new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 1);
  private lights = { key: new THREE.DirectionalLight(), fill: new THREE.DirectionalLight(), rim: new THREE.DirectionalLight() };
  private lit = "";

  private constructor(readonly rig: RigModel, width: number, height: number) {
    this.canvas =
      typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width, height }) : new OffscreenCanvas(width, height);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas as HTMLCanvasElement, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setSize(width, height, false);
    this.scene.add(this.ambient);
    for (const l of Object.values(this.lights)) this.scene.add(l, l.target);
    this.scene.add(rig.root);
    keepInside(rig.root);
    lineMouth(rig);
    resetRig(rig);
    this.box = new THREE.Box3().setFromObject(rig.root, true);
    this.setLighting(presetLighting(DEFAULT_LIGHTING_PRESET));
  }

  /** Relights the model: key, fill and rim around its centre, ambient, exposure and tone mapping. */
  setLighting(lighting: RigLighting): void {
    const k = lightingKey(lighting);
    if (k === this.lit) return;
    this.lit = k;
    this.renderer.toneMapping = TONE_MAPS[lighting.toneMapping];
    this.renderer.toneMappingExposure = lighting.exposure;
    // Without tone mapping, exposure still has to brighten or darken the picture.
    const gain = lighting.toneMapping === "none" ? lighting.exposure : 1;
    this.ambient.color.set(lighting.ambient.sky);
    this.ambient.groundColor.set(lighting.ambient.ground);
    this.ambient.intensity = lighting.ambient.intensity * gain;
    const centre = this.box.getCenter(new THREE.Vector3());
    const reach = this.box.getSize(new THREE.Vector3()).length() * 2 || 4;
    for (const name of ["key", "fill", "rim"] as const) {
      const spec = lighting[name];
      const l = this.lights[name];
      const [x, y, z] = lightDirection(spec);
      l.color.set(spec.color);
      l.intensity = spec.intensity * gain;
      l.visible = spec.intensity > 0;
      l.position.set(centre.x + x * reach, centre.y + y * reach, centre.z + z * reach);
      l.target.position.copy(centre);
      l.target.updateMatrixWorld();
    }
  }

  /** Reads a .glb file. Throws a readable error when it is not a usable model. */
  static async load(file: Blob, width = 512, height = 640): Promise<RigPlayer> {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const data = await file.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(data, "");
    const rig = rigModel(gltf.scene, [...ARKIT_BLENDSHAPES, ...TONGUE_SHAPES]);
    if (!rig.bones.has("Head") && rig.morphs.size === 0) {
      throw new Error("This model has no skeleton (Mixamo or Ready Player Me bone names) and no ARKit blend shapes.");
    }
    return new RigPlayer(rig, width, height);
  }

  /** What the model can show: bones found and blend shapes found. */
  get summary(): { bones: number; blendShapes: number; arms: boolean; fingers: boolean } {
    const b = this.rig.bones;
    return {
      bones: b.size,
      blendShapes: this.rig.morphs.size,
      arms: b.has("LeftArm") && b.has("LeftForeArm") && b.has("RightArm"),
      fingers: b.has("LeftHandIndex1") && b.has("LeftHandIndex2"),
    };
  }

  /**
   * The size of the framed view. `room` draws more around it, for arms thrown wide or up.
   * The model stays the same size.
   */
  resize(width: number, height: number, room: Room = { side: 0, top: 0 }): void {
    const view = { w: Math.max(16, Math.round(width)), h: Math.max(16, Math.round(height)) };
    const side = Math.round(view.w * room.side);
    const top = Math.round(view.h * room.top);
    const w = view.w + side * 2;
    const h = view.h + top;
    if (this.canvas.width === w && this.canvas.height === h && this.view?.w === view.w && this.view.h === view.h && this.view.top === top) return;
    this.view = { ...view, side, top };
    this.renderer.setSize(w, h, false);
    this.framed = null;
  }

  private frameCamera(visible: VisibleParts): void {
    if (this.framed === visible) return;
    const view = this.view ?? { w: this.canvas.width, h: this.canvas.height, side: 0, top: 0 };
    const aspect = view.w / view.h;
    const { x, y, cameraZ } = cameraView(this.box, visible, aspect);
    this.camera.aspect = aspect;
    this.camera.position.set(x, y, cameraZ);
    this.camera.lookAt(x, y, cameraZ - 1);
    if (view.side || view.top) this.camera.setViewOffset(view.w, view.h, -view.side, -view.top, this.canvas.width, this.canvas.height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.framed = visible;
  }

  /** Poses the model for a frame and draws it. Hands stay inside `seen`, the part of the view that is on screen. Returns the canvas. */
  render(frame: Frame, visible: VisibleParts, seen?: Seen): HTMLCanvasElement | OffscreenCanvas {
    poseRig(this.rig, frame, visible);
    if (seen && visible !== "face") {
      const { min, max } = this.box;
      const view = this.view ?? { w: this.canvas.width, h: this.canvas.height };
      keepHandsIn(this.rig, cameraView(this.box, visible, view.w / view.h), seen, min.y, max.y - min.y);
    }
    this.frameCamera(visible);
    this.renderer.render(this.scene, this.camera);
    return this.canvas;
  }

  dispose(): void {
    this.rig.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) m?.dispose();
    });
    this.renderer.dispose();
  }
}
