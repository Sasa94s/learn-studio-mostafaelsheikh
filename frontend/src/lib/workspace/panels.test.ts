import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FILE_COMMANDS,
  PANELS,
  PANEL_MIN_W,
  bringToFront,
  clampRect,
  defaultLayout,
  floatingLayout,
  isPanelVisible,
  panelInsets,
  parseLayout,
  parsePanelCommand,
  placeRect,
  rectLeft,
  serializeLayout,
  setAllPanels,
  togglePanel,
  toggleHideAll,
} from "./panels";

const canvas = { width: 1400, height: 800 };

describe("workspace panels", () => {
  it("has one Alt shortcut per panel and unique ids", () => {
    expect(new Set(PANELS.map((p) => p.id)).size).toBe(PANELS.length);
    const keys = PANELS.flatMap((p) => (p.key ? [p.key] : []));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((k) => /^[1-9]$/.test(k))).toBe(true);
  });

  it("opens the Edit workspace by default: docked groups on both sides and the timeline", () => {
    const l = defaultLayout();
    expect(PANELS.filter((p) => l.open[p.id]).map((p) => p.id)).toEqual([
      "preset",
      "layers",
      "parameters",
      "animation",
      "typography",
      "effects",
      "timeline",
      "media",
    ]);
    expect(l.side.left.groups.map((g) => g.panels)).toEqual([["preset", "media"], ["layers"]]);
    expect(l.side.right.groups.map((g) => g.panels)).toEqual([["parameters", "typography", "animation", "effects"]]);
  });

  it("toggles a panel and brings a shown panel to the front", () => {
    let l = togglePanel(defaultLayout(), "avatars");
    expect(l.open.avatars).toBe(true);
    expect(l.order.at(-1)).toBe("avatars");
    l = togglePanel(l, "avatars");
    expect(l.open.avatars).toBe(false);
  });

  it("hide-all keeps which panels were open, and showing one panel ends it", () => {
    let l = toggleHideAll(defaultLayout());
    expect(isPanelVisible(l, "parameters")).toBe(false);
    expect(l.open.parameters).toBe(true);
    l = togglePanel(l, "typography");
    expect(l.hideAll).toBe(false);
    expect(isPanelVisible(l, "parameters")).toBe(true);
    expect(isPanelVisible(l, "typography")).toBe(true);
  });

  it("shows or hides a set of panels at once", () => {
    const ids = PANELS.map((p) => p.id);
    expect(ids.every((id) => setAllPanels(defaultLayout(), ids, true).open[id])).toBe(true);
    expect(ids.some((id) => setAllPanels(defaultLayout(), ids, false).open[id])).toBe(false);
  });

  it("brings a panel to the front without duplicating it", () => {
    const l = bringToFront(defaultLayout(), "preset");
    expect(l.order.at(-1)).toBe("preset");
    expect(l.order.length).toBe(PANELS.length);
  });

  it("keeps panels on the canvas and at least the minimum size", () => {
    const r = clampRect({ anchor: "left", x: 5000, y: -20, w: 10, h: 20 }, canvas);
    expect(r.w).toBe(PANEL_MIN_W);
    expect(r.x).toBe(canvas.width - PANEL_MIN_W);
    expect(r.y).toBe(0);
    expect(r.h).toBeGreaterThanOrEqual(160);
  });

  it("anchors a dropped panel to the nearer edge", () => {
    const right = placeRect({ anchor: "left", x: 0, y: 60, w: 400, h: null }, 980, 60, canvas);
    expect(right.anchor).toBe("right");
    expect(right.x).toBe(20);
    expect(rectLeft(right, canvas.width)).toBe(980);
    // The same panel stays 20px from the right edge in a wider window.
    expect(rectLeft(right, 2000)).toBe(1580);
    expect(placeRect(right, 100, 60, canvas).anchor).toBe("left");
  });

  it("round-trips through storage and ignores bad data", () => {
    const l = togglePanel(defaultLayout(), "versions");
    expect(parseLayout(serializeLayout(l))).toEqual(l);
    expect(parseLayout("not json")).toEqual(defaultLayout());
    const partial = parseLayout(
      JSON.stringify({ open: { avatars: true, bogus: true }, rects: { layers: { anchor: "up", x: 1 } }, order: ["layers", "nope"], side: {} })
    );
    expect(partial.open.avatars).toBe(true);
    expect(partial.rects.layers).toEqual(defaultLayout().rects.layers);
    expect(partial.order.at(-1)).toBe("layers");
    expect(partial.order.length).toBe(PANELS.length);
  });

  it("fits the stage between the side docks, whatever their neighbours", () => {
    const l = defaultLayout();
    const ids = PANELS.map((p) => p.id);
    expect(panelInsets(l, ids, 1400)).toEqual({ left: 320, right: 380 });
    expect(panelInsets(l, ids, 1400, { minShare: 0.6 })).toEqual({ left: 320, right: 380 });
    expect(panelInsets(toggleHideAll(l), ids, 1400)).toEqual({ left: 0, right: 0 });
  });

  it("fits the stage between floating panels near the edges", () => {
    const l = floatingLayout();
    const ids = PANELS.map((p) => p.id);
    // Preset/Layers are 300 wide at x 12 on the left; Parameters is 400 wide, 12 from the right.
    expect(panelInsets(l, ids, 1400)).toEqual({ left: 324, right: 424 });
    expect(panelInsets(toggleHideAll(l), ids, 1400)).toEqual({ left: 0, right: 0 });
    // In a narrower window the 400px Parameters panel reaches past the docking zone and floats.
    expect(panelInsets(l, ids, 1000)).toEqual({ left: 324, right: 0 });
    // A panel moved towards the middle floats over the stage instead of squeezing it.
    expect(panelInsets(togglePanel(l, "animation"), ids, 1280)).toEqual({ left: 324, right: 424 });
    // Panels that would leave the stage too little room all float.
    expect(panelInsets(l, ids, 1400, { minShare: 0.6 })).toEqual({ left: 0, right: 0 });
  });

  it("accepts only known commands from the Mac app menu", () => {
    expect(parsePanelCommand({ type: "toggle", id: "layers" })).toEqual({ type: "toggle", id: "layers" });
    expect(parsePanelCommand({ type: "toggle", id: "x" })).toBeNull();
    expect(parsePanelCommand({ type: "reset" })).toEqual({ type: "reset" });
    expect(parsePanelCommand("hide-all")).toBeNull();
    expect(parsePanelCommand({ type: "canvas", command: "zoom-fit" })).toEqual({ type: "canvas", command: "zoom-fit" });
    expect(parsePanelCommand({ type: "canvas", command: "rm -rf" })).toBeNull();
  });

  it("matches the Mac app's native Window menu", () => {
    const main = readFileSync(resolve(__dirname, "../../../../desktop/src/main.js"), "utf8");
    // Rows look like ["id", "Label", "9"], or ["id", "Label"] for a panel with no shortcut.
    const native = [...main.matchAll(/\["(\w+)", "[^"]+"(?:, "(\d)")?\]/g)].map((m) => [m[1], m[2] ?? null]);
    expect(native).toEqual(PANELS.map((p) => [p.id, p.key ?? null]));
  });
});

describe("File menu commands", () => {
  it("parses the Mac app's File menu commands and refuses others", () => {
    expect(parsePanelCommand({ type: "file", command: "import" })).toEqual({ type: "file", command: "import" });
    expect(parsePanelCommand({ type: "file", command: "rm -rf" })).toBeNull();
    expect(parsePanelCommand({ type: "file", command: "open-recent", id: "project_1" })).toEqual({ type: "file", command: "open-recent", id: "project_1" });
    expect(parsePanelCommand({ type: "file", command: "open-recent", id: "../x" })).toBeNull();
    expect(parsePanelCommand({ type: "file", command: "open-recent" })).toBeNull();
  });

  it("matches the Mac app's native File menu", () => {
    const main = readFileSync(resolve(__dirname, "../../../../desktop/src/projectMenu.js"), "utf8");
    const sent = [...main.matchAll(/type: "file", command: "([a-z-]+)"/g)].map((m) => m[1]).sort();
    expect(sent).toEqual([...FILE_COMMANDS].sort());
  });
});

describe("bottom dock", () => {
  it("docks the timeline open by default and keeps it out of the side insets", async () => {
    const { DOCK, dockInset, isDocked, setDock } = await import("@/lib/workspace/panels");
    const l = defaultLayout();
    expect(isDocked("timeline")).toBe(true);
    expect(l.open.timeline).toBe(true);
    expect(dockInset(l, ["timeline"], 900)).toBe(DOCK.defaultHeight);
    expect(dockInset(setDock(l, { collapsed: true }), ["timeline"], 900)).toBe(DOCK.headerHeight);
    expect(dockInset(setDock(l, { height: 5000 }), ["timeline"], 900)).toBe(630);
    expect(dockInset(togglePanel(l, "timeline"), ["timeline"], 900)).toBe(0);
    expect(dockInset(toggleHideAll(l), ["timeline"], 900)).toBe(0);
  });

  it("opens the dock for layouts saved before it existed, and keeps its size after", () => {
    const old = JSON.stringify({ ...defaultLayout(), open: { ...defaultLayout().open, timeline: false }, dock: undefined });
    expect(parseLayout(old).open.timeline).toBe(true);
    const saved = serializeLayout({ ...togglePanel(defaultLayout(), "timeline"), dock: { height: 320, collapsed: true } });
    const back = parseLayout(saved);
    expect(back.open.timeline).toBe(false);
    expect(back.dock).toEqual({ height: 320, collapsed: true });
  });
});
