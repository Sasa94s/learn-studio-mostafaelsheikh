import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { AvatarProfile } from "@/types/avatar";
import { designPicture } from "./designer/draw";
import { KIT_AVATARS, KIT_PRIMARY_AVATAR_ID } from "./library";
import { faceBox, faceMapFor, faceMotion, isFaceMap, partAngle, warpFace, type PictureFaceMap, type Pixels } from "./pictureFace";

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

describe("a drawn face that turns, frowns, glances and shows its tongue", () => {
  const base = faceMapFor(KIT_AVATARS.find((a) => faceMapFor(a)?.drawn?.lid && faceMapFor(a)?.chin)!)!;
  const eyeMiddle = (eye: PictureFaceMap["eyeLeft"]) => {
    const [a, b] = [middle(eye.upper), middle(eye.lower)];
    return { cx: a[0], cy: (a[1] + b[1]) / 2, r: (b[1] - a[1]) * 0.3 };
  };
  const topOf = (eye: PictureFaceMap["eyeLeft"]) => Math.min(...eye.upper.map((p) => p[1]));
  /** A straight brow over the eye. */
  const browOver = (eye: PictureFaceMap["eyeLeft"]) => eye.upper.map(([x]): [number, number] => [x, topOf(eye) - 24]);
  const map: PictureFaceMap = {
    ...base,
    depth: 0.5,
    brows: { right: browOver(base.eyeRight), left: browOver(base.eyeLeft), band: 4 },
    iris: { right: eyeMiddle(base.eyeRight), left: eyeMiddle(base.eyeLeft) },
  };
  /** The flat picture with a black brow over each eye and a black iris in it. */
  const marked = () => {
    const src = picture(map);
    const black = (x: number, y: number) => src.data.set([0, 0, 0, 255], (Math.round(y) * map.width + Math.round(x)) * 4);
    for (const brow of [map.brows!.right, map.brows!.left]) {
      for (let x = Math.ceil(brow[0][0]); x <= brow[brow.length - 1][0]; x++) {
        const k = Math.max(1, brow.findIndex((p) => p[0] >= x));
        const y = brow[k - 1][1] + ((brow[k][1] - brow[k - 1][1]) * (x - brow[k - 1][0])) / (brow[k][0] - brow[k - 1][0]);
        for (let d = -3; d <= 3; d++) black(x, y + d);
      }
    }
    for (const iris of [map.iris!.right, map.iris!.left]) {
      for (let y = -iris.r; y <= iris.r; y++) for (let x = -iris.r; x <= iris.r; x++) if (x * x + y * y <= iris.r * iris.r) black(iris.cx + x, iris.cy + y);
    }
    return src;
  };
  const play = (frame: Record<string, number>, with_: PictureFaceMap = map) => {
    const src = marked();
    const box = faceBox(with_);
    const out = new Uint8ClampedArray(box.w * box.h * 4);
    warpFace(src, with_, faceMotion(frame), out);
    const dark = (x: number, y: number) => out[((Math.round(y) - box.y) * box.w + Math.round(x) - box.x) * 4] < 60;
    /** The middle of the dark pixels in a box of the picture. */
    const darkMiddle = (x0: number, y0: number, x1: number, y1: number) => {
      let n = 0;
      let sx = 0;
      let sy = 0;
      for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) {
        if (!dark(x, y)) continue;
        n++;
        sx += x;
        sy += y;
      }
      return { n, x: sx / n, y: sy / n };
    };
    return { out, box, dark, darkMiddle };
  };
  const browBox = (eye: PictureFaceMap["eyeLeft"]) => [eye.upper[0][0], topOf(eye) - 60, eye.upper[eye.upper.length - 1][0], topOf(eye) - 8] as const;
  const irisBox = (eye: PictureFaceMap["eyeLeft"]) => [eye.upper[0][0], Math.min(...eye.upper.map((p) => p[1])), eye.upper[eye.upper.length - 1][0], Math.max(...eye.lower.map((p) => p[1]))] as const;

  it("turns and nods in depth: the middle of the face travels, its edge stays", () => {
    const rest = play({});
    const turned = play({ "head.yaw": 0.06 });
    const flat = play({ "head.yaw": 0.06 }, { ...map, depth: undefined });
    const eye = (p: ReturnType<typeof play>) => p.darkMiddle(...irisBox(map.eyeLeft)).x;
    // The eye goes to the picture's right with the turn, further than the whole head's small shift.
    expect(eye(turned) - eye(rest)).toBeGreaterThan(4);
    expect(eye(turned) - eye(flat)).toBeGreaterThan(3);
    // A nod takes the eyes down.
    const nod = play({ "head.pitch": 0.06 });
    expect(nod.darkMiddle(...irisBox(map.eyeLeft)).y - rest.darkMiddle(...irisBox(map.eyeLeft)).y).toBeGreaterThan(3);
    // Nothing is torn: the picture stays whole and the corner of the box is the picture's own.
    expect(Array.from(turned.out.slice(0, 4))).toEqual(Array.from(rest.out.slice(0, 4)));
  });

  it("keeps the face's size in a nod: the whole head goes, and brow and eye stay as far apart", () => {
    const rest = play({});
    const nod = play({ "head.pitch": 0.07 });
    const open = irisBox(map.eyeLeft);
    const eyeY = (p: ReturnType<typeof play>) => p.darkMiddle(open[0], open[1] + 20, open[2], open[3] + 45).y;
    const wide = [map.eyeLeft.upper[0][0], topOf(map.eyeLeft) - 90, map.eyeLeft.upper[map.eyeLeft.upper.length - 1][0], topOf(map.eyeLeft) + 24] as const;
    const browY = (p: ReturnType<typeof play>, by: number) => p.darkMiddle(wide[0], wide[1] + by, wide[2], topOf(map.eyeLeft) - 8 + by).y;
    const moved = eyeY(nod) - eyeY(rest);
    expect(moved).toBeGreaterThan(8);
    // The brow came down with the eye: under 4% of the squeeze a flat slide of the middle alone would give.
    expect(Math.abs(browY(nod, moved) - browY(rest, 0) - moved)).toBeLessThan(2);
    // A face with depth also tilts further than a flat one.
    const tilt = (with_: PictureFaceMap) => Math.abs(play({ "head.roll": 0.04 }, with_).darkMiddle(...irisBox(map.eyeLeft)).x - play({}, with_).darkMiddle(...irisBox(map.eyeLeft)).x);
    expect(tilt(map)).toBeGreaterThan(tilt({ ...map, depth: undefined }) * 1.5);
  }, 60_000);

  it("lifts the brows a little with an open mouth, and brings the cheeks in as the face gets longer", () => {
    expect(faceMotion({ "face.jawOpen": 0.5 }).browLeft[0]).toBeGreaterThan(0.15);
    expect(faceMotion({ "face.jawOpen": 0.5, "face.browDownLeft": 0.3 }).browLeft[0]).toBeLessThan(0);
    // A column of the cheek beside the mouth comes from further out when the jaw is down.
    const src = picture(map);
    const [mx, my] = middle(map.mouthLower);
    const jawHalf = (map.chin![map.chin!.length - 1][0] - map.chin![0][0]) / 2;
    const mouthHalf = (map.mouthLower[map.mouthLower.length - 1][0] - map.mouthLower[0][0]) / 2;
    const x = Math.round(mx + (mouthHalf * 1.3 + jawHalf * 0.85) / 2);
    for (let y = 0; y < map.height; y++) for (let d = -1; d <= 1; d++) src.data.set([0, 0, 0, 255], (y * map.width + x + d) * 4);
    const line = (frame: Record<string, number>, with_: PictureFaceMap) => {
      const box = faceBox(with_);
      const out = new Uint8ClampedArray(box.w * box.h * 4);
      warpFace(src, with_, faceMotion(frame), out);
      // A row between the lips and the chin.
      const y = Math.round(my + (Math.max(...map.chin!.map((p) => p[1])) - my) * 0.3) - box.y;
      let n = 0;
      let sx = 0;
      for (let i = x - 20; i <= x + 20; i++) {
        if (out[(y * box.w + i - box.x) * 4] > 150) continue;
        n++;
        sx += i;
      }
      return sx / n;
    };
    expect(line({}, map) - line({ "face.jawOpen": 1 }, map)).toBeGreaterThan(1);
    expect(line({ "face.jawOpen": 1 }, { ...map, depth: undefined })).toBeCloseTo(line({}, { ...map, depth: undefined }), 1);
  });

  it("raises and lowers each brow, and leaves the eye where it is", () => {
    const browOnly = browBox(map.eyeLeft);
    const rest = play({});
    const up = play({ "face.browInnerUp": 0.2, "face.browOuterUpLeft": 0.2 });
    const down = play({ "face.browDownLeft": 0.2 });
    expect(rest.darkMiddle(...browOnly).y - up.darkMiddle(...browOnly).y).toBeGreaterThan(2);
    expect(down.darkMiddle(...browOnly).y - rest.darkMiddle(...browOnly).y).toBeGreaterThan(1.5);
    // The other brow does not frown with it.
    const other = browBox(map.eyeRight);
    expect(down.darkMiddle(...other).y).toBeCloseTo(rest.darkMiddle(...other).y, 5);
    // The iris did not move.
    expect(up.darkMiddle(...irisBox(map.eyeLeft)).y).toBeCloseTo(rest.darkMiddle(...irisBox(map.eyeLeft)).y, 1);
    // Without brows in the map, nothing changes.
    const none = { ...map, brows: undefined };
    expect(Buffer.compare(Buffer.from(play({ "face.browInnerUp": 0.2 }, none).out.buffer), Buffer.from(play({}, none).out.buffer))).toBe(0);
  }, 60_000);

  it("glances: both irises slide the same way inside their lids", () => {
    const rest = play({});
    // The person looks to their own left: to the picture's right.
    const side = play({ "face.eyeLookOutLeft": 0.4, "face.eyeLookInRight": 0.4 });
    const low = play({ "face.eyeLookDownLeft": 0.4, "face.eyeLookDownRight": 0.4 });
    for (const eye of [map.eyeLeft, map.eyeRight]) {
      const box = irisBox(eye);
      expect(side.darkMiddle(...box).x - rest.darkMiddle(...box).x).toBeGreaterThan(1.5);
      expect(low.darkMiddle(...box).y - rest.darkMiddle(...box).y).toBeGreaterThan(0.5);
      // The iris keeps its size: it slides, it is not smeared.
      expect(side.darkMiddle(...box).n / rest.darkMiddle(...box).n).toBeGreaterThan(0.8);
      expect(side.darkMiddle(...box).n / rest.darkMiddle(...box).n).toBeLessThan(1.25);
    }
    const none = { ...map, iris: undefined };
    expect(Buffer.compare(Buffer.from(play({ "face.eyeLookOutLeft": 0.4 }, none).out.buffer), Buffer.from(play({}, none).out.buffer))).toBe(0);
  }, 60_000);

  it("shows the tongue behind the upper teeth for ل ن ت د, on every kit picture", () => {
    for (const avatar of speaking) {
      const kit = faceMapFor(avatar)!;
      const redness = (frame: Record<string, number>) => {
        const { at } = draw(kit, frame);
        const [x, y] = middle(kit.mouthLower);
        const half = (kit.mouthUpper[kit.mouthUpper.length - 1][0] - kit.mouthUpper[0][0]) / 2;
        // Just above the lower lip of the open mouth.
        const drop = faceMotion(frame).drop * (kit.photo ? 0.7 : 1) * half;
        const [r, g, b] = at(x, y + drop - Math.max(2, drop * 0.18));
        return r - (g + b) / 2;
      };
      const open = { "face.jawOpen": 0.3 };
      const tongue = kit.drawn?.tongue ?? [158, 76, 74];
      const want = tongue[0] - (tongue[1] + tongue[2]) / 2;
      expect(redness({ ...open, "face.tongueUp": 1 }), avatar.name).toBeGreaterThan(want * (kit.photo ? 0.3 : 0.55));
      expect(redness({ ...open, "face.tongueUp": 1 }), avatar.name).toBeGreaterThan(redness(open) + 8);
    }
  }, 60_000);

  it("keeps wild values of the new moves in bounds", () => {
    const m = faceMotion({ "head.yaw": 9, "head.pitch": -9, "face.browInnerUp": 9, "face.browDownRight": 9, "face.eyeLookOutLeft": 9, "face.eyeLookInRight": 9, "face.eyeLookUpLeft": 9, "face.eyeLookUpRight": 9, "face.tongueUp": 9, "face.tongueOut": Number.NaN });
    expect(m).toMatchObject({ turn: 0.3, nod: -0.2, browLeft: [1, 0], browRight: [0, -1], lookX: 1, lookY: -1, tongue: 1, tongueOut: 0 });
    // Shut lips hide the tongue.
    expect(faceMotion({ "face.tongueUp": 1, "face.mouthClose": 1 }).tongue).toBe(0);
  });
});

describe("an own picture with its own face map", () => {
  const base = faceMapFor(KIT_AVATARS.find((a) => faceMapFor(a)?.drawn?.lid && faceMapFor(a)?.chin)!)!;
  const portrait = { dataUrl: "data:image/png;base64,", fileName: "own.png" } as never;

  it("moves an uploaded portrait only with a face map measured for it", () => {
    const own = { ...cartoons[0], portrait, faceMap: undefined } as never;
    expect(faceMapFor(own)).toBeNull();
    expect(faceMapFor({ ...(own as object), faceMap: base } as never)).toEqual(base);
  });

  it("refuses a saved face map with a part missing or a wrong number", () => {
    expect(isFaceMap(base)).toBe(true);
    expect(isFaceMap({ ...base, eyeLeft: undefined })).toBe(false);
    expect(isFaceMap({ ...base, head: { ...base.head, rx: 0 } })).toBe(false);
    expect(isFaceMap({ ...base, mouthUpper: [[1, Number.NaN], [2, 3]] })).toBe(false);
    expect(isFaceMap(null)).toBe(false);
    expect(faceMapFor({ ...(cartoons[0] as object), portrait, faceMap: { ...base, width: -1 } } as never)).toBeNull();
  });
});
