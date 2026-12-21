import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { buildVideoGeneratorZip } from "@/lib/bundleExporter";
import type { Lesson } from "@/types/course";
import {
  AI_BADGE_AR,
  buildSrt,
  buildVtt,
  compileBundleFiles,
  formatVttTime,
  lessonGovernance,
  wrapCaption,
} from "./compile";
import { readAssetsFromDisk } from "./testAssets";

const FIXTURES = join(__dirname, "../../../../shared/fixtures");
const preset = DEFAULT_PRESETS[0];
const lesson = DEFAULT_COURSES[0].lessons[0];
const assets = readAssetsFromDisk(preset);

const SPEC_FILES = [
  "manifest.json",
  "blueprint/preset.json",
  "blueprint/tokens.css",
  "blueprint/tokens.json",
  "prompts/primary-presenter.prompt.txt",
  "prompts/secondary-avatar.prompt.txt",
  "prompts/background-light.prompt.txt",
  "prompts/background-dark.prompt.txt",
  "prompts/drone-overlay.prompt.txt",
  "lesson/lesson-metadata.json",
  "lesson/script.ar.md",
  "lesson/captions.ar.vtt",
  "lesson/captions.ar.srt",
  "lesson/lipsync-cues.json",
  "brand-assets/original-role-lens.svg",
  "brand-assets/wordmark-compact-light.svg",
  "brand-assets/wordmark-compact-dark.svg",
];

describe("video kit bundle", () => {
  it("contains every file listed in docs/Video-Generator-Kit.md", async () => {
    const { bytes } = await buildVideoGeneratorZip(preset, lesson, assets);
    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files);
    for (const f of SPEC_FILES) expect(names).toContain(f);
  });

  it("is byte-for-byte deterministic", async () => {
    const a = await buildVideoGeneratorZip(preset, lesson, assets, { treatments: true });
    const b = await buildVideoGeneratorZip(preset, lesson, assets, { treatments: true });
    expect(Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
  });

  it("records a correct SHA-256 for every bundled file", async () => {
    const { bytes } = await buildVideoGeneratorZip(preset, lesson, assets);
    const zip = await JSZip.loadAsync(bytes);
    const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
    const bundled = Object.keys(zip.files).filter((n) => n !== "manifest.json");
    expect(Object.keys(manifest.checksums).sort()).toEqual(bundled.sort());
    for (const name of bundled) {
      const content = await zip.file(name)!.async("nodebuffer");
      expect(manifest.checksums[name]).toBe(createHash("sha256").update(content).digest("hex"));
    }
  });

  it("puts every parameter of every domain into the prompts", () => {
    const files = compileBundleFiles(preset, lesson, assets);
    const prompts = Object.entries(files)
      .filter(([k]) => k.startsWith("prompts/"))
      .map(([, v]) => v)
      .join("\n");
    // Parameter sheets use schema labels; spot-check a field from each domain that the old exporter dropped.
    for (const label of ["Blink rate", "Hair sculpt clumping", "Vignette", "Max characters per line", "Concept cue nod"]) {
      expect(prompts).toContain(`- ${label}:`);
    }
  });

  it("exports four pilot treatments for dual theme", () => {
    const files = compileBundleFiles(preset, lesson, assets, { treatments: true });
    expect(Object.keys(files).filter((k) => k.startsWith("treatments/")).sort()).toEqual([
      "treatments/primary-dark.json",
      "treatments/primary-light.json",
      "treatments/secondary-dark.json",
      "treatments/secondary-light.json",
    ]);
  });

  it("honours light-only theme export and subtitle format choice", () => {
    const lightOnly = {
      ...preset,
      background: { ...preset.background, themeExportMode: "light" as const },
      dialogueTheme: { ...preset.dialogueTheme, exportSubtitleFormats: ["vtt" as const] },
    };
    const files = compileBundleFiles(lightOnly, lesson, assets);
    expect(files["prompts/background-dark.prompt.txt"]).toBeUndefined();
    expect(files["lesson/captions.ar.srt"]).toBeUndefined();
    expect(files["lesson/captions.ar.vtt"]).toBeDefined();
  });

  it("labels an unsigned human-supervised lesson as AI-generated", () => {
    const unsigned: Lesson = { ...lesson, contentSource: "human-supervised", reviewerSignoff: undefined };
    const gov = lessonGovernance(unsigned);
    expect(gov.effectiveContentSource).toBe("ai-generated");
    expect(gov.badgeAr).toBe(AI_BADGE_AR);
    expect(gov.recommendedPresenter).toBe("secondary-cartoon-3d");
  });

  it("matches the golden checksums shared with the Python builder", async () => {
    const files = compileBundleFiles(preset, lesson, assets, { treatments: true });
    const { buildManifest } = await import("./compile");
    const manifest = await buildManifest(files, preset, lesson);
    const goldenPath = join(FIXTURES, "bundle-golden.json");
    if (process.env.UPDATE_GOLDEN || !existsSync(goldenPath)) {
      writeFileSync(
        join(FIXTURES, "bundle-input.json"),
        `${JSON.stringify({ preset, lesson, options: { treatments: true } }, null, 2)}\n`
      );
      writeFileSync(goldenPath, `${JSON.stringify(manifest, null, 2)}\n`);
    }
    expect(manifest).toEqual(JSON.parse(readFileSync(goldenPath, "utf8")));
  });
});

describe("captions", () => {
  it("rounds times without ever printing 1000ms", () => {
    expect(formatVttTime(2.9996)).toBe("00:00:03.000");
    expect(formatVttTime(3725.5)).toBe("01:02:05.500");
  });

  it("wraps by code points at the configured width", () => {
    expect(wrapCaption("aa bb cc", 5)).toEqual(["aa bb", "cc"]);
    expect(wrapCaption("toolongword x", 4)).toEqual(["toolongword", "x"]);
  });

  it("builds VTT and SRT from the same segments", () => {
    const seg = [{ id: "s", shotCode: "S1", startSec: 0, endSec: 1.25, spokenText: "hello world", visualNote: "", droneCue: "calm_idle" as const, expression: "warm_explaining" as const }];
    expect(buildVtt(seg, 44)).toBe("WEBVTT\n\n00:00:00.000 --> 00:00:01.250\nhello world\n");
    expect(buildSrt(seg, 44)).toBe("1\n00:00:00,000 --> 00:00:01,250\nhello world\n");
  });
});
