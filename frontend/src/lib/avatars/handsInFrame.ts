/**
 * Keeps a rigged model's hands whole inside the part of it that is seen. The model, its size, its
 * place and the camera stay as they are: when a pose would put a hand across the edge of the
 * picture, the arm bends a little more and brings the whole hand back in. See
 * docs/Motion-Capture.md#whole-hands.
 */
import * as THREE from "three";
import { aimBone, type RigModel } from "./rigPose";

/** What is seen of a box, in shares of its width and height from its top left. It can go past the box. */
export interface Seen {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The camera's picture: its middle, its size at `dist` from the camera, and where the camera is. */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
  dist: number;
  cameraZ: number;
}

/** All these are in shares of the model's height. The flesh around the finger bones, and air to the edge. */
const PAD = 0.03;
/** The arm starts to give way this much before the edge, so nothing stops suddenly. */
const SOFT = 0.012;
/** Hands with their wrists this close move together, as in a clasp. By the second distance they are apart. */
const TOGETHER = [0.1, 0.2] as const;
/** A raised hand comes this much forward for each step up, to stay off the chest. */
const FORWARD = 0.2;
/** A shot that starts above this shows the face and shoulders only: the arms hang out of it as they are. */
const FACE_SHOT = [0.72, 0.78] as const;
/** A frame's side this close to the middle of the body is moving past the person: the arm goes out with them. */
const PASSING = [0.08, 0.15] as const;
const ROUNDS = 4;

const SIDES = ["Left", "Right"] as const;
const soft = (d: number, k: number) => (d + Math.sqrt(d * d + k * k)) / 2;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

/** Puts the wrist at a place, bending the elbow in the plane it bends in now. */
function reachTo(shoulder: THREE.Object3D, elbow: THREE.Object3D, wrist: THREE.Object3D, to: THREE.Vector3): void {
  const s = at(shoulder);
  const e = at(elbow);
  const w = at(wrist);
  const upper = e.distanceTo(s);
  const fore = w.distanceTo(e);
  const dir = to.clone().sub(s);
  const far = Math.min((upper + fore) * 0.998, Math.max(Math.abs(upper - fore) * 1.05 + 1e-4, dir.length()));
  dir.normalize();
  const bend = e.clone().sub(s);
  bend.addScaledVector(dir, -bend.dot(dir));
  // A straight arm bends with its elbow out and down.
  if (bend.lengthSq() < upper * upper * 1e-4) bend.set(Math.sign(s.x) || 1, -1, -0.3).addScaledVector(dir, -bend.dot(dir));
  bend.normalize();
  const along = (upper * upper + far * far - fore * fore) / (2 * far);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const newElbow = s.clone().addScaledVector(dir, along).addScaledVector(bend, out);
  const newWrist = s.clone().addScaledVector(dir, far);
  aimBone(shoulder, elbow, newElbow.clone().sub(at(shoulder)));
  aimBone(elbow, wrist, newWrist.sub(at(elbow)));
}

/** Moves the hands of a posed model inside what is seen. `tall` is the model's height and `feet` its lowest point. */
export function keepHandsIn(rig: RigModel, view: View, seen: Seen, feet: number, tall: number): void {
  const arms = SIDES.map((S) => {
    const [shoulder, elbow, wrist] = ["Arm", "ForeArm", "Hand"].map((n) => rig.bones.get(`${S}${n}`));
    const hand = [...rig.bones].filter(([name]) => name.startsWith(`${S}Hand`)).map(([, bone]) => bone);
    return shoulder && elbow && wrist ? { shoulder, elbow, wrist, hand } : null;
  }).filter((a) => a !== null);
  if (!arms.length) return;
  const floor = view.y + (0.5 - seen.bottom) * view.height;
  const strength = 1 - smooth(FACE_SHOT[0], FACE_SHOT[1], (floor - feet) / tall);
  if (strength <= 0) return;
  const leftSide = smooth(PASSING[0], PASSING[1], ((0.5 - seen.left) * view.width) / tall);
  const rightSide = smooth(PASSING[0], PASSING[1], ((seen.right - 0.5) * view.width) / tall);
  const pad = PAD * tall;
  const k = SOFT * tall;
  for (let round = 0; round < ROUNDS; round++) {
    const moves = arms.map(({ hand }) => {
      const need = { left: -Infinity, right: -Infinity, top: -Infinity, bottom: -Infinity };
      for (const joint of hand) {
        const p = at(joint);
        // The picture is wider and taller farther from the camera.
        const near = (view.cameraZ - p.z) / view.dist;
        need.left = Math.max(need.left, view.x + (seen.left - 0.5) * view.width * near + pad - p.x);
        need.right = Math.max(need.right, p.x + pad - view.x - (seen.right - 0.5) * view.width * near);
        need.bottom = Math.max(need.bottom, view.y + (0.5 - seen.bottom) * view.height * near + pad - p.y);
        need.top = Math.max(need.top, p.y + pad - view.y - (0.5 - seen.top) * view.height * near);
      }
      return new THREE.Vector3(soft(need.left, k) * leftSide - soft(need.right, k) * rightSide, soft(need.bottom, k) - soft(need.top, k), 0);
    });
    if (arms.length === 2) {
      const apart = at(arms[0].wrist).distanceTo(at(arms[1].wrist)) / tall;
      const one = 1 - smooth(TOGETHER[0], TOGETHER[1], apart);
      const both = Math.max(moves[0].y, moves[1].y);
      for (const m of moves) m.y += (both - m.y) * one;
    }
    arms.forEach(({ shoulder, elbow, wrist }, i) => {
      const move = moves[i].multiplyScalar(strength);
      if (move.lengthSq() < (tall * 1e-4) ** 2) return;
      move.z = Math.max(0, move.y) * FORWARD;
      reachTo(shoulder, elbow, wrist, at(wrist).add(move));
    });
  }
  rig.root.updateMatrixWorld(true);
}
