/**
 * Animation scripts kept on this device: the JSON goes into the local media store (OPFS in the
 * browser, the app's data folder in the Mac app) and a small index stays in localStorage, like
 * recorded takes. Nothing goes to Firestore. Also the TalkingHead values for a script frame.
 * See docs/Motion-Capture.md.
 */
import type { AnimationScript, VisibleParts } from "@/types/animationScript";
import type { MediaStore } from "@/lib/media/localStore";
import { ARKIT_BLENDSHAPES, VISIBLE_PARTS, keyframeCount, parseAnimationScript, partOf, type Frame } from "./animationScript";

export const SCRIPTS_STORAGE_KEY = "learn-studio.animation-scripts.v1";

export interface AnimationScriptEntry {
  id: string;
  name: string;
  createdAt: string;
  durationMs: number;
  coverage: AnimationScript["coverage"];
  source: AnimationScript["source"];
  keyframes: number;
  mediaId: string;
  sha256: string;
}

export function parseScriptIndex(raw: string | null): AnimationScriptEntry[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data.filter((e) => e && typeof e.id === "string" && typeof e.mediaId === "string") : [];
  } catch {
    return [];
  }
}

function readIndex(storage: Pick<Storage, "getItem">): AnimationScriptEntry[] {
  return parseScriptIndex(storage.getItem(SCRIPTS_STORAGE_KEY));
}

export function listScripts(storage: Pick<Storage, "getItem"> = localStorage): AnimationScriptEntry[] {
  return readIndex(storage).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveScript(store: MediaStore, script: AnimationScript, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): Promise<AnimationScriptEntry> {
  const blob = new Blob([JSON.stringify(script)], { type: "application/json" });
  const rec = await store.putMedia(blob, { name: `${script.name}.anim.json`, source: "recording", mime: "application/json", durationMs: script.durationMs });
  const entry: AnimationScriptEntry = {
    id: script.id,
    name: script.name,
    createdAt: script.createdAt,
    durationMs: script.durationMs,
    coverage: script.coverage,
    source: script.source,
    keyframes: keyframeCount(script),
    mediaId: rec.id,
    sha256: rec.sha256,
  };
  const next = [entry, ...readIndex(storage).filter((e) => e.id !== script.id)];
  storage.setItem(SCRIPTS_STORAGE_KEY, JSON.stringify(next));
  return entry;
}

export async function loadScript(store: MediaStore, entry: AnimationScriptEntry): Promise<AnimationScript | null> {
  const got = await store.getMedia(entry.mediaId);
  if (!got) return null;
  return parseAnimationScript(JSON.parse(await got.blob.text()));
}

export async function deleteScript(store: MediaStore, entry: AnimationScriptEntry, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): Promise<void> {
  const left = readIndex(storage).filter((e) => e.id !== entry.id);
  storage.setItem(SCRIPTS_STORAGE_KEY, JSON.stringify(left));
  // The same bytes may back another entry (a re-saved copy); keep the file then.
  if (!left.some((e) => e.mediaId === entry.mediaId)) await store.deleteMedia(entry.mediaId);
}

// ------------------------------------------------------------------ TalkingHead values

const BLENDSHAPES = new Set<string>(ARKIT_BLENDSHAPES);

/**
 * Morph-target values for TalkingHead from one script frame, for the parts the avatar shows:
 * the 52 ARKit blendshapes by name, the head and body turns as TalkingHead's `headRotate*` and
 * `bodyRotate*`, and each hand's fist as `handFistLeft` and `handFistRight`. TalkingHead has no
 * morph targets for the arms or legs; those channels drive the 2D figure and other rigs.
 */
export function talkingHeadValues(frame: Frame, visible: VisibleParts): Record<string, number> {
  const parts = new Set(VISIBLE_PARTS[visible]);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(frame)) {
    const part = partOf(k);
    if (!part || !parts.has(part)) continue;
    const name = k.slice(k.indexOf(".") + 1);
    if (part === "face" && BLENDSHAPES.has(name)) out[name] = v;
  }
  if (parts.has("head")) {
    if ("head.pitch" in frame) out.headRotateX = frame["head.pitch"];
    if ("head.yaw" in frame) out.headRotateY = frame["head.yaw"];
    if ("head.roll" in frame) out.headRotateZ = frame["head.roll"];
  }
  if (parts.has("torso")) {
    if ("body.lean" in frame) out.bodyRotateX = frame["body.lean"];
    if ("body.twist" in frame) out.bodyRotateY = frame["body.twist"];
    if ("body.side" in frame) out.bodyRotateZ = frame["body.side"];
  }
  if (parts.has("hands")) {
    if ("hand.L.fist" in frame) out.handFistLeft = frame["hand.L.fist"];
    if ("hand.R.fist" in frame) out.handFistRight = frame["hand.R.fist"];
  }
  return out;
}
