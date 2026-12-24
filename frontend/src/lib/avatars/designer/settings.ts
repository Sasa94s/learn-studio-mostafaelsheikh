/**
 * Every setting of the avatar designer, in one table. The screen draws its tabs, tiles, swatches and
 * sliders from it, a stored design is checked against it, and `npm run avatar` lists it. A new
 * setting is a new row here and the place in draw.ts that reads it; stored designs without it get
 * its default. See docs/Avatar-Designer.md.
 */

export type DesignValue = string | number | boolean;

/** A designed avatar: the drawing base and the value of each setting. */
export interface AvatarDesign {
  version: 1;
  /** How it is drawn. Only the drawn base exists today; a 3D base will read the same settings. */
  base: "drawn";
  values: Record<string, DesignValue>;
}

/** What a tile or the preview shows closely. */
export type DesignFocus = "face" | "eyes" | "nose" | "mouth" | "head" | "figure";

export interface Option {
  id: string;
  label: string;
}
interface Base {
  id: string;
  label: string;
  /** Shown only when another setting has one of these values, or with `not`, none of them. */
  when?: { id: string; is?: readonly DesignValue[]; not?: readonly DesignValue[] };
}
export type ChoiceSetting = Base & { type: "choice"; options: readonly Option[]; default: string; focus: DesignFocus };
export type ColorSetting = Base & { type: "color"; swatches: readonly string[]; default: string; /** Offers "same as the hair" or "none" as an empty value. */ auto?: string };
export type SliderSetting = Base & { type: "slider"; min: number; max: number; default: number };
export type SwitchSetting = Base & { type: "switch"; default: boolean };
export type Setting = ChoiceSetting | ColorSetting | SliderSetting | SwitchSetting;

export interface SettingTab {
  id: string;
  label: string;
  /** How closely the preview looks while this tab is open. */
  focus: DesignFocus;
  settings: readonly Setting[];
}

const options = (list: string): Option[] =>
  list.split(",").map((s) => {
    const label = s.trim();
    return { id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label };
  });
const choice = (id: string, label: string, focus: DesignFocus, list: string, when?: Base["when"]): ChoiceSetting => {
  const all = options(list);
  return { type: "choice", id, label, focus, options: all, default: all[0].id, when };
};
const color = (id: string, label: string, swatches: readonly string[], when?: Base["when"], auto?: string): ColorSetting => ({ type: "color", id, label, swatches, default: auto ? "" : swatches[0], when, auto });
/** From -100 to 100 around what is drawn, or from 0 to 100 for a strength. */
const slider = (id: string, label: string, when?: Base["when"]): SliderSetting => ({ type: "slider", id, label, min: -100, max: 100, default: 0, when });
const strength = (id: string, label: string, by: number, when?: Base["when"]): SliderSetting => ({ type: "slider", id, label, min: 0, max: 100, default: by, when });
const toggle = (id: string, label: string, when?: Base["when"]): SwitchSetting => ({ type: "switch", id, label, default: false, when });
const unless = (id: string, ...not: DesignValue[]) => ({ id, not });
const only = (id: string, ...is: DesignValue[]) => ({ id, is });

// No blue or purple: the studio's rule for its default theme (docs/Brand-and-Guardrails.md).
export const SKIN_TONES = ["#d9a074", "#fbe3d0", "#f6d3b8", "#efc19c", "#e5b088", "#cf9062", "#bd7d50", "#a86a42", "#8f5836", "#754529", "#5b3520", "#442718"];
export const HAIR_TONES = ["#2b1d18", "#15110f", "#46301f", "#6a442a", "#8d5c35", "#b07a45", "#d6a75f", "#ecd19a", "#a4472a", "#c9683a", "#8a8781", "#d9d6cf"];
const EYE_TONES = ["#5a3825", "#2e1d14", "#83562f", "#a9762f", "#7c7a3c", "#4f7a4a", "#7f9a86", "#8d9594"];
const LIP_TONES = ["#c0574b", "#9e3a35", "#d0332f", "#7e2430", "#d9776b", "#e29a86", "#b5704f", "#8a4a3a", "#e0607a", "#5a2a26"];
const SHADOW_TONES = ["#b5714f", "#8c4a38", "#d9a05b", "#c98a86", "#6b4a3a", "#3c332e", "#8a8a4f", "#4f7d63", "#e3c08a", "#b8465a"];
const CLOTH_TONES = ["#2f7d5b", "#22504a", "#7d8450", "#d9a441", "#c8642d", "#a23e34", "#d58d84", "#6f4a2f", "#d3bd94", "#f1ead8", "#8d8f86", "#3a3c40", "#1f2022"];
const METAL_TONES = ["#d8ae4e", "#c9ccc8", "#b87a5a", "#26221f", "#a23e34", "#2f7d5b"];

export const TABS: readonly SettingTab[] = [
  {
    id: "face", label: "Face", focus: "head",
    settings: [
      choice("face", "Face shape", "head", "Oval, Round, Square, Heart, Long, Diamond"),
      slider("faceWidth", "Face width"),
      slider("cheeks", "Cheek fullness"),
      slider("jaw", "Jaw width"),
      slider("chin", "Chin length"),
      choice("chinDetail", "Chin", "mouth", "Smooth, Dimple, Cleft"),
      slider("ears", "Ear size"),
      slider("earHeight", "Ear height"),
      choice("earShape", "Ear detail", "head", "Simple, Detailed"),
      choice("shading", "Face shading", "face", "Soft, Sculpted"),
    ],
  },
  {
    id: "skin", label: "Skin", focus: "face",
    settings: [
      color("skin", "Skin tone", SKIN_TONES),
      choice("texture", "Skin texture", "face", "Smooth, Natural, Dewy, Matte grain, Weathered"),
      strength("textureStrength", "Texture strength", 60, unless("texture", "smooth")),
      choice("freckles", "Freckles", "face", "None, Nose, Cheeks, All over"),
      strength("frecklesStrength", "Freckle strength", 60, unless("freckles", "none")),
      choice("mark", "Beauty mark", "face", "None, Above lip, Cheek, Chin, Under eye"),
      choice("detail", "Skin detail", "face", "None, Vitiligo, Birthmark, Scar, Pimples"),
      choice("lines", "Face lines", "face", "None, Smile lines, Forehead, Under eyes, All"),
      strength("linesStrength", "Line strength", 55, unless("lines", "none")),
    ],
  },
  {
    id: "eyes", label: "Eyes", focus: "eyes",
    settings: [
      choice("eyes", "Eye shape", "eyes", "Almond, Round, Wide, Narrow, Cat, Droopy, Monolid, Hooded"),
      color("eyeColor", "Eye color", EYE_TONES),
      choice("eyeColorTwo", "Second eye", "eyes", "Same color, Its own color"),
      color("eyeColorLeft", "Second eye's color", [...EYE_TONES].reverse(), only("eyeColorTwo", "its-own-color")),
      slider("eyeSize", "Size"),
      slider("eyeSpace", "Distance apart"),
      slider("eyeHeight", "Height"),
      slider("eyeTilt", "Tilt"),
      slider("iris", "Iris size"),
    ],
  },
  {
    id: "lashes", label: "Lashes", focus: "eyes",
    settings: [
      choice("lashes", "Lash style", "eyes", "None, Natural, Full, Doll, Wispy extensions, Cat-eye extensions, Volume extensions"),
      color("lashColor", "Lash color", ["#17110e", "#3f281b", "#7a4a2c", "#a4472a", "#2f7d5b", "#d9a441", "#f1ead8"], unless("lashes", "none")),
      slider("lashLength", "Length", unless("lashes", "none")),
      slider("lashCurl", "Curl", unless("lashes", "none")),
      toggle("lowerLashes", "Lower lashes"),
    ],
  },
  {
    id: "brows", label: "Brows", focus: "eyes",
    settings: [
      choice("brows", "Brow shape", "eyes", "Soft arch, Straight, High arch, Rounded, Bushy, Thin, Angled, Full tapered, None"),
      color("browColor", "Brow color", HAIR_TONES, unless("brows", "none"), "Same as hair"),
      slider("browThick", "Thickness", unless("brows", "none")),
      slider("browHeight", "Height", unless("brows", "none")),
      slider("browTilt", "Tilt", unless("brows", "none")),
      slider("browSpace", "Distance apart", unless("brows", "none")),
      choice("browBetween", "Between the brows", "eyes", "Clear, Fine hairs, Joined", unless("brows", "none")),
      choice("browDetail", "Brow detail", "eyes", "None, Slit, Two slits", unless("brows", "none")),
    ],
  },
  {
    id: "nose", label: "Nose", focus: "nose",
    settings: [
      choice("nose", "Nose shape", "nose", "Straight, Button, Wide, Curved, Long, Upturned, Rounded, Strong"),
      slider("noseWidth", "Width"),
      slider("noseLength", "Length"),
      slider("noseHeight", "Height"),
    ],
  },
  {
    id: "mouth", label: "Mouth", focus: "mouth",
    settings: [
      choice("lips", "Lip shape", "mouth", "Medium, Full, Thin, Heart, Wide, Full lower lip"),
      slider("upperLip", "Upper lip fullness"),
      slider("lowerLip", "Lower lip fullness"),
      choice("lipTint", "Natural lip color", "mouth", "Rosy, Muted, Pink, Brown"),
      slider("mouthWidth", "Width"),
      slider("mouthHeight", "Height"),
      slider("smile", "Smile"),
    ],
  },
  {
    id: "makeup", label: "Make-up", focus: "face",
    settings: [
      choice("shadow", "Eyeshadow", "eyes", "None, Soft, Smoky, Winged, Cut crease, Halo"),
      color("shadowColor", "Eyeshadow color", SHADOW_TONES, unless("shadow", "none")),
      strength("shadowStrength", "Eyeshadow strength", 65, unless("shadow", "none")),
      choice("liner", "Eyeliner", "eyes", "None, Thin, Winged, Bold wing, Kohl"),
      color("linerColor", "Eyeliner color", ["#17110e", "#4a2c1c", "#2f5d47", "#7e2430", "#d9a441"], unless("liner", "none")),
      choice("lipstick", "Lipstick", "mouth", "None, Matte, Gloss, Ombre, Lined"),
      color("lipColor", "Lipstick color", LIP_TONES, unless("lipstick", "none")),
      strength("lipStrength", "Lipstick strength", 85, unless("lipstick", "none")),
      choice("blush", "Blush", "face", "None, Apples, Lifted, Sun-kissed"),
      color("blushColor", "Blush color", ["#d9705c", "#e08a7a", "#c75a62", "#c9683f", "#a8483c"], unless("blush", "none")),
      strength("blushStrength", "Blush strength", 50, unless("blush", "none")),
      strength("contour", "Contour", 0),
      strength("highlight", "Highlighter", 0),
    ],
  },
  {
    id: "hair", label: "Hair", focus: "head",
    settings: [
      choice("hair", "Hairstyle", "head", "Short, Buzz cut, Side part, Slicked back, Quiff, Cropped curls, Close crop, Curly, Afro, Bob, Long straight, Long wavy, Long curls, Bun, Ponytail, Braids, None"),
      color("hairColor", "Hair color", HAIR_TONES),
      choice("hairDye", "Hair dye", "head", "None, Tips, Fade, Highlights, Roots", unless("hair", "none")),
      color("dyeColor", "Dye color", ["#d6a75f", "#c9683a", "#a23e34", "#e08a9a", "#2f7d5b", "#ecd19a", "#2b1d18"], unless("hairDye", "none")),
      slider("hairVolume", "Volume", unless("hair", "none", "buzz-cut")),
      slider("hairline", "Hairline height", only("hair", "short", "buzz-cut", "quiff", "cropped-curls", "close-crop")),
      choice("cover", "Head cover", "head", "None, Hijab, Turban, Taqiyah, Cap, Beanie, Headband"),
      color("coverColor", "Head cover color", ["#2f7d5b", "#d9a441", "#f1ead8", "#d58d84", "#a23e34", "#6f4a2f", "#d3bd94", "#3a3c40", "#1f2022"], unless("cover", "none")),
    ],
  },
  {
    id: "beard", label: "Beard", focus: "mouth",
    settings: [
      choice("beard", "Beard", "mouth", "None, Stubble, Trimmed, Short, Full, Long, Goatee, Moustache, Moustache and stubble"),
      slider("beardFill", "Beard fullness", only("beard", "trimmed")),
      color("beardColor", "Beard color", HAIR_TONES, unless("beard", "none"), "Same as hair"),
    ],
  },
  {
    id: "extras", label: "Accessories", focus: "head",
    settings: [
      choice("glasses", "Glasses", "face", "None, Round, Square, Rectangle, Cat-eye, Aviator, Half rim"),
      color("glassesColor", "Frame color", ["#1f1a17", "#6f4a2f", "#a8763e", "#d8ae4e", "#8d8f86", "#a23e34", "#f1ead8"], unless("glasses", "none")),
      choice("lens", "Lenses", "face", "Clear, Tinted, Sunglasses", unless("glasses", "none")),
      choice("earrings", "Earrings", "head", "None, Studs, Hoops, Drops, Pearls"),
      color("earringColor", "Earring color", METAL_TONES, unless("earrings", "none")),
      choice("piercing", "Piercing", "face", "None, Nose stud, Nose ring, Brow"),
      choice("necklace", "Necklace", "figure", "None, Chain, Pendant, Pearls"),
      choice("wrist", "Wrist", "figure", "None, Watch, Bracelet"),
      toggle("headphones", "Headphones"),
    ],
  },
  {
    id: "outfit", label: "Outfit", focus: "figure",
    settings: [
      choice("outfit", "Outfit", "figure", "T-shirt, Shirt, Hoodie, Sweater, Turtleneck, Jacket, Suit, Blouse, Abaya, Dungarees"),
      color("clothColor", "Main color", CLOTH_TONES),
      color("clothColorTwo", "Second color", ["#f1ead8", ...CLOTH_TONES.filter((c) => c !== "#f1ead8")]),
      choice("pattern", "Pattern", "figure", "Plain, Stripes, Checks, Dots, Knit"),
    ],
  },
  {
    id: "body", label: "Body", focus: "figure",
    settings: [
      choice("pose", "Hands", "figure", "Explaining, Waving, Open hands, Folded"),
      slider("build", "Build"),
      slider("neck", "Neck length"),
      slider("neckWidth", "Neck width"),
      strength("outline", "Outline", 45),
    ],
  },
];

export const SETTINGS: readonly Setting[] = TABS.flatMap((t) => t.settings);
export const settingById = (id: string): Setting | undefined => SETTINGS.find((s) => s.id === id);

/** Planned, so the full list is known before it is drawn. Shown in the designer and in the docs. */
export const PLANNED: readonly string[] = [
  "3D base: the same settings on the 3D cartoon model, with full hand gestures",
  "Whole figure with trousers, skirt, shoes, height and body type",
  "More of each part, and a slider for each half of the face",
  "Hair extensions, fringe and parting as settings of their own",
  "Face paint, tattoos and henna",
  "Nail color and rings",
  "Teeth: gap, braces",
  "Age: from a child to an elder",
  "Outfits saved apart from the face, to change clothes in one press",
  "Drawing styles: bold line, cut paper, loose ink",
];

const HEX = /^#[0-9a-f]{6}$/;

function cleanValue(s: Setting, v: unknown): DesignValue {
  switch (s.type) {
    case "choice":
      return s.options.some((o) => o.id === v) ? (v as string) : s.default;
    case "color": {
      const hex = typeof v === "string" ? v.toLowerCase() : "";
      return HEX.test(hex) || (s.auto && v === "") ? hex : s.default;
    }
    case "slider":
      return typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(s.max, Math.max(s.min, v))) : s.default;
    case "switch":
      return typeof v === "boolean" ? v : s.default;
  }
}

/** A design with every setting known and in range. A wrong or missing value gets the default. */
export function cleanDesign(raw: unknown): AvatarDesign {
  const o = (raw && typeof raw === "object" ? raw : {}) as { values?: unknown };
  const values = (o.values && typeof o.values === "object" ? o.values : {}) as Record<string, unknown>;
  return { version: 1, base: "drawn", values: Object.fromEntries(SETTINGS.map((s) => [s.id, cleanValue(s, values[s.id])])) };
}

export const designOf = (values: Record<string, DesignValue> = {}): AvatarDesign => cleanDesign({ values });

/** What is wrong with a design written by hand, in words. Empty means all of it is used as written. */
export function designProblems(raw: unknown): string[] {
  const o = (raw && typeof raw === "object" ? raw : {}) as { version?: unknown; base?: unknown; values?: unknown };
  if (!o.values || typeof o.values !== "object") return ["The design has no values."];
  const out: string[] = [];
  if (o.version !== 1) out.push("The version must be 1.");
  if (o.base !== "drawn") out.push('The base must be "drawn".');
  for (const [id, v] of Object.entries(o.values)) {
    const s = settingById(id);
    if (!s) out.push(`There is no setting "${id}".`);
    else if (cleanValue(s, v) !== (typeof v === "string" && s.type === "color" ? v.toLowerCase() : v)) {
      const allowed = s.type === "choice" ? s.options.map((x) => x.id).join(", ") : s.type === "slider" ? `a whole number from ${s.min} to ${s.max}` : s.type === "color" ? "a color like #d9a074" : "true or false";
      out.push(`"${id}" cannot be ${JSON.stringify(v)}. It takes ${allowed}.`);
    }
  }
  return out;
}

export function isShown(s: Setting, design: AvatarDesign): boolean {
  if (!s.when) return true;
  const v = design.values[s.when.id];
  return s.when.is ? s.when.is.includes(v) : !s.when.not!.includes(v);
}

/** Another look by chance, that still goes together: brows, beard and lashes follow, and most extras stay off. */
export function randomDesign(random: () => number = Math.random, keep: Partial<Record<string, DesignValue>> = {}): AvatarDesign {
  const pick = <T,>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const values: Record<string, DesignValue> = {};
  for (const s of SETTINGS) {
    if (s.type === "choice") values[s.id] = pick(s.options).id;
    else if (s.type === "color") values[s.id] = s.auto ? "" : pick(s.swatches);
    else if (s.type === "slider") values[s.id] = s.min < 0 ? Math.round((random() + random() - 1) * 45) : s.default;
    else values[s.id] = false;
  }
  const rarely = (id: string, chance: number) => random() > chance && (values[id] = (settingById(id) as ChoiceSetting).default);
  for (const [id, chance] of Object.entries({ texture: 0.5, freckles: 0.25, mark: 0.2, detail: 0.06, lines: 0.2, eyeColorTwo: 0.03, browDetail: 0.08, browBetween: 0.08, earShape: 0.5, shading: 0.3, chinDetail: 0.25, hairDye: 0.25, cover: 0.25, glasses: 0.35, piercing: 0.06, necklace: 0.3, wrist: 0.4, pattern: 0.4 })) rarely(id, chance);
  if (random() < 0.5) {
    for (const id of ["shadow", "liner", "lipstick", "blush", "earrings", "lashes"]) values[id] = "none";
  } else values.beard = "none";
  values.outline = 45;
  if (values.brows === "none") values.brows = "soft-arch";
  return cleanDesign({ values: { ...values, ...keep } });
}
