/**
 * Puts a rigged model (glTF with a Mixamo or Ready Player Me skeleton and ARKit blend shapes)
 * in the pose of one animation script frame: face blend shapes, head and neck, spine, arms aimed
 * along the captured directions, finger curls and legs. Only the parts the avatar shows are
 * moved; the others stay in the model's rest pose. Pure three.js math, so it runs in tests and
 * in the export without a screen. See docs/Motion-Capture.md#playing-it-on-a-model.
 */
import * as THREE from "three";
import type { VisibleParts } from "@/types/animationScript";
import { FINGERS, VISIBLE_PARTS, type Frame } from "./animationScript";

/** Bone names without the Mixamo prefix, as Mixamo, Ready Player Me and TalkingHead models use. */
export const RIG_BONES = [
  "Hips",
  "Spine",
  "Spine1",
  "Spine2",
  "Neck",
  "Head",
  ...(["Left", "Right"] as const).flatMap((s) => [
    `${s}Shoulder`,
    `${s}Arm`,
    `${s}ForeArm`,
    `${s}Hand`,
    `${s}UpLeg`,
    `${s}Leg`,
    `${s}Foot`,
    ...["Thumb", "Index", "Middle", "Ring", "Pinky"].flatMap((f) => [1, 2, 3, 4].map((j) => `${s}Hand${f}${j}`)),
  ]),
] as const;

export interface RigModel {
  root: THREE.Object3D;
  bones: Map<string, THREE.Bone>;
  rest: Map<THREE.Bone, THREE.Quaternion>;
  /** ARKit blend shape name (as in the script) to the meshes and indices that carry it. */
  morphs: Map<string, { mesh: THREE.Mesh; index: number }[]>;
}

/** "mixamorig:LeftArm", "mixamorigLeftArm" and "LeftArm" are the same bone. */
export function boneKey(name: string): string {
  return name.replace(/^mixamorig\d*[:_]?/i, "");
}

/** "browDown_L" (some exports) and "browDownLeft" (ARKit) are the same shape. */
export function morphKey(name: string): string {
  return name.replace(/_L$/, "Left").replace(/_R$/, "Right").toLowerCase();
}

/** Shapes a script or the lips may use beside the ones MediaPipe reports: the tongue, which it does not see. */
export const TONGUE_SHAPES = ["tongueOut", "tongueUp"];

/** Finds the bones and blend shapes a model has, and keeps its rest pose. */
export function rigModel(root: THREE.Object3D, arkitNames: readonly string[]): RigModel {
  const bones = new Map<string, THREE.Bone>();
  const rest = new Map<THREE.Bone, THREE.Quaternion>();
  const wanted = new Map(arkitNames.map((n) => [morphKey(n), n]));
  const morphs = new Map<string, { mesh: THREE.Mesh; index: number }[]>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      const key = boneKey(o.name);
      if (!bones.has(key)) bones.set(key, o as THREE.Bone);
      rest.set(o as THREE.Bone, o.quaternion.clone());
    }
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
        const arkit = wanted.get(morphKey(name));
        if (!arkit) continue;
        const list = morphs.get(arkit) ?? [];
        list.push({ mesh, index });
        morphs.set(arkit, list);
      }
    }
  });
  return { root, bones, rest, morphs };
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Quaternion();

function worldPos(o: THREE.Object3D, out = new THREE.Vector3()): THREE.Vector3 {
  return o.getWorldPosition(out);
}

/** Turns a bone by a rotation given in world space, keeping its parent where it is. */
export function rotateBoneWorld(bone: THREE.Object3D, worldRotation: THREE.Quaternion): void {
  const parentQ = bone.parent ? bone.parent.getWorldQuaternion(tmpP) : tmpP.identity();
  // local' = parent^-1 * R * parent * local
  const inv = parentQ.clone().invert();
  bone.quaternion.premultiply(inv.multiply(worldRotation).multiply(parentQ)).normalize();
  bone.updateMatrixWorld(true);
}

function rotateAbout(bone: THREE.Object3D | undefined, axis: THREE.Vector3, angle: number): void {
  if (!bone || !angle) return;
  rotateBoneWorld(bone, tmpQ.clone().setFromAxisAngle(axis, angle));
}

/** Turns a bone so the direction to its child points along `target` (world space). */
export function aimBone(bone: THREE.Object3D | undefined, child: THREE.Object3D | undefined, target: THREE.Vector3): void {
  if (!bone || !child || target.lengthSq() < 1e-8) return;
  const cur = worldPos(child, tmpA).sub(worldPos(bone, tmpB));
  if (cur.lengthSq() < 1e-10) return;
  rotateBoneWorld(bone, new THREE.Quaternion().setFromUnitVectors(cur.normalize(), target.clone().normalize()));
}

/** The body's own axes in world space at rest: the person's left, up and forward (out of the chest). */
export function bodyAxes(rig: RigModel): { left: THREE.Vector3; up: THREE.Vector3; fwd: THREE.Vector3 } {
  const up = new THREE.Vector3(0, 1, 0);
  const l = rig.bones.get("LeftUpLeg") ?? rig.bones.get("LeftArm");
  const r = rig.bones.get("RightUpLeg") ?? rig.bones.get("RightArm");
  let left = new THREE.Vector3(1, 0, 0);
  if (l && r) {
    const d = worldPos(l).sub(worldPos(r));
    d.y = 0;
    if (d.lengthSq() > 1e-8) left = d.normalize();
  }
  const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
  return { left, up, fwd };
}

const val = (f: Frame, k: string): number | undefined => (Number.isFinite(f[k]) ? f[k] : undefined);

/**
 * Turns a hand about its own forearm, whatever the model's rest pose is. With all three at 0 the
 * hand is straight and its thumb is up when the forearm points forward (in front when the arm
 * hangs). `roll` turns the palm up (+) or down and out (-), `pitch` bends the hand back (+) or
 * toward the palm (-), `yaw` bends it toward the thumb (+). Radians.
 */
function turnHand(rig: RigModel, S: "Left" | "Right", fwd: THREE.Vector3, roll: number, pitch: number, yaw: number): void {
  const at = (n: string) => {
    const bone = rig.bones.get(`${S}${n}`);
    return bone ? worldPos(bone) : null;
  };
  const hand = rig.bones.get(`${S}Hand`);
  const [shoulder, elbow, wrist, middle, index, pinky] = ["Arm", "ForeArm", "Hand", "HandMiddle1", "HandIndex1", "HandPinky1"].map(at);
  if (!hand || !shoulder || !elbow || !wrist || !middle || !index || !pinky) return;
  const frameOf = (along: THREE.Vector3, thumb: THREE.Vector3) => {
    const x = along.clone().normalize();
    const y = thumb.clone().addScaledVector(x, -thumb.dot(x)).normalize();
    return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
  };
  const upper = elbow.clone().sub(shoulder).normalize();
  const fore = wrist.clone().sub(elbow).normalize();
  // A bent elbow says where the thumb is; a straight arm does not, so there it is the front.
  const thumb = upper.clone().negate().addScaledVector(fwd, Math.max(0, upper.dot(fore)));
  thumb.addScaledVector(fore, -thumb.dot(fore));
  if (thumb.lengthSq() < 1e-6) return;
  thumb.normalize();
  const palm = new THREE.Vector3().crossVectors(fore, thumb).multiplyScalar(S === "Left" ? 1 : -1);
  const palmTo = palm.clone().multiplyScalar(Math.cos(roll)).addScaledVector(thumb, Math.sin(roll));
  const thumbTo = thumb.clone().multiplyScalar(Math.cos(roll)).addScaledVector(palm, -Math.sin(roll));
  const along = fore.clone().addScaledVector(palmTo, -Math.tan(THREE.MathUtils.clamp(pitch, -1.3, 1.3))).addScaledVector(thumbTo, Math.tan(THREE.MathUtils.clamp(yaw, -1, 1)));
  const now = frameOf(middle.clone().sub(wrist), index.clone().sub(pinky));
  rotateBoneWorld(hand, new THREE.Quaternion().setFromRotationMatrix(frameOf(along, thumbTo).multiply(now.transpose())));
}

/** Puts the model back in its rest pose with every blend shape at 0. */
export function resetRig(rig: RigModel): void {
  for (const [bone, q] of rig.rest) bone.quaternion.copy(q);
  for (const list of rig.morphs.values()) for (const { mesh, index } of list) mesh.morphTargetInfluences![index] = 0;
  rig.root.updateMatrixWorld(true);
}

/** Poses the model for one frame, moving only the parts the avatar shows. */
export function poseRig(rig: RigModel, frame: Frame, visible: VisibleParts): void {
  resetRig(rig);
  const parts = new Set(VISIBLE_PARTS[visible]);
  const b = (n: string) => rig.bones.get(n);
  const { left, up, fwd } = bodyAxes(rig);
  const down = up.clone().negate();

  if (parts.has("face")) {
    for (const [name, list] of rig.morphs) {
      let v = val(frame, `face.${name}`);
      if (v === undefined) continue;
      // mouthClose lifts the lower lip by a whole jaw opening, to meet the upper one while the jaw is
      // open. More of it than of the jaw pushes the lower lip up over the upper one.
      if (name === "mouthClose") v = Math.min(v, val(frame, "face.jawOpen") ?? 0);
      for (const { mesh, index } of list) mesh.morphTargetInfluences![index] = Math.max(0, Math.min(1, v));
    }
  }

  const chest = ["Spine2", "Spine1", "Spine", "Hips"].map(b).find(Boolean);
  const chestRest = chest ? chest.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();

  // Torso: lean (forward +), side (to the person's left +) and twist, shared by the spine bones.
  const spine = ["Spine", "Spine1", "Spine2"].map(b).filter(Boolean) as THREE.Bone[];
  if (parts.has("torso") && spine.length) {
    const lean = val(frame, "body.lean") ?? 0;
    const side = val(frame, "body.side") ?? 0;
    const twist = val(frame, "body.twist") ?? 0;
    for (const bone of spine) {
      rotateAbout(bone, left, lean / spine.length);
      rotateAbout(bone, fwd, -side / spine.length);
      rotateAbout(bone, down, twist / spine.length);
    }
  }

  // The chest's turn from the torso, so the head and arms are aimed in the body's frame.
  const chestTurn = new THREE.Quaternion();
  if (chest) chestTurn.copy(chest.getWorldQuaternion(new THREE.Quaternion())).multiply(chestRest.invert());
  const bLeft = left.clone().applyQuaternion(chestTurn);
  const bUp = up.clone().applyQuaternion(chestTurn);
  const bFwd = fwd.clone().applyQuaternion(chestTurn);
  const bDown = bUp.clone().negate();

  if (parts.has("head")) {
    const pitch = val(frame, "head.pitch") ?? 0;
    const yaw = val(frame, "head.yaw") ?? 0;
    const roll = val(frame, "head.roll") ?? 0;
    const neck = b("Neck");
    const head = b("Head");
    for (const [bone, share] of [
      [neck, head ? 0.35 : 1],
      [head, neck ? 0.65 : 1],
    ] as const) {
      if (!bone) continue;
      rotateAbout(bone, bUp, yaw * share);
      rotateAbout(bone, bLeft, pitch * share);
      rotateAbout(bone, bFwd, roll * share);
    }
  }

  if (parts.has("arms")) {
    for (const [side, S] of [
      ["L", "Left"],
      ["R", "Right"],
    ] as const) {
      const raise = val(frame, `arm.${side}.raise`);
      if (raise === undefined) continue;
      const outward = side === "L" ? bLeft : bLeft.clone().negate();
      const f = val(frame, `arm.${side}.forward`) ?? 0;
      const c = Math.cos(raise);
      const o = val(frame, `arm.${side}.out`) ?? Math.sqrt(Math.max(0, 1 - c * c - f * f));
      const upper = bDown.clone().multiplyScalar(c).addScaledVector(bFwd, f).addScaledVector(outward, o).normalize();
      aimBone(b(`${S}Arm`), b(`${S}ForeArm`), upper);
      const fd = val(frame, `arm.${side}.foreDown`);
      let fore: THREE.Vector3 | null = null;
      if (fd !== undefined) {
        fore = bDown
          .clone()
          .multiplyScalar(fd)
          .addScaledVector(bFwd, val(frame, `arm.${side}.foreForward`) ?? 0)
          .addScaledVector(outward, val(frame, `arm.${side}.foreOut`) ?? 0);
      } else {
        const elbow = val(frame, `arm.${side}.elbow`);
        if (elbow !== undefined) {
          // Older scripts keep only the bend: fold the forearm toward the front.
          const axis = new THREE.Vector3().crossVectors(upper, bFwd);
          fore = axis.lengthSq() > 1e-6 ? upper.clone().applyAxisAngle(axis.normalize(), elbow) : upper.clone();
        }
      }
      if (fore) aimBone(b(`${S}ForeArm`), b(`${S}Hand`), fore);
    }
  }

  if (parts.has("hands")) {
    for (const [side, S] of [
      ["L", "Left"],
      ["R", "Right"],
    ] as const) {
      const turn = ["roll", "pitch", "yaw"].map((k) => val(frame, `hand.${side}.${k}`));
      if (turn.some((v) => v !== undefined)) turnHand(rig, S, bFwd, turn[0] ?? 0, turn[1] ?? 0, turn[2] ?? 0);
    }
    for (const [side, S] of [
      ["L", "Left"],
      ["R", "Right"],
    ] as const) {
      const index1 = b(`${S}HandIndex1`);
      const pinky1 = b(`${S}HandPinky1`);
      if (!index1 || !pinky1) continue;
      for (const finger of FINGERS) {
        const curl = val(frame, `hand.${side}.${finger}.curl`) ?? val(frame, `hand.${side}.fist`);
        if (curl === undefined) continue;
        const F = finger[0].toUpperCase() + finger.slice(1);
        const max = finger === "thumb" ? [0.3, 0.6, 0.7] : [1.3, 1.6, 1.1];
        for (let j = 1; j <= 3; j++) {
          const bone = b(`${S}Hand${F}${j}`);
          const next = b(`${S}Hand${F}${j + 1}`);
          if (!bone || !next) continue;
          const dir = worldPos(next, tmpA).sub(worldPos(bone, tmpB)).normalize();
          const across = worldPos(pinky1).sub(worldPos(index1)).normalize();
          // The palm faces this way for the left hand, the other way for the right.
          const palm = new THREE.Vector3().crossVectors(dir, across).multiplyScalar(side === "L" ? -1 : 1);
          const axis = new THREE.Vector3().crossVectors(dir, palm);
          if (axis.lengthSq() < 1e-8) continue;
          rotateAbout(bone, axis.normalize(), curl * max[j - 1]);
        }
      }
    }
  }

  if (parts.has("legs")) {
    for (const [side, S] of [
      ["L", "Left"],
      ["R", "Right"],
    ] as const) {
      const raise = val(frame, `leg.${side}.raise`);
      if (raise !== undefined) {
        const thigh = down.clone().multiplyScalar(Math.cos(raise)).addScaledVector(fwd, Math.sin(raise));
        aimBone(b(`${S}UpLeg`), b(`${S}Leg`), thigh);
        const knee = val(frame, `leg.${side}.knee`);
        if (knee !== undefined) {
          const axis = new THREE.Vector3().crossVectors(thigh, fwd);
          const shin = axis.lengthSq() > 1e-6 ? thigh.clone().applyAxisAngle(axis.normalize(), -knee) : thigh.clone();
          aimBone(b(`${S}Leg`), b(`${S}Foot`), shin);
        }
      }
    }
  }
  rig.root.updateMatrixWorld(true);
}
