import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { AnimationScript } from "@/types/animationScript";
import type { Lesson } from "@/types/course";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { createScene, normalizeScene, splitClip, updateTrack } from "@/lib/timeline";
import "@/lib/timeline/kinds";
import { performanceAtSec, timelineExportSource, trimSource } from "@/lib/export/source";
import { NO_POSE, performanceAt, placePerformance, poseTransform, presenterPose, scenePerformances, visibleFrame } from "./performance";
import { makePerformer } from "./performer";
import { boneKey, morphKey, poseRig, rigModel } from "./rigPose";
import { ARKIT_BLENDSHAPES } from "./animationScript";
import { KIT_AVATARS, KIT_PRIMARY_AVATAR_ID, KIT_SECONDARY_AVATAR_ID } from "./library";
import { KIT_MODELS, RIGS_STORAGE_KEY, clearRig, readRigs, rigFor, rigSourceFor } from "./rigStore";

const entry = { id: "anim_abc", name: "Intro", durationMs: 4000, mediaId: "m1", sha256: "a".repeat(64) };

function script(): AnimationScript {
  return {
    version: 1,
    schema: "anim-v1",
    id: "anim_abc",
    name: "Intro",
    createdAt: "2026-12-22T09:00:00.000Z",
    durationMs: 4000,
    sampleFps: 15,
    source: { kind: "video-file", name: "x.webm" },
    coverage: { face: 1, hands: 1, body: 1 },
    channels: {
      "face.jawOpen": { t: [0, 4000], v: [0, 1] },
      "head.yaw": { t: [0, 4000], v: [0, 0.4] },
      "body.side": { t: [0], v: [0.1] },
      "arm.L.raise": { t: [0], v: [Math.PI / 2] },
      "leg.L.knee": { t: [0], v: [0.5] },
    },
  };
}

describe("animation scripts on the timeline", () => {
  it("places a script at the playhead on its own track and finds it", () => {
    const scene = placePerformance(createScene({ durationMs: 10_000 }), entry, 2000, "face");
    const clips = scenePerformances(scene);
    expect(clips).toHaveLength(1);
    expect(clips[0].payload).toMatchObject({ scriptId: "anim_abc", visibleParts: "face" });
    expect(scene.tracks.filter((t) => t.kind === "performance")).toHaveLength(1);
    expect(performanceAt(scene, 1000)).toBeNull();
    expect(performanceAt(scene, 3000)?.scriptMs).toBe(1000);
    // A second one at the same time goes on a new track.
    const two = placePerformance(scene, entry, 2500);
    expect(two.tracks.filter((t) => t.kind === "performance")).toHaveLength(2);
  });

  it("keeps the clip through save, split and hide", () => {
    const scene = placePerformance(createScene({ durationMs: 10_000 }), entry, 0);
    const saved = normalizeScene(JSON.parse(JSON.stringify(scene)))!;
    expect(scenePerformances(saved)).toHaveLength(1);
    const broken = JSON.parse(JSON.stringify(scene));
    broken.tracks.at(-1).clips[0].payload.script.sha256 = "nope";
    expect(scenePerformances(normalizeScene(broken)!)).toHaveLength(0);
    const id = scenePerformances(saved)[0].id;
    const split = splitClip(saved, id, 1500).scene;
    expect(performanceAt(split, 2000)?.scriptMs).toBe(2000);
    const track = split.tracks.find((t) => t.kind === "performance")!;
    expect(performanceAt(updateTrack(split, track.id, { hidden: true }), 2000)).toBeNull();
  });

  it("keeps only the parts the avatar shows", () => {
    expect(Object.keys(visibleFrame(script(), 2000, "face")).sort()).toEqual(["face.jawOpen", "head.yaw"]);
    expect(Object.keys(visibleFrame(script(), 2000, "full-body"))).toHaveLength(5);
  });

  it("moves a flat picture a little, never out of its box", () => {
    expect(presenterPose({})).toEqual(NO_POSE);
    const p = presenterPose({ "body.side": 0.2, "head.yaw": 0.4, "body.lean": 0.3 });
    expect(p.rotateDeg).toBeGreaterThan(5);
    expect(p.dx).toBeGreaterThan(0);
    expect(p.scale).toBeGreaterThan(1);
    const wild = presenterPose({ "body.side": 5, "head.yaw": 9, "head.pitch": 9, "body.lean": 9 });
    expect(Math.abs(wild.rotateDeg)).toBeLessThanOrEqual(8);
    expect(wild.scale).toBeLessThanOrEqual(1.06);
    expect(poseTransform(p)).toMatch(/rotate\(/);
  });
});

describe("animation scripts in the export", () => {
  const lesson = DEFAULT_COURSES.flatMap((c) => c.lessons)[0] as Lesson;
  const scene = placePerformance(createScene({ durationMs: 10_000 }), entry, 2000);
  const withVideo: Lesson = { ...lesson, video: { scenes: [scene] } as Lesson["video"] };

  it("reads performance clips into the export source and trims them", () => {
    const src = timelineExportSource(withVideo);
    expect(src.performances).toEqual([{ media: expect.objectContaining({ mediaId: "m1" }), startSec: 2, endSec: 6, sourceInSec: 0, speed: 1 }]);
    expect(performanceAtSec(src, 3)?.scriptMs).toBe(1000);
    expect(performanceAtSec(src, 7)).toBeNull();
    const cut = trimSource(src, 3, 5);
    expect(cut.performances?.[0]).toMatchObject({ startSec: 0, endSec: 2, sourceInSec: 1 });
    expect(performanceAtSec(cut, 0.5)?.scriptMs).toBe(1500);
  });

  it("gives the export a rigged model's picture, or a pose for the flat picture", () => {
    const src = timelineExportSource(withVideo);
    const scripts = new Map([["m1", script()]]);
    const flat = makePerformer(scripts, "upper-body", null);
    expect(flat.at(src, 1, { w: 100, h: 200 })).toBeNull();
    const act = flat.at(src, 3, { w: 100, h: 200 });
    expect(act && "pose" in act && act.pose.rotateDeg).toBeGreaterThan(0);
    const calls: { size: number[]; visible: string; keys: string[] }[] = [];
    const fake = { width: 0, height: 0 };
    const rig = makePerformer(scripts, "face", {
      resize: (w, h) => Object.assign(fake, { width: w, height: h }),
      render: (frame, visible) => {
        calls.push({ size: [fake.width, fake.height], visible, keys: Object.keys(frame).sort() });
        return fake as unknown as CanvasImageSource & { width: number; height: number };
      },
    });
    const pic = rig.at(src, 3, { w: 100, h: 200 });
    expect(pic && "image" in pic && pic.width).toBe(100);
    expect(calls[0]).toEqual({ size: [100, 200], visible: "face", keys: ["face.jawOpen", "head.yaw"] });
    // A kit Cartoon picture without a model: its own face moves, and the whole picture only follows the body.
    const face = makePerformer(scripts, "upper-body", null, { render: () => Object.assign(fake, { width: 9, height: 8 }) as never });
    const drawn = face.at(src, 3, { w: 100, h: 200 });
    expect(drawn && "pose" in drawn && drawn.picture).toMatchObject({ width: 9, height: 8 });
    expect(drawn && "pose" in drawn && drawn.pose.dx).toBe(0);
    // A script that is not on this device leaves the presenter still.
    expect(makePerformer(new Map(), "face", null).at(src, 3, { w: 1, h: 1 })).toBeNull();
  });
});

/** A small Mixamo-style skeleton facing +Z in a T-pose: hips, spine, head, arms, a hand with two fingers, legs. */
function skeleton() {
  const bone = (name: string, x: number, y: number, z = 0, parent?: THREE.Bone) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent?.add(b);
    return b;
  };
  const hips = bone("mixamorig:Hips", 0, 1);
  const spine = bone("mixamorig:Spine", 0, 0.1, 0, hips);
  const spine1 = bone("mixamorig:Spine1", 0, 0.1, 0, spine);
  const spine2 = bone("mixamorig:Spine2", 0, 0.1, 0, spine1);
  const neck = bone("mixamorig:Neck", 0, 0.15, 0, spine2);
  const head = bone("mixamorig:Head", 0, 0.1, 0, neck);
  bone("mixamorig:HeadTop_End", 0, 0.2, 0, head);
  for (const [S, k] of [
    ["Left", 1],
    ["Right", -1],
  ] as const) {
    const arm = bone(`mixamorig:${S}Arm`, 0.15 * k, 0.1, 0, spine2);
    const fore = bone(`mixamorig:${S}ForeArm`, 0.28 * k, 0, 0, arm);
    const hand = bone(`mixamorig:${S}Hand`, 0.25 * k, 0, 0, fore);
    for (const [f, z] of [
      ["Index", 0.02],
      ["Pinky", -0.02],
    ] as const) {
      let parent = bone(`mixamorig:${S}Hand${f}1`, 0.08 * k, 0, z, hand);
      for (let j = 2; j <= 4; j++) parent = bone(`mixamorig:${S}Hand${f}${j}`, 0.03 * k, 0, 0, parent);
    }
    const up = bone(`mixamorig:${S}UpLeg`, 0.1 * k, -0.05, 0, hips);
    const leg = bone(`mixamorig:${S}Leg`, 0, -0.45, 0, up);
    bone(`mixamorig:${S}Foot`, 0, -0.45, 0, leg);
  }
  const root = new THREE.Group();
  root.add(hips);
  // A face mesh with two ARKit shapes, one named the "_L" way.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(new Float32Array(9), 3), new THREE.Float32BufferAttribute(new Float32Array(9), 3)];
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  mesh.morphTargetDictionary = { jawOpen: 0, eyeBlink_L: 1 };
  mesh.morphTargetInfluences = [0, 0];
  root.add(mesh);
  root.updateMatrixWorld(true);
  return { root, mesh };
}

const dir = (rig: ReturnType<typeof rigModel>, a: string, b: string) => {
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  rig.bones.get(b)!.getWorldPosition(p);
  rig.bones.get(a)!.getWorldPosition(q);
  return p.sub(q).normalize();
};

describe("posing a rigged model", () => {
  it("names bones and shapes the way every rig does", () => {
    expect(boneKey("mixamorig:LeftArm")).toBe("LeftArm");
    expect(boneKey("mixamorigLeftArm")).toBe("LeftArm");
    expect(boneKey("LeftArm")).toBe("LeftArm");
    expect(morphKey("eyeBlink_L")).toBe(morphKey("eyeBlinkLeft"));
  });

  it("aims the arms, bends the elbow, turns the head and sets face shapes", () => {
    const { root, mesh } = skeleton();
    const rig = rigModel(root, ["jawOpen", "eyeBlinkLeft"]);
    expect(rig.morphs.get("eyeBlinkLeft")).toHaveLength(1);
    // Left arm hanging down, forearm pointing forward; right arm straight out to the side.
    poseRig(
      rig,
      {
        "face.jawOpen": 0.7,
        "face.eyeBlinkLeft": 1,
        "head.yaw": 0.5,
        "arm.L.raise": 0,
        "arm.L.forward": 0,
        "arm.L.out": 0,
        "arm.L.foreDown": 0,
        "arm.L.foreForward": 1,
        "arm.L.foreOut": 0,
        "arm.R.raise": Math.PI / 2,
        "arm.R.forward": 0,
        "arm.R.out": 1,
        "leg.L.raise": 0.3,
      },
      "upper-body"
    );
    expect(mesh.morphTargetInfluences).toEqual([0.7, 1]);
    expect(dir(rig, "LeftArm", "LeftForeArm").y).toBeCloseTo(-1, 3);
    expect(dir(rig, "LeftForeArm", "LeftHand").z).toBeCloseTo(1, 3);
    expect(dir(rig, "RightArm", "RightForeArm").x).toBeCloseTo(-1, 3);
    // Turned to the person's left (+X when facing +Z).
    expect(dir(rig, "Head", "HeadTop_End").y).toBeCloseTo(1, 3);
    const face = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.bones.get("Head")!.getWorldQuaternion(new THREE.Quaternion()));
    expect(face.x).toBeGreaterThan(0.4);
    // Legs are not shown in the upper body.
    expect(dir(rig, "LeftUpLeg", "LeftLeg").y).toBeCloseTo(-1, 3);
  });

  it("curls fingers toward the palm and leaves hidden parts at rest", () => {
    const { root, mesh } = skeleton();
    const rig = rigModel(root, ["jawOpen"]);
    const restTip = new THREE.Vector3();
    rig.bones.get("LeftHandIndex4")!.getWorldPosition(restTip);
    poseRig(rig, { "arm.L.raise": Math.PI / 2, "arm.L.out": 1, "hand.L.index.curl": 1, "face.jawOpen": 1 }, "face-hands");
    const tip = new THREE.Vector3();
    rig.bones.get("LeftHandIndex4")!.getWorldPosition(tip);
    expect(tip.distanceTo(restTip)).toBeGreaterThan(0.02);
    // In a T-pose the left palm faces down, so a curled finger tip drops.
    expect(tip.y).toBeLessThan(restTip.y);
    poseRig(rig, { "face.jawOpen": 1, "arm.L.raise": 0 }, "face");
    expect(mesh.morphTargetInfluences![0]).toBe(1);
    expect(dir(rig, "LeftArm", "LeftForeArm").x).toBeCloseTo(1, 3);
  });

  it("leans and tilts the spine", () => {
    const { root } = skeleton();
    const rig = rigModel(root, []);
    poseRig(rig, { "body.lean": 0.3 }, "upper-body");
    expect(dir(rig, "Hips", "Neck").z).toBeGreaterThan(0.1);
    poseRig(rig, { "body.side": 0.3 }, "upper-body");
    expect(dir(rig, "Hips", "Neck").x).toBeGreaterThan(0.1);
  });
});

describe("each avatar's model on this device", () => {
  it("keeps a model per avatar and drops broken entries", () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    mem.set(RIGS_STORAGE_KEY, JSON.stringify({ a1: { mediaId: "m", sha256: "s", name: "x.glb" }, bad: { mediaId: 3 } }));
    expect(Object.keys(readRigs(storage))).toEqual(["a1"]);
    expect(rigFor("a1", storage)?.name).toBe("x.glb");
    clearRig("a1", storage);
    expect(rigFor("a1", storage)).toBeNull();
    mem.set(RIGS_STORAGE_KEY, "not json");
    expect(readRigs(storage)).toEqual({});
  });
});

/** The kit model's bones and face shapes, read from the .glb without WebGL. */
function kitModel() {
  const file = readFileSync(`public${Object.values(KIT_MODELS)[0]}`);
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8")) as {
    nodes: { name: string; translation?: [number, number, number]; children?: number[]; mesh?: number }[];
    meshes: { name: string; extras?: { targetNames: string[] } }[];
  };
  const root = new THREE.Group();
  const bones = gltf.nodes.map((n) => {
    const b = new THREE.Bone();
    b.name = n.name;
    if (n.translation) b.position.set(...n.translation);
    return b;
  });
  gltf.nodes.forEach((n, i) => n.children?.forEach((c) => bones[i].add(bones[c])));
  root.add(bones[gltf.nodes.findIndex((n) => n.name === "Hips")]);
  root.updateMatrixWorld(true);
  return { rig: rigModel(root, []), shapes: new Set(gltf.meshes.flatMap((m) => m.extras?.targetNames ?? [])), bytes: file.length };
}

describe("the Cartoon avatar's own model", () => {
  const avatar = (id: string) => KIT_AVATARS.find((a) => a.id === id)!;
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const store = () => {
    throw new Error("the kit model needs no media store");
  };

  it("comes with the kit avatar, never with a real person's picture, and gives way to a chosen model", () => {
    const cartoon = avatar(KIT_SECONDARY_AVATAR_ID);
    expect(rigSourceFor(cartoon, store, storage)?.key).toBe(KIT_MODELS[cartoon.imageUrl!]);
    expect(rigSourceFor(avatar(KIT_PRIMARY_AVATAR_ID), store, storage)).toBeNull();
    expect(rigSourceFor({ ...cartoon, portrait: { dataUrl: "data:image/png;base64,AA==" } as never }, store, storage)).toBeNull();
    mem.set(RIGS_STORAGE_KEY, JSON.stringify({ [cartoon.id]: { mediaId: "m", sha256: "s", name: "mine.glb" } }));
    expect(rigSourceFor(cartoon, store, storage)?.name).toBe("mine.glb");
  });

  it("has every bone and face shape a script can move, and stays small", () => {
    const { rig, shapes, bytes } = kitModel();
    for (const S of ["Left", "Right"]) {
      for (const n of ["Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot"]) expect(rig.bones.has(`${S}${n}`), `${S}${n}`).toBe(true);
      for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) for (const j of [1, 2, 3, 4]) expect(rig.bones.has(`${S}Hand${f}${j}`), `${S}${f}${j}`).toBe(true);
    }
    expect([...ARKIT_BLENDSHAPES, "tongueOut"].filter((n) => n !== "_neutral" && !shapes.has(n))).toEqual([]);
    expect(bytes).toBeLessThan(6_000_000);
  });

  it("turns each hand about its forearm", () => {
    const { rig } = kitModel();
    // Forearm forward, elbow bent: the thumb is up at 0 and the palm is up at a quarter turn.
    const arm = (s: string) => ({ [`arm.${s}.raise`]: 0, [`arm.${s}.forward`]: 0, [`arm.${s}.out`]: 0, [`arm.${s}.foreDown`]: 0, [`arm.${s}.foreForward`]: 1, [`arm.${s}.foreOut`]: 0 });
    for (const [s, S, k] of [["L", "Left", 1], ["R", "Right", -1]] as const) {
      const across = () => dir(rig, `${S}HandPinky1`, `${S}HandIndex1`);
      poseRig(rig, { ...arm(s), [`hand.${s}.roll`]: 0 }, "upper-body");
      expect(across().y).toBeGreaterThan(0.95);
      expect(dir(rig, `${S}Hand`, `${S}HandMiddle1`).z).toBeGreaterThan(0.95);
      poseRig(rig, { ...arm(s), [`hand.${s}.roll`]: Math.PI / 2 }, "upper-body");
      // Palm up: the thumb side points away from the body.
      expect(across().x * k).toBeGreaterThan(0.95);
      poseRig(rig, { ...arm(s), [`hand.${s}.roll`]: 0, [`hand.${s}.yaw`]: 0.5 }, "upper-body");
      expect(dir(rig, `${S}Hand`, `${S}HandMiddle1`).y).toBeGreaterThan(0.4);
    }
  });
});

describe("emotions on a performance clip", () => {
  it("keeps the clip's setting when the scene is read, and it wins over the avatar's in the export", () => {
    const emotions = { mode: "custom" as const, strength: 1, levels: { happy: 0 } };
    let scene = placePerformance(createScene({ durationMs: 4000 }), entry, 0);
    scene = { ...scene, tracks: scene.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.kind === "performance" ? { ...c, payload: { ...c.payload, emotions } } : c)) })) } as typeof scene;
    const kept = scenePerformances(normalizeScene(scene)!)[0];
    expect(kept.payload.emotions).toEqual(emotions);

    const lesson = { ...DEFAULT_COURSES.flatMap((c) => c.lessons)[0], video: { version: 1, scenes: [scene] } } as unknown as Lesson;
    const source = timelineExportSource(lesson)!;
    const frames: Record<string, number>[] = [];
    const rig = { resize() {}, render: (f: Record<string, number>) => (frames.push(f), { width: 1, height: 1 } as never) };
    const happy = { ...script(), emotions: [{ startMs: 0, endMs: 4000, emotion: "happy" as const }] };
    makePerformer(new Map([["m1", happy]]), "full-body", rig).at(source, 2, { w: 1, h: 1 });
    // Happy is off for this clip, so the warm smile plays instead.
    expect(frames[0]["face.mouthSmileLeft"]).toBeLessThan(0.45);
    expect(frames[0]["face.mouthSmileLeft"]).toBeGreaterThan(0.3);
  });
});
