import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { getField } from "@/lib/blueprint/schema";
import { STAGE_LAYERS, applyStagePatch, dragPatch, layerAnimation, moveLayer, resolveStageLayout } from "./layout";

const preset = DEFAULT_PRESETS[0];

describe("stage layout", () => {
  it("defaults keep the old preview positions", () => {
    const layout = resolveStageLayout(preset);
    expect(layout.diagramTopPercent).toBe(28);
    expect(layout.captionBottomPercent).toBe(Math.max(2, preset.background.captionSafeBottomPercent - 12));
    expect(layout.layerOrder).toEqual(STAGE_LAYERS);
    expect(layout.hiddenLayers).toEqual([]);
    expect(layerAnimation(layout, "drone")).toBe("idle");
  });

  it("repairs bad stored layouts", () => {
    const layout = resolveStageLayout({
      ...preset,
      stageLayout: {
        diagramTopPercent: 500,
        captionBottomPercent: -3,
        captionWidthPercent: 70,
        layerOrder: ["drone", "drone", "bogus" as never],
        hiddenLayers: ["captions", "x" as never],
        animations: { drone: "pulse", presenter: "explode" as never, diagram: "idle" },
      },
    });
    expect(layout.diagramTopPercent).toBe(70);
    expect(layout.captionBottomPercent).toBe(2);
    expect(layout.layerOrder).toEqual(["drone", "diagram", "presenter", "captions"]);
    expect(layout.hiddenLayers).toEqual(["captions"]);
    expect(layout.animations).toEqual({ drone: "pulse" });
  });

  it("dragging writes to the domain fields and stays inside their schema ranges", () => {
    const moved = applyStagePatch(preset, dragPatch("drone", "move", preset, 50, -50));
    expect(moved.droneDesign.anchorXPercent).toBe(getField("droneDesign", "anchorXPercent")!.max);
    expect(moved.droneDesign.anchorYPercent).toBe(getField("droneDesign", "anchorYPercent")!.min);

    const nudged = applyStagePatch(preset, dragPatch("presenter", "move", preset, -2, 1));
    expect(nudged.primaryChar.subjectCenterXPercent).toBe(preset.primaryChar.subjectCenterXPercent - 2);
    expect(nudged.primaryChar.eyeLineYPercent).toBe(preset.primaryChar.eyeLineYPercent + 1);

    const bigger = applyStagePatch(preset, dragPatch("drone", "resize", preset, 1.2, 0));
    expect(bigger.droneDesign.scalePercentOfFrame).toBe(preset.droneDesign.scalePercentOfFrame + 1);
  });

  it("dragging the diagram and captions updates the stage layout", () => {
    const next = applyStagePatch(preset, dragPatch("diagram", "move", preset, 1, 10));
    expect(next.background.diagramZoneXPercent).toBe(preset.background.diagramZoneXPercent + 1);
    expect(next.stageLayout?.diagramTopPercent).toBe(38);
    const caps = applyStagePatch(preset, dragPatch("captions", "resize", preset, -5, 0));
    expect(caps.stageLayout?.captionWidthPercent).toBe(72);
  });

  it("guardrails still win after a drag", () => {
    const tampered = { ...preset, primaryChar: { ...preset.primaryChar, noGlassesEnforced: false } };
    expect(applyStagePatch(tampered, {}).primaryChar.noGlassesEnforced).toBe(true);
  });

  it("reorders layers one step at a time", () => {
    expect(moveLayer(STAGE_LAYERS, "diagram", 1)).toEqual(["presenter", "diagram", "drone", "captions"]);
    expect(moveLayer(STAGE_LAYERS, "captions", 1)).toEqual(STAGE_LAYERS);
    expect(moveLayer(STAGE_LAYERS, "diagram", -1)).toEqual(STAGE_LAYERS);
  });
});
