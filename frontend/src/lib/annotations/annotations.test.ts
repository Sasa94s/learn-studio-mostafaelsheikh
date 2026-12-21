import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import { createScene, normalizeScene } from "@/lib/timeline";
import type { Scene } from "@/types/timeline";
import {
  ANNOTATION_KINDS,
  ANNOTATION_LIMITS,
  annotationLabel,
  arrowHeadPath,
  defaultPayload,
  dragAnnotationHandle,
  formatTime,
  graphemes,
  limitText,
  moveAnnotation,
  opacityAt,
  outlinePath,
  sanitizeAnnotationPayload,
  sketchProgress,
} from "./annotations";
import {
  addAnnotation,
  annotationCount,
  applyStageEdit,
  duplicateAnnotation,
  removeAnnotation,
  restackAnnotation,
  sceneAnnotations,
  setAnnotationTiming,
  updateAnnotation,
} from "./timeline";

const emptyScene = (): Scene => ({ ...createScene({ title: "S" }), tracks: [] });

describe("annotation payloads", () => {
  it("makes a valid default for every kind", () => {
    for (const k of ANNOTATION_KINDS) {
      const p = defaultPayload(k.id);
      expect(p.kind).toBe(k.id);
      expect(sanitizeAnnotationPayload(p)).toEqual(p);
    }
  });

  it("drops unknown kinds and keeps boxes on the stage", () => {
    expect(sanitizeAnnotationPayload({ kind: "laser" })).toBeNull();
    expect(sanitizeAnnotationPayload(null)).toBeNull();
    const p = sanitizeAnnotationPayload({ kind: "rectangle", x: 95, y: -20, w: 300, h: 0.1 })!;
    expect(p.w).toBe(100);
    expect(p.h).toBe(ANNOTATION_LIMITS.minSize);
    expect(p.x).toBe(0);
    expect(p.y).toBe(0);
  });

  it("keeps both ends of a line on the stage and gives it some length", () => {
    const p = sanitizeAnnotationPayload({ kind: "arrow", x: 90, y: 10, w: 50, h: -40 })!;
    expect(p.x + p.w).toBeLessThanOrEqual(100);
    expect(p.y + p.h).toBeGreaterThanOrEqual(0);
    const dot = sanitizeAnnotationPayload({ kind: "line", x: 50, y: 50, w: 0, h: 0 })!;
    expect(Math.hypot(dot.w, dot.h)).toBeGreaterThanOrEqual(ANNOTATION_LIMITS.minSize);
  });

  it("allows only brand token colors", () => {
    const p = sanitizeAnnotationPayload({ kind: "rectangle", color: "#7c3aed", fill: "#00f" })!;
    expect(p.color).toBe("accent");
    expect(p.fill).toBeUndefined();
  });

  it("caps the fade and the sketch to the clip", () => {
    const p = sanitizeAnnotationPayload({ kind: "ellipse", fadeMs: 3000, sketch: true, sketchMs: 5000 }, 1000)!;
    expect(p.fadeMs).toBe(500);
    expect(p.sketchMs).toBe(1000);
  });
});

describe("callout text", () => {
  it("counts an emoji as one character", () => {
    expect(graphemes("👍🏽👨‍💻a")).toHaveLength(3);
    expect(limitText("ab👨‍💻cd", 3)).toBe("ab👨‍💻");
  });

  it("limits text by visible characters and strips control characters", () => {
    const p = sanitizeAnnotationPayload({ kind: "callout", text: `${"😀".repeat(300)}` })!;
    expect(graphemes(p.text!)).toHaveLength(ANNOTATION_LIMITS.textChars);
    expect(sanitizeAnnotationPayload({ kind: "callout", text: "a\u0000b\nc" })!.text).toBe("ab\nc");
  });

  it("labels a callout by its text", () => {
    const a = { ...defaultPayload("callout"), text: "Idempotency key 🔑", id: "c", trackId: "t", startMs: 0, durationMs: 1000, name: "" };
    expect(annotationLabel(a)).toBe("Callout: Idempotency key 🔑");
    expect(annotationLabel({ ...a, name: "Key" })).toBe("Key");
  });
});

describe("timing and drawing", () => {
  const a = { ...defaultPayload("rectangle"), id: "r1", trackId: "t", startMs: 1000, durationMs: 2000, name: "", fadeMs: 500, sketch: true, sketchMs: 800 };

  it("fades in and out", () => {
    expect(opacityAt(a, 999)).toBe(0);
    expect(opacityAt(a, 1250)).toBe(0.5);
    expect(opacityAt(a, 2000)).toBe(1);
    expect(opacityAt(a, 2750)).toBe(0.5);
    expect(opacityAt(a, 3000)).toBe(0);
  });

  it("sketches in over sketchMs", () => {
    expect(sketchProgress(a, 1000)).toBe(0);
    expect(sketchProgress(a, 1400)).toBe(0.5);
    expect(sketchProgress(a, 2500)).toBe(1);
    expect(sketchProgress({ ...a, sketch: false }, 1000)).toBe(1);
  });

  it("draws the same sketch every time", () => {
    expect(outlinePath(a, 56.25)).toBe(outlinePath({ ...a }, 56.25));
    expect(outlinePath(a, 56.25)).not.toBe(outlinePath({ ...a, sketch: false }, 56.25));
    expect(outlinePath({ ...a, id: "r2" }, 56.25)).not.toBe(outlinePath(a, 56.25));
  });

  it("puts an arrowhead at the end of an arrow only", () => {
    const arrow = { ...defaultPayload("arrow"), x: 10, y: 10, w: 20, h: 0 };
    expect(arrowHeadPath(arrow, 100)).toContain("L30 10");
    expect(arrowHeadPath(defaultPayload("line"), 100)).toBe("");
  });

  it("moves and resizes inside the stage", () => {
    expect(moveAnnotation(a, 500, -500)).toMatchObject({ x: 100 - a.w, y: 0 });
    expect(dragAnnotationHandle(a, "resize", 500, 500)).toMatchObject({ w: 100 - a.x, h: 100 - a.y });
    const line = { ...defaultPayload("line"), x: 10, y: 50, w: 20, h: 0 };
    expect(dragAnnotationHandle(line, "start", -5, 10)).toMatchObject({ x: 5, y: 60, w: 25, h: -10 });
  });

  it("formats times", () => {
    expect(formatTime(0)).toBe("0:00.0");
    expect(formatTime(75_500)).toBe("1:15.5");
  });
});

describe("annotations on the timeline", () => {
  it("adds clips on annotation tracks and stacks overlapping ones on separate tracks", () => {
    let s = emptyScene();
    const r1 = addAnnotation(s, "callout", 0);
    s = r1.scene;
    const r2 = addAnnotation(s, "arrow", 1000);
    s = r2.scene;
    const r3 = addAnnotation(s, "blur", 5000);
    s = r3.scene;
    expect(s.tracks.filter((t) => t.kind === "annotation")).toHaveLength(2);
    expect(sceneAnnotations(s).map((a) => a.id)).toEqual([r1.id, r3.id, r2.id]);
    expect(annotationCount(s)).toBe(3);
  });

  it("survives a save and load, and drops broken payloads", () => {
    let s = addAnnotation(emptyScene(), "highlight", 200).scene;
    const raw = JSON.parse(JSON.stringify(s));
    raw.tracks[0].clips.push({ id: "bad", kind: "annotation", payload: { kind: "laser" }, startMs: 9000, durationMs: 100, sourceInMs: 0, speed: 1 });
    s = normalizeScene(raw)!;
    expect(sceneAnnotations(s)).toHaveLength(1);
    expect(sceneAnnotations(s)[0].kind).toBe("highlight");
  });

  it("edits style, name and position without touching timing", () => {
    const { scene, id } = addAnnotation(emptyScene(), "callout", 0);
    let s = updateAnnotation(scene, id!, { text: "مرحبا 👋", color: "danger", name: "  Hi  " });
    const a = sceneAnnotations(s)[0];
    expect(a).toMatchObject({ text: "مرحبا 👋", color: "danger", name: "Hi", startMs: 0 });
    s = applyStageEdit(s, { ...a, x: 5, y: 6 });
    expect(sceneAnnotations(s)[0]).toMatchObject({ x: 5, y: 6, text: "مرحبا 👋" });
  });

  it("moves in time to another track when its own is taken", () => {
    let s = emptyScene();
    const a = addAnnotation(s, "rectangle", 0);
    s = a.scene;
    const b = addAnnotation(s, "rectangle", 5000);
    s = b.scene;
    s = setAnnotationTiming(s, b.id!, 1000, 2000);
    const moved = sceneAnnotations(s).find((x) => x.id === b.id)!;
    expect(moved).toMatchObject({ startMs: 1000, durationMs: 2000 });
    expect(moved.trackId).not.toBe(sceneAnnotations(s).find((x) => x.id === a.id)!.trackId);
  });

  it("duplicates, restacks and removes", () => {
    const first = addAnnotation(emptyScene(), "ellipse", 0);
    const dup = duplicateAnnotation(first.scene, first.id!);
    let s = dup.scene;
    expect(sceneAnnotations(s)).toHaveLength(2);
    expect(sceneAnnotations(s)[1]).toMatchObject({ x: sceneAnnotations(s)[0].x + 3 });
    s = restackAnnotation(s, first.id!, 1);
    expect(sceneAnnotations(s).map((x) => x.id)).toEqual([dup.id, first.id]);
    const back = restackAnnotation(s, dup.id!, -1);
    expect(sceneAnnotations(back).map((x) => x.id)).toEqual([dup.id, first.id]);
    expect(restackAnnotation(back, dup.id!, -1)).toBe(back);
    s = removeAnnotation(s, first.id!);
    expect(sceneAnnotations(s).map((x) => x.id)).toEqual([dup.id]);
  });

  it("leaves locked tracks alone", () => {
    const { scene, id } = addAnnotation(emptyScene(), "line", 0);
    const locked = { ...scene, tracks: scene.tracks.map((t) => ({ ...t, locked: true })) };
    expect(updateAnnotation(locked, id!, { color: "ok" })).toBe(locked);
    // A new annotation goes on a new track instead.
    expect(addAnnotation(locked, "line", 0).scene.tracks).toHaveLength(2);
  });

  it("hides annotations on hidden tracks", () => {
    const { scene } = addAnnotation(emptyScene(), "spotlight", 0);
    expect(sceneAnnotations({ ...scene, tracks: scene.tracks.map((t) => ({ ...t, hidden: true })) })).toEqual([]);
  });
});
