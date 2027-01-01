/**
 * A page walkthrough in time: what every step starts from and ends with (`walkData`), and what the
 * window shows at one moment (`walkStateAt`). Both are pure: the same steps and the same time give
 * the same picture, so a seek and an export agree.
 */
import type { SubtitleWord } from "@/types/cinema";
import type { ManifestWalk, PageWalk, TimedWalkStep, WalkBox, WalkPage, WalkStage, WalkState, WalkStep, WalkView } from "@/types/pageWalk";
import { visemesFromWords } from "@/lib/cinema/lips";
import { hashSeed } from "@/lib/cinema/random";
import { distributeWords } from "@/lib/cinema/subtitles";
import { posesFromWords } from "@/lib/cinema/talkStyles";
import { backOut, ease } from "@/lib/motion/easing";
import { PAGE_SIZE, pageAspect, walkPlaces } from "./layout";
import { TIMES, ZOOM, estimateMs, plainSay, sayWords, stepMoves, takesPage, typedPart, typingMs, type StepCue } from "./walk";

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const through = (ms: number, from: number, span: number) => (span <= 0 ? (ms >= from ? 1 : 0) : clamp((ms - from) / span, 0, 1));
const smooth = (p: number) => ease("ease-in-out", p);

/** Width over height of a page's picture. */
export const shapeOf = (page: WalkPage | undefined): number => (page?.media?.width && page.media.height ? page.media.width / page.media.height : PAGE_SIZE.width / PAGE_SIZE.height);

const TOP: WalkView = { x: 50, y: 0, zoom: 1 };

/** A view kept on the page: never past its sides, its top or its end. `shape` is the page's, `room` the window's. */
export function keepOnPage(view: WalkView, shape: number, room: number): WalkView {
  const zoom = clamp(view.zoom, ZOOM.min, ZOOM.max);
  const halfW = 50 / zoom;
  // The window shows this share of the page's height.
  const halfH = Math.min(50, (50 * shape) / (room * zoom));
  return { x: clamp(view.x, halfW, 100 - halfW), y: clamp(view.y, halfH, 100 - halfH), zoom };
}

/** The view that shows a part of the page with some air around it. */
export function viewOf(box: WalkBox, shape: number, room: number, zoom?: number): WalkView {
  const byWidth = 100 / (box.w * 1.5);
  const byHeight = (100 * shape) / (room * box.h * 1.7);
  return keepOnPage({ x: box.x + box.w / 2, y: box.y + box.h / 2, zoom: zoom ?? clamp(Math.min(byWidth, byHeight), 1, 2.6) }, shape, room);
}

/** Whether the view shows all of a part. */
function shows(view: WalkView, box: WalkBox, shape: number, room: number): boolean {
  const halfW = 50 / view.zoom;
  const halfH = (50 * shape) / (room * view.zoom);
  return box.x >= view.x - halfW && box.x + box.w <= view.x + halfW && box.y >= view.y - halfH && box.y + box.h <= view.y + halfH;
}

export interface StepTime {
  id: string;
  startMs: number;
  endMs: number;
  sayFrom: number;
  sayTo: number;
  /** When the page it opens starts to come in, from the scene's start. */
  pageAt: number | null;
  moveMs: number;
  cues: StepCue[];
}

/** What is up before each step, as far as its timing needs it. */
function contexts(walk: PageWalk): { url: string; windowUp: boolean; nextUrl?: string }[] {
  let url = "";
  let page: string | null = null;
  let card = false;
  return walk.steps.map((s) => {
    const opens = takesPage(s.action) && s.page ? walk.pages.find((p) => p.id === s.page) : undefined;
    const ctx = { url, windowUp: !!page && !card, ...(opens ? { nextUrl: opens.url } : {}) };
    if (s.action === "card") card = true;
    else if (s.action !== "talk") card = false;
    if (opens) {
      page = opens.id;
      url = opens.url;
    }
    return ctx;
  });
}

/**
 * When every step plays. A step lasts as long as its movement or its words, whichever is longer, then
 * its quiet. `speechMs` is how long the speech of a step is, where there is some.
 */
export function walkTimes(walk: PageWalk, speechMs: ReadonlyMap<string, number> = new Map()): { steps: StepTime[]; durationMs: number } {
  const ctx = contexts(walk);
  let at = 0;
  const steps = walk.steps.map((s, i): StepTime => {
    const { moveMs, pageAt, cues } = stepMoves(s, ctx[i]);
    const says = !!plainSay(s.say);
    const sayFrom = at + (says ? TIMES.leadMs : 0);
    const sayTo = sayFrom + (says ? (speechMs.get(s.id) ?? estimateMs(s.say)) : 0);
    const startMs = at;
    at = Math.max(startMs + moveMs, sayTo) + s.holdMs;
    return { id: s.id, startMs, endMs: at, sayFrom, sayTo, pageAt: pageAt === null ? null : startMs + pageAt, moveMs, cues };
  });
  return { steps, durationMs: Math.max(1000, at + TIMES.tailMs) };
}

/** The walkthrough ready to draw: every step with its time, its words and what is up before and after it. */
export function walkData(walk: PageWalk, times: StepTime[], off: number, endMs: number, spoken: SubtitleWord[], aspect: number): ManifestWalk {
  const room = pageAspect(walkPlaces(walk, aspect), aspect);
  const pages = new Map(walk.pages.map((p) => [p.id, p]));
  const timeOf = new Map(times.map((t) => [t.id, t]));
  let stage: WalkStage = { page: null, url: "", view: TOP, box: null, label: "", card: null };
  let partNo = 0;
  let partStartMs = off;
  const parts: string[] = [];
  const all: SubtitleWord[] = [];
  const steps = walk.steps.flatMap((s): TimedWalkStep[] => {
    const t = timeOf.get(s.id);
    if (!t) return [];
    const before = stage;
    const shape = shapeOf(pages.get(before.page ?? ""));
    let after: WalkStage = { ...before };
    if (s.part) {
      partNo++;
      partStartMs = off + t.startMs;
      parts.push(s.part);
      after = { ...after, box: null, label: "" };
    }
    const opens = takesPage(s.action) && s.page ? pages.get(s.page) : undefined;
    if (s.action === "card") after = { ...after, card: s.id, box: null, label: "" };
    else if (s.action !== "talk") after = { ...after, card: null };
    if (opens) after = { ...after, page: opens.id, url: opens.url, view: keepOnPage(TOP, shapeOf(opens), room), box: null, label: "" };
    else if (s.action === "look" && s.box) after = { ...after, view: viewOf(s.box, shape, room, s.zoom), box: null, label: "" };
    else if (s.action === "box" && s.box) after = { ...after, view: s.zoom || !shows(before.view, s.box, shape, room) ? viewOf(s.box, shape, room, s.zoom) : before.view, box: s.box, label: s.label ?? "" };
    else if (s.action === "click") after = { ...after, box: null, label: "" };
    stage = after;
    const sayFrom = off + t.sayFrom;
    const sayTo = off + t.sayTo;
    const said = sayWords(s.say);
    const heard = spoken.filter((w) => w.startMs >= sayFrom - 1 && w.startMs < sayTo);
    const timed = heard.length === said.length ? heard : distributeWords(plainSay(s.say), sayFrom, sayTo);
    const words = said.map((w, i) => ({ text: w.text, key: w.key, startMs: timed[i]?.startMs ?? sayFrom, endMs: timed[i]?.endMs ?? sayTo, ...(timed[i]?.gaps ? { gaps: timed[i].gaps } : {}) }));
    all.push(...(heard.length ? heard : words));
    return [{ ...s, startMs: off + t.startMs, endMs: off + t.endMs, sayFrom, sayTo, words, before, after, partNo, partStartMs }];
  });
  const out: ManifestWalk = { ...walk, steps, parts, startMs: off, endMs };
  if (walk.presenter !== "none") {
    const mine = hashSeed(`walk ${walk.title} ${walk.steps[0]?.id ?? ""}`);
    out.presenterData = {
      avatarId: "presenter",
      audioClipId: null,
      audioClipIds: [],
      lipSyncMode: "viseme",
      visemes: visemesFromWords(all),
      ...(walk.style !== "natural" ? { talkStyle: walk.style, poses: posesFromWords(all, walk.style) } : {}),
      expressions: steps.filter((s) => s.part || s.action === "card").map((s) => ({ startMs: s.sayFrom, endMs: s.sayTo, mood: "happy" as const, intensity: 0.6 })),
      blinkSeed: mine,
      idleMotionIntensity: 0.7,
      frame: "none",
      groundShadow: false,
    };
  }
  return out;
}

const mixView = (a: WalkView, b: WalkView, p: number): WalkView => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), zoom: lerp(a.zoom, b.zoom, p) });
const mixBox = (a: WalkBox, b: WalkBox, p: number): WalkBox => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), w: lerp(a.w, b.w, p), h: lerp(a.h, b.h, p) });

/** Where the pointer waits before a click: low in the view, on the side. */
const restPoint = (view: WalkView, shape: number, room: number) => ({ x: clamp(view.x + 34 / view.zoom, 2, 98), y: clamp(view.y + (30 * shape) / (room * view.zoom), 1, 99) });

/** What the walkthrough shows at `t`, in project time. */
export function walkStateAt(walk: ManifestWalk, t: number, aspect: number): WalkState {
  const room = pageAspect(walkPlaces(walk, aspect), aspect);
  const empty: WalkState = { step: "", ms: 0, partNo: 0, partIn: 1, progress: 0, window: 0, pages: [], address: { text: "", mark: null, caret: null, busy: false }, box: null, pointer: null, cards: [], caption: null };
  if (!walk.steps.length) return empty;
  let i = 0;
  while (i + 1 < walk.steps.length && walk.steps[i + 1].startMs <= t) i++;
  const s = walk.steps[i];
  const ms = Math.max(0, t - s.startMs);
  const { before, after } = s;
  const pages = new Map(walk.pages.map((p) => [p.id, p]));
  const shape = shapeOf(pages.get(before.page ?? ""));
  const opens = after.page !== before.page || (takesPage(s.action) && !!s.page);
  const nextUrl = opens ? after.url : undefined;
  const windowUp = !!before.page && !before.card;
  const { pageAt } = stepMoves(s, { url: before.url, windowUp, ...(nextUrl !== undefined ? { nextUrl } : {}) });
  const pageIn = pageAt === null ? 0 : through(ms, pageAt, TIMES.pageMs);

  // The window: there while a page is up and no card covers it.
  let window = windowUp ? 1 : 0;
  if (s.action === "card") window = windowUp ? 1 - smooth(through(ms, 0, TIMES.inMs)) : 0;
  else if (!windowUp && after.page && !after.card && s.action !== "talk") window = smooth(through(ms, 0, TIMES.inMs));

  const cards: WalkState["cards"] = [];
  const cardOf = (id: string, show: number) => {
    const c = walk.steps.find((x) => x.id === id);
    if (c && show > 0.001) cards.push({ step: id, show, localMs: Math.max(0, t - c.startMs), spanMs: Math.max(1600, c.sayTo - c.startMs) });
  };
  if (s.action === "card") {
    const p = smooth(through(ms, 0, TIMES.inMs));
    if (before.card) cardOf(before.card, 1 - p);
    cardOf(s.id, p);
  } else if (before.card) cardOf(before.card, s.action === "talk" ? 1 : 1 - smooth(through(ms, 0, TIMES.outMs)));

  const shown: WalkState["pages"] = [];
  if (before.page) shown.push({ id: before.page, view: s.action === "look" || s.action === "box" ? mixView(before.view, after.view, smooth(through(ms, 0, s.action === "look" ? TIMES.lookMs : TIMES.boxMs))) : before.view, show: 1 });
  if (opens && after.page && pageIn > 0) shown.push({ id: after.page, view: after.view, show: smooth(pageIn) });

  // The address bar.
  const address: WalkState["address"] = { text: before.url, mark: null, caret: null, busy: false };
  if (nextUrl !== undefined && pageAt !== null) {
    if (s.action === "type") {
      const { at, cut, typed } = typedPart(before.url, nextUrl);
      const letters = Array.from(typed);
      const from = TIMES.selectAt + TIMES.selectMs;
      const typing = typingMs(letters.length);
      if (ms >= from) {
        const n = Math.min(letters.length, Math.floor(((ms - from) / typing) * letters.length + 1));
        const old = Array.from(before.url);
        address.text = [...old.slice(0, at), ...letters.slice(0, n), ...old.slice(at + cut)].join("");
        address.caret = ms < from + typing ? at + n : null;
        if (ms >= from + typing) address.text = nextUrl;
      } else if (ms >= TIMES.selectAt) {
        // Nothing to replace: the caret only goes where the new letters come.
        if (cut > 0) address.mark = [at, at + cut];
        else address.caret = at;
      }
      address.busy = ms >= from + typing && pageIn < 1;
    } else {
      if (ms >= pageAt) address.text = nextUrl;
      address.busy = ms >= pageAt && pageIn < 1;
    }
  }

  // The frame around a part.
  let box: WalkState["box"] = null;
  if (s.action === "box" && s.box) {
    const glides = !!before.box && !s.part;
    const p = smooth(through(ms, 0, TIMES.boxMs));
    box = { at: glides ? mixBox(before.box!, s.box, p) : s.box, show: glides ? 1 : p, label: s.label ?? "", labelIn: s.label ? backOut(through(ms, TIMES.labelAt, TIMES.labelMs)) : 0 };
  } else if (after.box) box = { at: after.box, show: 1, label: after.label, labelIn: after.label ? 1 : 0 };
  else if (before.box) {
    const left = 1 - through(ms, 0, TIMES.outMs);
    if (left > 0) box = { at: before.box, show: left, label: before.label, labelIn: before.label ? left : 0 };
  }

  // The pointer of a click.
  let pointer: WalkState["pointer"] = null;
  if (s.action === "click" && s.box && before.page) {
    const from = restPoint(before.view, shape, room);
    const to = { x: s.box.x + s.box.w / 2, y: s.box.y + s.box.h / 2 };
    const p = ease("brand", through(ms, 0, TIMES.glideMs));
    const gone = pageAt !== null ? through(ms, pageAt, TIMES.pageMs * 0.5) : through(ms, TIMES.glideMs + TIMES.pressMs + 250, TIMES.outMs);
    pointer = { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p), show: Math.min(through(ms, 0, 160), 1 - gone), press: through(ms, TIMES.glideMs, TIMES.pressMs) };
  }

  // What is said, lit word by word. It stays up until the next step speaks.
  let caption: WalkState["caption"] = null;
  if (s.words.length) {
    const inP = through(t, s.sayFrom - 80, 200);
    caption = { words: s.words.map((w) => ({ text: w.text, key: w.key, said: through(t, w.startMs - 40, 140) })), show: inP };
  } else {
    const last = walk.steps.slice(0, i).reverse().find((x) => x.words.length);
    const left = last ? 1 - through(t, s.startMs, 260) : 0;
    if (last && left > 0) caption = { words: last.words.map((w) => ({ text: w.text, key: w.key, said: 1 })), show: left };
  }

  return {
    step: s.id,
    ms: Math.round(t - walk.startMs),
    partNo: s.partNo,
    partIn: s.partNo ? smooth(through(t, s.partStartMs, TIMES.partMs)) : 1,
    progress: clamp((t - walk.startMs) / Math.max(1, walk.endMs - walk.startMs), 0, 1),
    window,
    pages: shown,
    address,
    box,
    pointer,
    cards,
    caption,
  };
}

/** The steps of a walkthrough that a list shows: what each does, in a few words. */
export function stepTitle(walk: Pick<PageWalk, "pages">, s: WalkStep): string {
  const page = walk.pages.find((p) => p.id === s.page)?.title;
  switch (s.action) {
    case "open":
      return page ? `Open ${page}` : "Open a page";
    case "type":
      return page ? `Type the address of ${page}` : "Type an address";
    case "look":
      return "Move to a part";
    case "box":
      return s.label ? `Frame: ${s.label}` : "Frame a part";
    case "click":
      return page ? `Click, then ${page}` : "Click a part";
    case "card":
      return s.card?.title ? `Card: ${s.card.title}` : "Card";
    default:
      return "Talk";
  }
}
