/**
 * One line's own voice settings: a way of speaking or singing, the trained voice of that kind, and for
 * a sung line the recording it is sung in. The narrator only speaks, and a trained voice keeps the
 * melody of what it is given, so singing needs a sung recording to start from.
 */
import type { VoiceModelKind } from "@/types/persona";
import type { LocalMediaRef, Scene } from "@/types/timeline";
import { sanitizeMediaRef } from "@/lib/timeline/registry";
import type { TrainedChoice } from "./trainer";

export interface LineVoice {
  kind: VoiceModelKind;
  /** One of the owner's ways of speaking or singing. Missing: the lesson's, or for singing the recording alone. */
  style?: { voice: string; id: string };
  /** Missing: the lesson's trained voice, when it is of this kind. null: none. */
  trained?: TrainedChoice | null;
  /** The line, sung. It is said by the trained voice in place of the narrator. */
  sung?: LocalMediaRef;
}

const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;

export function parseTrainedChoice(raw: unknown): TrainedChoice | null {
  const c = raw as TrainedChoice | null | undefined;
  if (typeof c?.id !== "string" || !Number.isInteger(c.epoch) || typeof c.label !== "string") return null;
  return { id: c.id, epoch: c.epoch, label: c.label, medianHz: typeof c.medianHz === "number" && Number.isFinite(c.medianHz) ? c.medianHz : null, ...(c.kind === "singing" ? { kind: c.kind } : {}) };
}

function parseLineVoice(raw: unknown): LineVoice | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.kind !== "speaking" && r.kind !== "singing") return null;
  const style = (r.style ?? {}) as Record<string, unknown>;
  const trained = r.trained === null ? null : (parseTrainedChoice(r.trained) ?? undefined);
  const sung = r.kind === "singing" ? sanitizeMediaRef(r.sung) : null;
  return {
    kind: r.kind,
    ...(text(style.voice) && text(style.id) ? { style: { voice: style.voice, id: style.id } } : {}),
    ...(trained !== undefined ? { trained } : {}),
    ...(sung ? { sung } : {}),
  };
}

export function parseLineVoices(raw: unknown): Record<string, LineVoice> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const kept = Object.entries(raw).flatMap(([id, v]) => {
    const parsed = parseLineVoice(v);
    return parsed ? [[id, parsed] as const] : [];
  });
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** Gives one line settings of its own, or with null the lesson's again. */
export function withLineVoice(scene: Scene, segmentId: string, set: LineVoice | null): Scene {
  const { lineVoices, ...bare } = scene;
  const { [segmentId]: _old, ...rest } = lineVoices ?? {};
  void _old;
  const next = set ? { ...rest, [segmentId]: set } : rest;
  return Object.keys(next).length ? { ...bare, lineVoices: next } : bare;
}

/** What a sung line still lacks. Until it has it, the line is said like the rest of the lesson. */
export function lineLacks(set: LineVoice): string | null {
  if (set.kind !== "singing" || (set.style && !set.sung)) return null;
  const lacks = [...(set.sung ? [] : ["a sung recording of the line"]), ...(set.trained ? [] : ["a trained singing voice"])];
  return lacks.length ? `This line still needs ${lacks.join(" and ")}. Until then it is spoken like the rest of the lesson.` : null;
}
