import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PANELS,
  closeGroup,
  defaultLayout,
  dockPanel,
  floatPanel,
  groupFront,
  groupTabs,
  panelHome,
  parseLayout,
  parsePanelCommand,
  serializeLayout,
  setPanelOpen,
  setSideDock,
  sideInset,
  togglePanel,
  SIDE,
} from "./panels";
import {
  WORKSPACE_PRESETS,
  deleteWorkspace,
  emptyStore,
  parseStore,
  resetWorkspace,
  saveAsWorkspace,
  serializeStore,
  switchWorkspace,
} from "./workspaces";

const all = PANELS.map((p) => p.id);
const rect = { anchor: "left" as const, x: 400, y: 80, w: 320, h: null };

describe("side docks", () => {
  it("docks a floating panel as a tab of a group and brings it to the front", () => {
    const l = dockPanel(defaultLayout(), "avatars", { kind: "tab", side: "right", group: "right-1" });
    const home = panelHome(l, "avatars")!;
    expect(home.side).toBe("right");
    expect(home.group.panels.at(-1)).toBe("avatars");
    expect(groupFront(l, home.group, all)).toBe("avatars");
    expect(l.open.avatars).toBe(true);
  });

  it("moves a docked panel to a new group, and drops a group left empty", () => {
    let l = dockPanel(defaultLayout(), "layers", { kind: "new-group", side: "right", index: 0 });
    expect(l.side.left.groups.map((g) => g.panels)).toEqual([["preset", "media"]]);
    expect(l.side.right.groups[0].panels).toEqual(["layers"]);
    l = floatPanel(l, "layers", rect);
    expect(panelHome(l, "layers")).toBeNull();
    expect(l.rects.layers).toEqual(rect);
    expect(l.side.right.groups.map((g) => g.panels)).toEqual([["parameters", "typography", "animation", "effects"]]);
  });

  it("never docks the timeline into a side dock", () => {
    const l = defaultLayout();
    expect(dockPanel(l, "timeline", { kind: "new-group", side: "left", index: 0 })).toBe(l);
  });

  it("brings a docked panel behind another tab to the front instead of closing it", () => {
    let l = togglePanel(defaultLayout(), "typography");
    expect(l.open.typography).toBe(true);
    expect(panelHome(l, "typography")!.group.active).toBe("typography");
    l = togglePanel(l, "typography");
    expect(l.open.typography).toBe(false);
    // Closed, it keeps its place and opens there again.
    l = setPanelOpen(l, "typography", true);
    expect(panelHome(l, "typography")!.group.active).toBe("typography");
  });

  it("closes a whole group and hides an empty dock", () => {
    let l = closeGroup(defaultLayout(), "right-1");
    expect(groupTabs(l, l.side.right.groups[0], all)).toEqual([]);
    expect(sideInset(l, "right", all)).toBe(0);
    l = setSideDock(l, "left", { iconsOnly: true });
    expect(sideInset(l, "left", all)).toBe(SIDE.iconStrip);
    // Opening a panel of a dock folded to icons unfolds it.
    l = setPanelOpen(l, "layers", true);
    expect(l.side.left.iconsOnly).toBe(false);
  });

  it("keeps the docks through storage and drops bad groups", () => {
    const l = dockPanel(defaultLayout(), "captions", { kind: "new-group", side: "left", index: 1 });
    expect(parseLayout(serializeLayout(l))).toEqual(l);
    const bad = parseLayout(
      JSON.stringify({
        side: {
          left: { width: 9999, groups: [{ id: "a", panels: ["layers", "timeline", "nope"], active: "x" }, { id: "b", panels: ["layers"] }] },
        },
      })
    );
    expect(bad.side.left.width).toBe(SIDE.maxWidth);
    expect(bad.side.left.groups).toEqual([{ id: "a", panels: ["layers"], active: "layers", collapsed: false }]);
  });

  it("opens layouts saved before the docks in the Edit workspace", () => {
    const old = parseLayout(JSON.stringify({ open: { avatars: true }, dock: { height: 333, collapsed: true } }));
    expect(old.side).toEqual(defaultLayout().side);
    expect(old.dock.height).toBe(333);
  });
});

describe("workspaces", () => {
  it("has built-in workspaces whose docked panels are all real panels", () => {
    for (const w of WORKSPACE_PRESETS) {
      const l = w.build();
      const docked = [...l.side.left.groups, ...l.side.right.groups].flatMap((g) => g.panels);
      expect(docked.every((id) => all.includes(id))).toBe(true);
      expect(new Set(docked).size).toBe(docked.length);
    }
  });

  it("keeps each workspace's changes when switching, until reset", () => {
    let store = emptyStore();
    const changed = floatPanel(defaultLayout(), "layers", rect);
    let r = switchWorkspace(store, changed, "audio");
    expect(r.store.active).toBe("audio");
    expect(r.layout.side.right.groups.map((g) => g.panels)).toEqual([["audio", "voices"], ["captions"]]);
    r = switchWorkspace(r.store, r.layout, "edit");
    expect(panelHome(r.layout, "layers")).toBeNull();
    store = r.store;
    r = resetWorkspace(store);
    expect(panelHome(r.layout, "layers")?.side).toBe("left");
    expect(switchWorkspace(store, changed, "nope").layout).toBe(changed);
  });

  it("saves the current arrangement as a new workspace and deletes it", () => {
    const layout = dockPanel(defaultLayout(), "avatars", { kind: "new-group", side: "right", index: 0 });
    let store = saveAsWorkspace(emptyStore(), layout, "  Avatars <b>work</b> ");
    const custom = store.custom[0];
    expect(custom.name).toBe("Avatars bworkb");
    expect(store.active).toBe(custom.id);
    expect(panelHome(custom.saved, "avatars")?.side).toBe("right");
    store = saveAsWorkspace(store, layout, "Avatars <b>work</b>");
    expect(new Set(store.custom.map((w) => w.id)).size).toBe(2);
    const parsed = parseStore(serializeStore(store));
    expect(parsed.custom.map((w) => w.name)).toEqual(store.custom.map((w) => w.name));
    expect(parsed.active).toBe(store.active);
    const del = deleteWorkspace(parsed, parsed.active);
    expect(del.switchTo).toBe("edit");
    expect(del.store.custom.length).toBe(1);
  });

  it("ignores a malformed store", () => {
    expect(parseStore("nope")).toEqual(emptyStore());
    expect(parseStore(JSON.stringify({ active: "custom-x", custom: [{ id: "../x", saved: "{}" }] }))).toEqual(emptyStore());
  });

  it("switches workspace from the Mac app's Window menu, which lists the same workspaces", () => {
    expect(parsePanelCommand({ type: "workspace", id: "audio" })).toEqual({ type: "workspace", id: "audio" });
    expect(parsePanelCommand({ type: "workspace", id: "../x" })).toBeNull();
    const main = readFileSync(resolve(__dirname, "../../../../desktop/src/main.js"), "utf8");
    const native = [...main.matchAll(/\{ id: "([a-z-]+)", label: "[^"]+" \}/g)].map((m) => m[1]);
    expect(native).toEqual(WORKSPACE_PRESETS.map((w) => w.id));
  });
});
