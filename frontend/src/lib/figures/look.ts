/** A figure's look, read from a design of the avatar designer (base "figure"). */
import type { AvatarDesign } from "@/lib/avatars/designer/settings";
import { cleanDesign } from "@/lib/avatars/designer/settings";

export interface FigureLook {
  style: "flat" | "outlined" | "silhouette";
  line: string;
  /** The line around clothes when it is not the figure's own line: a light one on a dark ground. */
  edge?: string;
  shade: string;
  groundShadow: boolean;
  /** The body's size beside an adult's, its shoulders and hips, and its arms and legs. */
  tall: number;
  build: number;
  limbs: number;
  head: "round" | "oval" | "wide" | "soft-square";
  headColor: string;
  headSize: number;
  outline: number;
  hair: string;
  hairColor: string;
  cover: string;
  coverColor: string;
  beard: string;
  glasses: string;
  eyes: "lines" | "dots" | "ovals";
  brows: "with-the-feeling" | "always" | "never";
  mouth: "with-the-feeling" | "always" | "never";
  eyeSpace: number;
  eyeHeight: number;
  marks: number;
  outfit: string;
  cloth: string;
  clothTwo: string;
  bottom: string;
  bottomColor: string;
  shoes: string;
  pose: string;
  feeling: string;
  mirrored: boolean;
}

const seen = new WeakMap<AvatarDesign, FigureLook>();

export function figureLookOf(raw: AvatarDesign): FigureLook {
  const known = seen.get(raw);
  if (known) return known;
  const v = cleanDesign({ ...raw, base: "figure" }).values;
  const t = (id: string) => String(v[id]);
  const n = (id: string) => Number(v[id]) / 100;
  const look: FigureLook = {
    style: t("style") as FigureLook["style"], line: t("lineColor"), shade: t("shadeColor"), groundShadow: v.groundShadow === true,
    tall: n("height") < 0 ? 1 + 0.38 * n("height") : 1 + 0.12 * n("height"), build: n("build"), limbs: 1 + 0.35 * n("limbs"),
    head: t("head") as FigureLook["head"], headColor: t("headColor"), headSize: 1 + 0.22 * n("headSize"), outline: n("outline"),
    hair: t("hair"), hairColor: t("hairColor"), cover: t("cover"), coverColor: t("coverColor"), beard: t("beard"), glasses: t("glasses"),
    eyes: t("eyes") as FigureLook["eyes"], brows: t("brows") as FigureLook["brows"], mouth: t("mouth") as FigureLook["mouth"],
    eyeSpace: n("eyeSpace"), eyeHeight: n("eyeHeight"), marks: 1 + 0.3 * n("marks"),
    outfit: t("outfit"), cloth: t("clothColor"), clothTwo: t("clothColorTwo"), bottom: t("bottom"), bottomColor: t("bottomColor"), shoes: t("shoeColor"),
    pose: t("pose"), feeling: t("feeling"), mirrored: v.mirrored === true,
  };
  seen.set(raw, look);
  return look;
}

const onDark = new WeakMap<FigureLook, FigureLook>();

/** The same look in front of something dark: a light line around the clothes, and a light silhouette. */
export function lookOnDark(look: FigureLook): FigureLook {
  let out = onDark.get(look);
  if (!out) onDark.set(look, (out = { ...look, edge: "#e9e4d6", shade: "#d9d3c3" }));
  return out;
}
