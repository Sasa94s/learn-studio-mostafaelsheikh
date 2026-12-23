/** A scene's mix settings from the Audio panel (ducking, loudness, ceiling), kept on this device. */
import { DEFAULT_TARGET_LUFS, defaultDucking, type AudioProject } from "./mix";

export type MixSettings = Pick<AudioProject, "ducking" | "masterTargetLufs" | "ceilingDbtp">;
const MIX_KEY = "learn-studio.audio-mix.v1";

export function loadMix(sceneId: string | null): MixSettings {
  const base: MixSettings = { ducking: defaultDucking(), masterTargetLufs: DEFAULT_TARGET_LUFS, ceilingDbtp: -1 };
  if (!sceneId || typeof localStorage === "undefined") return base;
  try {
    const all = JSON.parse(localStorage.getItem(MIX_KEY) ?? "{}") as Record<string, Partial<MixSettings>>;
    const s = all[sceneId];
    return s ? { ...base, ...s, ducking: { ...base.ducking, ...(s.ducking ?? {}) } } : base;
  } catch {
    return base;
  }
}

export function saveMix(sceneId: string, mix: MixSettings) {
  try {
    const all = JSON.parse(localStorage.getItem(MIX_KEY) ?? "{}") as Record<string, MixSettings>;
    all[sceneId] = mix;
    localStorage.setItem(MIX_KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: the mix settings stay for this session */
  }
}
