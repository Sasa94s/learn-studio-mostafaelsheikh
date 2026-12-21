import { describe, expect, it } from "vitest";
import {
  applyMediaGovernance,
  assertSavableItem,
  cleanFolder,
  cleanTags,
  fileIdFor,
  filterItems,
  folderTree,
  formatBytes,
  formatDuration,
  itemFromStoredFile,
  kindFromMime,
  shareAcrossProjects,
  sortItems,
  titleItem,
  upsertItem,
  validateItem,
} from "./bin";
import { creditLines, isCleared, licenceProblems } from "./licences";
import { guessDirection, titleProblems, titleStyle, TITLE_TEMPLATES } from "./titleTemplates";
import { planStepCapture } from "./stepCapture";
import { buildPackage, packageFileName, readPackage } from "./package";
import { sha256Hex } from "./localStore";
import type { MediaItem } from "@/types/media";

const NOW = "2026-12-21T12:00:00.000Z";
const sha = (c: string) => c.repeat(64);

function file(over: Partial<MediaItem> = {}): MediaItem {
  return {
    ...itemFromStoredFile({ sha256: sha("a"), bytes: 2048, mime: "image/png", name: "Step 1.png", width: 1920, height: 1080 }, { projectId: "p1", now: NOW }),
    ...over,
  };
}

describe("media bin records", () => {
  it("knows which files it takes", () => {
    expect(kindFromMime("video/webm;codecs=vp9")).toBe("video");
    expect(kindFromMime("audio/mpeg")).toBe("audio");
    expect(kindFromMime("image/webp")).toBe("image");
    expect(kindFromMime("image/svg+xml")).toBeNull();
    expect(kindFromMime("application/pdf")).toBeNull();
    expect(() => itemFromStoredFile({ sha256: sha("b"), bytes: 1, mime: "text/plain", name: "a.txt" }, { projectId: "p1" })).toThrow();
  });

  it("keys a file item by its SHA-256 and points at the device store's id", () => {
    const it = file();
    expect(it.id).toBe(sha("a"));
    expect(it.kind).toBe("image");
    expect(fileIdFor(it)).toBe(`med_${sha("a").slice(0, 24)}`);
    expect(validateItem(it)).toEqual([]);
  });

  it("labels recordings our own and AI images AI-generated", () => {
    const rec = itemFromStoredFile({ sha256: sha("c"), bytes: 10, mime: "video/webm", name: "", source: "recording" }, { projectId: "p1", now: NOW });
    expect(rec.origin).toBe("recording");
    expect(rec.licence.kind).toBe("own");
    expect(rec.name).toBe("Video cccccccc");
    const ai = itemFromStoredFile({ sha256: sha("d"), bytes: 10, mime: "image/png", name: "x" }, { projectId: "p1", origin: "ai-image", now: NOW });
    expect(ai.aiGenerated).toBe(true);
    expect(() => assertSavableItem({ ...ai, aiGenerated: false })).not.toThrow();
    expect(assertSavableItem({ ...ai, aiGenerated: false }).aiGenerated).toBe(true);
    expect(applyMediaGovernance(file(), "ai_pipeline").aiGenerated).toBe(true);
    expect(applyMediaGovernance(file(), "author").aiGenerated).toBe(false);
  });

  it("tidies folders and tags", () => {
    expect(cleanFolder(" Intro / /Screens// ")).toBe("Intro/Screens");
    expect(cleanTags(["UI", "ui ", "", 3, "Code"])).toEqual(["ui", "code"]);
  });

  it("refuses broken records", () => {
    expect(validateItem(file({ id: sha("b") }))).toContain("A file item is keyed by its SHA-256.");
    expect(validateItem(file({ mime: "audio/mpeg" }))).toContain("The file type does not match the item kind.");
    expect(validateItem(file({ projectId: null, inLibrary: false }))).toContain("An item outside any project must be in the library.");
    expect(validateItem(file({ thumbDataUrl: "data:text/html;base64,AAAA" }))).toContain("The preview image is too large or not an image.");
    expect(() => assertSavableItem(file({ name: "  " }))).toThrow("Give the item a name.");
  });

  it("filters by project, library, favourites, kind, folder and words", () => {
    const items = [
      file({ id: sha("1"), sha256: sha("1"), name: "Login screen", folder: "Screens/Auth", tags: ["ui"] }),
      file({ id: sha("2"), sha256: sha("2"), name: "Theme music", kind: "audio", mime: "audio/mpeg", projectId: null, inLibrary: true, favorite: true }),
      file({ id: sha("3"), sha256: sha("3"), name: "Other project", projectId: "p2" }),
    ];
    const ids = (f: Parameters<typeof filterItems>[1]) => filterItems(items, f).map((i) => i.name);
    expect(ids({ scope: "project", projectId: "p1" })).toEqual(["Login screen"]);
    expect(ids({ scope: "library", projectId: "p1" })).toEqual(["Theme music"]);
    expect(ids({ scope: "favorites", projectId: "p1" })).toEqual(["Theme music"]);
    expect(ids({ scope: "project", projectId: "p1", folder: "Screens" })).toEqual(["Login screen"]);
    expect(ids({ scope: "project", projectId: "p1", folder: "Screen" })).toEqual([]);
    expect(ids({ scope: "project", projectId: "p1", query: "login UI" })).toEqual(["Login screen"]);
    expect(ids({ scope: "library", projectId: "p1", kind: "image" })).toEqual([]);
    expect(folderTree(items)).toEqual(["Screens", "Screens/Auth"]);
  });

  it("sorts and upserts", () => {
    const a = file({ id: sha("1"), name: "Step 10", bytes: 5, createdAt: "2026-12-20T00:00:00Z" });
    const b = file({ id: sha("2"), name: "Step 2", bytes: 9, createdAt: "2026-12-21T00:00:00Z" });
    expect(sortItems([a, b], "name").map((i) => i.name)).toEqual(["Step 2", "Step 10"]);
    expect(sortItems([a, b], "recent").map((i) => i.name)).toEqual(["Step 2", "Step 10"]);
    expect(sortItems([b, a], "size").map((i) => i.bytes)).toEqual([9, 5]);
    expect(upsertItem([a, b], { ...a, name: "renamed" }).map((i) => i.name)).toEqual(["renamed", "Step 2"]);
  });

  it("shares a file imported into a second project through the library", () => {
    expect(shareAcrossProjects(file(), "p1").inLibrary).toBe(false);
    expect(shareAcrossProjects(file(), "p2").inLibrary).toBe(true);
  });

  it("formats sizes and durations", () => {
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(15 * 1024 ** 2)).toBe("15 MB");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
  });
});

describe("licences", () => {
  const sound = (licence: MediaItem["licence"]) => ({ origin: "sound-library" as const, licence });

  it("only takes music and sound effects with a reusable licence and a source page", () => {
    expect(licenceProblems(sound({ kind: "unknown" }))).toHaveLength(2);
    expect(licenceProblems(sound({ kind: "own", sourceUrl: "https://x.test/a" }))).toHaveLength(1);
    expect(licenceProblems(sound({ kind: "pixabay", sourceUrl: "https://pixabay.com/music/x" }))).toEqual([]);
    expect(licenceProblems(sound({ kind: "cc0", sourceUrl: "http://freesound.org/s/1" }))).toContain("The licence source link must start with https://.");
    expect(licenceProblems(sound({ kind: "cc-by", sourceUrl: "https://freesound.org/s/1" }))).toContain("CC BY needs the author and the credit line.");
  });

  it("collects credit lines once", () => {
    const by = file({ licence: { kind: "cc-by", author: "A", attribution: "Click by A (CC BY 4.0)" } });
    expect(creditLines([by, { ...by, id: "x" }, file()])).toEqual(["Click by A (CC BY 4.0)"]);
    expect(isCleared(by)).toBe(true);
    expect(isCleared(file())).toBe(false);
  });
});

describe("title templates", () => {
  it("makes title items that fit their template", () => {
    const t = titleItem("lower-third", "مصطفى الشيخ", { projectId: "p1", subheading: "Software engineer", now: NOW, id: "title-abc" });
    expect(t.kind).toBe("title");
    expect(t.folder).toBe("Titles");
    expect(validateItem(t)).toEqual([]);
    expect(titleProblems({ templateId: "lower-third", heading: "x".repeat(49), direction: "ltr" })).toHaveLength(1);
    expect(titleProblems({ templateId: "nope", heading: "x", direction: "ltr" })).toEqual(["Unknown title template."]);
    expect(() => titleItem("nope", "x", { projectId: "p1" })).toThrow();
  });

  it("uses brand tokens only, and lower thirds stay above the captions", () => {
    for (const tpl of TITLE_TEMPLATES) {
      const css = JSON.stringify(titleStyle(tpl, 1280));
      expect(css).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
      expect(tpl.box.x + tpl.box.w).toBeLessThanOrEqual(100);
      expect(tpl.box.y + tpl.box.h).toBeLessThanOrEqual(100);
    }
    const lt = TITLE_TEMPLATES.find((t) => t.kind === "lower-third")!;
    expect(lt.box.y + lt.box.h).toBeLessThanOrEqual(80);
  });

  it("guesses the reading direction", () => {
    expect(guessDirection("مقدمة الدرس")).toBe("rtl");
    expect(guessDirection("Intro")).toBe("ltr");
  });
});

describe("step capture", () => {
  const shots = ["Step 2", "Step 10", "Step 1"].map((name, i) =>
    file({ id: sha(String(i)), sha256: sha(String(i)), name, createdAt: `2026-12-21T00:00:0${3 - i}Z` })
  );

  it("orders screenshots and plays the transition over the start of the next clip", () => {
    const plan = planStepCapture(shots, { holdMs: 2000, transition: "fade", transitionMs: 500 });
    expect(plan.clips.map((c) => c.startMs)).toEqual([0, 2000, 4000]);
    expect(plan.clips[0].transitionIn).toBe("none");
    expect(plan.clips[1]).toMatchObject({ transitionIn: "fade", transitionMs: 500 });
    expect(plan.totalMs).toBe(6000);
    expect(plan.clips.map((c) => c.itemId)).toEqual([sha("2"), sha("0"), sha("1")]);
    expect(planStepCapture(shots, { order: "taken" }).clips.map((c) => c.itemId)).toEqual([sha("2"), sha("1"), sha("0")]);
  });

  it("opens with a title, clamps times and skips what is not an image", () => {
    const audio = file({ id: "aud", kind: "audio", mime: "audio/mpeg" });
    const plan = planStepCapture([...shots, audio], { titleId: "title-x", titleMs: 50, holdMs: 99_999, transition: "none", order: "picked" });
    expect(plan.clips[0]).toMatchObject({ itemId: "title-x", kind: "title", durationMs: 1000 });
    expect(plan.clips[1].durationMs).toBe(20000);
    expect(plan.clips[1].transitionMs).toBe(0);
    expect(plan.skipped).toEqual(["aud"]);
  });
});

describe("asset packages", () => {
  it("round-trips items and files and checks every hash", async () => {
    const bytes = new TextEncoder().encode("png bytes");
    const hash = await sha256Hex(bytes.buffer.slice(0) as ArrayBuffer);
    const img = file({ id: hash, sha256: hash, bytes: bytes.length, favorite: true });
    const title = titleItem("intro-card", "مقدمة", { projectId: "p1", now: NOW, id: "title-intro" });
    const lost = file({ id: sha("f"), sha256: sha("f"), name: "Lost" });
    const pkg = await buildPackage("Brand intro", [img, title, lost], async (i) => (i.sha256 === hash ? new Blob([bytes], { type: "image/png" }) : null), NOW);
    expect(pkg.missing).toEqual(["Lost"]);
    expect(pkg.manifest.files).toHaveLength(1);

    const read = await readPackage(pkg.bytes, NOW);
    expect(read.items.map((i) => i.name)).toEqual(["Step 1.png", "Intro: مقدمة"]);
    expect(read.items.every((i) => i.projectId === null && i.inLibrary && !i.favorite)).toBe(true);
    expect(read.files).toHaveLength(1);
    expect(read.files[0].name).toBe("Step 1.png");
    expect(read.rejected).toEqual([]);
  });

  it("refuses files that do not match their hash and things that are not packages", async () => {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const bad = file();
    zip.file("manifest.json", JSON.stringify({ format: "learn-studio-package", version: 1, name: "x", createdAt: NOW, items: [bad], files: [{ sha256: bad.sha256, path: `files/${bad.sha256}.png`, bytes: 3, mime: "image/png" }] }));
    zip.file(`files/${bad.sha256}.png`, "abc");
    const read = await readPackage(await zip.generateAsync({ type: "uint8array" }), NOW);
    expect(read.items).toEqual([]);
    expect(read.rejected.map((r) => r.reason)).toEqual(["The file does not match its SHA-256.", "Its file is missing from the package."]);

    const empty = new JSZip();
    empty.file("a.txt", "x");
    await expect(readPackage(await empty.generateAsync({ type: "uint8array" }))).rejects.toThrow("no manifest.json");
    expect(packageFileName(" Brand Intro! ")).toBe("brand-intro.lspkg");
  });
});
