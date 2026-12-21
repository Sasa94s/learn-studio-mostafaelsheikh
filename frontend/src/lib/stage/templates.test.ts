import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { STAGE_LAYERS, addAssets, applyStagePatch, dragPatch, resolveStageLayout } from "./layout";
import {
  BLANK_ID,
  LESSON_FRAME_ID,
  STAGE_TEMPLATES,
  allTemplates,
  applyTemplate,
  fitToZone,
  parseCustomTemplates,
  presentPoint,
  stageTemplate,
  templateFromStage,
  zoneChecks,
  zonesFromBoxes,
} from "./templates";

const preset = DEFAULT_PRESETS[0];

describe("stage templates", () => {
  it("today's stage is the Lesson frame template, with its layers inside their zones", () => {
    expect(stageTemplate(resolveStageLayout(preset)).id).toBe(LESSON_FRAME_ID);
    const checks = zoneChecks(preset);
    expect(checks.map((c) => c.zone.layer).filter(Boolean).sort()).toEqual(["captions", "diagram", "drone", "presenter"]);
    expect(checks.every((c) => c.ok)).toBe(true);
  });

  it("flags a layer moved out of its zone, and Fit to zone puts it back", () => {
    const moved = applyStagePatch(preset, dragPatch("diagram", "move", preset, 0, -30));
    expect(zoneChecks(moved).find((c) => c.zone.layer === "diagram")?.ok).toBe(false);
    expect(zoneChecks(fitToZone(moved, "diagram")).every((c) => c.ok)).toBe(true);
  });

  it("Blank hides every layer, takes imported items off and has no zones", () => {
    const withItem = addAssets(preset, [{ id: "pic", kind: "image", name: "pic.png", mimeType: "image/png", xPercent: 50, yPercent: 50, widthPercent: 20, aspect: 1 }]);
    const blank = applyTemplate(withItem, BLANK_ID);
    const layout = resolveStageLayout(blank);
    expect(layout.templateId).toBe(BLANK_ID);
    expect(layout.hiddenLayers).toEqual(STAGE_LAYERS);
    expect(layout.assets).toBeUndefined();
    expect(zoneChecks(blank)).toEqual([]);
    // Looks stay.
    expect(blank.primaryChar.garmentColorHex).toBe(withItem.primaryChar.garmentColorHex);
  });

  it("Lesson frame links the drone to the text box and puts the layers back", () => {
    const moved = applyStagePatch(preset, dragPatch("drone", "move", preset, -30, 20));
    const frame = applyTemplate(moved, LESSON_FRAME_ID);
    expect(frame.droneDesign.anchorXPercent).toBe(preset.droneDesign.anchorXPercent);
    expect(resolveStageLayout(frame).droneLink).toBe("diagram");
    const at = presentPoint(frame, "diagram")!;
    expect(at.x).toBe(preset.background.diagramZoneXPercent + preset.background.diagramZoneWidthPercent);
  });

  it("saves the stage as a template and makes new stages from it", () => {
    const moved = applyStagePatch(applyTemplate(preset, LESSON_FRAME_ID), {
      ...dragPatch("presenter", "move", preset, -30, 0),
      stageLayout: { showLockup: false, captionEdge: "top" },
    });
    const zones = zonesFromBoxes(moved, { presenter: { left: 35, top: 20, right: 65, bottom: 100 } });
    expect(zones.find((z) => z.layer === "presenter")?.box).toEqual({ left: 32, top: 17, right: 68, bottom: 100 });
    const tpl = templateFromStage(moved, "  Split  ", zones, new Date("2026-12-21T12:00:00Z"));
    expect(tpl.name).toBe("Split");
    const custom = parseCustomTemplates(JSON.parse(JSON.stringify([tpl, { id: "bad" }])));
    expect(custom).toHaveLength(1);
    expect(allTemplates(custom).map((t) => t.id)).toEqual([...STAGE_TEMPLATES.map((t) => t.id), tpl.id]);

    const fresh = applyTemplate(preset, tpl.id, custom);
    const layout = resolveStageLayout(fresh);
    expect(fresh.primaryChar.subjectCenterXPercent).toBe(moved.primaryChar.subjectCenterXPercent);
    expect(layout.templateId).toBe(tpl.id);
    expect(layout.showLockup).toBe(false);
    expect(layout.captionEdge).toBe("top");
    expect(zoneChecks(fresh, custom).find((c) => c.zone.layer === "presenter")?.ok).toBe(true);
    // Without the template on this device the stage falls back to the Lesson frame's zones.
    expect(stageTemplate(layout).id).toBe(LESSON_FRAME_ID);
  });
});
