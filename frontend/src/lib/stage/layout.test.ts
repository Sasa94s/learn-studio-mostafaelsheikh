import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { getField } from "@/lib/blueprint/schema";
import {
  ASSET_LIMITS,
  STAGE_LAYERS,
  addAssets,
  animationStylesFor,
  applyStagePatch,
  captionPlacement,
  findAsset,
  layerFields,
  layerLabel,
  nearestEdge,
  removeAssets,
  setAssetBackground,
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
import type { StageAsset, StageLayerId } from "@/types/blueprint";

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
    // Subtitles only slide along their edge: a group move takes the sideways part.
    expect(patch.stageLayout?.captionAlongPercent).toBe(52);
    expect(patch.stageLayout?.captionBottomPercent).toBeUndefined();
  });

  it("keeps both stageLayout fields when diagram and captions move together", () => {
    const patch = groupDragPatch(["diagram", "captions"], preset, 1, 1);
    expect(Object.keys(patch.stageLayout ?? {}).sort()).toEqual(["captionAlongPercent", "diagramTopPercent"]);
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

describe("imported items", () => {
  const preset = DEFAULT_PRESETS[0];
  const asset = (id: string, extra: Partial<StageAsset> = {}): StageAsset => ({
    id,
    kind: "image",
    name: `${id}.png`,
    mimeType: "image/png",
    xPercent: 50,
    yPercent: 50,
    widthPercent: 20,
    aspect: 1.5,
    ...extra,
  });

  it("adds items in front, selectable by their asset layer id", () => {
    const next = addAssets(preset, [asset("one"), asset("two")]);
    const layout = resolveStageLayout(next);
    expect(layout.layerOrder.slice(-2)).toEqual(["asset:one", "asset:two"]);
    expect(layerLabel(layout, "asset:one")).toBe("one.png");
    expect(layerFields("asset:one")).toEqual([]);
  });

  it("moves, resizes and clamps items, and removes them with their order and hidden state", () => {
    let next = addAssets(preset, [asset("one")]);
    next = applyStagePatch(next, dragPatch("asset:one", "move", next, 5, -10));
    expect(findAsset(resolveStageLayout(next), "asset:one")).toMatchObject({ xPercent: 55, yPercent: 40 });
    next = applyStagePatch(next, dragPatch("asset:one", "resize", next, 500, 0));
    expect(findAsset(resolveStageLayout(next), "asset:one")?.widthPercent).toBe(ASSET_LIMITS.widthPercent.max);
    next = applyStagePatch(next, { stageLayout: { hiddenLayers: ["asset:one"] } });
    const gone = resolveStageLayout(removeAssets(next, ["asset:one"]));
    expect(gone.assets).toBeUndefined();
    expect(gone.layerOrder).toEqual(STAGE_LAYERS);
    expect(gone.hiddenLayers).toEqual([]);
  });

  it("drops malformed items and unknown asset layers from stored layouts", () => {
    const layout = resolveStageLayout({
      ...preset,
      stageLayout: {
        ...resolveStageLayout(preset),
        assets: [asset("ok"), { id: "../bad", kind: "image" } as never, asset("ok"), { ...asset("x"), kind: "pdf" } as never],
        layerOrder: ["asset:ghost", "asset:ok", "drone"],
      },
    });
    expect(layout.assets?.map((a) => a.id)).toEqual(["ok"]);
    expect(layout.layerOrder).toEqual(["asset:ok", "drone", "diagram", "presenter", "captions"]);
  });

  it("a background fills the stage at the back and is not dragged", () => {
    let next = addAssets(preset, [asset("wall")]);
    next = setAssetBackground(next, "asset:wall", true);
    const layout = resolveStageLayout(next);
    expect(layout.layerOrder[0]).toBe("asset:wall");
    expect(findAsset(layout, "asset:wall")?.role).toBe("background");
    expect(dragPatch("asset:wall", "move", next, 10, 10)).toEqual({});
  });
});

describe("subtitles on an edge", () => {
  const preset = DEFAULT_PRESETS[0];

  it("slide only along the bottom edge", () => {
    const moved = applyStagePatch(preset, dragPatch("captions", "move", preset, 5, -8));
    const c = captionPlacement(moved);
    expect(c.edge).toBe("bottom");
    expect(c.along).toBe(55);
    expect(c.inset).toBe(captionPlacement(preset).inset);
  });

  it("move to another edge when dragged next to it, and then slide along it", () => {
    const toLeft = applyStagePatch(preset, dragPatch("captions", "move", preset, -48, -40));
    const c = captionPlacement(toLeft);
    expect(c.edge).toBe("left");
    // A side caption is at most 40% wide, so it never reaches the centre.
    expect(c.inset + c.width).toBeLessThan(50);
    const slid = applyStagePatch(toLeft, dragPatch("captions", "move", toLeft, 3, 10));
    expect(captionPlacement(slid).edge).toBe("left");
    expect(captionPlacement(slid).along).toBe(c.along + 10);
  });

  it("keep away from the centre and the top chrome", () => {
    const layout = resolveStageLayout({
      ...preset,
      stageLayout: { ...resolveStageLayout(preset), captionEdge: "top", captionBottomPercent: 2 },
    });
    expect(layout.captionBottomPercent).toBe(preset.background.topChromeSafePercent);
    const side = resolveStageLayout({
      ...preset,
      stageLayout: { ...resolveStageLayout(preset), captionEdge: "right", captionWidthPercent: 90, captionBottomPercent: 30, captionAlongPercent: 99 },
    });
    expect(side.captionWidthPercent).toBe(40);
    expect(side.captionBottomPercent).toBe(8);
    expect(side.captionAlongPercent).toBe(82);
    expect(nearestEdge(50, 95)).toBe("bottom");
    expect(nearestEdge(97, 40)).toBe("right");
  });
});

describe("drone link", () => {
  const preset = DEFAULT_PRESETS[0];

  it("moving the linked box carries the drone along", () => {
    // Today's stage (the Lesson frame) links the drone to the text box.
    const linked = preset;
    expect(resolveStageLayout(linked).droneLink).toBe("diagram");
    const moved = applyStagePatch(linked, dragPatch("diagram", "move", linked, 3, 2));
    expect(moved.background.diagramZoneXPercent).toBe(preset.background.diagramZoneXPercent + 3);
    expect(moved.droneDesign.anchorXPercent).toBe(preset.droneDesign.anchorXPercent + 3);
    expect(moved.droneDesign.anchorYPercent).toBe(preset.droneDesign.anchorYPercent + 2);
    // Unlinked, the drone stays.
    const unlinked = applyStagePatch(preset, { stageLayout: { droneLink: null } });
    const alone = applyStagePatch(unlinked, dragPatch("diagram", "move", unlinked, 3, 2));
    expect(alone.droneDesign.anchorXPercent).toBe(preset.droneDesign.anchorXPercent);
  });

  it("a drone cannot present itself or the presenter", () => {
    expect(resolveStageLayout({ ...preset, stageLayout: { ...resolveStageLayout(preset), droneLink: "drone" } }).droneLink).toBeUndefined();
    expect(animationStylesFor("drone").some((a) => a.id === "drone-presents")).toBe(false);
    expect(animationStylesFor("diagram").some((a) => a.id === "drone-presents")).toBe(true);
  });
});
