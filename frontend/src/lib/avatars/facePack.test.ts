import { describe, expect, it } from "vitest";
import { KIT_AVATARS } from "./library";
import { checkFacePack, FACE_PACK_FORMAT, FACE_PACK_VERSION, mapFitsPicture } from "./facePack";
import { faceMapFor } from "./pictureFace";
import { PORTRAIT_MAX_SIDE } from "./portrait";

/** A real face map from the kit, with the size of the kit picture it was measured on. */
const kit = faceMapFor(KIT_AVATARS.find((a) => a.id === "kit-look-bold")!)!;
/** The same measured parts on a picture of a size the studio keeps without scaling. */
const map = { ...kit, width: 600, height: 400 };
const png = "data:image/png;base64,AAAA";

function pack(overrides: Record<string, unknown> = {}) {
  return {
    format: FACE_PACK_FORMAT,
    version: FACE_PACK_VERSION,
    image: { mimeType: "image/png", dataUrl: png, width: map.width, height: map.height },
    faceMap: map,
    ...overrides,
  };
}

describe("face pack", () => {
  it("reads a pack whose map was measured on its own picture", () => {
    const checked = checkFacePack(pack());
    expect(typeof checked).toBe("object");
    if (typeof checked === "string") return;
    expect(checked.image.dataUrl).toBe(png);
    expect(checked.faceMap).toEqual(map);
  });

  it("says plainly when the file is not a face pack", () => {
    expect(checkFacePack(null)).toBe("This file is not a face pack.");
    expect(checkFacePack({ hello: 1 })).toBe("This file is not a face pack.");
  });

  it("names the version it cannot read", () => {
    expect(checkFacePack(pack({ version: 9 }))).toContain("version 9");
  });

  it("refuses a picture that is not stored in the pack", () => {
    expect(checkFacePack(pack({ image: { mimeType: "image/png", dataUrl: "https://example.com/a.png", width: map.width, height: map.height } }))).toBe(
      "The face pack's picture is not stored in the pack.",
    );
    expect(checkFacePack(pack({ image: { mimeType: "image/gif", dataUrl: "data:image/gif;base64,AAAA", width: 1, height: 1 } }))).toBe(
      "The face pack's picture must be PNG, WebP or JPEG.",
    );
  });

  it("refuses a damaged face map", () => {
    expect(checkFacePack(pack({ faceMap: { width: map.width } }))).toBe("The face pack's face map is incomplete or damaged.");
  });

  it("refuses a map measured on a picture of another size, and says both sizes", () => {
    const wrong = checkFacePack(pack({ image: { mimeType: "image/png", dataUrl: png, width: map.width + 10, height: map.height } }));
    expect(wrong).toContain(`The face map was measured on ${map.width}×${map.height}`);
  });

  it("refuses a picture larger than the studio keeps, so it is never scaled under its map", () => {
    const big = { ...map, width: PORTRAIT_MAX_SIDE + 1, height: 400 };
    expect(mapFitsPicture(big, PORTRAIT_MAX_SIDE + 1, 400)).toContain(`${PORTRAIT_MAX_SIDE} px`);
    expect(mapFitsPicture(map, map.width, map.height)).toBeNull();
  });
});
