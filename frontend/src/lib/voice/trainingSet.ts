/**
 * The recordings for a trained voice: 30 minutes or more of the owner's speech, collected over as
 * many sittings as it takes. The clips stay in this device's media store and the list below in
 * this browser (or Mac app); nothing is uploaded or put in the repository.
 *
 * A set holds the owner's own voice only, so it opens with a recorded agreement and no clip is
 * taken before it.
 */
import JSZip from "jszip";
import { encodeWav } from "@/lib/audio/voicePreview";
import { getMediaStore } from "@/lib/media/localStore";
import { deliveryOf, lineLanguage } from "./readingLines";
import { checkTake, cutClips, levelled, noiseFloor, trimEnds, type Pcm, type TakeProblem } from "./takes";

/** What voice training works at; higher adds size and nothing else. */
export const TRAINING_SAMPLE_RATE = 48000;
export const CLIP_RANGE = { minSec: 3, maxSec: 15 };
/** Applio's guide: 10 minutes is the least that trains, 30 is recommended. */
export const MIN_TRAINING_MS = 10 * 60_000;
export const GOOD_TRAINING_MS = 30 * 60_000;

export type ClipSource = "read" | "talk" | "file";

export interface TrainingClip {
  mediaId: string;
  sha256: string;
  durationMs: number;
  /** Exactly what is said, when it was read from a line. */
  text: string | null;
  source: ClipSource;
  recordedAt: string;
}

export interface TrainingSet {
  /** `set:` and a random part. */
  id: string;
  name: string;
  createdAt: string;
  /** The recorded agreement. */
  consent: { mediaId: string; sha256: string; text: string; confirmedAt: string };
  clips: TrainingClip[];
}

export const TRAINING_SETS_KEY = "learn-studio.voice-training.v1";
const MAX_NAME = 40;

const isText = (v: unknown): v is string => typeof v === "string" && !!v;

function parseClip(raw: unknown): TrainingClip[] {
  const c = (raw ?? {}) as Record<string, unknown>;
  if (!isText(c.mediaId) || !isText(c.sha256) || !Number.isFinite(c.durationMs) || !isText(c.recordedAt)) return [];
  if (c.source !== "read" && c.source !== "talk" && c.source !== "file") return [];
  return [{ mediaId: c.mediaId, sha256: c.sha256, durationMs: c.durationMs as number, text: isText(c.text) ? c.text : null, source: c.source, recordedAt: c.recordedAt }];
}

export function parseTrainingSets(raw: unknown): TrainingSet[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): TrainingSet[] => {
    const s = (x ?? {}) as Record<string, unknown>;
    const consent = (s.consent ?? {}) as Record<string, unknown>;
    if (typeof s.id !== "string" || !/^set:[a-z0-9-]{1,64}$/.test(s.id) || !isText(s.name) || !isText(s.createdAt)) return [];
    if (!isText(consent.mediaId) || !isText(consent.sha256) || !isText(consent.text) || !isText(consent.confirmedAt)) return [];
    return [
      {
        id: s.id,
        name: s.name.slice(0, MAX_NAME),
        createdAt: s.createdAt,
        consent: { mediaId: consent.mediaId, sha256: consent.sha256, text: consent.text, confirmedAt: consent.confirmedAt },
        clips: (Array.isArray(s.clips) ? s.clips : []).flatMap(parseClip),
      },
    ];
  });
}

export function loadTrainingSets(): TrainingSet[] {
  try {
    return parseTrainingSets(JSON.parse(localStorage.getItem(TRAINING_SETS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

function saveSet(set: TrainingSet): TrainingSet {
  const others = loadTrainingSets().filter((s) => s.id !== set.id);
  localStorage.setItem(TRAINING_SETS_KEY, JSON.stringify([...others, set]));
  return set;
}

/** Read again before each change: a recording saved a moment ago must not be lost. */
function current(id: string): TrainingSet {
  const set = loadTrainingSets().find((s) => s.id === id);
  if (!set) throw new Error("These recordings are no longer on this device.");
  return set;
}

const store = (pcm: Pcm, name: string) =>
  getMediaStore().putMedia(new Blob([new Uint8Array(encodeWav(pcm.samples, pcm.sampleRate))], { type: "audio/wav" }), {
    name: `${name}.wav`,
    source: "recording",
    durationMs: Math.round((pcm.samples.length / pcm.sampleRate) * 1000),
  });

export async function createTrainingSet(name: string, agreement: Pcm, text: string): Promise<TrainingSet> {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  if (!clean) throw new Error("Give the voice a name.");
  if (checkTake(agreement, CLIP_RANGE).problems.some((p) => p === "silent" || p === "short")) throw new Error("Read the whole agreement aloud.");
  const rec = await store(levelled(trimEnds(agreement)), `${clean} agreement`);
  const now = new Date().toISOString();
  return saveSet({ id: `set:${crypto.randomUUID()}`, name: clean, createdAt: now, consent: { mediaId: rec.id, sha256: rec.sha256, text, confirmedAt: now }, clips: [] });
}

export interface AddedClips {
  set: TrainingSet;
  added: number;
  /** Clips left out, and what was wrong with each. */
  refused: TakeProblem[];
}

/**
 * Adds a recording. A line that was read stays one clip with its text; anything longer is cut
 * between its phrases. Clips that would teach the voice noise or distortion are left out.
 */
export async function addTrainingAudio(setId: string, pcm: Pcm, source: ClipSource, text: string | null = null): Promise<AddedClips> {
  const pieces = source === "read" ? [pcm] : cutClips(pcm, CLIP_RANGE);
  const refused: TakeProblem[] = pieces.length ? [] : ["silent"];
  const clips: TrainingClip[] = [];
  const floor = noiseFloor(pcm);
  for (const piece of pieces) {
    const problem = checkTake(piece, CLIP_RANGE, floor).problems[0];
    if (problem) {
      refused.push(problem);
      continue;
    }
    const rec = await store(levelled(trimEnds(piece)), "Voice clip");
    clips.push({ mediaId: rec.id, sha256: rec.sha256, durationMs: rec.durationMs ?? 0, text, source, recordedAt: new Date().toISOString() });
  }
  const set = current(setId);
  // The same file added twice gives the same clips, and a repeated clip only skews the training.
  const known = new Set(set.clips.map((c) => c.sha256));
  const fresh = clips.filter((c) => !known.has(c.sha256) && known.add(c.sha256));
  return { set: saveSet({ ...set, clips: [...set.clips, ...fresh] }), added: fresh.length, refused };
}

export async function removeTrainingClip(setId: string, mediaId: string): Promise<TrainingSet> {
  const set = current(setId);
  const next = saveSet({ ...set, clips: set.clips.filter((c) => c.mediaId !== mediaId) });
  await getMediaStore().deleteMedia(mediaId);
  return next;
}

/** Removes the set, its agreement and every recording in it. */
export async function removeTrainingSet(id: string): Promise<void> {
  const set = current(id);
  localStorage.setItem(TRAINING_SETS_KEY, JSON.stringify(loadTrainingSets().filter((s) => s.id !== id)));
  for (const mediaId of [set.consent.mediaId, ...set.clips.map((c) => c.mediaId)]) await getMediaStore().deleteMedia(mediaId);
}

export const trainingMs = (set: TrainingSet) => set.clips.reduce((sum, c) => sum + c.durationMs, 0);

/** The text of the lines already read, so the next one offered is new. */
export const linesRead = (set: TrainingSet) => new Set(set.clips.flatMap((c) => (c.text ? [c.text] : [])));

const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/**
 * The set as files a voice trainer reads: `clips/` with nothing but the speech (Applio takes the
 * folder as it is), `metadata.csv` with each clip's text, and the agreement beside them.
 */
export async function exportTrainingSet(set: TrainingSet): Promise<Blob> {
  const zip = new JSZip();
  const rows = ["file,text,language,style,seconds,source,recorded_at,sha256"];
  const read = async (mediaId: string) => {
    const got = await getMediaStore().getMedia(mediaId);
    if (!got) throw new Error("Some of these recordings are not on this device.");
    return new Uint8Array(await got.blob.arrayBuffer());
  };
  for (const [i, c] of set.clips.entries()) {
    const file = `clips/${String(i + 1).padStart(4, "0")}.wav`;
    zip.file(file, await read(c.mediaId));
    rows.push([file, cell(c.text ?? ""), c.text ? lineLanguage(c.text) : "", deliveryOf(c.text)?.id ?? "", (c.durationMs / 1000).toFixed(2), c.source, c.recordedAt, c.sha256].join(","));
  }
  zip.file("agreement.wav", await read(set.consent.mediaId));
  zip.file("metadata.csv", rows.join("\n") + "\n");
  zip.file("about.json", JSON.stringify({ name: set.name, minutes: Math.round(trainingMs(set) / 6000) / 10, clips: set.clips.length, sampleRate: TRAINING_SAMPLE_RATE, agreement: set.consent }, null, 2));
  return zip.generateAsync({ type: "blob" });
}
