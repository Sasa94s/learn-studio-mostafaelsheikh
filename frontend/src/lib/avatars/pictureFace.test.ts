import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { AvatarProfile } from "@/types/avatar";
import { designPicture } from "./designer/draw";
import { KIT_AVATARS, KIT_PRIMARY_AVATAR_ID } from "./library";
import { faceBox, faceMapFor, faceMotion, partAngle, warpFace, type PictureFaceMap, type Pixels } from "./pictureFace";

const cartoons = KIT_AVATARS.filter((a) => a.kind === "secondary-cartoon-3d");
/** A picture of one part of an avatar: a file of the kit, or drawn from its design. */
const hasPicture = (a: AvatarProfile, part: string) =>
  a.design ? Boolean(part === "body" ? designPicture(a.design).body : designPicture(a.design).parts[part]) : existsSync(`public${a.imageUrl!.replace(".webp", `-${part}.webp`)}`);
/** Every kit picture whose face moves: the Cartoon ones and the Real presenter's photo. */
const speaking = KIT_AVATARS.filter((a) => faceMapFor(a));
const SKIN = [200, 150, 120];

/** A flat skin-colored picture with white eyes and, where the lips are apart, white teeth. */
function picture(map: PictureFaceMap): Pixels {
  const data = new Uint8ClampedArray(map.width * map.height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...SKIN, 255], i);
  const fill = (upper: PictureFaceMap["mouthUpper"], lower: PictureFaceMap["mouthLower"]) => {
    const at = (line: PictureFaceMap["mouthUpper"], x: number) => {
      const k = Math.max(1, line.findIndex((p) => p[0] >= x));
      const [a, b] = [line[k - 1], line[k]];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    };
    for (let x = Math.ceil(upper[0][0]); x < upper[upper.length - 1][0]; x++) {
      for (let y = Math.ceil(at(upper, x)); y < at(lower, x); y++) data.set([255, 255, 255, 255], (y * map.width + x) * 4);
    }
  };
  fill(map.eyeRight.upper, map.eyeRight.lower);
  fill(map.eyeLeft.upper, map.eyeLeft.lower);
  fill(map.mouthUpper, map.mouthLower);
  return { data, width: map.width, height: map.height };
}

function draw(map: PictureFaceMap, frame: Record<string, number>) {
  const src = picture(map);
  const box = faceBox(map);
  const out = new Uint8ClampedArray(box.w * box.h * 4);
  warpFace(src, map, faceMotion(frame), out);
  const at = (x: number, y: number) => {
    const i = ((Math.round(y) - box.y) * box.w + Math.round(x) - box.x) * 4;
    return Array.from(out.slice(i, i + 4));
  };
  return { src, box, out, at };
}

const middle = (points: PictureFaceMap["mouthUpper"]) => points[Math.floor(points.length / 2)];

describe("the kit's Cartoon pictures", () => {
  it("moves the face of every kit picture, Real and Cartoon", () => {
    expect(cartoons.length).toBe(16);
    for (const a of cartoons) expect(faceMapFor(a)).not.toBeNull();
    // Mostafa: the studio moves whichever avatar is picked, his Real photo too.
    expect(faceMapFor(KIT_AVATARS.find((a) => a.id === KIT_PRIMARY_AVATAR_ID)!)?.photo).toBe(true);
    // An uploaded portrait has no measured face yet: it moves as a whole picture.
    expect(faceMapFor({ ...cartoons[0], portrait: { dataUrl: "data:," } as never })).toBeNull();
    // A clone keeps its kit picture, and with it the face map; a name that is not a picture has none.
    expect(faceMapFor({ ...cartoons[0], kind: "primary-human-3d" })).not.toBeNull();
    expect(faceMapFor({ kind: "secondary-cartoon-3d", imageUrl: "constructor" })).toBeNull();
  });

  it.each(speaking.map((a) => [a.name, faceMapFor(a)!] as const))("%s: speaks, closes the lips and blinks", (_name, map) => {
    const rest = draw(map, {});
    const [mx, my] = middle(map.mouthUpper);
    const [ex, top] = middle(map.eyeRight.upper);
    const bottom = middle(map.eyeRight.lower)[1];
    const eyeY = (top + bottom) / 2;
    const near = (c: number[], color: readonly number[]) => c.slice(0, 3).every((v, i) => Math.abs(v - color[i]) < 12);
    const isSkin = (c: number[]) => near(c, SKIN);
    // A drawing with flat lids closes the eye with the lid's own color.
    const isLid = (c: number[]) => near(c, map.drawn?.lid ?? SKIN);

    // An empty frame is the picture as drawn, away from the lips' own edge.
    expect(rest.at(ex, eyeY)).toEqual([255, 255, 255, 255]);
    expect(isSkin(rest.at(mx, my + 40))).toBe(true);

    // Open: the dark inside of the mouth shows under the teeth.
    const open = draw(map, { "face.jawOpen": 0.6 });
    const dark = Array.from({ length: 30 }, (_, k) => open.at(mx, my + k)).some((c) => c[0] < 120);
    expect(dark).toBe(true);
    // Pressed lips (ب, م) hide everything between them, even with the jaw moving.
    const shut = draw(map, { "face.jawOpen": 0.3, "face.mouthPressLeft": 0.5, "face.mouthPressRight": 0.5 });
    for (let k = -10; k <= 25; k++) expect(isSkin(shut.at(mx, my + k))).toBe(true);

    // The person's right eye is on the picture's left, and only that lid closes.
    const wink = draw(map, { "face.eyeBlinkRight": 1 });
    expect(isLid(wink.at(ex, eyeY))).toBe(true);
    const [lx, lt] = middle(map.eyeLeft.upper);
    expect(wink.at(lx, (lt + middle(map.eyeLeft.lower)[1]) / 2)[2]).toBe(255);
  });

  it.each(speaking.map((a) => [a.name, faceMapFor(a)!] as const))("%s: brings the lower lip up to the teeth for ف", (_name, map) => {
    const [mx, my] = middle(map.mouthUpper);
    const low = middle(map.mouthLower)[1];
    const half = (map.mouthUpper[map.mouthUpper.length - 1][0] - map.mouthUpper[0][0]) / 2;
    const fv = draw(map, { "face.jawOpen": 0.08, "face.mouthRollLower": 0.55, "face.mouthUpperUpLeft": 0.25, "face.mouthUpperUpRight": 0.25 });
    const open = draw(map, { "face.jawOpen": 0.58 });
    const darkRows = (d: ReturnType<typeof draw>) => Array.from({ length: Math.ceil(half * 0.6) }, (_, k) => d.at(mx, Math.max(my, low) + k - 2)).filter((c) => c[0] < 120).length;
    // Almost no dark opening, unlike an open vowel: the lower lip covers it.
    expect(darkRows(fv)).toBeLessThan(Math.max(2, darkRows(open) / 3));
    expect(faceMotion({ "face.mouthRollLower": 0.55 }).bite).toBeGreaterThan(0.9);
  });

  it("closes a big drawn eye down to its lower lid, with the lash line along it", () => {
    const map = faceMapFor(cartoons.find((a) => a.id === "kit-look-bold")!)!;
    const shut = draw(map, { "face.eyeBlinkRight": 1 });
    const x = middle(map.eyeRight.upper)[0];
    const bottom = middle(map.eyeRight.lower)[1];
    for (let y = middle(map.eyeRight.upper)[1] + 2; y < bottom - 1; y++) expect(shut.at(x, y)[2]).toBeLessThan(200); // no white left
    expect(shut.at(x, bottom - 5).slice(0, 3)).toEqual([...map.drawn!.lash!]);
  });

  it("keeps the shoulders still while a look talks and turns its head", () => {
    const withBody = cartoons.map((a) => faceMapFor(a)!).filter((m) => m.body && m.chin);
    expect(withBody.length).toBe(13);
    for (const map of withBody) {
      const src = picture(map);
      for (let i = 0; i < src.data.length; i += 4) src.data[i] = ((i / 4 / map.width) | 0) % 256; // each row its own red
      const box = faceBox(map);
      const out = new Uint8ClampedArray(box.w * box.h * 4);
      warpFace(src, map, faceMotion({ "head.roll": 1, "head.yaw": -1, "head.pitch": 1, "face.jawOpen": 1 }), out);
      // Under the line where the neck meets the body, and under the chin at its lowest: the lip's drop and the nod.
      const half = (map.mouthUpper[map.mouthUpper.length - 1][0] - map.mouthUpper[0][0]) / 2;
      const chinLow = Math.max(...map.chin!.map((p) => p[1])) + half * 0.31 + map.head.rx * 0.03;
      const still = Math.max(...map.body!.map((p) => p[1]), chinLow);
      const moved: number[] = [];
      for (let y = Math.ceil(still) + 1; y < box.y + box.h; y++) {
        for (let x = box.x; x < box.x + box.w; x += 7) {
          if (out[((y - box.y) * box.w + x - box.x) * 4] !== src.data[(y * map.width + x) * 4]) moved.push(y);
        }
      }
      expect(moved).toEqual([]);
    }
  });

  it("keeps a raised arm out of the picture the face moves, with a sway of its own", () => {
    for (const a of cartoons.filter((c) => c.id.startsWith("kit-look-"))) {
      const map = faceMapFor(a)!;
      expect(map.moving?.length).toBeGreaterThan(0);
      for (const part of map.moving!) {
        expect(hasPicture(a, part.part)).toBe(true);
        const angles = Array.from({ length: 200 }, (_, k) => partAngle(part, k * 40));
        expect(angles[0]).toBe(0); // as drawn
        expect(Math.max(...angles.map(Math.abs))).toBeLessThanOrEqual((part.swingDeg * Math.PI) / 180);
        expect(new Set(angles).size).toBeGreaterThan(100);
      }
      expect(hasPicture(a, "body")).toBe(true);
    }
  });

  it.each(KIT_AVATARS.filter((a) => faceMapFor(a)?.moving?.length).map((a) => [a.name, a] as const))("no moving hand of %s crosses the edge of its picture", async (_, a) => {
    for (const part of faceMapFor(a)!.moving!) {
      const { data, info } = await sharp(a.design ? Buffer.from(designPicture(a.design).parts[part.part]) : `public${a.imageUrl!.replace(".webp", `-${part.part}.webp`)}`).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
      let outside = 0;
      for (const degrees of [-part.swingDeg, part.swingDeg]) {
        const angle = ((degrees + (part.leanDeg ?? 0)) * Math.PI) / 180;
        for (let i = 0; i < data.length; i += 3) {
          if (data[i] <= 40) continue;
          const [dx, dy] = [(i % info.width) - part.pivot[0], Math.floor(i / info.width) - part.pivot[1]];
          const x = part.pivot[0] + dx * Math.cos(angle) - dy * Math.sin(angle);
          const y = part.pivot[1] + dx * Math.sin(angle) + dy * Math.cos(angle);
          if (x < 0 || x >= info.width || y < 0) outside++;
        }
      }
      expect(outside, part.part).toBe(0);
    }
  });

  it("joins the still part of the picture without a seam, whatever the head does", () => {
    for (const a of cartoons) {
      const map = faceMapFor(a)!;
      const src = picture(map);
      for (let i = 0; i < src.data.length; i += 4) src.data[i] = (i / 4 / map.width) % 256; // each row its own red
      const box = faceBox(map);
      const out = new Uint8ClampedArray(box.w * box.h * 4);
      warpFace(src, map, faceMotion({ "head.roll": 1, "head.yaw": -1, "head.pitch": 1, "face.jawOpen": 1 }), out);
      const y = box.h - 1;
      for (let x = 0; x < box.w; x++) {
        expect(out[(y * box.w + x) * 4]).toBe(src.data[((box.y + y) * map.width + box.x + x) * 4]);
      }
    }
  });

  it("keeps wild values in bounds", () => {
    const m = faceMotion({ "face.jawOpen": 9, "face.mouthPucker": 9, "face.eyeBlinkLeft": 9, "head.roll": 9, "head.yaw": Number.NaN });
    expect(m).toMatchObject({ drop: 0.62, widthScale: 0.76, blinkLeft: 1, roll: 0.09, shiftX: 0 });
  });
});
