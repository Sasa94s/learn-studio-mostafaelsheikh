/** The studio character's mouth: nothing but its own dark inside may show between the lips. */
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";

import type { Frame } from "./animationScript";
import { avatarStateAt, visemesFromWords } from "@/lib/cinema/avatar";
import { TALK_STYLES } from "@/lib/cinema/talkStyles";
import { posesFromWords } from "@/lib/cinema/talkStyles";
import { poseRig, resetRig, type rigModel } from "./rigPose";
import { loadCharacter } from "./testCharacter";

const SHAPES = ["jawOpen", "mouthSmileLeft", "mouthSmileRight", "mouthFrownLeft", "mouthStretchLeft", "mouthUpperUpLeft", "mouthLowerDownRight", "mouthFunnel", "mouthPucker", "mouthLeft", "mouthClose"];

describe("the character's mouth", () => {
  let rig: ReturnType<typeof rigModel>;
  const mesh = (name: string): THREE.Mesh => {
    let found: THREE.Mesh | undefined;
    rig.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.replace(/_\d+$/, "") === name) found = o; // three.js numbers a mesh named like a bone
    });
    if (!found) throw new Error(`no mesh ${name}`);
    return found;
  };
  /** Every point of a mesh in metres, with one face shape fully on. */
  const points = (name: string, shape?: string): THREE.Vector3[] => {
    const m = mesh(name);
    const pos = m.geometry.getAttribute("position");
    const index = shape === undefined ? undefined : m.morphTargetDictionary?.[shape];
    const by = index === undefined ? undefined : m.geometry.morphAttributes.position?.[index];
    return Array.from({ length: pos.count }, (_, i) => {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i);
      return by ? p.add(new THREE.Vector3().fromBufferAttribute(by, i)) : p;
    });
  };
  beforeAll(async () => {
    rig = await loadCharacter();
    resetRig(rig);
  });

  it("keeps its inside fixed to the lips in every mouth shape, so no gap opens in the corners", () => {
    const head = points("Head");
    const inside = points("MouthInside");
    const pairs = inside.flatMap((p, i) => {
      const k = head.findIndex((q) => q.distanceTo(p) < 1e-5);
      return k < 0 ? [] : [[i, k] as const];
    });
    expect(pairs.length).toBeGreaterThan(40);
    for (const shape of SHAPES) {
      const a = points("MouthInside", shape);
      const b = points("Head", shape);
      expect(Math.max(...pairs.map(([i, k]) => a[i].distanceTo(b[k]))), shape).toBeLessThan(3e-4);
    }
  });
  it("has rows of teeth almost as wide as the lips", () => {
    const width = (list: THREE.Vector3[]) => Math.max(...list.map((p) => p.x)) - Math.min(...list.map((p) => p.x));
    const edge = points("MouthInside");
    expect(width(points("TeethUpper")) / width(edge)).toBeGreaterThan(0.75);
    expect(width(points("TeethLower")) / width(edge)).toBeGreaterThan(0.7);
  });

  type Point = { x: number; y: number; by: number[] };
  /** Places along the lower lip's edge, each with the place of the upper one above it. */
  let lips: { lower: Point; upper: Point }[];
  let width: number;
  beforeAll(() => {
    const head = mesh("Head");
    const rest = head.geometry.getAttribute("position");
    const shapes = head.geometry.morphAttributes.position!;
    const inside = points("MouthInside");
    const edge: Point[] = points("Head").flatMap((p, i) => (inside.some((q) => q.distanceTo(p) < 1e-5) ? [{ x: rest.getX(i), y: rest.getY(i), by: shapes.map((m) => m.getY(i)) }] : []));
    const xs = edge.map((p) => p.x);
    width = Math.max(...xs) - Math.min(...xs);
    const middle = (Math.max(...xs) + Math.min(...xs)) / 2;
    const inner = edge.filter((p) => Math.abs(p.x - middle) < width * 0.3);
    const jaw = head.morphTargetDictionary!.jawOpen;
    const upper = inner.filter((p) => p.by[jaw] >= -1e-3);
    lips = inner.filter((p) => p.by[jaw] < -1e-3).map((lower) => ({ lower, upper: upper.reduce((a, b) => (Math.abs(b.x - lower.x) < Math.abs(a.x - lower.x) ? b : a)) }));
  });
  /** How far the lower lip's edge is above the upper one's, in lip widths, at its worst place. 0: they touch. */
  function crossing(channels: Record<string, number>): number {
    poseRig(rig, channels as Frame, "face");
    const on = mesh("Head").morphTargetInfluences!;
    const y = (p: Point) => p.by.reduce((sum, v, k) => sum + v * on[k], p.y);
    return Math.max(...lips.map(({ lower, upper }) => (y(lower) - y(upper)) / width));
  }

  it("shuts for م and ب without the lower lip going over the upper one", () => {
    expect(lips.length).toBeGreaterThan(4);
    expect(crossing({})).toBeLessThan(0.02);
    expect(crossing({ "face.mouthClose": 1 })).toBeLessThan(0.02);
    // With the jaw open, the same shape still brings the lips together.
    expect(crossing({ "face.jawOpen": 0.5 })).toBeLessThan(-0.05);
    expect(Math.abs(crossing({ "face.jawOpen": 0.5, "face.mouthClose": 1 }))).toBeLessThan(0.05);
  });

  it.each(TALK_STYLES)("keeps the lower lip under the upper one while %s talks", (style) => {
    const words = "تعالى نمشي مع الصفحة خطوة خطوة بابا بيبعت لمامته مبلغ وبيقفل الباب فوق".split(" ").map((text, i) => ({ text, startMs: i * 380, endMs: i * 380 + 340 }));
    const poses = posesFromWords(words, style);
    let worst = { by: -1, at: 0 };
    for (let t = 0; t < 6000; t += 40) {
      const state = avatarStateAt("c", { avatarId: "p", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme", visemes: visemesFromWords(words), talkStyle: style, poses, expressions: [], blinkSeed: 5, idleMotionIntensity: 0.6, frame: "none", groundShadow: false }, t, () => 0.5);
      const by = crossing(state.channels);
      if (by > worst.by) worst = { by, at: t };
    }
    expect(worst.by, `at ${worst.at} ms`).toBeLessThan(0.05);
  });
});
