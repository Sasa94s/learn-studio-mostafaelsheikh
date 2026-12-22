import { describe, expect, it } from "vitest";
import type { AnimationScript } from "@/types/animationScript";
import { createMediaStore, memoryBackend } from "@/lib/media/localStore";
import {
  VISIBLE_PARTS,
  buildChannels,
  faceChannels,
  forVisibleParts,
  handChannels,
  headChannels,
  keyframeCount,
  parseAnimationScript,
  partOf,
  personSide,
  poseChannels,
  reduceKeyframes,
  sampleScript,
  validateAnimationScript,
  valueAt,
  type Vec3,
} from "./animationScript";
import { deleteScript, listScripts, loadScript, parseScriptIndex, saveScript, talkingHeadValues } from "./animationLibrary";
import { normalizePersona, defaultPersona } from "./persona";

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** A person facing the camera, standing, arms down (MediaPipe world: y down, -z toward camera). */
function standing(): (Vec3 & { visibility: number })[] {
  const pts = Array.from({ length: 33 }, () => ({ ...v(0, 0, 0), visibility: 1 }));
  const set = (i: number, p: Vec3) => (pts[i] = { ...p, visibility: 1 });
  set(11, v(0.2, -0.5, 0)); // left shoulder, on the image's right
  set(12, v(-0.2, -0.5, 0));
  set(13, v(0.22, -0.2, 0));
  set(14, v(-0.22, -0.2, 0));
  set(15, v(0.22, 0.05, 0));
  set(16, v(-0.22, 0.05, 0));
  set(23, v(0.1, 0, 0));
  set(24, v(-0.1, 0, 0));
  set(25, v(0.1, 0.45, 0));
  set(26, v(-0.1, 0.45, 0));
  set(27, v(0.1, 0.9, 0));
  set(28, v(-0.1, 0.9, 0));
  return pts;
}

function script(channels: AnimationScript["channels"]): AnimationScript {
  return {
    version: 1,
    schema: "anim-v1",
    id: "anim_test",
    name: "Test",
    createdAt: "2026-12-22T09:00:00.000Z",
    durationMs: 2000,
    sampleFps: 15,
    source: { kind: "video-file", name: "test.webm" },
    coverage: { face: 1, hands: 0.5, body: 1 },
    channels,
  };
}

describe("animation script channels", () => {
  it("names each channel's body part", () => {
    expect(partOf("face.jawOpen")).toBe("face");
    expect(partOf("head.yaw")).toBe("head");
    expect(partOf("hand.L.index.curl")).toBe("hands");
    expect(partOf("arm.R.raise")).toBe("arms");
    expect(partOf("body.lean")).toBe("torso");
    expect(partOf("leg.L.knee")).toBe("legs");
    expect(partOf("tail.wag")).toBeNull();
  });

  it("keeps the ARKit blendshapes and drops the neutral one", () => {
    const f = faceChannels([
      { categoryName: "_neutral", score: 0.9 },
      { categoryName: "jawOpen", score: 0.4 },
      { categoryName: "eyeBlinkLeft", score: 0.8 },
    ]);
    expect(f).toEqual({ "face.jawOpen": 0.4, "face.eyeBlinkLeft": 0.8 });
  });

  it("reads a head turn from the transformation matrix", () => {
    const yaw = 0.3;
    // Rotation about y, column-major.
    const m = [Math.cos(yaw), 0, -Math.sin(yaw), 0, 0, 1, 0, 0, Math.sin(yaw), 0, Math.cos(yaw), 0, 0, 0, -40, 1];
    const h = headChannels(m);
    expect(h["head.yaw"]).toBeCloseTo(yaw, 5);
    expect(h["head.pitch"]).toBeCloseTo(0, 5);
    expect(h["head.roll"]).toBeCloseTo(0, 5);
  });

  it("reads a standing pose as upright with arms down", () => {
    const f = poseChannels(standing());
    expect(f["body.lean"]).toBeCloseTo(0, 3);
    expect(f["body.side"]).toBeCloseTo(0, 3);
    expect(f["body.twist"]).toBeCloseTo(0, 3);
    expect(f["arm.L.raise"]).toBeLessThan(0.15);
    expect(f["arm.R.elbow"]).toBeLessThan(0.1);
    expect(f["leg.L.knee"]).toBeCloseTo(0, 3);
  });

  it("sees a lean toward the camera, a tilt to the left and a raised arm", () => {
    const p = standing();
    for (const i of [11, 12, 13, 14, 15, 16]) p[i] = { ...p[i], z: p[i].z - 0.15 };
    expect(poseChannels(p)["body.lean"]).toBeGreaterThan(0.2);

    const t = standing();
    for (const i of [11, 12]) t[i] = { ...t[i], x: t[i].x + 0.15 };
    expect(poseChannels(t)["body.side"]).toBeGreaterThan(0.2);

    const a = standing();
    a[13] = { ...a[13], x: 0.5, y: -0.5 }; // left elbow out to the side at shoulder height
    expect(poseChannels(a)["arm.L.raise"]).toBeCloseTo(Math.PI / 2, 1);
  });

  it("skips arms it cannot see", () => {
    const p = standing();
    p[13] = { ...p[13], visibility: 0.1 };
    const f = poseChannels(p);
    expect(f["arm.L.raise"]).toBeUndefined();
    expect(f["arm.R.raise"]).toBeDefined();
  });

  it("tells an open hand from a fist", () => {
    // Open: every finger a straight line out from the wrist.
    const open: Vec3[] = [v(0, 0, 0)];
    const fist: Vec3[] = [v(0, 0, 0)];
    for (let f = 0; f < 5; f++) {
      const x = (f - 2) * 0.02;
      for (let j = 1; j <= 4; j++) open.push(v(x * j, j * 0.03, 0));
      // Fist: each joint folds back.
      fist.push(v(x, 0.03, 0), v(x, 0.05, 0.02), v(x, 0.04, 0.04), v(x, 0.02, 0.03));
    }
    expect(handChannels(open, "L")["hand.L.fist"]).toBeLessThan(0.15);
    expect(handChannels(fist, "R")["hand.R.fist"]).toBeGreaterThan(0.5);
    expect(handChannels(open.slice(0, 10), "L")).toEqual({});
  });

  it("turns MediaPipe's mirrored hand label into the person's side", () => {
    expect(personSide("Left", false)).toBe("R");
    expect(personSide("Right", false)).toBe("L");
    expect(personSide("Left", true)).toBe("L");
  });
});

describe("animation script keyframes", () => {
  it("keeps only the keyframes a straight line cannot draw", () => {
    const t = Array.from({ length: 11 }, (_, i) => i * 100);
    const line = reduceKeyframes(t, t.map((x) => x / 1000), 0.01);
    expect(line.t).toEqual([0, 1000]);
    const tri = reduceKeyframes(t, t.map((x) => (x <= 500 ? x / 500 : (1000 - x) / 500)), 0.01);
    expect(tri.t).toEqual([0, 500, 1000]);
  });

  it("builds channels, fills short gaps and drops ones barely seen", () => {
    const times = Array.from({ length: 30 }, (_, i) => i * 66);
    const frames = times.map((_, i) => ({
      "face.jawOpen": i % 2 ? 0.6 : 0.1,
      ...(i === 5 ? {} : { "head.yaw": 0.2 }),
      ...(i === 3 ? { "arm.L.raise": 1 } : {}),
      "tail.wag": 1,
    }));
    const ch = buildChannels(times, frames, { smoothRadius: 0 });
    expect(Object.keys(ch).sort()).toEqual(["face.jawOpen", "head.yaw"]);
    expect(ch["head.yaw"].t).toEqual([0, times[29]]);
    expect(ch["face.jawOpen"].t.length).toBe(30);
  });

  it("reads values between keyframes", () => {
    const track = { t: [0, 1000, 2000], v: [0, 1, 0] };
    expect(valueAt(track, -5)).toBe(0);
    expect(valueAt(track, 500)).toBeCloseTo(0.5);
    expect(valueAt(track, 1500)).toBeCloseTo(0.5);
    expect(valueAt(track, 9999)).toBe(0);
    expect(sampleScript({ channels: { "head.yaw": track } }, 1000)).toEqual({ "head.yaw": 1 });
  });
});

describe("applying a script to what an avatar shows", () => {
  const full = script({
    "face.jawOpen": { t: [0, 1000], v: [0, 1] },
    "head.yaw": { t: [0], v: [0.2] },
    "hand.L.fist": { t: [0], v: [0.8] },
    "arm.L.raise": { t: [0], v: [1] },
    "body.lean": { t: [0], v: [0.1] },
    "leg.R.knee": { t: [0, 500], v: [0, 0.4] },
  });

  it("widens with each framing", () => {
    expect(forVisibleParts(full, "face").kept).toBe(2);
    expect(forVisibleParts(full, "face-hands").kept).toBe(4);
    expect(forVisibleParts(full, "upper-body").kept).toBe(5);
    const all = forVisibleParts(full, "full-body");
    expect(all.kept).toBe(6);
    expect(all.dropped).toBe(0);
    expect(keyframeCount(all.script)).toBe(8);
    for (const parts of Object.values(VISIBLE_PARTS)) expect(parts).toContain("face");
  });

  it("gives TalkingHead only the targets it has, for the parts shown", () => {
    const f = sampleScript(full, 500);
    const face = talkingHeadValues(f, "face");
    expect(face).toEqual({ jawOpen: 0.5, headRotateY: 0.2 });
    const upper = talkingHeadValues(f, "upper-body");
    expect(upper.handFistLeft).toBe(0.8);
    expect(upper.bodyRotateX).toBe(0.1);
    expect(upper).not.toHaveProperty("raise");
  });
});

describe("animation script files", () => {
  it("checks a script before it is used", () => {
    const ok = script({ "head.yaw": { t: [0], v: [0] } });
    expect(validateAnimationScript(ok)).toEqual([]);
    expect(parseAnimationScript(JSON.parse(JSON.stringify(ok))).id).toBe("anim_test");
    expect(() => parseAnimationScript({ schema: "other" })).toThrow(/anim-v1/);
    expect(validateAnimationScript(script({ "tail.wag": { t: [0], v: [0] } }))[0]).toMatch(/Unknown channel/);
    expect(validateAnimationScript(script({ "head.yaw": { t: [0, 10], v: [0] } }))[0]).toMatch(/as many values/);
    expect(validateAnimationScript(script({ "head.yaw": { t: [10, 0], v: [0, 1] } }))[0]).toMatch(/out of order/);
    expect(validateAnimationScript({ ...ok, durationMs: 31 * 60 * 1000 })[0]).toMatch(/30 minutes/);
  });

  it("saves, lists, loads and deletes scripts on this device", async () => {
    const store = createMediaStore(memoryBackend());
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, val: string) => void mem.set(k, val) };
    const s = script({ "head.yaw": { t: [0, 1000], v: [0, 0.3] } });
    const entry = await saveScript(store, s, storage);
    expect(entry.keyframes).toBe(2);
    expect(listScripts(storage).map((e) => e.id)).toEqual(["anim_test"]);
    expect((await loadScript(store, entry))?.channels["head.yaw"].v).toEqual([0, 0.3]);
    await deleteScript(store, entry, storage);
    expect(listScripts(storage)).toEqual([]);
    expect(await store.getMedia(entry.mediaId)).toBeNull();
    expect(parseScriptIndex("not json")).toEqual([]);
  });
});

describe("avatar visible parts", () => {
  it("defaults to the upper body and keeps a valid choice", () => {
    const d = defaultPersona("primary-human-3d");
    expect(d.delivery.visibleParts).toBe("upper-body");
    const p = normalizePersona({ ...d, delivery: { ...d.delivery, visibleParts: "face" } }, "primary-human-3d");
    expect(p.delivery.visibleParts).toBe("face");
    const bad = normalizePersona({ ...d, delivery: { ...d.delivery, visibleParts: "tail" as never } }, "primary-human-3d");
    expect(bad.delivery.visibleParts).toBe("upper-body");
  });
});
