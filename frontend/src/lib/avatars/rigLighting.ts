/**
 * How a rigged model is lit on the stage and in the export: a three-point studio setup (key, fill,
 * rim) over a soft sky-and-ground ambient, with exposure and tone mapping. Each avatar keeps its own
 * lighting on this device, starting from a preset. See docs/Motion-Capture.md#lighting.
 */

export type ToneMap = "aces" | "neutral" | "none";

export interface RigLight {
  /** Brightness, 0 (off) to 6. */
  intensity: number;
  /** `#rrggbb`. */
  color: string;
  /** Around the model in degrees: 0 is in front, + is the model's left (the viewer's right), 180 is behind. */
  azimuth: number;
  /** Up from level in degrees, -30 to 85. */
  elevation: number;
}

export interface RigLighting {
  /** The preset it started from; "custom" once a value was changed by hand. */
  preset: LightingPresetId | "custom";
  /** Overall brightness multiplier, 0.3 to 2.5. */
  exposure: number;
  toneMapping: ToneMap;
  /** Soft light from everywhere: sky colour from above, ground colour from below. */
  ambient: { intensity: number; sky: string; ground: string };
  key: RigLight;
  fill: RigLight;
  rim: RigLight;
}

export type LightingPresetId = "studio" | "cinematic" | "cartoon" | "soft" | "dramatic";
export type LightName = "key" | "fill" | "rim";
export const LIGHT_NAMES: readonly LightName[] = ["key", "fill", "rim"];

export const LIGHT_LABELS: Record<LightName, string> = {
  key: "Key light (main)",
  fill: "Fill light (softens shadows)",
  rim: "Rim light (edge from behind)",
};

export const PRESET_LABELS: Record<LightingPresetId, string> = {
  studio: "Studio (even, clean)",
  cinematic: "Cinematic (warm key, deep shadows)",
  cartoon: "Cartoon studio (bright, flat)",
  soft: "Soft daylight (window)",
  dramatic: "Dramatic (one side, strong edge)",
};

export const LIGHTING_PRESETS: Record<LightingPresetId, Omit<RigLighting, "preset">> = {
  studio: {
    exposure: 1,
    toneMapping: "neutral",
    ambient: { intensity: 1.1, sky: "#ffffff", ground: "#8d8d8d" },
    key: { intensity: 2.6, color: "#fff6ea", azimuth: 35, elevation: 35 },
    fill: { intensity: 1.1, color: "#f2f4f7", azimuth: -45, elevation: 15 },
    rim: { intensity: 1.6, color: "#ffffff", azimuth: 160, elevation: 40 },
  },
  cinematic: {
    exposure: 1.05,
    toneMapping: "aces",
    ambient: { intensity: 0.45, sky: "#d9dde3", ground: "#3a3430" },
    key: { intensity: 3.6, color: "#ffd9b0", azimuth: 45, elevation: 30 },
    fill: { intensity: 0.45, color: "#dfe6ee", azimuth: -60, elevation: 10 },
    rim: { intensity: 2.6, color: "#fff1dc", azimuth: -150, elevation: 35 },
  },
  cartoon: {
    exposure: 1,
    toneMapping: "none",
    ambient: { intensity: 1.9, sky: "#ffffff", ground: "#b9b2a6" },
    key: { intensity: 1.8, color: "#ffffff", azimuth: 20, elevation: 40 },
    fill: { intensity: 0.9, color: "#ffffff", azimuth: -40, elevation: 20 },
    rim: { intensity: 1.2, color: "#ffffff", azimuth: 170, elevation: 30 },
  },
  soft: {
    exposure: 1.1,
    toneMapping: "neutral",
    ambient: { intensity: 1.4, sky: "#f4f7fb", ground: "#a59a8c" },
    key: { intensity: 1.7, color: "#f7f9ff", azimuth: 60, elevation: 20 },
    fill: { intensity: 1.2, color: "#fff7ee", azimuth: -50, elevation: 10 },
    rim: { intensity: 0.6, color: "#ffffff", azimuth: 150, elevation: 30 },
  },
  dramatic: {
    exposure: 1,
    toneMapping: "aces",
    ambient: { intensity: 0.25, sky: "#cfd3d8", ground: "#1d1b19" },
    key: { intensity: 4.2, color: "#fff0de", azimuth: 80, elevation: 25 },
    fill: { intensity: 0.15, color: "#e6e9ee", azimuth: -70, elevation: 0 },
    rim: { intensity: 3.2, color: "#ffffff", azimuth: -135, elevation: 30 },
  },
};

export const DEFAULT_LIGHTING_PRESET: LightingPresetId = "studio";

export function presetLighting(id: LightingPresetId): RigLighting {
  const p = LIGHTING_PRESETS[id];
  return { preset: id, exposure: p.exposure, toneMapping: p.toneMapping, ambient: { ...p.ambient }, key: { ...p.key }, fill: { ...p.fill }, rim: { ...p.rim } };
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(hi, Math.max(lo, n));
};
const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);

function light(v: unknown, d: RigLight): RigLight {
  const o = (v && typeof v === "object" ? v : {}) as Partial<RigLight>;
  return {
    intensity: clamp(o.intensity, 0, 6, d.intensity),
    color: color(o.color, d.color),
    azimuth: clamp(o.azimuth, -180, 180, d.azimuth),
    elevation: clamp(o.elevation, -30, 85, d.elevation),
  };
}

/** Reads stored or edited lighting, keeping every value in range; anything missing comes from its preset. */
export function normalizeLighting(v: unknown): RigLighting {
  const o = (v && typeof v === "object" ? v : {}) as Partial<RigLighting>;
  const preset = typeof o.preset === "string" && (o.preset === "custom" || Object.hasOwn(LIGHTING_PRESETS, o.preset)) ? o.preset : DEFAULT_LIGHTING_PRESET;
  const d = presetLighting(preset === "custom" ? DEFAULT_LIGHTING_PRESET : preset);
  const a = (o.ambient && typeof o.ambient === "object" ? o.ambient : {}) as Partial<RigLighting["ambient"]>;
  return {
    preset,
    exposure: clamp(o.exposure, 0.3, 2.5, d.exposure),
    toneMapping: o.toneMapping === "aces" || o.toneMapping === "neutral" || o.toneMapping === "none" ? o.toneMapping : d.toneMapping,
    ambient: { intensity: clamp(a.intensity, 0, 4, d.ambient.intensity), sky: color(a.sky, d.ambient.sky), ground: color(a.ground, d.ambient.ground) },
    key: light(o.key, d.key),
    fill: light(o.fill, d.fill),
    rim: light(o.rim, d.rim),
  };
}

/**
 * Where a light stands for a model facing +Z (glTF), as a unit vector from the model toward the
 * light. Azimuth 0 is the camera side; positive turns toward +X, the model's left.
 */
export function lightDirection(l: Pick<RigLight, "azimuth" | "elevation">): [number, number, number] {
  const az = (l.azimuth * Math.PI) / 180;
  const el = (l.elevation * Math.PI) / 180;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}

/** A short stable key, so a player only rebuilds its lights when they change. */
export function lightingKey(l: RigLighting): string {
  return JSON.stringify([l.exposure, l.toneMapping, l.ambient, l.key, l.fill, l.rim]);
}

// ---- Kept per avatar on this device ----

export const LIGHTING_STORAGE_KEY = "learn-studio.avatar-lighting.v1";
/** Sent on window when an avatar's lighting changes, so open previews relight. */
export const LIGHTING_CHANGED_EVENT = "learn-studio:avatar-lighting";

export function lightingFor(avatarId: string, storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage): RigLighting {
  try {
    const all = JSON.parse(storage?.getItem(LIGHTING_STORAGE_KEY) ?? "{}");
    if (all && typeof all === "object" && !Array.isArray(all) && Object.hasOwn(all, avatarId)) return normalizeLighting(all[avatarId]);
  } catch {
    // unreadable: fall back to the default
  }
  return presetLighting(DEFAULT_LIGHTING_PRESET);
}

export function setLightingFor(avatarId: string, lighting: RigLighting, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  let all: Record<string, unknown> = {};
  try {
    const got = JSON.parse(storage.getItem(LIGHTING_STORAGE_KEY) ?? "{}");
    if (got && typeof got === "object" && !Array.isArray(got)) all = got;
  } catch {
    all = {};
  }
  all[avatarId] = normalizeLighting(lighting);
  storage.setItem(LIGHTING_STORAGE_KEY, JSON.stringify(all));
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(LIGHTING_CHANGED_EVENT, { detail: avatarId }));
}
