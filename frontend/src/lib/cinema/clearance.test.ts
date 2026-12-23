/**
 * Hands stay out of the head, the body and each other. Measured on the skin of the studio's own
 * character, in the units of arms.ts (an upper arm is 1, about 26 cm).
 */
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";

import { ARKIT_BLENDSHAPES } from "@/lib/avatars/animationScript";
import { poseRig, resetRig, rigModel } from "@/lib/avatars/rigPose";

import { handValues, type HandValues } from "./arms";
import { avatarStateAt } from "./avatar";
import { clearHands } from "./clearance";
import { posesFromWords, TALK_PRESETS, TALK_STYLES } from "./talkStyles";

type Rig = ReturnType<typeof rigModel>;
type Channels = Parameters<typeof poseRig>[1];
interface Depths {
  head: number;
  body: number;
  hands: number;
}

const V3 = THREE.Vector3;
const TURNS = 36;
const RINGS = 18;
const SLICES = 16;
/** One point of a hand's skin in this many. */
const EVERY = 43;

/** The character without its pictures, which Node cannot decode. */
async function loadCharacter(): Promise<Rig> {
  const file = readFileSync("public/brand-kit/derived/models/studio-cartoon.glb");
  const size = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + size).toString());
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const material of json.materials) {
    delete material.pbrMetallicRoughness.baseColorTexture;
    delete material.normalTexture;
  }
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const head = Buffer.from(file.subarray(0, 20));
  const rest = file.subarray(20 + size);
  head.writeUInt32LE(20 + padded.length + rest.length, 8);
  head.writeUInt32LE(padded.length, 12);
  const all = new Uint8Array(Buffer.concat([head, padded, rest]));
  const model = await new GLTFLoader().parseAsync(all.buffer, "");
  return rigModel(model.scene, [...ARKIT_BLENDSHAPES]);
}

/** How deep the hands are in the head, the body and each other; below 0 is clear. */
function depthMeter(rig: Rig): (channels: Channels) => Depths {
  resetRig(rig);
  const mesh = (name: string): THREE.SkinnedMesh => {
    let found: THREE.SkinnedMesh | undefined;
    rig.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name.replace(/_\d+$/, "") === name) found = o as THREE.SkinnedMesh;
    });
    if (!found) throw new Error(`The character has no ${name}`);
    return found;
  };
  const place = (bone: string) => rig.bones.get(bone)!.getWorldPosition(new V3());
  const into = (bone: string) => rig.bones.get(bone)!.matrixWorld.clone().invert();
  const skin = (m: THREE.SkinnedMesh, step: number, keep: (i: number) => boolean = () => true) => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < m.geometry.attributes.position.count; i += step) if (keep(i)) points.push(m.getVertexPosition(i, new V3()).applyMatrix4(m.matrixWorld));
    return points;
  };
  const unit = place("LeftArm").distanceTo(place("LeftForeArm"));
  const around = (x: number, z: number) => Math.floor((Math.atan2(x, z) / Math.PI / 2 + 0.5) * TURNS) % TURNS;

  // The head and hair: how far the skin is from the middle in each direction.
  const middle = new THREE.Box3().setFromPoints(skin(mesh("Head"), 3)).getCenter(new V3()).applyMatrix4(into("Head"));
  const headCell = (d: THREE.Vector3) => Math.min(RINGS - 1, Math.floor((Math.acos(THREE.MathUtils.clamp(d.y / d.length(), -1, 1)) / Math.PI) * RINGS)) * TURNS + around(d.x, d.z);
  const headSkin = new Float32Array(TURNS * RINGS);
  const headIn = into("Head");
  for (const p of [...skin(mesh("Head"), 1), ...skin(mesh("Hair"), 1)]) {
    const d = p.applyMatrix4(headIn).sub(middle);
    headSkin[headCell(d)] = Math.max(headSkin[headCell(d)], d.length());
  }

  // The sweater without its sleeves: how far it is from the middle in each slice.
  const sweater = mesh("Sweater");
  const trunk = sweater.skeleton.bones.map((b) => /Spine|Hips|Neck|Shoulder/.test(b.name));
  const { skinIndex, skinWeight } = sweater.geometry.attributes;
  const isTrunk = (i: number) => [0, 1, 2, 3].reduce((sum, k) => sum + (trunk[skinIndex.getComponent(i, k)] ? skinWeight.getComponent(i, k) : 0), 0) > 0.6;
  const bodyIn = into("Spine2");
  const body = skin(sweater, 1, isTrunk).map((p) => p.applyMatrix4(bodyIn));
  const low = Math.min(...body.map((p) => p.y));
  const tall = Math.max(...body.map((p) => p.y)) - low;
  const centre = 0.09 * unit - place("Spine2").z;
  const bodyCell = (p: THREE.Vector3) => {
    const slice = Math.floor(((p.y - low) / tall) * SLICES * 0.9999);
    return slice < 0 || slice >= SLICES ? -1 : slice * TURNS + around(p.x, p.z - centre);
  };
  const bodySkin = new Float32Array(TURNS * SLICES);
  for (const p of body) bodySkin[bodyCell(p)] = Math.max(bodySkin[bodyCell(p)], Math.hypot(p.x, p.z - centre));

  // The other hand: its bones, each as thick as the skin around it.
  const joints = ["Thumb", "Index", "Middle", "Ring", "Pinky"].flatMap((f) => [["", `${f}1`], [`${f}1`, `${f}2`], [`${f}2`, `${f}3`], [`${f}3`, `${f}4`]]);
  const bonesOf = (side: string) => joints.map(([a, b]) => [place(`${side}Hand${a}`), place(`${side}Hand${rig.bones.has(`${side}Hand${b}`) ? b : a}`)] as const);
  const away = (p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => new THREE.Line3(a, b).closestPointToPoint(p, true, new V3()).distanceTo(p);
  const spread: number[][] = joints.map(() => []);
  const rest = bonesOf("Left");
  for (const p of skin(mesh("HandLeft"), 5)) {
    const far = rest.map(([a, b]) => (a.equals(b) ? p.distanceTo(a) : away(p, a, b)));
    const nearest = far.indexOf(Math.min(...far));
    spread[nearest].push(far[nearest]);
  }
  const thick = spread.map((l) => (l.length ? l.sort((a, b) => a - b)[l.length >> 1] : 0.02 * unit));

  return (channels) => {
    poseRig(rig, channels, "full-body");
    const [headNow, bodyNow] = [into("Head"), into("Spine2")];
    const depth: Depths = { head: -9, body: -9, hands: -9 };
    const near = place("LeftHand").distanceTo(place("RightHand")) < 1.6 * unit;
    for (const [side, other] of [["Left", "Right"], ["Right", "Left"]]) {
      const bones = near ? bonesOf(other) : [];
      for (const p of skin(mesh(`Hand${side}`), EVERY)) {
        const h = p.clone().applyMatrix4(headNow).sub(middle);
        depth.head = Math.max(depth.head, (headSkin[headCell(h)] - h.length()) / unit);
        const b = p.clone().applyMatrix4(bodyNow);
        const cell = bodyCell(b);
        if (cell >= 0) depth.body = Math.max(depth.body, (bodySkin[cell] - Math.hypot(b.x, b.z - centre)) / unit);
        bones.forEach(([from, to], i) => {
          depth.hands = Math.max(depth.hands, (thick[i] - (from.equals(to) ? p.distanceTo(from) : away(p, from, to))) / unit);
        });
      }
    }
    return depth;
  };
}

/** Half a minute of talking, with a long pause in it. */
const WORDS = Array.from({ length: 90 }, (_, i) => ({ text: "x", startMs: i * 330 + (i > 40 ? 1500 : 0), endMs: i * 330 + 280 + (i > 40 ? 1500 : 0) }));

describe("hands clear of the head, the body and each other", () => {
  let measure: (channels: Channels) => Depths;
  beforeAll(async () => {
    measure = depthMeter(await loadCharacter());
  });

  const deepest = (style: (typeof TALK_STYLES)[number], sharedMoves?: true) => {
    const poses = posesFromWords(WORDS, style, sharedMoves);
    const worst: Depths = { head: -9, body: -9, hands: -9 };
    for (let t = 0; t < 30_000; t += 100) {
      const state = avatarStateAt(
        "c",
        { avatarId: "p", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme", visemes: [], talkStyle: style, sharedMoves, poses, expressions: [], blinkSeed: 5, idleMotionIntensity: 0.6, frame: "none", groundShadow: false },
        t,
        () => 0.5,
      );
      const now = measure(state.channels as Channels);
      for (const part of ["head", "body", "hands"] as const) worst[part] = Math.max(worst[part], now[part]);
    }
    return worst;
  };

  it.each(TALK_STYLES)("%s", (style) => {
    const { rest, gestures } = TALK_PRESETS[style];
    const touches = [...rest, ...gestures.flatMap((g) => [g.hand, typeof g.other === "object" ? g.other : g.hand])].some((hand) => hand.touch);
    const worst = deepest(style);
    // A hand laid on something presses in a little; the rest only brush past.
    for (const part of ["head", "body", "hands"] as const) expect(worst[part], part).toBeLessThan(touches ? 0.16 : 0.05);
  });

  it("the meter sees hands that go in: the version before the change has some", () => {
    expect(deepest("cartoon-big", true).body).toBeGreaterThan(0.1);
    expect(deepest("explainer", true).hands).toBeGreaterThan(0.1);
  });
});

describe("clearHands", () => {
  const AHEAD = { pitch: 0, yaw: 0, roll: 0 };
  const at = (out: number, up: number, front: number, touch?: true) => handValues({ at: [out, up, front], palm: [0, 0, -1], shape: "soft", touch });
  const clear = (L: HandValues, R = at(0.6, -1.2, 0.6)) => clearHands({ L, R }, AHEAD, "L");

  it("leaves a hand alone when nothing is near", () => {
    const free = { L: at(0.7, 0.2, 1), R: at(0.6, -1, 0.9) };
    expect(clearHands(free, AHEAD, "L")).toEqual(free);
  });

  it("moves a hand out of the belly and out of the face, and a touch stays closer", () => {
    const belly = clear(at(-0.45, -1, 0.3));
    expect(belly.L.front).toBeGreaterThan(0.6);
    expect(clear(at(-0.45, -1, 0.3, true)).L.front).toBeLessThan(belly.L.front);
    const face = at(-0.5, 0.95, 0.4);
    expect(clear(face).L.front).toBeGreaterThan(face.front + 0.15);
  });

  it("moves two hands on one spot apart, by about the same", () => {
    const both = clear(at(-0.57, -0.6, 1.1), at(-0.57, -0.6, 1.1));
    const apart = Math.hypot(both.L.out + both.R.out + 1.146, both.L.up - both.R.up, both.L.front - both.R.front);
    expect(apart).toBeGreaterThan(0.25);
  });

  it("never jumps: a hand that slides through the body comes out along a smooth path", () => {
    let last = clear(at(0.4, -1, 0.7)).L;
    for (let k = 1; k <= 200; k++) {
      const now = clear(at(0.4 - k * 0.005, -1, 0.7)).L;
      expect(Math.hypot(now.out - last.out, now.up - last.up, now.front - last.front)).toBeLessThan(0.03);
      last = now;
    }
  });
});
