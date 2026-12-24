/**
 * A take on the disk while it records, and getting it back when the app closed in the middle.
 * One file per source grows as the take goes, beside a small note that says what they are. When the take is
 * saved to the media store both go away; files left behind are a take that was cut off.
 */
import type { PartStore } from "./parts";
import { EMPTY_EDIT, parseEdit, type TakeEdit } from "./redo";
import { parseScriptTrack, type ScriptTrack } from "./prompter";
import { isTakeCaption } from "./take";
import { makeSeekable } from "./seekable";
import type { RecordedSource, RecordingResult, SourceKind, TakeCaption, TakeSink } from "./session";

const KINDS: SourceKind[] = ["screen", "camera", "mic", "system-audio"];
const PART = /^(rec-\d{13})\.(screen|camera|mic|system-audio)\.part$/;
const ANY = /^(rec-\d{13})\./;

/** What the note beside the files says. */
export interface TakeNote {
  startedAt: string;
  durationMs: number;
  sources: { kind: SourceKind; mimeType: string; width?: number; height?: number; label?: string }[];
  edit: TakeEdit;
  script: ScriptTrack | null;
  caption?: TakeCaption;
}

export interface UnfinishedTake {
  key: string;
  startedAt: string;
  bytes: number;
}

const partName = (key: string, kind: SourceKind) => `${key}.${kind}.part`;
const doneName = (key: string, kind: SourceKind) => `${key}.${kind}.done.part`;

export function newTakeKey(now = Date.now()): string {
  return `rec-${String(now).padStart(13, "0")}`;
}

export class TakeJournal implements TakeSink {
  /** Called once, when a piece could not be written (the disk is full, or gone). */
  onError: ((message: string) => void) | null = null;
  private failed = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly parts: PartStore,
    readonly key: string = newTakeKey()
  ) {}

  write(kind: SourceKind, data: Blob) {
    this.queue = this.queue
      .then(() => (this.failed ? undefined : this.parts.append(partName(this.key, kind), data)))
      .catch((err) => this.fail(err));
  }

  note(n: TakeNote) {
    this.queue = this.queue.then(() => this.parts.put(`${this.key}.json`, JSON.stringify(n))).catch((err) => this.fail(err));
  }

  private fail(err: unknown) {
    if (this.failed) return;
    this.failed = true;
    this.onError?.(err instanceof Error ? err.message : String(err));
  }

  async finish(kind: SourceKind, mimeType: string): Promise<Blob | null> {
    await this.queue;
    return (await finishSource(this.parts, this.key, kind, mimeType))?.blob ?? null;
  }

  /** Removes the take's working files, once it is saved or not wanted. */
  async discard() {
    await this.queue;
    await removeTake(this.parts, this.key);
  }
}

async function finishSource(parts: PartStore, key: string, kind: SourceKind, mimeType: string): Promise<{ blob: Blob; durationMs: number | null } | null> {
  const raw = await parts.read(partName(key, kind), mimeType);
  if (!raw || raw.size === 0) return null;
  return (await makeSeekable(raw, parts, doneName(key, kind))) ?? { blob: raw, durationMs: null };
}

async function removeTake(parts: PartStore, key: string) {
  for (const f of await parts.list()) if (f.name.startsWith(`${key}.`)) await parts.remove(f.name);
}

/**
 * Each running take holds a lock, so a take that is recording in another tab is not offered as
 * one that was cut off. Returns the function that lets go.
 */
export function holdTake(key: string): () => void {
  let release = () => {};
  void navigator.locks?.request(`learn-studio-${key}`, () => new Promise<void>((r) => (release = r))).catch(() => undefined);
  return () => release();
}

async function heldTakes(): Promise<Set<string>> {
  const held = (await navigator.locks?.query?.().catch(() => null))?.held ?? [];
  return new Set(held.map((l) => (l.name ?? "").replace("learn-studio-", "")));
}

/** Takes that were being recorded when the app closed, newest first. Working files with nothing in them are cleared. */
export async function unfinishedTakes(parts: PartStore, held: () => Promise<Set<string>> = heldTakes): Promise<UnfinishedTake[]> {
  const busy = await held();
  const bytes = new Map<string, number>();
  for (const f of await parts.list()) {
    const key = ANY.exec(f.name)?.[1];
    if (key && !busy.has(key)) bytes.set(key, (bytes.get(key) ?? 0) + (PART.test(f.name) ? f.bytes : 0));
  }
  const out: UnfinishedTake[] = [];
  for (const [key, size] of bytes) {
    if (size === 0) await removeTake(parts, key);
    else out.push({ key, startedAt: new Date(Number(key.slice(4))).toISOString(), bytes: size });
  }
  return out.sort((a, b) => (a.key < b.key ? 1 : -1));
}

export const discardUnfinished = removeTake;

async function readNote(parts: PartStore, key: string): Promise<Partial<TakeNote>> {
  try {
    const raw = JSON.parse((await (await parts.read(`${key}.json`, "application/json"))?.text()) ?? "null");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    // Cut off in the middle of writing the note: the sources are still named by their files.
    return {};
  }
}

/** Puts a cut-off take together again from its files. The cursor track is lost with the app. */
export async function recoverTake(parts: PartStore, key: string): Promise<RecordingResult | null> {
  const note = await readNote(parts, key);
  const names = new Set((await parts.list()).map((f) => f.name));
  const sources: RecordedSource[] = [];
  let durationMs = 0;
  for (const kind of KINDS) {
    if (!names.has(partName(key, kind))) continue;
    const about = Array.isArray(note.sources) ? note.sources.find((s) => s?.kind === kind) : undefined;
    const mimeType = about?.mimeType ?? (kind === "screen" || kind === "camera" ? "video/webm" : "audio/webm");
    const done = await finishSource(parts, key, kind, mimeType);
    if (!done) continue;
    durationMs = Math.max(durationMs, done.durationMs ?? 0);
    sources.push({
      kind,
      blob: done.blob,
      mimeType: mimeType.split(";")[0],
      durationMs: 0,
      ...(about?.width ? { width: about.width } : {}),
      ...(about?.height ? { height: about.height } : {}),
      ...(about?.label ? { label: about.label } : {}),
    });
  }
  durationMs = durationMs || Math.max(0, Number(note.durationMs) || 0);
  if (sources.length === 0 || durationMs === 0) return null;
  return {
    startedAt: typeof note.startedAt === "string" ? note.startedAt : new Date(Number(key.slice(4))).toISOString(),
    durationMs,
    sources: sources.map((s) => ({ ...s, durationMs })),
    cursor: null,
    warnings: ["This take was cut off when the app closed, and was put together again from what had been recorded."],
    edit: note.edit ? parseEdit(note.edit) : EMPTY_EDIT,
    script: parseScriptTrack(note.script),
    ...(isTakeCaption(note.caption) ? { caption: note.caption } : {}),
  };
}

