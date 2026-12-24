/**
 * Fixing a mistake without stopping: "Say it again" goes back to the start of the line or
 * sentence and the take keeps recording. Nothing is erased. The take remembers every try and
 * which one to use, and the parts left out are only skipped when it plays or goes on the timeline.
 * Pure code, tested without a browser.
 */
import type { TakeRange } from "./sound";

export interface RedoGroup {
  id: string;
  /** The script line, when the take was read from one. */
  label?: string;
  /** Every try in order. The end of the last one is null when nobody can tell where it ends. */
  tries: { startMs: number; endMs: number | null }[];
  /** The try that is used, or -1 for none (the take was stopped while going back). */
  use: number;
  /** Always left out: the moments of going back, and mistakes inside mistakes. */
  dead: TakeRange[];
}

export interface TakeMark {
  atMs: number;
}

/** What to leave out of a take. Changing it never touches the files. */
export interface TakeEdit {
  redos: RedoGroup[];
  marks: TakeMark[];
  /** Leave out the silence before the first word and after the last. */
  trimEnds: boolean;
  /** Pauses longer than this are shortened to it; null keeps them. */
  maxPauseMs: number | null;
}

export const EMPTY_EDIT: TakeEdit = { redos: [], marks: [], trimEnds: false, maxPauseMs: null };

/** Room kept before a word so its first sound is not clipped. */
export const LEAD_MS = 120;
/** Silence kept before the new try starts speaking. */
const RETRY_LEAD_MS = 250;
/** Two starts this close are the same place. */
const SAME_PLACE_MS = 500;
/** Pieces shorter than this are not worth a clip. */
const MIN_PIECE_MS = 80;

export function mergeRanges(ranges: TakeRange[]): TakeRange[] {
  const out: TakeRange[] = [];
  for (const r of [...ranges].filter((x) => x.endMs > x.startMs).sort((a, b) => a.startMs - b.startMs)) {
    const last = out[out.length - 1];
    if (last && r.startMs <= last.endMs) last.endMs = Math.max(last.endMs, r.endMs);
    else out.push({ ...r });
  }
  return out;
}

/** What is left of 0 to `durationMs` without the cuts. */
export function keptRanges(durationMs: number, cuts: TakeRange[]): TakeRange[] {
  const out: TakeRange[] = [];
  let at = 0;
  for (const c of mergeRanges(cuts)) {
    if (c.startMs - at >= MIN_PIECE_MS) out.push({ startMs: at, endMs: Math.min(durationMs, c.startMs) });
    at = Math.max(at, c.endMs);
    if (at >= durationMs) break;
  }
  if (durationMs - at >= MIN_PIECE_MS) out.push({ startMs: at, endMs: durationMs });
  return out;
}

export const lengthOf = (ranges: TakeRange[]) => ranges.reduce((n, r) => n + r.endMs - r.startMs, 0);

/** Where a moment of the recording lands once the cuts are closed. A moment inside a cut lands where the cut was. */
export function toKept(atMs: number, kept: TakeRange[]): number {
  let out = 0;
  for (const r of kept) {
    if (atMs < r.startMs) break;
    out += Math.min(atMs, r.endMs) - r.startMs;
  }
  return out;
}

/** The parts of `range` that are kept. */
export function keptPart(range: TakeRange, kept: TakeRange[]): TakeRange[] {
  return kept.map((k) => ({ startMs: Math.max(k.startMs, range.startMs), endMs: Math.min(k.endMs, range.endMs) })).filter((r) => r.endMs > r.startMs);
}

/** What a redo leaves out with the try it uses now. */
export function groupCuts(g: RedoGroup): TakeRange[] {
  return [...g.dead, ...g.tries.flatMap((t, i) => (i === g.use || t.endMs === null ? [] : [{ startMs: t.startMs, endMs: t.endMs }]))];
}

/** Everything a take leaves out. `phrases` is where someone talks; without it silence is kept. */
export function takeCuts(edit: TakeEdit, durationMs: number, phrases: TakeRange[] = []): TakeRange[] {
  const cuts = mergeRanges(edit.redos.flatMap(groupCuts));
  if (!edit.trimEnds && edit.maxPauseMs === null) return cuts;
  const kept = keptRanges(durationMs, cuts);
  const spoken = phrases.filter((p) => lengthOf(keptPart(p, kept)) >= MIN_PIECE_MS);
  if (spoken.length === 0) return cuts;
  const more: TakeRange[] = [];
  if (edit.trimEnds) {
    more.push({ startMs: 0, endMs: Math.max(0, spoken[0].startMs - 300) });
    more.push({ startMs: spoken[spoken.length - 1].endMs + 500, endMs: durationMs });
  }
  const max = edit.maxPauseMs;
  if (max !== null) {
    for (let i = 1; i < spoken.length; i++) {
      const gap = keptPart({ startMs: spoken[i - 1].endMs, endMs: spoken[i].startMs }, kept);
      let skip = max / 2;
      let drop = lengthOf(gap) - max;
      // The middle of the pause goes, so the end of one word and the start of the next stay whole.
      for (const piece of gap) {
        const length = piece.endMs - piece.startMs;
        const start = piece.startMs + Math.min(skip, length);
        const end = Math.min(piece.endMs, start + Math.max(0, drop));
        if (end > start) more.push({ startMs: start, endMs: end });
        skip -= Math.min(skip, length);
        drop -= Math.max(0, end - start);
      }
    }
  }
  return mergeRanges([...cuts, ...more]).map((r) => ({ startMs: Math.round(r.startMs), endMs: Math.round(r.endMs) }));
}

/** The start of the last phrase that began before `beforeMs`, with a little room before its first sound; 0 when there is none. */
export function lastPhraseStart(phrases: TakeRange[], beforeMs: number): number {
  const before = phrases.filter((p) => p.startMs < beforeMs);
  return before.length ? Math.max(0, before[before.length - 1].startMs - LEAD_MS) : 0;
}

/** Moves a line's estimated start to the nearest start of speech, when there is one close by. */
export function snapToPhrase(atMs: number, phrases: TakeRange[], withinMs = 1500): number {
  let best: number | null = null;
  for (const p of phrases) if (Math.abs(p.startMs - atMs) <= withinMs && (best === null || Math.abs(p.startMs - atMs) < Math.abs(best - atMs))) best = p.startMs;
  return best === null ? atMs : Math.max(0, best - LEAD_MS);
}

/** Notes the redos while a take records. */
export class RedoLog {
  groups: RedoGroup[] = [];
  marks: TakeMark[] = [];
  private going: { fromMs: number; pressedMs: number; label?: string } | null = null;
  private next = 1;

  /** Going back to `fromMs` now. Called again before `ready`, it goes back further. */
  back(fromMs: number, nowMs: number, label?: string) {
    this.going = { fromMs: Math.min(fromMs, this.going?.fromMs ?? fromMs), pressedMs: this.going?.pressedMs ?? nowMs, ...(label ? { label } : {}) };
  }

  get isBack(): boolean {
    return this.going !== null;
  }

  /** The new try starts now. */
  ready(nowMs: number) {
    const g = this.going;
    if (!g) return;
    this.going = null;
    const dead = { startMs: g.pressedMs, endMs: nowMs };
    const again = { startMs: nowMs, endMs: null };
    const last = this.groups[this.groups.length - 1];
    const lastTry = last?.tries[last.tries.length - 1];
    if (last && lastTry && lastTry.endMs === null && Math.abs(g.fromMs - lastTry.startMs) <= SAME_PLACE_MS + RETRY_LEAD_MS) {
      lastTry.endMs = g.pressedMs;
      last.dead.push(dead);
      last.tries.push(again);
      last.use = last.tries.length - 1;
      return;
    }
    // Going back past an earlier redo takes it in: its own mistakes stay out whichever try is used.
    const inside = this.groups.filter((x) => x.tries[0].startMs >= g.fromMs - 50);
    this.groups = this.groups.filter((x) => !inside.includes(x));
    const before = this.groups[this.groups.length - 1];
    const open = before?.tries[before.tries.length - 1];
    if (open && open.endMs === null) open.endMs = Math.max(open.startMs, g.fromMs);
    this.groups.push({
      id: `redo-${this.next++}`,
      ...(g.label ? { label: g.label } : {}),
      tries: [{ startMs: g.fromMs, endMs: g.pressedMs }, again],
      use: 1,
      dead: [...inside.flatMap(groupCuts), dead],
    });
  }

  /** The line that was said again is finished, so the last try ends here. */
  closeLast(nowMs: number) {
    const last = this.groups[this.groups.length - 1];
    const open = last?.tries[last.tries.length - 1];
    if (open && open.endMs === null) open.endMs = nowMs;
  }

  mark(nowMs: number) {
    this.marks.push({ atMs: Math.round(nowMs) });
  }

  /** What is left out so far, the part being gone back over included. */
  cuts(nowMs: number): TakeRange[] {
    return mergeRanges([...this.groups.flatMap(groupCuts), ...(this.going ? [{ startMs: this.going.fromMs, endMs: nowMs }] : [])]);
  }

  /** The take ended. `phrases` trims the wait before each new try started speaking. */
  finish(durationMs: number, phrases: TakeRange[], opts: { trimEnds: boolean }): TakeEdit {
    if (this.going) {
      this.groups.push({
        id: `redo-${this.next++}`,
        ...(this.going.label ? { label: this.going.label } : {}),
        tries: [{ startMs: this.going.fromMs, endMs: this.going.pressedMs }],
        use: -1,
        dead: [{ startMs: this.going.pressedMs, endMs: durationMs }],
      });
      this.going = null;
    }
    const redos = this.groups.map((g) => {
      const waits = g.tries.slice(1).flatMap((t) => {
        const first = phrases.find((p) => p.endMs > t.startMs);
        const until = first ? first.startMs - RETRY_LEAD_MS : 0;
        return until > t.startMs && (t.endMs === null || until < t.endMs) ? [{ startMs: t.startMs, endMs: until }] : [];
      });
      const round = (r: TakeRange) => ({ startMs: Math.round(r.startMs), endMs: Math.round(r.endMs) });
      return {
        ...g,
        tries: g.tries.map((t) => ({ startMs: Math.round(t.startMs), endMs: t.endMs === null ? null : Math.round(t.endMs) })),
        dead: mergeRanges([...g.dead, ...waits]).map(round),
      };
    });
    return { redos, marks: this.marks, trimEnds: opts.trimEnds, maxPauseMs: null };
  }
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRange = (r: unknown): r is TakeRange => !!r && num((r as TakeRange).startMs) && num((r as TakeRange).endMs);

/** Checks a stored edit; anything malformed is dropped, so a take always plays. */
export function parseEdit(raw: unknown): TakeEdit {
  if (!raw || typeof raw !== "object") return EMPTY_EDIT;
  const r = raw as Record<string, unknown>;
  const redos = (Array.isArray(r.redos) ? r.redos : []).filter(
    (g): g is RedoGroup =>
      !!g &&
      typeof g.id === "string" &&
      num(g.use) &&
      Array.isArray(g.tries) &&
      g.tries.length > 0 &&
      g.tries.every((t: unknown) => !!t && num((t as { startMs: unknown }).startMs) && ((t as { endMs: unknown }).endMs === null || isRange(t))) &&
      Array.isArray(g.dead) &&
      g.dead.every(isRange)
  );
  return {
    redos,
    marks: (Array.isArray(r.marks) ? r.marks : []).filter((m): m is TakeMark => !!m && num(m.atMs)),
    trimEnds: r.trimEnds === true,
    maxPauseMs: num(r.maxPauseMs) && r.maxPauseMs >= 0 ? r.maxPauseMs : null,
  };
}
