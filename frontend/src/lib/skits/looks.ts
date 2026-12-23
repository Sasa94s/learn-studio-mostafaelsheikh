/** The characters of acted scenes: the colors they may wear, ready-made people, and the check of stored looks. */
import type { CharacterLook, LookAge, LookBeard, LookBuild, LookHair, LookHead, LookOutfit, LookProp, SkitVoice } from "@/types/skit";

export const SKINS = ["#f3d3b8", "#e6b98f", "#cf9a6c", "#b07a4e", "#8a5a38", "#5f3d28"] as const;
/** Clothes and hair: warm and earthy, in the brand's family. No blue or purple. */
export const LOOK_COLORS: { id: string; label: string; hex: string }[] = [
  { id: "cream", label: "Cream", hex: "#efe6d2" },
  { id: "sand", label: "Sand", hex: "#d3bd94" },
  { id: "mustard", label: "Mustard", hex: "#d9a441" },
  { id: "terracotta", label: "Terracotta", hex: "#c4683f" },
  { id: "brick", label: "Brick", hex: "#a23e34" },
  { id: "rose", label: "Rose", hex: "#d58d84" },
  { id: "olive", label: "Olive", hex: "#7d8450" },
  { id: "green", label: "Green", hex: "#3d7a5e" },
  { id: "mint", label: "Mint", hex: "#a5cbb0" },
  { id: "brown", label: "Brown", hex: "#6f4a2f" },
  { id: "stone", label: "Stone", hex: "#8d8f86" },
  { id: "charcoal", label: "Charcoal", hex: "#3a3c37" },
  { id: "black", label: "Black", hex: "#22231f" },
  { id: "white", label: "White", hex: "#f7f6f0" },
];
export const HAIR_COLORS: { id: string; label: string; hex: string }[] = [
  { id: "black", label: "Black", hex: "#2a2320" },
  { id: "brown", label: "Brown", hex: "#5c3b26" },
  { id: "chestnut", label: "Chestnut", hex: "#8a5230" },
  { id: "red", label: "Red", hex: "#b5562c" },
  { id: "blond", label: "Blond", hex: "#d8ae62" },
  { id: "grey", label: "Grey", hex: "#a3a199" },
  { id: "white", label: "White", hex: "#ecebe4" },
];
export const lookColor = (id: string) => (LOOK_COLORS.find((c) => c.id === id) ?? LOOK_COLORS[0]).hex;
export const hairColor = (id: string) => (HAIR_COLORS.find((c) => c.id === id) ?? HAIR_COLORS[0]).hex;

type Options<T extends string> = readonly { id: T; label: string }[];
export const LOOK_OPTIONS = {
  age: [{ id: "child", label: "Child" }, { id: "teen", label: "Teen" }, { id: "adult", label: "Adult" }, { id: "elder", label: "Elder" }] as Options<LookAge>,
  build: [{ id: "slim", label: "Slim" }, { id: "medium", label: "Medium" }, { id: "broad", label: "Broad" }] as Options<LookBuild>,
  hair: [{ id: "none", label: "None" }, { id: "short", label: "Short" }, { id: "side", label: "Side part" }, { id: "curly", label: "Curly" }, { id: "spiky", label: "Spiky" }, { id: "long", label: "Long" }, { id: "bun", label: "Bun" }, { id: "ponytail", label: "Ponytail" }] as Options<LookHair>,
  head: [{ id: "none", label: "Nothing" }, { id: "hijab", label: "Hijab" }, { id: "taqiyah", label: "Taqiyah" }, { id: "ghutra", label: "Ghutra" }, { id: "turban", label: "Turban" }, { id: "cap", label: "Cap" }, { id: "hat", label: "Hat" }, { id: "helmet", label: "Hard hat" }] as Options<LookHead>,
  beard: [{ id: "none", label: "None" }, { id: "stubble", label: "Stubble" }, { id: "moustache", label: "Moustache" }, { id: "beard", label: "Beard" }] as Options<LookBeard>,
  outfit: [{ id: "tshirt", label: "T-shirt" }, { id: "shirt", label: "Shirt" }, { id: "suit", label: "Suit" }, { id: "hoodie", label: "Hoodie" }, { id: "galabeya", label: "Galabeya" }, { id: "abaya", label: "Abaya" }, { id: "dress", label: "Dress" }, { id: "apron", label: "Apron" }, { id: "coat", label: "Coat" }, { id: "robe", label: "Judge's robe" }, { id: "overalls", label: "Overalls" }] as Options<LookOutfit>,
  prop: [{ id: "none", label: "Nothing" }, { id: "phone", label: "Phone" }, { id: "cup", label: "Cup" }, { id: "book", label: "Book" }, { id: "magnifier", label: "Magnifier" }, { id: "gavel", label: "Gavel" }, { id: "tray", label: "Tray" }, { id: "clipboard", label: "Clipboard" }] as Options<LookProp>,
};

const BASE: CharacterLook = {
  age: "adult", build: "medium", skin: 2, hair: "short", hairColor: "black", head: "none", headColor: "cream", beard: "none", glasses: false, lashes: false, outfit: "shirt", color: "green", color2: "charcoal", prop: "none",
};
const look = (p: Partial<CharacterLook>): CharacterLook => ({ ...BASE, ...p });

export interface Person {
  id: string;
  label: string;
  look: CharacterLook;
  /** How far from the narrator's voice this person sounds. */
  voice: Pick<SkitVoice, "pitch" | "pace">;
}

const person = (id: string, label: string, p: Partial<CharacterLook>, pitch = 0, pace = 1): Person => ({ id, label, look: look(p), voice: { pitch, pace } });

export const PEOPLE: Person[] = [
  person("father", "Father", { build: "broad", beard: "moustache", outfit: "shirt", color: "olive", color2: "brown" }, -2, 0.95),
  person("mother", "Mother", { hair: "none", head: "hijab", headColor: "rose", lashes: true, outfit: "dress", color: "terracotta", color2: "brown" }, 4),
  person("boy", "Boy", { age: "child", hair: "spiky", outfit: "tshirt", color: "mustard", color2: "brown" }, 7, 1.05),
  person("girl", "Girl", { age: "child", hair: "ponytail", hairColor: "brown", lashes: true, outfit: "overalls", color: "brick", color2: "cream" }, 7, 1.05),
  person("grandfather", "Grandfather", { age: "elder", hairColor: "white", head: "taqiyah", headColor: "white", beard: "beard", outfit: "galabeya", color: "sand", color2: "brown" }, -3, 0.85),
  person("grandmother", "Grandmother", { age: "elder", hair: "none", hairColor: "white", head: "hijab", headColor: "cream", glasses: true, lashes: true, outfit: "abaya", color: "brown", color2: "sand" }, 3, 0.85),
  person("teen", "Teenager", { age: "teen", hair: "curly", outfit: "hoodie", color: "terracotta", color2: "charcoal" }, 2, 1.05),
  person("developer", "Developer", { hair: "curly", beard: "stubble", glasses: true, outfit: "hoodie", color: "olive", color2: "stone" }, 0, 1.05),
  person("engineer", "Engineer (woman)", { hair: "long", hairColor: "brown", skin: 1, lashes: true, outfit: "shirt", color: "mint", color2: "charcoal" }, 4),
  person("manager", "Manager", { hair: "bun", hairColor: "chestnut", skin: 1, lashes: true, glasses: true, outfit: "suit", color: "charcoal", color2: "white", prop: "clipboard" }, 4, 0.95),
  person("teacher", "Teacher", { hair: "none", head: "hijab", headColor: "mustard", lashes: true, glasses: true, outfit: "abaya", color: "green", color2: "cream", prop: "book" }, 4, 0.9),
  person("doctor", "Doctor", { hair: "side", hairColor: "grey", beard: "stubble", glasses: true, outfit: "coat", color: "white", color2: "green", prop: "clipboard" }, -2, 0.9),
  person("waiter", "Waiter", { hair: "side", outfit: "apron", color: "white", color2: "brick", prop: "tray" }, 1),
  person("detective", "Detective", { head: "hat", headColor: "brown", beard: "moustache", outfit: "coat", color: "sand", color2: "brown", prop: "magnifier" }, -3, 0.9),
  person("judge", "Judge", { age: "elder", build: "broad", hair: "side", hairColor: "white", outfit: "robe", color: "black", color2: "brick", prop: "gavel" }, -4, 0.85),
  person("visitor", "Visitor from abroad", { skin: 0, hair: "side", hairColor: "blond", beard: "stubble", outfit: "tshirt", color: "brick", color2: "sand" }, 2),
  person("gulf", "Man in a ghutra", { head: "ghutra", headColor: "white", beard: "beard", outfit: "galabeya", color: "white", color2: "charcoal" }, -1, 0.95),
  person("upper-egypt", "Man in a turban", { skin: 3, head: "turban", headColor: "white", beard: "moustache", build: "broad", outfit: "galabeya", color: "olive", color2: "brown" }, -3, 0.95),
  person("worker", "Site engineer", { head: "helmet", headColor: "mustard", beard: "stubble", outfit: "tshirt", color: "terracotta", color2: "charcoal" }, -1),
  person("caller", "Voice on the phone", { hair: "short", beard: "stubble", head: "cap", headColor: "charcoal", outfit: "hoodie", color: "stone", color2: "charcoal", prop: "phone" }, -1, 1.1),
];
export const personById = (id: string): Person => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];

/** A stored look with every part known; a wrong part gets the plain one. */
export function cleanLook(raw: unknown): CharacterLook {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...BASE } as unknown as Record<string, unknown>;
  for (const [key, options] of Object.entries(LOOK_OPTIONS)) if ((options as Options<string>).some((x) => x.id === o[key])) out[key] = o[key];
  for (const key of ["headColor", "color", "color2"]) if (LOOK_COLORS.some((c) => c.id === o[key])) out[key] = o[key];
  if (HAIR_COLORS.some((c) => c.id === o.hairColor)) out.hairColor = o.hairColor;
  if (Number.isInteger(o.skin) && (o.skin as number) >= 0 && (o.skin as number) < SKINS.length) out.skin = o.skin;
  out.glasses = o.glasses === true;
  out.lashes = o.lashes === true;
  return out as unknown as CharacterLook;
}
