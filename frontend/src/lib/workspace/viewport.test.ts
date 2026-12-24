import { describe, expect, it } from "vitest";
import {
  boxWidthForZoom,
  canvasKeyCommand,
  clampPan,
  clampZoom,
  fitBoxWidth,
  isTypingTarget,
  spaceIsTaken,
  stepZoom,
  wheelZoomFactor,
  zoomAt,
  zoomForBoxWidth,
  zoomLabel,
} from "./viewport";

const key = (k: Partial<Parameters<typeof canvasKeyCommand>[0]>) =>
  canvasKeyCommand({ key: "", code: "", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...k });

describe("canvas view", () => {
  it("fits the stage box to the free space for every aspect ratio", () => {
    expect(fitBoxWidth("16:9", 1600, 450)).toBe(800);
    expect(fitBoxWidth("16:9", 700, 900)).toBe(700);
    // 9:16 draws at 48% of its box: an 800px-high space fits a 450px-wide stage, so a 937px box.
    expect(fitBoxWidth("9:16", 2000, 800)).toBe(937);
    expect(fitBoxWidth("1:1", 2000, 600)).toBe(800);
  });

  it("measures zoom against the video's real width", () => {
    expect(boxWidthForZoom("16:9", 1)).toBe(1920);
    expect(zoomForBoxWidth("16:9", 960)).toBe(0.5);
    // A 9:16 stage at 100% is 1080 px wide, drawn in a box of 1080 / 0.48.
    expect(boxWidthForZoom("9:16", 1)).toBe(2250);
    expect(zoomForBoxWidth("1:1", boxWidthForZoom("1:1", 0.3))).toBeCloseTo(0.3);
    expect(zoomLabel(0.5)).toBe("50%");
  });

  it("steps and clamps the zoom", () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBeCloseTo(2 / 3);
    expect(stepZoom(0.42, 1)).toBe(0.5);
    expect(stepZoom(8, 1)).toBe(8);
    expect(stepZoom(0.05, -1)).toBe(0.05);
    expect(clampZoom(100)).toBe(8);
    expect(clampZoom(0)).toBe(0.05);
  });

  it("zooms toward the pointer, keeping the point under it still", () => {
    const view = { zoom: 1, pan: { x: 0, y: 0 } };
    const anchor = { x: 200, y: -100 };
    const next = zoomAt(view, 2, anchor);
    expect(next.zoom).toBe(2);
    // The stage point under the pointer was 200 px right of the stage centre; it is now 400 px.
    expect(anchor.x - next.pan.x).toBe(400);
    expect(anchor.y - next.pan.y).toBe(-200);
    // At the centre, zoom does not pan.
    expect(zoomAt(view, 2, { x: 0, y: 0 }).pan).toEqual({ x: 0, y: 0 });
  });

  it("makes wheel notches bigger steps than pinches, both ways", () => {
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1.4);
    expect(wheelZoomFactor(100)).toBeLessThan(0.71);
    expect(wheelZoomFactor(-3)).toBeLessThan(1.03);
    expect(wheelZoomFactor(-1, 1)).toBeCloseTo(wheelZoomFactor(-16));
  });

  it("keeps part of the stage on the canvas", () => {
    const pan = clampPan({ x: 5000, y: -5000 }, { width: 400, height: 225 }, { width: 1000, height: 600 });
    expect(pan).toEqual({ x: 1000 / 2 + 200 - 80, y: -(600 / 2 + 112.5 - 80) });
    expect(clampPan({ x: 10, y: 10 }, { width: 400, height: 225 }, { width: 1000, height: 600 })).toEqual({ x: 10, y: 10 });
  });

  it("maps the design-tool zoom shortcuts", () => {
    expect(key({ key: "=", code: "Equal", metaKey: true })).toBe("zoom-in");
    expect(key({ key: "+", code: "Equal", ctrlKey: true, shiftKey: true })).toBe("zoom-in");
    expect(key({ key: "-", code: "Minus", ctrlKey: true })).toBe("zoom-out");
    expect(key({ key: "0", code: "Digit0", metaKey: true })).toBe("zoom-fit");
    expect(key({ key: "1", code: "Digit1", metaKey: true })).toBe("zoom-100");
    expect(key({ key: "!", code: "Digit1", shiftKey: true })).toBe("zoom-fit");
    expect(key({ key: "=", code: "Equal" })).toBeNull();
    expect(key({ key: "1", code: "Digit1", altKey: true })).toBeNull();
  });

  it("leaves keys alone while typing", () => {
    expect(isTypingTarget({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("gives Space to playback everywhere but text, media players, menus and open dialogs", () => {
    const el = (over: object, at: { menu?: boolean; modal?: boolean } = {}) =>
      ({
        closest: () => (at.menu ? {} : null),
        ownerDocument: { querySelector: () => (at.modal ? {} : null) },
        ...over,
      }) as unknown as EventTarget;
    for (const tagName of ["BODY", "BUTTON", "SELECT", "DIV"]) expect(spaceIsTaken(el({ tagName }))).toBe(false);
    for (const type of ["range", "checkbox", "number"]) expect(spaceIsTaken(el({ tagName: "INPUT", type }))).toBe(false);
    for (const type of ["text", "search", "url"]) expect(spaceIsTaken(el({ tagName: "INPUT", type }))).toBe(true);
    for (const tagName of ["TEXTAREA", "VIDEO", "AUDIO"]) expect(spaceIsTaken(el({ tagName }))).toBe(true);
    expect(spaceIsTaken(el({ tagName: "DIV", isContentEditable: true }))).toBe(true);
    expect(spaceIsTaken(el({ tagName: "BUTTON" }, { menu: true }))).toBe(true);
    expect(spaceIsTaken(el({ tagName: "BODY" }, { modal: true }))).toBe(true);
    expect(spaceIsTaken(null)).toBe(false);
  });
});
