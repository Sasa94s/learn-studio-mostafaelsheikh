/**
 * The settings of the simple figure, the second base of the avatar designer. The designer draws
 * its tabs from this list, a stored design is checked against it, and `npm run avatar` lists it.
 * A new setting is a new row here and the place in build.ts that reads it.
 */
import { choice, color, only, slider, strength, toggle, unless, type DesignValue, type SettingTab } from "@/lib/avatars/designer/settingTypes";
import { FEELINGS, POSES } from "./poses";

// No blue or purple: the studio's rule for its default theme (docs/Brand-and-Guardrails.md).
const HEAD_TONES = ["#f7f6f0", "#fbe3d0", "#efc19c", "#d9a074", "#bd7d50", "#8f5836", "#5b3520", "#d9d6cf"];
const LINE_TONES = ["#22231f", "#3a3c40", "#5c3b26", "#7e2430"];
const SHADE_TONES = ["#22231f", "#3a3c40", "#4a3324", "#22504a", "#7e2430"];
const HAIR_TONES = ["#2b1d18", "#15110f", "#6a442a", "#b07a45", "#a4472a", "#8a8781", "#d9d6cf"];
const CLOTH_TONES = ["#22504a", "#2f7d5b", "#7d8450", "#d9a441", "#c8642d", "#a23e34", "#d58d84", "#6f4a2f", "#d3bd94", "#f1ead8", "#8d8f86", "#3a3c40", "#1f2022"];
const SECOND_TONES = ["#f1ead8", "#a23e34", "#d9a441", "#22504a", "#3a3c40", "#c8642d", "#1f2022"];
const BOTTOM_TONES = ["#3a3c40", "#1f2022", "#6f4a2f", "#d3bd94", "#22504a", "#8d8f86", "#7d8450"];
const SHOE_TONES = ["#1f2022", "#6f4a2f", "#a23e34", "#f1ead8", "#8d8f86"];

export const FIGURE_TABS: readonly SettingTab[] = [
  {
    id: "figure", label: "Figure", focus: "figure",
    settings: [
      choice("style", "Drawing", "figure", "Flat, Outlined, Silhouette"),
      color("lineColor", "Line color", LINE_TONES, unless("style", "silhouette")),
      color("shadeColor", "Silhouette color", SHADE_TONES, only("style", "silhouette")),
      toggle("groundShadow", "Shadow on the ground", unless("style", "silhouette")),
      slider("height", "Height"),
      slider("build", "Build"),
      slider("limbs", "Arms and legs"),
    ],
  },
  {
    id: "head", label: "Head", focus: "head",
    settings: [
      choice("head", "Head shape", "head", "Round, Oval, Wide, Soft square"),
      color("headColor", "Head color", HEAD_TONES),
      slider("headSize", "Head size"),
      strength("outline", "Outline", 55),
      choice("hair", "Hair", "head", "None, Short, Curly, Long, Bun, Tuft"),
      color("hairColor", "Hair color", HAIR_TONES),
      choice("cover", "Head cover", "head", "None, Cap, Hijab, Turban, Taqiyah"),
      color("coverColor", "Head cover color", ["#f1ead8", "#d58d84", "#2f7d5b", "#d9a441", "#a23e34", "#6f4a2f", "#3a3c40"], unless("cover", "none")),
      choice("beard", "Beard", "head", "None, Beard, Moustache"),
      choice("glasses", "Glasses", "head", "None, Round, Square"),
    ],
  },
  {
    id: "face", label: "Face marks", focus: "head",
    settings: [
      choice("eyes", "Eyes", "head", "Lines, Dots, Ovals"),
      choice("brows", "Brows", "head", "With the feeling, Always, Never"),
      choice("mouth", "Mouth", "head", "With the feeling, Always, Never"),
      slider("eyeSpace", "Distance apart"),
      slider("eyeHeight", "Height"),
      slider("marks", "Size of the marks"),
    ],
  },
  {
    id: "outfit", label: "Clothes", focus: "figure",
    settings: [
      choice("outfit", "Outfit", "figure", "Sweater, T-shirt, Shirt, Hoodie, Jacket and tie, Lab coat, Robe, Dress"),
      color("clothColor", "Main color", CLOTH_TONES),
      color("clothColorTwo", "Second color", SECOND_TONES),
      choice("bottom", "Bottom", "figure", "Trousers, Shorts, Skirt", unless("outfit", "robe", "dress")),
      color("bottomColor", "Bottom color", BOTTOM_TONES, unless("outfit", "robe", "dress")),
      color("shoeColor", "Shoe color", SHOE_TONES),
    ],
  },
  {
    id: "pose", label: "Pose", focus: "figure",
    settings: [
      choice("pose", "Pose", "figure", POSES.map(({ id, label }) => ({ id, label }))),
      choice("feeling", "Feeling", "head", FEELINGS.map(({ id, label }) => ({ id, label }))),
      toggle("mirrored", "Facing the other way"),
    ],
  },
];

/** Ready figures to start from: the same kind of figure, told apart by clothes. They are nobody. */
export const FIGURE_STARTER_VALUES: readonly { id: string; name: string; values: Record<string, DesignValue> }[] = [
  { id: "figure", name: "Everyone", values: {} },
  { id: "figure-professor", name: "Professor", values: { outfit: "jacket-and-tie", clothColor: "#6f4a2f", clothColorTwo: "#a23e34", glasses: "round", pose: "present", bottomColor: "#1f2022" } },
  { id: "figure-student", name: "Learner", values: { outfit: "hoodie", clothColor: "#c8642d", pose: "explain", feeling: "happy", hair: "tuft" } },
  { id: "figure-researcher", name: "Researcher", values: { outfit: "lab-coat", clothColor: "#f1ead8", clothColorTwo: "#22504a", style: "outlined", cover: "hijab", coverColor: "#d58d84", pose: "point" } },
  { id: "figure-worker", name: "Worker", values: { outfit: "t-shirt", clothColor: "#d9a441", cover: "cap", coverColor: "#a23e34", build: 40, pose: "stand", bottomColor: "#6f4a2f" } },
  { id: "figure-child", name: "Child", values: { height: -100, outfit: "t-shirt", clothColor: "#2f7d5b", bottom: "shorts", hair: "curly", eyes: "dots", pose: "wave", feeling: "happy" } },
  { id: "figure-elder", name: "Elder", values: { outfit: "robe", clothColor: "#d3bd94", clothColorTwo: "#6f4a2f", cover: "taqiyah", beard: "beard", hairColor: "#d9d6cf", pose: "hands-on-chest", feeling: "glad" } },
  { id: "figure-scholar", name: "Scholar in silhouette", values: { style: "silhouette", shadeColor: "#4a3324", outfit: "robe", cover: "turban", beard: "beard", pose: "explain" } },
];
