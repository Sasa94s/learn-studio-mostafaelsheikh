/**
 * Clip kinds known at run time. Each kind says which track kinds may hold it and how to
 * clean a stored payload. Modules that add a kind call `registerClipKind` once, at import.
 * Clips of a kind that is not registered are kept as they are, so data written by a newer
 * studio is never lost by an older one.
 */
import type { ClipKind, ClipPayloads, StageLayerClipPayload, TrackKind } from "@/types/timeline";
import { STAGE_LAYERS, ANIMATION_STYLES } from "@/lib/stage/layout";

export interface ClipKindSpec<K extends ClipKind> {
  /** Track kinds that may hold this clip kind. */
  trackKinds: TrackKind[];
  /** Returns a clean payload, or null when the stored payload is unusable. */
  sanitizePayload(raw: unknown): ClipPayloads[K] | null;
}

const specs = new Map<string, ClipKindSpec<ClipKind>>();

export function registerClipKind<K extends ClipKind>(kind: K, spec: ClipKindSpec<K>): void {
  specs.set(kind, spec as unknown as ClipKindSpec<ClipKind>);
}

export function clipKindSpec(kind: string): ClipKindSpec<ClipKind> | undefined {
  return specs.get(kind);
}

export function trackAccepts(trackKind: string, clipKind: string): boolean {
  const spec = specs.get(clipKind);
  return spec ? spec.trackKinds.includes(trackKind as TrackKind) : true;
}

function obj(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeMediaRef(raw: unknown) {
  const o = obj(raw);
  if (!o || typeof o.mediaId !== "string" || !o.mediaId) return null;
  if (typeof o.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(o.sha256)) return null;
  const ref = {
    mediaId: o.mediaId,
    sha256: o.sha256,
    durationMs: Math.round(num(o.durationMs, 0, 24 * 3600_000, 0)),
    mimeType: typeof o.mimeType === "string" ? o.mimeType : "application/octet-stream",
  } as { mediaId: string; sha256: string; durationMs: number; mimeType: string; width?: number; height?: number };
  if (typeof o.width === "number") ref.width = Math.round(num(o.width, 1, 16384, 1));
  if (typeof o.height === "number") ref.height = Math.round(num(o.height, 1, 16384, 1));
  return ref;
}

registerClipKind("stage-layer", {
  trackKinds: ["stage-layer"],
  sanitizePayload(raw) {
    const o = obj(raw);
    if (!o || !STAGE_LAYERS.includes(o.layerId as never)) return null;
    const out: StageLayerClipPayload = { layerId: o.layerId as StageLayerClipPayload["layerId"] };
    if (ANIMATION_STYLES.some((a) => a.id === o.animation)) out.animation = o.animation as StageLayerClipPayload["animation"];
    return out;
  },
});

registerClipKind("media", {
  trackKinds: ["video"],
  sanitizePayload(raw) {
    const o = obj(raw);
    const media = sanitizeMediaRef(o?.media);
    if (!o || !media) return null;
    return { media, mediaType: o.mediaType === "image" ? "image" : "video" };
  },
});

registerClipKind("audio", {
  trackKinds: ["audio"],
  sanitizePayload(raw) {
    const o = obj(raw);
    const media = sanitizeMediaRef(o?.media);
    if (!o || !media) return null;
    return {
      media,
      volume: num(o.volume, 0, 2, 1),
      fadeInMs: Math.round(num(o.fadeInMs, 0, 60_000, 0)),
      fadeOutMs: Math.round(num(o.fadeOutMs, 0, 60_000, 0)),
    };
  },
});

registerClipKind("caption", {
  trackKinds: ["caption"],
  sanitizePayload(raw) {
    const o = obj(raw);
    if (!o || typeof o.text !== "string") return null;
    return { text: o.text.slice(0, 2000), lang: o.lang === "en" ? "en" : "ar" };
  },
});

registerClipKind("data", {
  trackKinds: ["data"],
  sanitizePayload(raw) {
    const o = obj(raw);
    const media = sanitizeMediaRef(o?.media);
    if (!o || !media || typeof o.schema !== "string" || !o.schema) return null;
    return { schema: o.schema, media };
  },
});

/**
 * Hooks for settings that hold their own times inside a clip (keyframes, word timings,
 * volume points). The timeline edits call them so those times stay with the source:
 * - `split` gets both halves after a cut, `offsetMs` from the original clip's start;
 * - `trimStart` gets a clip whose start moved by `deltaMs` on the timeline (positive when
 *   the front was cut away), including the right-hand piece of a ripple delete.
 * Each returns the clip(s) to keep. Hooks run in the order they were registered.
 */
export interface ClipEditHook {
  split?(left: import("@/types/timeline").Clip, right: import("@/types/timeline").Clip, offsetMs: number): [import("@/types/timeline").Clip, import("@/types/timeline").Clip];
  trimStart?(clip: import("@/types/timeline").Clip, deltaMs: number): import("@/types/timeline").Clip;
}

const editHooks = new Map<string, ClipEditHook>();

/** Registers (or replaces, by name) a hook that keeps a clip setting's own times in step. */
export function registerClipEditHook(name: string, hook: ClipEditHook): void {
  editHooks.set(name, hook);
}

export function runSplitHooks<C extends import("@/types/timeline").Clip>(left: C, right: C, offsetMs: number): [C, C] {
  let pair: [C, C] = [left, right];
  for (const h of editHooks.values()) if (h.split) pair = h.split(pair[0], pair[1], offsetMs) as [C, C];
  return pair;
}

export function runTrimStartHooks<C extends import("@/types/timeline").Clip>(clip: C, deltaMs: number): C {
  let c = clip;
  if (deltaMs === 0) return c;
  for (const h of editHooks.values()) if (h.trimStart) c = h.trimStart(c, deltaMs) as C;
  return c;
}
