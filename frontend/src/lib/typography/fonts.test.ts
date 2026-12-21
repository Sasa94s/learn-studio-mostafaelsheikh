import { describe, expect, it } from "vitest";
import {
  BRAND_FONTS,
  BUILT_IN_FONTS,
  classifyFontUrl,
  fontFromUpload,
  fontFromUrl,
  mergeWithBuiltIns,
  safeFamilyName,
  sniffFontFormat,
  validateFont,
} from "./fonts";

describe("font library", () => {
  it("keeps the brand fonts locked and first", () => {
    expect(BRAND_FONTS.map((f) => f.family)).toEqual(["IBM Plex Sans Arabic", "Plus Jakarta Sans", "JetBrains Mono"]);
    expect(BUILT_IN_FONTS.every((f) => f.locked)).toBe(true);
    const merged = mergeWithBuiltIns([
      { ...BRAND_FONTS[0], family: "Hacked", locked: false },
      fontFromUrl("https://cdn.example.test/a.woff2", "Zed", "latin"),
      fontFromUrl("https://cdn.example.test/b.woff2", "Alpha", "latin"),
    ]);
    expect(merged.slice(0, BUILT_IN_FONTS.length)).toEqual(BUILT_IN_FONTS);
    expect(merged.slice(BUILT_IN_FONTS.length).map((f) => f.family)).toEqual(["Alpha", "Zed"]);
  });

  it("accepts https font files and stylesheets from allowed hosts only", () => {
    expect(classifyFontUrl("https://cdn.example.test/x/Font.WOFF2?v=1")).toEqual({ kind: "file", format: "woff2" });
    expect(classifyFontUrl("https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;700")).toEqual({
      kind: "css",
      family: "Readex Pro",
    });
    expect(() => classifyFontUrl("http://cdn.example.test/a.woff2")).toThrow(/https/);
    expect(() => classifyFontUrl("https://u:p@cdn.example.test/a.woff2")).toThrow(/password/);
    expect(() => classifyFontUrl("https://evil.example.test/style.css")).toThrow(/stylesheet/);
    expect(() => classifyFontUrl("javascript:alert(1)")).toThrow();
  });

  it("names a linked font from the stylesheet when no name is given", () => {
    const f = fontFromUrl("https://fonts.bunny.net/css?family=Cairo:400", "", "arabic");
    expect(f).toMatchObject({ family: "Cairo", source: "url-css", script: "arabic", locked: false });
    expect(validateFont(f)).toEqual([]);
  });

  it("keeps family names safe to put in CSS", () => {
    expect(safeFamilyName('X"; } body { color: red')).toBe("X body color red");
    expect(validateFont({ ...fontFromUrl("https://cdn.example.test/a.woff2", "ok", "latin"), family: "bad;name" })).not.toEqual([]);
  });

  it("checks uploads by their bytes and data URL", () => {
    expect(sniffFontFormat(new Uint8Array([0x77, 0x4f, 0x46, 0x32]))).toBe("woff2");
    expect(sniffFontFormat(new Uint8Array([0x00, 0x01, 0x00, 0x00]))).toBe("truetype");
    expect(sniffFontFormat(new TextEncoder().encode("<svg"))).toBeNull();
    const ok = fontFromUpload("My-Font_Bold.woff2", "data:font/woff2;base64,d09GMgABAAA=", "", "latin");
    expect(ok.family).toBe("My Font Bold");
    expect(validateFont(ok)).toEqual([]);
    expect(validateFont({ ...ok, dataUrl: "data:text/html;base64,PHNjcmlwdD4=" })).not.toEqual([]);
    expect(() => fontFromUpload("font.exe", "data:", "", "latin")).toThrow();
  });

  it("refuses to save built-in fonts", () => {
    expect(validateFont(BRAND_FONTS[0])).toContain("Brand and catalog fonts are read-only.");
  });
});

describe("offline fonts", () => {
  it("ships every catalog font inside the app", async () => {
    const { CATALOG_FONTS } = await import("./fonts");
    const { BUNDLED_CATALOG_FONTS } = await import("./bundledFonts");
    expect(Object.keys(BUNDLED_CATALOG_FONTS).sort()).toEqual(CATALOG_FONTS.map((f) => f.id).sort());
  });

  it("loads no font from the network in the app layout", async () => {
    const { readFileSync } = await import("node:fs");
    const layout = readFileSync(new URL("../../app/layout.tsx", import.meta.url), "utf8");
    expect(layout).not.toMatch(/https?:\/\//);
  });
});
