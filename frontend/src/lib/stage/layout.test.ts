import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { getField } from "@/lib/blueprint/schema";
import {
  STAGE_LAYERS,
  applyStagePatch,
  boxFromPoints,
  dragPatch,
  groupDragPatch,
  layerAnimation,
  layersInBox,
  moveLayer,
  moveLayersToEdge,
  resolveStageLayout,
  toggleSelection,
} from "./layout";
import type { StageLayerId } from "@/types/blueprint";

const preset = DEFAULT_PRESETS[0];

describe("stage layout", () => {
  it("defaults keep the old preview positions", () => {
    const layout = resolveStageLayout(preset);
    expect(layout.diagramTopPercent).toBe(36);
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
    expect(next.stageLayout?.diagramTopPercent).toBe(46);
    const caps = applyStagePatch(preset, dragPatch("captions", "resize", preset, -5, 0));
    expect(caps.stageLayout?.captionWidthPercent).toBe(72);
  });

  it("guardrails still win after a drag", () => {
    const tampered = { ...preset, secondaryChar: { ...preset.secondaryChar, exaggerationCap: 0.9 } };
    expect(applyStagePatch(tampered, {}).secondaryChar.exaggerationCap).toBe(0.25);
  });

  it("reorders layers one step at a time", () => {
    expect(moveLayer(STAGE_LAYERS, "diagram", 1)).toEqual(["presenter", "diagram", "drone", "captions"]);
    expect(moveLayer(STAGE_LAYERS, "captions", 1)).toEqual(STAGE_LAYERS);
    expect(moveLayer(STAGE_LAYERS, "diagram", -1)).toEqual(STAGE_LAYERS);
  });
});

describe("multiple selection", () => {
  const preset = DEFAULT_PRESETS[0];
  it("moves several layers together in one patch", () => {
    const patch = groupDragPatch(["presenter", "drone", "captions"], preset, 2, -3);
    expect(patch.primaryChar?.subjectCenterXPercent).toBe(preset.primaryChar.subjectCenterXPercent + 2);
    expect(patch.droneDesign?.anchorYPercent).toBe(preset.droneDesign.anchorYPercent - 3);
    expect(patch.stageLayout?.captionBottomPercent).toBe(resolveStageLayout(preset).captionBottomPercent + 3);
  });

  it("keeps both stageLayout fields when diagram and captions move together", () => {
    const patch = groupDragPatch(["diagram", "captions"], preset, 1, 1);
    expect(Object.keys(patch.stageLayout ?? {}).sort()).toEqual(["captionBottomPercent", "diagramTopPercent"]);
  });

  it("adds and removes layers with Shift-click", () => {
    expect(toggleSelection(["drone"], "presenter")).toEqual(["drone", "presenter"]);
    expect(toggleSelection(["drone", "presenter"], "drone")).toEqual(["presenter"]);
  });

  it("selects the layers a selection window touches", () => {
    const boxes = {
      diagram: { left: 0, top: 0, right: 100, bottom: 100 },
      presenter: { left: 200, top: 0, right: 300, bottom: 300 },
      drone: { left: 400, top: 0, right: 450, bottom: 50 },
      captions: { left: 0, top: 0, right: 0, bottom: 0 },
    };
    expect(layersInBox(boxes, boxFromPoints({ x: 250, y: 400 }, { x: 50, y: 50 }))).toEqual(["diagram", "presenter"]);
    expect(layersInBox(boxes, boxFromPoints({ x: 120, y: 10 }, { x: 180, y: 20 }))).toEqual([]);
  });

  it("brings layers to the front or back together", () => {
    const order: StageLayerId[] = ["diagram", "presenter", "drone", "captions"];
    expect(moveLayersToEdge(order, ["diagram", "presenter"], 1)).toEqual(["drone", "captions", "diagram", "presenter"]);
    expect(moveLayersToEdge(order, ["captions"], -1)).toEqual(["captions", "diagram", "presenter", "drone"]);
  });
});
