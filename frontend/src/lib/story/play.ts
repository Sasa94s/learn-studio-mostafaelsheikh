/**
 * A picture story in time: its shots with their word times, what is drawn at a moment, and the
 * still-picture check. Pure, with no memory: the same time gives the same answer.
 */
import type { SubtitleWord } from "@/types/cinema";
import type { ManifestStory, Story, StoryParts, StoryShot, StoryState, TimedShot } from "@/types/story";
import type { Scene } from "@/types/timeline";
import { distributeWords } from "@/lib/cinema/subtitles";
import { narrationClips } from "@/lib/voice/narration";
import { optionOf, STORY_PARTS } from "./parts";
import { wordsOf } from "./rules";
import { shotSpans } from "./scene";

/** How long a shot takes to fade in over the one before, when the story asks for a fade. */
export const FADE_MS = 220;

/** The words said in a scene, in scene time, from the narration's own word times. */
function heardWords(scene: Scene): SubtitleWord[] {
  return narrationClips(scene).flatMap((c) => (c.narration.words ?? []).map((w) => ({ text: w.text, startMs: c.startMs + w.startMs, endMs: c.startMs + w.endMs })));
}

/**
 * The story ready to draw, with its shots in project time. `off` is where the scene starts, and
 * `spoken` the words heard in it in project time; without them the narration's own times are used.
 */
export function storyData(scene: Scene, story: Story, off = 0, spoken?: SubtitleWord[]): ManifestStory {
  const spans = new Map(shotSpans(scene).map((s) => [s.id, s]));
  const heard = spoken ?? heardWords(scene).map((w) => ({ ...w, startMs: w.startMs + off, endMs: w.endMs + off }));
  const placed = story.shots.flatMap((s) => (spans.has(s.id) ? [{ shot: s, span: spans.get(s.id)! }] : [])).sort((a, b) => a.span.startMs - b.span.startMs);
  const endMs = off + scene.durationMs;
  const shots = placed.map(({ shot, span }, i): TimedShot => {
    const startMs = off + span.startMs;
    const end = off + span.endMs;
    const n = wordsOf(shot.text).length;
    const said = heard.filter((w) => w.startMs >= startMs && w.startMs < end);
    const times = (said.length ? said : distributeWords(shot.text, startMs, end)).map((w) => w.startMs);
    // The narrator may say a written word as two, or two as one: each written word takes the time of the spoken word at the same share of the sentence.
    const wordMs = Array.from({ length: n }, (_, k) => times[Math.min(times.length - 1, Math.floor((k * times.length) / n))] ?? startMs);
    return { ...shot, startMs, endMs: end, untilMs: i + 1 < placed.length ? off + placed[i + 1].span.startMs : endMs, wordMs };
  });
  const { shots: _shots, ...rest } = story;
  void _shots;
  return { ...rest, shots, endMs };
}

/** What is in the picture at `t`, in project time. */
export function storyStateAt(story: ManifestStory, t: number): StoryState {
  let shot = -1;
  for (let i = 0; i < story.shots.length && story.shots[i].startMs <= t; i++) shot = i;
  if (shot < 0) return { shot, localMs: 0 };
  const localMs = t - story.shots[shot].startMs;
  return { shot, localMs, ...(story.change === "fade" && shot > 0 && localMs < FADE_MS ? { fade: localMs / FADE_MS } : {}) };
}

/** When a part of a shot comes in: on its word. */
export const wordTime = (shot: TimedShot, word: number): number => (word <= 0 ? shot.startMs : (shot.wordMs[Math.min(word, shot.wordMs.length - 1)] ?? shot.startMs));

// ------------------------------------------------------------------ the still-picture check

export interface MoveSpan {
  fromMs: number;
  toMs: number;
}

const samePicture = (a: StoryShot, b: StoryShot) => a.place === b.place && JSON.stringify([a.figures, a.props.map((p) => [p.prop, p.side]), a.number?.kind]) === JSON.stringify([b.figures, b.props.map((p) => [p.prop, p.side]), b.number?.kind]);

/**
 * When something moves in the picture: a new picture at a cut, a figure going to its pose, a prop's
 * move, a phrase or a number coming in. The lengths are the ones each piece gives for its moves.
 */
export function moveSpans(story: Pick<ManifestStory, "shots">, parts: StoryParts = STORY_PARTS): MoveSpan[] {
  const out: MoveSpan[] = [];
  story.shots.forEach((shot, i) => {
    const before = story.shots[i - 1];
    const add = (fromMs: number, ms: number, loops?: boolean) => {
      const from = Math.min(Math.max(fromMs, shot.startMs), shot.untilMs);
      out.push({ fromMs: from, toMs: loops ? shot.untilMs : Math.min(shot.untilMs, from + ms) });
    };
    // A cut to another picture is itself a change for the eye.
    if (!before || !samePicture(before, shot)) add(shot.startMs, 1);
    shot.figures.forEach((f, k) => {
      const was = before?.figures[k];
      if (was && was.look === f.look && was.pose !== f.pose) add(shot.startMs, parts.figures.moveMs);
    });
    for (const p of shot.props) {
      const motion = optionOf(optionOf(parts.props.items, p.prop).motions, p.motion);
      add(wordTime(shot, p.word), motion.ms, motion.loops);
    }
    if (shot.phrase) {
      const look = optionOf(parts.phrases.looks, shot.phrase.look);
      add(wordTime(shot, shot.phrase.word), look.ms, look.loops);
    }
    if (shot.number) {
      const kind = optionOf(parts.numbers.kinds, shot.number.kind);
      add(wordTime(shot, shot.number.word), kind.ms, kind.loops);
    }
  });
  return out.sort((a, b) => a.fromMs - b.fromMs);
}

export interface StillSpan {
  /** The index of the shot the picture stands still in, when the stillness starts. */
  shot: number;
  fromMs: number;
  toMs: number;
}

/**
 * Where the picture stands still for longer than the story allows, while the narrator goes on. The
 * reel this way of teaching comes from changes its picture every 2 to 4 seconds and moves
 * something in every shot.
 */
export function stillSpans(story: Pick<ManifestStory, "shots" | "maxStillMs">, parts: StoryParts = STORY_PARTS): StillSpan[] {
  const { shots } = story;
  if (!shots.length) return [];
  const out: StillSpan[] = [];
  let quietFrom = shots[0].startMs;
  const check = (until: number) => {
    if (until - quietFrom <= story.maxStillMs) return;
    let shot = 0;
    for (let i = 0; i < shots.length && shots[i].startMs <= quietFrom; i++) shot = i;
    out.push({ shot, fromMs: quietFrom, toMs: until });
  };
  for (const m of moveSpans(story, parts)) {
    if (m.fromMs > quietFrom) check(m.fromMs);
    quietFrom = Math.max(quietFrom, m.toMs);
  }
  // The end of the last sentence; the moment after it is the scene's own tail.
  check(shots[shots.length - 1].endMs);
  return out;
}

/** What would make the story teach better, most important first. Nothing here stops anyone. */
export function storyAdvice(story: ManifestStory, limits: { minSec: number; maxSec: number }, parts: StoryParts = STORY_PARTS): { text: string; shot?: number }[] {
  const out: { text: string; shot?: number }[] = [];
  const { shots } = story;
  if (!shots.length) return [{ text: "Write or paste what the narrator says. Every sentence becomes a shot." }];
  for (const s of stillSpans(story, parts)) {
    const sec = ((s.toMs - s.fromMs) / 1000).toFixed(1);
    out.push({ shot: s.shot, text: `Shot ${s.shot + 1}: the picture stands still for ${sec} s (the limit is ${(story.maxStillMs / 1000).toFixed(1)} s). Add a prop or a phrase on a later word, or split the sentence.` });
  }
  if (!shots.some((s) => s.beat === "number")) out.push({ text: "No shot shows a number. One number, written in digits, makes the result easy to remember." });
  if (!shots.some((s) => s.beat === "viewer")) out.push({ text: "No shot speaks to the viewer. Turn to their own life before the steps." });
  if (shots[shots.length - 1].beat !== "steps") out.push({ shot: shots.length - 1, text: "End on what to do: numbered steps, then stop without an outro." });
  const seconds = Math.round((shots[shots.length - 1].endMs - shots[0].startMs) / 1000);
  if (seconds > limits.maxSec) out.push({ text: `About ${seconds} s. Up to ${limits.maxSec} s keeps one idea in one part: make the rest the next part of a series.` });
  else if (seconds < limits.minSec && shots.length > 3) out.push({ text: `About ${seconds} s. From ${limits.minSec} s there is room for the problem, the result and the steps.` });
  return out;
}
