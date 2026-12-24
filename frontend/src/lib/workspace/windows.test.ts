import { describe, expect, it } from "vitest";
import { DOCK, PANELS, arrangedLayout, clampDockWidth, defaultLayout, dockInset, moveTimeline, parseLayout, resizeGroups, serializeLayout, setDock, setSideDock, timelineInsets, toggleHideAll } from "./panels";
import { keepInside, resizeBox, timelineEdgeAt } from "./windows";

const area = { width: 1000, height: 600 };
const min = { width: 200, height: 100 };
const box = { left: 300, top: 200, width: 400, height: 200 };
const all = PANELS.map((p) => p.id);

describe("resizing a window", () => {
  it("moves the dragged edges and keeps the opposite ones", () => {
    expect(resizeBox(box, "se", 50, 20, min, area)).toEqual({ left: 300, top: 200, width: 450, height: 220 });
    expect(resizeBox(box, "nw", -50, -20, min, area)).toEqual({ left: 250, top: 180, width: 450, height: 220 });
    expect(resizeBox(box, "n", 99, 30, min, area)).toEqual({ left: 300, top: 230, width: 400, height: 170 });
  });

  it("stops at the smallest size and at the area's edges", () => {
    expect(resizeBox(box, "w", 900, 0, min, area)).toEqual({ left: 500, top: 200, width: 200, height: 200 });
    expect(resizeBox(box, "nw", -900, -900, min, area)).toEqual({ left: 0, top: 0, width: 700, height: 400 });
    expect(resizeBox(box, "se", 900, 900, min, area)).toEqual({ left: 300, top: 200, width: 700, height: 400 });
  });

  it("brings a saved box back inside a smaller area", () => {
    expect(keepInside({ left: 900, top: -10, width: 400, height: 900 }, min, area)).toEqual({ left: 600, top: 0, width: 400, height: 600 });
    expect(keepInside(box, min, { width: 150, height: 80 })).toEqual({ left: 0, top: 0, width: 150, height: 80 });
  });
});

describe("the timeline at a side", () => {
  it("finds the edge the timeline is dragged to", () => {
    expect(timelineEdgeAt(50, 200, area)).toBe("left");
    expect(timelineEdgeAt(950, 200, area)).toBe("right");
    expect(timelineEdgeAt(500, 560, area)).toBe("bottom");
    expect(timelineEdgeAt(500, 200, area)).toBeNull();
    expect(timelineEdgeAt(-5, 200, area)).toBeNull();
  });

  it("takes room at its own edge only", () => {
    const canvas = { width: 1800, height: 900 };
    const l = defaultLayout();
    expect(timelineInsets(l, all, canvas)).toEqual({ left: 0, right: 0, bottom: DOCK.defaultHeight });
    const right = setDock(l, { edge: "right", width: 500 });
    expect(timelineInsets(right, all, canvas)).toEqual({ left: 0, right: 500, bottom: 0 });
    expect(dockInset(right, all, 900)).toBe(0);
    expect(timelineInsets(setDock(right, { collapsed: true }), all, canvas).right).toBe(DOCK.headerHeight);
    expect(timelineInsets(toggleHideAll(right), all, canvas).right).toBe(0);
    expect(parseLayout(serializeLayout(right))).toEqual(right);
  });

  it("leaves the stage room between it and the panel docks", () => {
    expect(clampDockWidth(900, 1440, 700)).toBe(1440 - 700 - DOCK.minStage);
    expect(clampDockWidth(900, 1000, 700)).toBe(DOCK.minWidth);
    // Folding the panel docks to icons gives the timeline the room.
    const l = setDock(defaultLayout(), { edge: "left", width: 900 });
    const icons = setSideDock(setSideDock(l, "left", { iconsOnly: true }), "right", { iconsOnly: true });
    expect(timelineInsets(icons, all, { width: 1440, height: 900 }).left).toBe(900);
  });

  it("folds the panel dock on its side when the stage would be too narrow, and opens it again", () => {
    const l = moveTimeline(defaultLayout(), "right", all, 1440);
    expect([l.side.left.iconsOnly, l.side.right.iconsOnly]).toEqual([false, true]);
    expect(parseLayout(serializeLayout(l))).toEqual(l);
    const left = moveTimeline(l, "left", all, 1440);
    expect([left.side.left.iconsOnly, left.side.right.iconsOnly]).toEqual([true, false]);
    expect(moveTimeline(left, "bottom", all, 1440)).toEqual(defaultLayout());
    // A wide window has room for all of it.
    expect(moveTimeline(defaultLayout(), "right", all, 1900).side.right.iconsOnly).toBe(false);
  });

  it("opens layouts saved before it could move at the bottom", () => {
    const { edge: _edge, width: _width, ...old } = defaultLayout().dock;
    void _edge;
    void _width;
    expect(parseLayout(JSON.stringify({ ...defaultLayout(), dock: old }))).toEqual(defaultLayout());
    expect(parseLayout(JSON.stringify({ ...defaultLayout(), dock: { ...old, edge: "top" } })).dock.edge).toBe("bottom");
  });
});

describe("resizing groups in a side dock", () => {
  const three = arrangedLayout({ left: [["preset"], ["layers"], ["media"]], right: [] });
  const sizes = (l: typeof three) => l.side.left.groups.map((g) => g.size ?? 1);

  it("moves the line between two groups and leaves the third", () => {
    const l = resizeGroups(three, { id: "left-1", height: 200 }, { id: "left-2", height: 200 }, 100);
    expect(sizes(l)).toEqual([1.5, 0.5, 1]);
    expect(parseLayout(serializeLayout(l))).toEqual(l);
  });

  it("keeps both groups big enough to use", () => {
    const [a, b] = sizes(resizeGroups(three, { id: "left-1", height: 200 }, { id: "left-2", height: 200 }, 900));
    expect(b * 200).toBeCloseTo(90);
    expect(a + b).toBeCloseTo(2);
  });
});
