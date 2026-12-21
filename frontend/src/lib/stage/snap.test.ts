import { describe, expect, it } from "vitest";
import { lockAxis, measureDistances, positionRange, snapMove, snapThreshold, toPx, unionBox } from "./snap";

const box = { left: 10, top: 10, right: 30, bottom: 30 };

describe("smart guides", () => {
  it("snaps a box's centre to the stage centre and draws the centre line", () => {
    // Centre at 20 moved by 29 is 49; it snaps to 50.
    const r = snapMove(box, 29, 0, [], 1.5);
    expect(r.dx).toBe(30);
    expect(r.guides.some((g) => g.axis === "x" && g.at === 50 && g.centre && g.from === 0 && g.to === 100)).toBe(true);
  });

  it("snaps edges to another layer's edge, on each axis, and leaves far moves alone", () => {
    const other = { left: 50, top: 60, right: 70, bottom: 80 };
    const r = snapMove(box, 19.4, 49.3, [{ box: other }], 1);
    // right 49.4 snaps to other's left 50; bottom 79.3 snaps to 80.
    expect(r.dx).toBeCloseTo(20);
    expect(r.dy).toBeCloseTo(50);
    // The x guide at 50 is both the other layer's edge and the stage centre.
    expect([...new Set(r.guides.map((g) => g.axis))].sort()).toEqual(["x", "y"]);
    const far = snapMove(box, 5, 5, [{ box: other }], 1);
    expect(far).toEqual({ dx: 5, dy: 5, guides: [] });
  });

  it("Shift locks to the axis that moved more", () => {
    expect(lockAxis(5, 2)).toEqual({ dx: 5, dy: 0 });
    expect(lockAxis(1, -4)).toEqual({ dx: 0, dy: -4 });
  });

  it("measures to the stage edges and the nearest facing layer, in video pixels", () => {
    const m = measureDistances(box, [{ left: 40, top: 0, right: 60, bottom: 20 }], "16:9");
    const right = m.find((x) => x.axis === "x" && x.from === 30)!;
    expect(right.to).toBe(40);
    expect(right.px).toBe(192);
    const left = m.find((x) => x.axis === "x" && x.to === 10)!;
    expect(left.from).toBe(0);
    expect(toPx(10, "y", "16:9")).toBe(108);
  });

  it("keeps X and Y inside the zone", () => {
    expect(positionRange(box, { left: 5, top: 0, right: 40, bottom: 100 })).toEqual({ x: [5, 20], y: [0, 80] });
    // A box wider than its zone holds at the zone's start.
    expect(positionRange(box, { left: 0, top: 0, right: 10, bottom: 100 }).x).toEqual([0, 0]);
  });

  it("groups move as one box, and the snap distance follows the screen size", () => {
    expect(unionBox([box, { left: 50, top: 5, right: 60, bottom: 15 }])).toEqual({ left: 10, top: 5, right: 60, bottom: 30 });
    expect(snapThreshold(600)).toBe(1);
  });
});
