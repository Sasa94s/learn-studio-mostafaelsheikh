import { describe, expect, it } from "vitest";
import { pictureVerdict } from "./picture";

const picture = (...lights: number[]) => lights.flatMap((l) => [l, l, l, 255]);

describe("the picture of an input", () => {
  it("is black only when nothing in it is lit", () => {
    expect(pictureVerdict(picture(0, 16, 20), "camera")).toBe("black");
    expect(pictureVerdict(picture(16, 16, 16), "screen")).toBe("black");
    expect(pictureVerdict([], "screen")).toBe("waiting");
  });

  it("can be too dark for a camera, not for a screen in a dark theme", () => {
    const dim = picture(18, 20, 30, 60);
    expect(pictureVerdict(dim, "camera")).toBe("dark");
    expect(pictureVerdict(dim, "screen")).toBe("good");
    expect(pictureVerdict(picture(90, 120, 60), "camera")).toBe("good");
  });
});
