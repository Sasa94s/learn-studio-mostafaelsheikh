/**
 * Key phrases on the lesson timeline: "phrase" clips on "phrase" tracks, added with module
 * augmentation (docs/Timeline.md). The clip says how long the phrase may be shown; inside it the
 * phrase waits for its word.
 */
import type { Clip, Scene } from "@/types/timeline";
import { addClip, createTrack, newId, registerClipKind, updateClip } from "@/lib/timeline";
import { PHRASE_LIMITS, cleanPhrase, phraseLook, phraseWords, type PhraseLookId, type PhrasePayload } from "./looks";
import { bareWord, sceneWords } from "./timing";

declare module "@/types/timeline" {
  interface ClipPayloads {
    phrase: PhrasePayload;
  }
  interface TrackKinds {
    phrase: true;
  }
}

registerClipKind("phrase", { trackKinds: ["phrase"], sanitizePayload: cleanPhrase });

const SAMPLE: Record<PhraseLookId, string> = { stamp: "ممنوع", ribbon: "النتيجة ظهرت", tag: "المجموعة الأولى", number: "15 دقيقة فقط", note: "مسموح بالقلق!", "two-tone": "سيناريوهات سوداوية" };

export const phraseClips = (scene: Scene | null): Clip<"phrase">[] =>
  (scene?.tracks ?? []).flatMap((t) => t.clips.filter((c): c is Clip<"phrase"> => c.kind === "phrase")).sort((a, b) => a.startMs - b.startMs);

function place(scene: Scene, clip: Clip<"phrase">): Scene {
  for (const track of scene.tracks) {
    if (track.kind !== "phrase") continue;
    const next = addClip(scene, track.id, clip);
    if (next !== scene) return next;
  }
  const track = createTrack("phrase", "Key phrases");
  return addClip({ ...scene, tracks: [...scene.tracks, track] }, track.id, clip);
}

/** The first word that starts at `atMs` or after, and no later than `withinMs` after it: the cue a new phrase starts with. */
export function cueNear(scene: Scene, atMs: number, withinMs: number): PhrasePayload["cue"] {
  const words = sceneWords(scene);
  const at = words.findIndex((w) => w.startMs >= atMs);
  return at >= 0 && words[at].startMs < atMs + withinMs ? { wordIndex: at, word: words[at].text } : undefined;
}

/** The place in the scene's words where the voice says a phrase's first word, at or after `atMs`. */
export function cueOfText(scene: Scene, text: string, atMs = 0): PhrasePayload["cue"] {
  const first = bareWord(phraseWords(text)[0] ?? "");
  const words = sceneWords(scene);
  const at = first ? words.findIndex((w) => w.startMs >= atMs && bareWord(w.text) === first) : -1;
  return at >= 0 ? { wordIndex: at, word: words[at].text } : undefined;
}

/**
 * Puts a phrase at `atMs`, waiting for the word said there. Near the scene's end it starts
 * earlier, so it never makes the scene longer.
 */
export function addPhrase(scene: Scene, look: PhraseLookId, atMs: number, patch: Partial<PhrasePayload> = {}): { scene: Scene; clipId: string } {
  const durationMs = Math.min(PHRASE_LIMITS.holdMs, scene.durationMs);
  const startMs = Math.max(0, Math.min(Math.round(atMs), scene.durationMs - durationMs));
  const cue = "cue" in patch ? patch.cue : cueNear(scene, startMs, durationMs / 2);
  const payload = cleanPhrase({ text: SAMPLE[look], leadMs: phraseLook(look).lead ?? 0, size: 1, ...patch, look, ...(cue ? { cue } : {}) })!;
  const clip = { id: newId("clip"), kind: "phrase", label: phraseLook(look).label, startMs, durationMs, sourceInMs: 0, speed: 1, payload } as Clip<"phrase">;
  return { scene: place(scene, clip), clipId: clip.id };
}

export function setPhrase(scene: Scene, clipId: string, fn: (p: PhrasePayload) => PhrasePayload): Scene {
  return updateClip(scene, clipId, (c) => {
    if (c.kind !== "phrase") return c;
    const payload = cleanPhrase(fn(c.payload));
    return payload ? ({ ...c, label: phraseLook(payload.look).label, payload } as Clip) : c;
  });
}
