import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { changed, redone, undone } from "@/components/avatars/designer/useDesignHistory";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { avatarPicture } from "../avatarPicture";
import { KIT_AVATARS, normalizeAvatar, validateAvatar } from "../library";
import { bodyPose } from "../performance";
import { faceBox, faceMapFor, faceMotion, lashShape, partAngle, warpFace } from "../pictureFace";
import { createDesignedAvatar, describeDesign, readRecipe, withDesign, writeRecipe } from "./designedAvatar";
import { designPicture, designUrls } from "./draw";
import { PREVIEW_MS, previewFrame } from "./previewTalk";
import { SETTINGS, TABS, cleanDesign, designOf, designProblems, isShown, randomDesign, settingById, type DesignValue, type Setting } from "./settings";
import { seeded } from "./shapes";
import { STARTERS, STARTER_VALUES } from "./starters";

/** Some other value of a setting, to see that it does something. */
const others = (s: Setting): DesignValue[] => (s.type === "choice" ? s.options.slice(1).map((o) => o.id) : s.type === "color" ? [s.swatches[1]] : s.type === "slider" ? [s.min, s.max].filter((v) => v !== s.default) : [true]);
/** What must be picked first for a setting to show. */
function needed(s: Setting): Record<string, DesignValue> {
  if (!s.when) return {};
  const on = settingById(s.when.id)!;
  return { ...needed(on), [on.id]: s.when.is?.[0] ?? others(on).find((v) => !s.when!.not!.includes(v))! };
}
/** Settings that need something the default avatar does not have. */
const WITH: Record<string, Record<string, DesignValue>> = {
  clothColorTwo: { outfit: "abaya" },
};
const raster = async (svg: string, width?: number) => {
  const { data, info } = await sharp(Buffer.from(svg)).resize(width ? { width } : undefined).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};
const mixed = Array.from({ length: 12 }, (_, i) => randomDesign(seeded(i + 1)));

describe("the settings", () => {
  it("each has its own id, a default it allows, and a condition on a setting before it", () => {
    expect(new Set(SETTINGS.map((s) => s.id)).size).toBe(SETTINGS.length);
    expect(designProblems(designOf())).toEqual([]);
    SETTINGS.forEach((s, i) => {
      if (s.type === "choice") expect(new Set(s.options.map((o) => o.id)).size, s.id).toBe(s.options.length);
      if (s.when) expect(SETTINGS.findIndex((x) => x.id === s.when!.id), s.id).toBeLessThan(i);
      if (s.when) expect(SETTINGS.some((x) => x.id === s.when!.id), s.id).toBe(true);
    });
  });

  it("offers no blue or purple", () => {
    for (const s of SETTINGS) if (s.type === "color") expect(s.swatches.filter(isBluePurple), s.id).toEqual([]);
  });

  it("repairs a stored design, and names what is wrong in one written by hand", () => {
    const raw = { version: 1, base: "drawn", values: { hair: "<script>", hairColor: 'red" onload="x', jaw: 900, lowerLashes: "yes", nothing: 1 } };
    const clean = cleanDesign(raw).values;
    expect([clean.hair, clean.jaw, clean.lowerLashes]).toEqual(["short", 100, false]);
    expect(clean.hairColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(clean).not.toHaveProperty("nothing");
    expect(designProblems(raw)).toHaveLength(5);
    expect(designPicture(raw as never).whole).not.toMatch(/script|onload/);
  });

  it("the ready faces and random looks are right, and allowed in the brand palette", () => {
    for (const [name, values] of STARTER_VALUES) expect(designProblems({ version: 1, base: "drawn", values }), name).toEqual([]);
    for (const design of [...STARTERS.map((s) => s.design), ...mixed]) {
      expect(designProblems(design)).toEqual([]);
      expect(validateAvatar(createDesignedAvatar(design))).toEqual([]);
    }
  });
});

describe("the drawing", () => {
  it("every option of every setting changes the picture", () => {
    for (const s of SETTINGS) {
      const base = { ...needed(s), ...WITH[s.id] };
      expect(isShown(s, designOf(base)), s.id).toBe(true);
      const seen = new Set([designPicture(designOf(base)).whole]);
      for (const v of others(s)) {
        const { whole } = designPicture(designOf({ ...base, [s.id]: v }));
        expect(whole, `${s.id}=${v}`).not.toMatch(/NaN|undefined|Infinity/);
        expect(seen.has(whole), `${s.id}=${v} looks like another option`).toBe(false);
        seen.add(whole);
      }
    }
  });

  it("the still picture and the moving parts show the same avatar", async () => {
    for (const { design, name } of STARTERS) {
      const p = designPicture(design);
      const layers = await Promise.all([p.body, ...p.map.moving!.map((m) => p.parts[m.part])].map((svg) => sharp(Buffer.from(svg)).png().toBuffer()));
      const together = await sharp(layers[0]).composite(layers.slice(1).map((input) => ({ input }))).ensureAlpha().raw().toBuffer();
      const { data } = await raster(p.whole);
      let off = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - together[i]) + Math.abs(data[i + 1] - together[i + 1]) + Math.abs(data[i + 3] - together[i + 3]) > 60) off++;
      // The lashes are the only thing the player draws itself.
      expect(off / (data.length / 4), name).toBeLessThan(0.004);
    }
  }, 30_000);

  // Mostafa: no avatar may ever show with a part missing, still or moving.
  it("no hand, sleeve or hair is cut by the picture's edge, at any moment", async () => {
    const poses = (settingById("pose") as Extract<Setting, { type: "choice" }>).options.map((o) => o.id);
    const S = 3;
    for (const pose of poses) {
      for (const outfit of ["t-shirt", "abaya"]) {
        for (const build of [-100, 100]) {
          const p = designPicture(designOf({ pose, outfit, build, hair: "afro", hairVolume: 100, headphones: true, outline: 100 }));
          const all = await raster(p.whole);
          const alpha = (x: number, y: number) => all.data[(y * all.width + x) * 4 + 3];
          for (let x = 0; x < all.width; x++) expect(alpha(x, 1), "top").toBeLessThan(20);
          for (let y = 0; y < all.height; y++) expect(alpha(1, y) + alpha(all.width - 2, y), "sides").toBeLessThan(20);
          for (const m of p.map.moving!.filter((x) => x.part.startsWith("arm"))) {
            const arm = await raster(p.parts[m.part], p.map.width / S);
            const angles = [...Array(60).keys()].map((i) => partAngle(m, i * 210));
            for (const a of [Math.min(...angles), Math.max(...angles)]) {
              const [cos, sin] = [Math.cos(a), Math.sin(a)];
              let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
              for (let y = 0; y < arm.height; y++)
                for (let x = 0; x < arm.width; x++) {
                  if (arm.data[(y * arm.width + x) * 4 + 3] < 40) continue;
                  const [dx, dy] = [x * S - m.pivot[0], y * S - m.pivot[1]];
                  const [px, py] = [m.pivot[0] + dx * cos - dy * sin, m.pivot[1] + dx * sin + dy * cos];
                  [x0, x1, y0, y1] = [Math.min(x0, px), Math.max(x1, px), Math.min(y0, py), Math.max(y1, py)];
                }
              const where = `${pose} ${outfit} ${build} ${m.part}: ${[x0, x1, y0, y1].map(Math.round)}`;
              expect(x0 > S && y0 > S && x1 < p.map.width - S && y1 < p.map.height - S, where).toBe(true);
            }
          }
        }
      }
    }
  }, 30_000);
});

describe("the face of a designed avatar", () => {
  const faces = [...STARTERS.map((s) => s.design), ...mixed];

  it("speaks, blinks, and leaves the shoulders alone, whatever was picked", async () => {
    for (const design of faces) {
      const p = designPicture(design);
      const src = await raster(p.body);
      const pixels = { data: new Uint8ClampedArray(src.data), width: src.width, height: src.height };
      const box = faceBox(p.map);
      expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= src.width && box.y + box.h <= src.height).toBe(true);
      const warp = (frame: Record<string, number>) => {
        const out = new Uint8ClampedArray(box.w * box.h * 4);
        warpFace(pixels, p.map, faceMotion(frame), out);
        return out;
      };
      const rest = warp({});
      const differs = (a: Uint8ClampedArray, x0: number, x1: number, y0: number, y1: number) => {
        let sum = 0;
        for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) {
          const i = ((y - box.y) * box.w + x - box.x) * 4;
          if (Math.abs(a[i] - rest[i]) + Math.abs(a[i + 1] - rest[i + 1]) + Math.abs(a[i + 2] - rest[i + 2]) > 60) sum++;
        }
        return sum;
      };
      const label = JSON.stringify(design.values);
      const { mouthUpper, eyeRight, eyeLeft } = p.map;
      const [mx0, mx1, my] = [mouthUpper[0][0], mouthUpper[mouthUpper.length - 1][0], mouthUpper[0][1]] as const;
      expect(differs(warp({ "face.jawOpen": 0.7 }), mx0, mx1, my, my + 45), `mouth ${label}`).toBeGreaterThan(400);
      const shut = warp({ "face.eyeBlinkLeft": 1, "face.eyeBlinkRight": 1 });
      for (const eye of [eyeRight, eyeLeft]) {
        const xs = eye.upper.map((q) => q[0]);
        const ys = [...eye.upper, ...eye.lower].map((q) => q[1]);
        expect(differs(shut, Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)), `eye ${label}`).toBeGreaterThan(300);
      }
      const below = Math.ceil(Math.max(...p.map.body!.map((q) => q[1]))) + 2;
      expect(below).toBeLessThan(box.y + box.h);
const turned = warp({ "face.jawOpen": 0.8, "head.yaw": 0.3, "head.roll": 0.2 });
      // Between the shoulders a long beard hangs, and it follows the jaw.
      const beard = Math.max(...p.map.chin!.filter((q) => q[1] > below - 60).map((q) => Math.abs(q[0] - 450)), 0);
      expect(differs(turned, box.x, 450 - beard, below, box.y + box.h) + differs(turned, 450 + beard, box.x + box.w, below, box.y + box.h), `shoulders ${label}`).toBe(0);
    }
  }, 60_000);

  it("the lashes stand up on an open eye and come down with the lid", () => {
    const { map } = designPicture(designOf({ lashes: "volume-extensions" }));
    expect(map.lashes!.strokes.length).toBeGreaterThan(20);
    for (const lash of map.lashes!.strokes) {
      const [open, , tip] = lashShape(map, lash, 0);
      const [shut, , down] = lashShape(map, lash, 1);
      expect(tip[1]).toBeLessThan(open[1]);
      expect(down[1]).toBeGreaterThan(shut[1]);
      expect(shut[1]).toBeGreaterThanOrEqual(open[1]);
    }
    expect(designPicture(designOf({ lashes: "none" })).map.lashes?.strokes ?? []).toHaveLength(0);
  });

  it("the preview speaks, is quiet between two lines, and goes on without a jump", () => {
    const jaw = (t: number) => previewFrame(t)["face.jawOpen"] ?? 0;
    expect(Math.max(...Array.from({ length: 100 }, (_, i) => jaw(i * 40)))).toBeGreaterThan(0.3);
    expect(jaw(PREVIEW_MS - 80)).toBeLessThan(0.02);
    for (const id of ["head.yaw", "head.pitch", "head.roll"]) expect(Math.abs(previewFrame(PREVIEW_MS - 1)[id] - previewFrame(PREVIEW_MS)[id])).toBeLessThan(0.002);
  });
});

describe("a designed avatar in the library", () => {
  it("never leaves the lower edge of its picture, however its body moves", () => {
    const map = designUrls(STARTERS[0].design).map;
    expect(map.planted).toBe(true);
    for (let i = 0; i <= 40; i++) {
      const v = Math.sin(i);
      const pose = bodyPose({ "body.side": v, "body.lean": -v, "body.twist": v }, map.planted);
      expect([pose.rotateDeg, pose.dy]).toEqual([0, 0]);
      expect(pose.scale).toBeGreaterThanOrEqual(1);
    }
  });

  it("is drawn from its design, everywhere a picture is asked for", () => {
    const a = normalizeAvatar(JSON.parse(JSON.stringify(createDesignedAvatar(STARTERS[2].design, "Sami"))));
    expect(avatarPicture(a)).toEqual({ src: designUrls(STARTERS[2].design).whole, cutout: true });
    expect(faceMapFor(a)).toBe(designUrls(a.design!).map);
    expect(faceMapFor(a)).toBe(faceMapFor(a));
    expect([a.noGlassesEnforced, a.garmentLabel, a.garmentColorHex]).toEqual([false, "Hoodie", "#D9A441"]);
    // The kit's avatars stay as they were.
    const kit = KIT_AVATARS.find((x) => x.imageUrl)!;
    expect(avatarPicture(kit)).toEqual({ src: kit.imageUrl, cutout: true });
  });

  it("keeps the owner's notes, and writes its own again when the design changes", () => {
    const a = createDesignedAvatar(designOf({ hair: "curly" }));
    expect(a.lookDescription).toContain("hairstyle: curly");
    expect(withDesign(a, designOf({ hair: "bob" })).lookDescription).toBe(describeDesign(designOf({ hair: "bob" })));
    expect(withDesign({ ...a, lookDescription: "Kind and calm" }, designOf({ hair: "bob" })).lookDescription).toBe("Kind and calm");
  });

  it("allows blue and purple only with the neon palette, but any color of eyes", () => {
    const a = createDesignedAvatar(designOf({ hairDye: "tips", dyeColor: "#6a2cff", eyeColor: "#2f6fd0" }));
    expect(validateAvatar(a).join()).toContain("Dye color");
    expect(validateAvatar(a).join()).not.toContain("Eye color");
    expect(validateAvatar({ ...a, palette: "neon" })).toEqual([]);
  });

  it("goes through a recipe file, which says what is wrong in it", () => {
    const { name, design } = readRecipe(writeRecipe("Sami", STARTERS[2].design));
    expect([name, design]).toEqual(["Sami", STARTERS[2].design]);
    expect(() => readRecipe("{}")).toThrow("not an avatar recipe");
    expect(() => readRecipe(JSON.stringify({ kind: "learn-studio-avatar", design: { version: 1, base: "drawn", values: { hair: "mohawk" } } }))).toThrow(/"hair" cannot be "mohawk"/);
  });
});

it("one drag of a slider is one step back", () => {
  const [a, b, c, d] = [0, 1, 2, 3].map((jaw) => designOf({ jaw }));
  let h = changed({ past: [], now: a, future: [] }, b, "jaw");
  h = changed(changed(h, c, "jaw"), d);
  expect(undone(h).now).toBe(c);
  expect(undone(undone(h)).now).toBe(a);
  expect(redone(undone(h)).now).toBe(d);
  expect(changed(undone(h), b).future).toEqual([]);
  expect(TABS.length).toBeGreaterThan(0);
});
