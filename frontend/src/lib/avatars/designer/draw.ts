/**
 * From a design to pictures: the whole avatar, its body without what moves by itself, one picture
 * for each part that moves, and where its face is. The stage, the export, the designer and the
 * command line all call this, so a design looks the same everywhere. The pictures are SVG text made
 * on the device; nothing is loaded. See docs/Avatar-Designer.md.
 */
import type { MovingPart, PictureFaceMap } from "../pictureFace";
import { SLEEVE, drawBody } from "./body";
import { HEIGHT, WIDTH, drawFace, faceMapOf, layoutOf, reader } from "./face";
import { drawHair, hairShadow } from "./hair";
import { figurePicture } from "@/lib/figures/picture";
import { cleanDesign, type AvatarDesign, type DesignFocus } from "./settings";

export interface DesignPicture {
  /** SVG text. */
  whole: string;
  body: string;
  parts: Record<string, string>;
  map: PictureFaceMap;
  /** The parts of the picture worth a close look, as SVG view boxes. */
  views: Record<DesignFocus, string>;
}

const svg = (defs: string, art: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}"><defs>${defs}</defs>${art}</svg>`;

function drawDesign(design: AvatarDesign): DesignPicture {
  if (design.base === "figure") return figurePicture(design);
  const r = reader(design);
  const l = layoutOf(r);
  const line = 11 * r.num("outline");
  const body = drawBody(r, l, line);
  const hair = drawHair(r, l, line);
  const compose = (moves: boolean) => {
    const face = drawFace(r, l, line, !moves);
    const defs = face.defs + body.defs + hair.defs;
    const art = hair.back + body.behind + body.art + body.collar + hair.sides + face.art + hairShadow(r, l) + hair.front;
    return { face, defs, art };
  };
  const whole = compose(false);
  // Long hair and scarves lie over the shoulders, and the sleeves are drawn after them, so the
  // sleeves are cut out where they pass.
  const overShoulders = `<filter id="black"><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"/></filter><clipPath id="shoulders"><rect width="${WIDTH}" height="${Math.round(l.bodyY + 190)}"/></clipPath><mask id="sleeves" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}"><rect width="${WIDTH}" height="${HEIGHT}" fill="#fff"/><g clip-path="url(#shoulders)"><g filter="url(#black)">${hair.sides}</g></g></mask>`;
  const armDefs = body.defs + (hair.sides ? hair.defs + overShoulders : "");
  const arms = body.arms.map((a) => ({ ...a, art: a.art.replace(SLEEVE, hair.sides ? '<g mask="url(#sleeves)">' : "<g>") }));
  const still = compose(true);
  const earring = (i: number) => `earring-${i}`;
  // The hands can pass in front of the face, so they come after what is worn on it.
  const moving: MovingPart[] = [
    ...hair.earrings.map((e, i): MovingPart => ({ part: earring(i), over: true, pivot: e.pivot, swingDeg: 5, periodMs: 1500 + i * 130, onHead: true })),
    ...(hair.worn ? [{ part: "worn", over: true, pivot: [450, 300], swingDeg: 0, periodMs: 1000, onHead: true } as MovingPart] : []),
    ...body.arms.map(({ part, pivot, swingDeg, periodMs }): MovingPart => ({ part, over: true, pivot, swingDeg, periodMs })),
  ];
  const parts = Object.fromEntries([
    ...hair.earrings.map((e, i) => [earring(i), svg("", e.art)]),
    ...(hair.worn ? [["worn", svg("", hair.worn)]] : []),
    ...arms.map((a) => [a.part, svg(armDefs, a.art)]),
  ]);
  const over = hair.earrings.map((e) => e.art).join("") + hair.worn + arms.map((a) => a.art).join("");
  const map = { ...faceMapOf(r, l, whole.face.chin, l.bodyY - 6), moving, planted: true };
  return {
    whole: svg(whole.defs + (hair.sides ? overShoulders : ""), whole.art + over),
    body: svg(still.defs, still.art),
    parts,
    map,
    views: {
      face: `${450 - l.wide - 30} 170 ${l.wide * 2 + 60} ${l.wide * 2 + 60}`,
      eyes: "325 205 250 170",
      nose: "370 280 160 150",
      mouth: `350 ${l.mouthY - 65} 200 170`,
      head: "215 25 470 530",
      figure: `0 0 ${WIDTH} ${HEIGHT}`,
    },
  };
}

const url = (text: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;

export interface DesignUrls {
  whole: string;
  body: string;
  parts: Record<string, string>;
  map: PictureFaceMap;
}

const KEEP = 60;
const drawn = new Map<string, DesignPicture & { urls?: DesignUrls }>();

/** The stage asks for every frame, so a design object finds its pictures at once and keeps them. */
const seen = new WeakMap<AvatarDesign, DesignPicture & { urls?: DesignUrls }>();

/** The pictures of a design. The same design gives the same objects while it is in use. A design is never changed in place. */
export function designPicture(raw: AvatarDesign): DesignPicture & { urls?: DesignUrls } {
  const known = seen.get(raw);
  if (known) return known;
  const design = cleanDesign(raw);
  const key = design.base + JSON.stringify(design.values);
  const old = drawn.get(key);
  const picture = old ?? drawDesign(design);
  // The latest one asked for goes last; the first ones are forgotten.
  drawn.delete(key);
  drawn.set(key, picture);
  if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value!);
  seen.set(raw, picture);
  return picture;
}

/** The same pictures as addresses an <img> can load. */
export function designUrls(design: AvatarDesign): DesignUrls {
  const p = designPicture(design);
  p.urls ??= { whole: url(p.whole), body: url(p.body), parts: Object.fromEntries(Object.entries(p.parts).map(([k, v]) => [k, url(v)])), map: p.map };
  return p.urls;
}

/** The part of a design a setting is about, as a picture of its own. */
export function designView(design: AvatarDesign, focus: DesignFocus): string {
  const p = designPicture(design);
  const [, , w, h] = p.views[focus].split(" ").map(Number);
  return url(p.whole.replace(/viewBox="[^"]+" width="\d+" height="\d+"/, `viewBox="${p.views[focus]}" width="${Math.round(w)}" height="${Math.round(h)}"`));
}
