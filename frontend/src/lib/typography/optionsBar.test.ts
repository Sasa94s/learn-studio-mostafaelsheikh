import { describe, expect, it } from "vitest";
import { nextFontScale, optionsTextLayer } from "./optionsBar";

describe("options bar", () => {
  it("edits the selected box's text, and keeps the last text for other selections", () => {
    expect(optionsTextLayer("diagram", "captions")).toBe("diagram");
    expect(optionsTextLayer("captions", "lockup")).toBe("captions");
    expect(optionsTextLayer("presenter", "badge")).toBe("badge");
    expect(optionsTextLayer(null, "diagram")).toBe("diagram");
  });

  it("grows and shrinks the font by 5% steps on a 5% grid, within range", () => {
    expect(nextFontScale(1, 1)).toBe(1.05);
    expect(nextFontScale(1.05, -1)).toBeUndefined(); // back to 100% clears the override
    expect(nextFontScale(1.03, 1)).toBe(1.05);
    expect(nextFontScale(1.03, -1)).toBeUndefined();
    expect(nextFontScale(2, 1)).toBe(2);
    expect(nextFontScale(0.6, -1)).toBe(0.6);
  });
});
