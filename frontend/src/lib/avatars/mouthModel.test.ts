/** The studio character's mouth: nothing but its own dark inside may show between the lips. */
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";

import type { Frame } from "./animationScript";
import { avatarStateAt, channelsWithMood } from "@/lib/cinema/avatar";
import { visemesFromWords } from "@/lib/cinema/lips";
import { TALK_STYLES, posesFromWords } from "@/lib/cinema/talkStyles";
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

  /** What a viewer sees of the mouth, in widths of the resting mouth. */
  interface Look { gap: number; wide: number; upperRed: number; lowerRed: number; tongue: number; teeth: number }
  let look: (channels: Record<string, number>) => Look;
  beforeAll(() => {
    const head = mesh("Head");
    const at = head.geometry.getAttribute("position");
    const shapes = head.geometry.morphAttributes.position!;
    const inside = points("MouthInside");
    const all = points("Head");
    const edge = all.flatMap((p, i) => (inside.some((q) => q.distanceTo(p) < 1e-5) ? [i] : []));
    const place = (i: number, axis: "getX" | "getY") => {
      const on = head.morphTargetInfluences!;
      return shapes.reduce((sum, m, k) => sum + m[axis](i) * on[k], at[axis](i));
    };
    const middle = edge.reduce((s, i) => s + at.getX(i), 0) / edge.length;
    const jaw = shapes[head.morphTargetDictionary!.jawOpen];
    const centre = edge.filter((i) => Math.abs(at.getX(i) - middle) < width * 0.12);
    const lower = centre.filter((i) => jaw.getY(i) < -1e-3);
    const upper = centre.filter((i) => jaw.getY(i) >= -1e-3);
    // The outer edge of each lip's red: the skin straight above and below, on the front of the face.
    const front = Math.max(...edge.map((i) => at.getZ(i)));
    const seam = lower.reduce((s, i) => s + at.getY(i), 0) / lower.length;
    const skin = (from: number, to: number) =>
      all.flatMap((p, i) => (Math.abs(p.x - middle) < width * 0.12 && p.z > front - 0.004 && p.y - seam > from * width && p.y - seam < to * width ? [i] : []));
    const above = skin(0.08, 0.16);
    const below = skin(-0.22, -0.12);
    const mean = (list: number[]) => list.reduce((s, i) => s + place(i, "getY"), 0) / list.length;
    const lowest = (name: string) => {
      const m = mesh(name);
      const pos = m.geometry.getAttribute("position");
      const by = m.geometry.morphAttributes.position ?? [];
      const on = m.morphTargetInfluences!;
      const y = (i: number) => by.reduce((sum, v, k) => sum + v.getY(i) * on[k], pos.getY(i));
      const z = (i: number) => by.reduce((sum, v, k) => sum + v.getZ(i) * on[k], pos.getZ(i));
      const list = Array.from({ length: pos.count }, (_, i) => i).filter((i) => Math.abs(pos.getX(i) - middle) < width * 0.1);
      return { low: Math.min(...list.map(y)), high: Math.max(...list.map(y)), front: Math.max(...list.map(z)) };
    };
    const rest = { tongue: 0 };
    look = (channels) => {
      poseRig(rig, channels as Frame, "face");
      const xs = edge.map((i) => place(i, "getX"));
      const up = mean(upper);
      const low = mean(lower);
      const teeth = lowest("TeethUpper");
      const tongue = lowest("Tongue");
      return {
        gap: (up - low) / width,
        wide: (Math.max(...xs) - Math.min(...xs)) / width,
        upperRed: (mean(above) - up) / width,
        lowerRed: (low - mean(below)) / width,
        // How far the tongue is up from the floor of the mouth, and out.
        tongue: (tongue.high - low) / width + (tongue.front - rest.tongue) / width,
        teeth: (up - Math.max(teeth.low, low)) / width,
      };
    };
    rest.tongue = (look({}), lowest("Tongue").front);
  });

  /** Each letter in the middle of a word, said at a usual pace, with what must be seen of it. */
  const words: [letter: string, word: string, sound: string, seen: (now: Look, rest: Look) => boolean][] = [
    ["ب", "كباب", "MBP", (n, r) => n.gap < r.gap + 0.03 && n.lowerRed < r.lowerRed * 0.75],
    ["م", "سمك", "MBP", (n, r) => n.gap < r.gap + 0.03 && n.lowerRed < r.lowerRed * 0.75],
    ["ف", "تفاح", "FV", (n, r) => n.teeth > 0.04 && n.lowerRed < r.lowerRed * 0.75],
    ["و", "صوره", "U", (n) => n.wide < 0.75 && n.gap > 0.02],
    ["س", "رسمه", "S", (n) => n.teeth > 0.05 && n.gap > 0.08 && n.wide > 0.98],
    ["ث", "الثانية", "S", (n) => n.teeth > 0.05 && n.gap > 0.08 && n.wide > 0.98],
    ["ش", "رشه", "CH", (n) => n.teeth > 0.05 && n.gap > 0.08 && n.wide < 0.9],
    ["ه", "نهار", "H", (n) => n.gap > 0.12],
    ["ح", "نحل", "H", (n) => n.gap > 0.12],
    ["خ", "نخله", "K", (n) => n.gap > 0.08],
    ["ك", "شكل", "K", (n) => n.gap > 0.08],
    ["ل", "قلم", "L", (n) => n.tongue > 0.05],
    ["ت", "كتير", "L", (n) => n.tongue > 0.05],
  ];
  const JAW_ONLY = ["puppet", "robot"];
  const speech = (style: (typeof TALK_STYLES)[number], word: string, sharedMoves: boolean) => {
    const said = ["يا", word, "تاني"].map((text, i) => ({ text, startMs: 300 + i * 420, endMs: 300 + i * 420 + 400 }));
    const visemes = visemesFromWords(said);
    const data = { avatarId: "p", audioClipId: "a", audioClipIds: ["a"], lipSyncMode: "viseme" as const, visemes, ...(style === "natural" ? {} : { talkStyle: style, poses: posesFromWords(said, style, sharedMoves), ...(sharedMoves ? { sharedMoves } : {}) }), expressions: [{ startMs: 0, endMs: 3000, mood: "happy" as const, intensity: 1 }], blinkSeed: 5, idleMotionIntensity: 0.6, frame: "none" as const, groundShadow: false };
    return { visemes, frame: (t: number) => channelsWithMood(avatarStateAt("c", data, t, () => 0.5)) };
  };

  it.each(TALK_STYLES)("shows every letter on the lips while %s talks", (style) => {
    const rest = look({});
    for (const shared of style === "natural" ? [false] : [false, true])
      for (const [letter, word, sound, seen] of words) {
        // A puppet has only a jaw: the letters made by the lips are all it can add.
        if (JAW_ONLY.includes(style) && sound !== "MBP" && sound !== "FV") continue;
        const { visemes, frame } = speech(style, word, shared);
        const k = visemes.findIndex((v) => v.shape === sound && v.timeMs > 600 && v.timeMs < 1150);
        expect(k, `${letter} in ${word}`).toBeGreaterThan(-1);
        // At 30 pictures a second, whichever moment the first one falls on.
        for (const phase of [0, 11, 22]) {
          let shown = 0;
          const looks: string[] = [];
          for (let t = 500 + phase; t < 1250; t += 1000 / 30) {
            if (t < visemes[k].timeMs - 60 || t > visemes[k + 1].timeMs + 60) continue;
            const now = look(frame(t));
            looks.push(`${Math.round(t)}: ${Object.entries(now).map(([a, b]) => `${a} ${b.toFixed(2)}`).join(" ")}`);
            if (seen(now, rest)) shown++;
          }
          expect(shown, `${letter} in ${word}${shared ? " (shared moves)" : ""}\nrest ${JSON.stringify(rest)}\n${looks.join("\n")}`).toBeGreaterThan(0);
        }
      }
  });
});
