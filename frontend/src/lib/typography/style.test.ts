import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { cleanTextStyle, setTextStyle, textLayerCss, textStyleWarnings, usedFontFamilies } from "./style";

const preset = DEFAULT_PRESETS[0];
const defaults = { fontFamilies: ["IBM Plex Sans Arabic"], baseSize: "20px" };

describe("stage typography", () => {
  it("uses the preset's brand fonts when nothing is set", () => {
    expect(preset.typography).toBeUndefined();
    expect(textLayerCss(preset, "captions", defaults)).toEqual({
      fontFamily: '"IBM Plex Sans Arabic", system-ui, sans-serif',
      fontSize: "20px",
    });
  });

  it("clamps values and puts the chosen font first", () => {
    const next = setTextStyle(preset, "captions", { fontFamily: "Cairo", fontSizeScale: 9, lineHeight: 0.2, fontWeight: 700 });
    expect(next.typography?.captions).toEqual({ fontFamily: "Cairo", fontSizeScale: 2, lineHeight: 1, fontWeight: 700 });
    const css = textLayerCss(next, "captions", defaults);
    expect(css.fontFamily).toBe('"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif');
    expect(css.fontSize).toBe("calc(20px * 2)");
    expect(usedFontFamilies(next)).toEqual(["Cairo"]);
  });

  it("keeps the lockup and badge on brand: typeface, size and weight only", () => {
    expect(
      cleanTextStyle("badge", { fontFamily: "Cairo", colorHex: "#ff0000", lineHeight: 2, align: "end", fontSizeScale: 1.2 })
    ).toEqual({ fontFamily: "Cairo", fontSizeScale: 1.2 });
  });

  it("resetting the last layer removes the typography object", () => {
    const styled = setTextStyle(preset, "diagram", { fontWeight: 600 });
    expect(setTextStyle(styled, "diagram", {}).typography).toBeUndefined();
  });

  it("warns about low contrast and blue or purple text", () => {
    expect(textStyleWarnings("captions", { colorHex: "#f2f3ee" })).toEqual([]);
    expect(textStyleWarnings("captions", { colorHex: "#333333" }).join(" ")).toMatch(/caption box/);
    expect(textStyleWarnings("diagram", { colorHex: "#5b3df5" }).join(" ")).toMatch(/Blue or purple/);
  });
});
