/** The 3D character's hands are whole in every shot, with the character in the same place and size. Measured on its real hands. */
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { TalkStyle } from "@/types/cinema";
import { avatarStateAt } from "@/lib/cinema/avatar";
import { TALK_STYLES, posesBySeed } from "@/lib/cinema/talkStyles";
import type { Frame } from "./animationScript";
import { keepHandsIn, type Seen } from "./handsInFrame";
import { roomAround } from "./rigFraming";
import { cameraView } from "./rigPlayer";
import { poseRig, resetRig, type rigModel } from "./rigPose";
import { loadCharacter } from "./testCharacter";

/** One point of a hand's skin in this many. */
const EVERY = 90;
/** The presenter's box in an acted scene. */
const ASPECT = 68 / 101;
/** Shots of the expert's scenes, by the edges of the frame in shares of the box. */
const SHOTS: Record<string, Seen> = {
  wide: { left: -0.8, right: 1.8, top: -0.1, bottom: 1 },
  "close shot": { left: -0.4, right: 1.4, top: 0, bottom: 0.76 },
  "closer shot": { left: -0.2, right: 1.2, top: 0.02, bottom: 0.62 },
  "half of a split frame": { left: 0, right: 1, top: -0.1, bottom: 0.85 },
};

describe("the 3D character's hands in the frame", () => {
  let rig: ReturnType<typeof rigModel>;
  let box: THREE.Box3;
  let hands: THREE.SkinnedMesh[];
  beforeAll(async () => {
    rig = await loadCharacter();
    resetRig(rig);
    box = new THREE.Box3().setFromObject(rig.root, true);
    hands = [];
    rig.root.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh && /^Hand(Left|Right)/.test(o.name)) hands.push(o);
    });
  });

  const pose = (frame: Frame, seen: Seen | null) => {
    poseRig(rig, frame, "upper-body");
    if (seen) keepHandsIn(rig, cameraView(box, "upper-body", ASPECT), seen, box.min.y, box.max.y - box.min.y);
  };
  /** The edges of the hands, in shares of the box. */
  const edges = (): Seen => {
    const view = cameraView(box, "upper-body", ASPECT);
    const p = new THREE.Vector3();
    const out: Seen = { left: 9, right: -9, top: 9, bottom: -9 };
    for (const hand of hands) {
      hand.skeleton.update();
      for (let i = 0; i < hand.geometry.getAttribute("position").count; i += EVERY) {
        hand.localToWorld(hand.getVertexPosition(i, p));
        const near = (view.cameraZ - p.z) / view.dist;
        const x = 0.5 + (p.x - view.x) / near / view.width;
        const y = 0.5 - (p.y - view.y) / near / view.height;
        out.left = Math.min(out.left, x);
        out.right = Math.max(out.right, x);
        out.top = Math.min(out.top, y);
        out.bottom = Math.max(out.bottom, y);
      }
    }
    return out;
  };
  const acting = (style: TalkStyle, sharedMoves: boolean) => {
    const poses = posesBySeed(1, 0, 20_000, style, sharedMoves);
    return (t: number) =>
      avatarStateAt("c", { avatarId: "p", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme", visemes: [], talkStyle: style, sharedMoves, poses, expressions: [], blinkSeed: 7, idleMotionIntensity: 1, frame: "none", groundShadow: false }, t, () => 0.5).channels as Frame;
  };
  const wrists = () => ["LeftHand", "RightHand"].map((n) => rig.bones.get(n)!.getWorldPosition(new THREE.Vector3()));

  const styles = TALK_STYLES.flatMap((style) => [[style, false], [style, true]] as [TalkStyle, boolean][]);

  it.each(styles)("are whole in every shot in the style %s (shared moves: %s)", (style, sharedMoves) => {
    const at = acting(style, sharedMoves);
    for (const [shot, seen] of Object.entries(SHOTS)) {
      const out = { left: 0, right: 0, top: 0, bottom: 0 };
      for (let t = 0; t < 20_000; t += 320) {
        pose(at(t), seen);
        const e = edges();
        out.left = Math.max(out.left, seen.left - e.left);
        out.right = Math.max(out.right, e.right - seen.right);
        out.top = Math.max(out.top, seen.top - e.top);
        out.bottom = Math.max(out.bottom, e.bottom - seen.bottom);
      }
      expect(out, shot).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    }
  });

  it("the check sees the hands that were cut before", () => {
    const cutIn = (shot: string) => {
      let cut = -9;
      for (const [style, sharedMoves] of styles) {
        const at = acting(style, sharedMoves);
        for (let t = 0; t < 20_000; t += 1600) {
          pose(at(t), null);
          cut = Math.max(cut, edges().bottom - SHOTS[shot].bottom);
        }
      }
      return cut;
    };
    expect(cutIn("close shot")).toBeGreaterThan(0.01);
    expect(cutIn("closer shot")).toBeGreaterThan(0.1);
  });

  it("lets a person go out whole when the frame moves past them", () => {
    pose(acting("explainer", false)(3000), null);
    const free = wrists();
    pose(acting("explainer", false)(3000), { left: 0.45, right: 2, top: 0, bottom: 1 });
    wrists().forEach((w, i) => expect(w.distanceTo(free[i])).toBeLessThan(0.01 * (box.max.y - box.min.y)));
  });

  it("changes nothing but the arms, and nothing at all while the hands are inside", () => {
    const at = acting("explainer", false);
    const still = ["Hips", "Spine2", "Head", "LeftArm", "RightArm"];
    const places = (names: string[]) => names.map((n) => rig.bones.get(n)!.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(5)));
    pose(at(3000), null);
    const [body, hand] = [places(still), wrists()];
    pose(at(3000), SHOTS["close shot"]);
    expect(places(still)).toEqual(body);
    pose(at(3000), { left: -5, right: 6, top: -5, bottom: 6 });
    wrists().forEach((w, i) => expect(w.distanceTo(hand[i])).toBeLessThan(1e-3));
  });

  it.each(["explainer", "cartoon-big"] as TalkStyle[])("never makes a hand jump, also while the camera moves in: %s", (style) => {
    const at = acting(style, false);
    const tall = box.max.y - box.min.y;
    const fastest = (seen: (k: number) => Seen | null) => {
      let top = 0;
      let last: THREE.Vector3[] | null = null;
      for (let i = 0; i <= 300; i++) {
        pose(at(2000 + (i * 1000) / 30), seen(i / 300));
        const now = wrists();
        if (last) now.forEach((w, k) => (top = Math.max(top, w.distanceTo(last![k]) / tall)));
        last = now;
      }
      return top;
    };
    const free = fastest(() => null);
    // From the wide shot to a face shot and on, over ten seconds.
    const kept = fastest((k) => ({ left: -0.5, right: 1.5, top: 0, bottom: 1 - 0.7 * k }));
    expect(kept).toBeLessThan(free * 1.3 + 0.01);
  });

  it.each([0.4, 0.68, 1, 1.4, 2])("arms have room in the picture itself, in a box of any shape (%s)", (aspect) => {
    const view = cameraView(box, "upper-body", aspect);
    const room = roomAround("upper-body", aspect);
    const tall = box.max.y - box.min.y;
    expect(((0.5 + room.side) * view.width) / tall).toBeGreaterThanOrEqual(0.549);
    expect((view.y + (0.5 + room.top) * view.height - box.min.y) / tall).toBeGreaterThanOrEqual(1.249);
  });
});
