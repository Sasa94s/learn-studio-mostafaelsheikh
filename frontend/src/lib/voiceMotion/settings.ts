import type { AvatarProfile } from "@/types/avatar";
import type { AvatarVoiceMotion, MotionAmounts, VoiceMotionSettings } from "@/types/voiceMotion";
import { defaultMotionStyle } from "@/lib/avatars/motionStyles";

export const MOTION_PARTS: { id: keyof MotionAmounts; label: string }[] = [
  { id: "head", label: "Head" },
  { id: "body", label: "Torso" },
  { id: "brow", label: "Eyebrows" },
  { id: "eyes", label: "Eyes" },
];
export const AMOUNT_LIMITS = { min: 0, max: 2, step: 0.05 };
/** One press for all the parts. The numbers stay the owner's to change. */
export const STRENGTHS = [
  { id: "usual", label: "Usual", amounts: { head: 1, body: 1, brow: 1, eyes: 1 } },
  { id: "lively", label: "Lively", amounts: { head: 1.8, body: 1.8, brow: 1.6, eyes: 1 } },
] as const;
export const BLINK_LIMITS = { min: 4, max: 40 };
const MAX_TAKE = 9999;

/** Mostafa chose the simple movement as the start; the model is a choice. */
export const AVATAR_VOICE_MOTION: AvatarVoiceMotion = { source: "simple", head: 1, body: 1, brow: 1, eyes: 1 };

/** The strength these amounts are, or nothing when a part was set by hand. */
export const strengthOf = (s: MotionAmounts) => STRENGTHS.find(({ amounts }) => MOTION_PARTS.every(({ id }) => s[id] === amounts[id]));

const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const obj = (raw: unknown) => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null);

export function cleanAvatarVoiceMotion(raw: unknown): AvatarVoiceMotion {
  const o = obj(raw) ?? {};
  const amount = (id: keyof MotionAmounts) => Math.round(num(o[id], AMOUNT_LIMITS.min, AMOUNT_LIMITS.max, 1) * 100) / 100;
  return { source: o.source === "model" ? "model" : "simple", head: amount("head"), body: amount("body"), brow: amount("brow"), eyes: amount("eyes") };
}

export function cleanVoiceMotion(raw: unknown): VoiceMotionSettings | null {
  const o = obj(raw);
  return o && { ...cleanAvatarVoiceMotion(o), blinks: Math.round(num(o.blinks, BLINK_LIMITS.min, BLINK_LIMITS.max, 15)), take: Math.round(num(o.take, 0, MAX_TAKE, 0)) };
}

/** What a scene that follows its avatar uses. */
export function avatarVoiceMotion(avatar: Pick<AvatarProfile, "kind" | "persona">): VoiceMotionSettings {
  const delivery = avatar.persona?.delivery;
  const { blinkPerMinute } = delivery?.motion ?? defaultMotionStyle(avatar.kind === "primary-human-3d");
  return { ...cleanAvatarVoiceMotion(delivery?.voiceMotion), blinks: blinkPerMinute, take: 0 };
}

export const nextTake = (s: VoiceMotionSettings): VoiceMotionSettings => ({ ...s, take: (s.take + 1) % (MAX_TAKE + 1) });
