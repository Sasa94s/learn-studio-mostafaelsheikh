/**
 * A page walkthrough's rules: what a step may be, how long its movement takes, when its sounds come,
 * and what a stored one is cleaned to. See docs/Page-Walkthrough.md.
 */
import type { FrameColor } from "@/types/cinema";
import type { PageWalk, WalkAction, WalkBox, WalkCard, WalkCardKind, WalkLayout, WalkPage, WalkStep } from "@/types/pageWalk";
import { TALK_STYLES } from "@/lib/cinema/talkStyles";
import { sanitizeMediaRef } from "@/lib/timeline/registry";

type Options<T extends string> = readonly { id: T; label: string }[];

export const ACTIONS: Options<WalkAction> = [
  { id: "open", label: "Open a page" },
  { id: "type", label: "Type its address" },
  { id: "look", label: "Move to a part" },
  { id: "box", label: "Frame a part" },
  { id: "click", label: "Click a part" },
  { id: "card", label: "Show a card" },
  { id: "talk", label: "Only talk" },
];
export const CARD_KINDS: Options<WalkCardKind> = [
  { id: "title", label: "Title" },
  { id: "list", label: "List" },
  { id: "flow", label: "Steps with arrows" },
  { id: "compare", label: "Two columns" },
  { id: "number", label: "Big number" },
  { id: "bars", label: "Bars" },
  { id: "code", label: "Code" },
  { id: "recap", label: "All pages again" },
];
export const LAYOUTS: Options<WalkLayout> = [
  { id: "auto", label: "By the frame's shape" },
  { id: "reel", label: "Reel: page on top, presenter under it" },
  { id: "wide", label: "Wide: one large page" },
];
export const WINDOWS: Options<PageWalk["window"]> = [
  { id: "browser", label: "Browser window with an address bar" },
  { id: "plain", label: "The page alone" },
];
export const PRESENTERS: Options<PageWalk["presenter"]> = [
  { id: "cartoon", label: "The presenter's Cartoon version, which talks and moves" },
  { id: "stage", label: "The picture on the stage; a photo only sways" },
  { id: "none", label: "Nobody" },
];
/** Brand tokens and the marker only, so no neon comes in. */
export const COLORS: Options<FrameColor> = [
  { id: "accent", label: "Accent" },
  { id: "ok", label: "Green" },
  { id: "marker", label: "Marker yellow" },
  { id: "danger", label: "Red" },
];

export const MAX_PAGES = 24;
export const MAX_STEPS = 120;
export const MAX_ITEMS = 8;
export const HOLD = { min: 0, max: 5000, usual: 250 } as const;
export const ZOOM = { min: 1, max: 4 } as const;
/** The whole page: fitted to the window's width, from its top. */
export const WHOLE: WalkBox = { x: 0, y: 0, w: 100, h: 100 };

/** Which steps take a page, a part of one, or a card. */
export const takesPage = (a: WalkAction) => a === "open" || a === "type" || a === "click";
export const takesBox = (a: WalkAction) => a === "look" || a === "box" || a === "click";

// ------------------------------------------------------------------ what is said

/** The words of a line, with the ones between *stars* marked. */
export function sayWords(say: string): { text: string; key: boolean }[] {
  const out: { text: string; key: boolean }[] = [];
  let key = false;
  for (const raw of say.split(/\s+/).filter(Boolean)) {
    const opens = raw.startsWith("*");
    const closes = raw.length > 1 && raw.replace(/[.,،؛:!؟?]+$/u, "").endsWith("*");
    const text = raw.replace(/\*/g, "");
    if (opens) key = true;
    if (text) out.push({ text, key });
    if (closes || (opens && raw === "*" ? false : closes)) key = false;
  }
  return out;
}

/** The line without its stars: what is read and spoken. */
export const plainSay = (say: string): string => sayWords(say).map((w) => w.text).join(" ");

const spaces = (s: string) => (s.match(/\s+/g) ?? []).length;
/** How long a line takes to say, before there is speech. On the short side: speech pushes the rest back. */
export function estimateMs(say: string): number {
  const text = plainSay(say);
  if (!text) return 0;
  const letters = Array.from(text.replace(/[^\p{L}\p{N}]/gu, "")).length;
  return Math.round(Math.max(700, letters * 62 + spaces(text) * 40));
}

// ------------------------------------------------------------------ movement and sounds

/** What changes between two addresses: the part of the old one that is selected, and what is typed there. */
export function typedPart(from: string, to: string): { at: number; cut: number; typed: string } {
  const a = Array.from(from);
  const b = Array.from(to);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { at: head, cut: a.length - head - tail, typed: b.slice(head, b.length - tail).join("") };
}

export const TIMES = {
  /** The window, or a card, coming in. */
  inMs: 450,
  /** A page taking the place of another. */
  pageMs: 520,
  /** Before the old part of the address is selected, and how long it stays selected. */
  selectAt: 150,
  selectMs: 380,
  letterMs: 70,
  typeMs: { min: 350, max: 1500 },
  /** Enter was pressed and the page is on its way. */
  enterMs: 340,
  lookMs: 800,
  boxMs: 480,
  labelAt: 430,
  labelMs: 300,
  glideMs: 560,
  pressMs: 260,
  /** What leaves: a frame, a card. */
  outMs: 320,
  /** Quiet before the words of a step. */
  leadMs: 120,
  /** A part's title and number coming in. */
  partMs: 520,
  /** After the last step. */
  tailMs: 700,
} as const;

export const typingMs = (letters: number) => Math.min(TIMES.typeMs.max, Math.max(TIMES.typeMs.min, letters * TIMES.letterMs));

export type WalkSoundKind = "whoosh" | "click" | "keys" | "chime" | "pop";

export interface StepCue {
  kind: WalkSoundKind;
  /** From the start of the step. */
  atMs: number;
  /** Only for the keys: as long as the typing. */
  durationMs?: number;
}

/** What a step needs to know of the moment it starts in. */
export interface StepContext {
  /** The address before it. */
  url: string;
  /** Whether the window is up, with a page in it. */
  windowUp: boolean;
  /** The address it opens, if it opens a page. */
  nextUrl?: string;
}

/** How long a step's movement takes, and when its sounds come. */
export function stepMoves(step: Pick<WalkStep, "action" | "part" | "label" | "page">, ctx: StepContext): { moveMs: number; pageAt: number | null; cues: StepCue[] } {
  const cues: StepCue[] = [];
  let moveMs = 0;
  let pageAt: number | null = null;
  const opens = ctx.nextUrl !== undefined;
  switch (step.action) {
    case "open":
      if (!opens) break;
      pageAt = ctx.windowUp ? 0 : TIMES.inMs * 0.4;
      moveMs = pageAt + TIMES.pageMs;
      if (ctx.windowUp) cues.push({ kind: "chime", atMs: 0 });
      else cues.push({ kind: "whoosh", atMs: 0 });
      break;
    case "type": {
      if (!opens) break;
      const typing = typingMs(Array.from(typedPart(ctx.url, ctx.nextUrl!).typed).length);
      const from = TIMES.selectAt + TIMES.selectMs;
      pageAt = from + typing + TIMES.enterMs;
      moveMs = pageAt + TIMES.pageMs;
      if (!ctx.windowUp) cues.push({ kind: "whoosh", atMs: 0 });
      cues.push({ kind: "click", atMs: TIMES.selectAt }, { kind: "keys", atMs: from, durationMs: typing }, { kind: "click", atMs: from + typing }, { kind: "chime", atMs: pageAt });
      break;
    }
    case "look":
      moveMs = TIMES.lookMs;
      break;
    case "box":
      moveMs = step.label ? TIMES.labelAt + TIMES.labelMs : TIMES.boxMs;
      if (step.label) cues.push({ kind: "pop", atMs: TIMES.labelAt });
      break;
    case "click":
      moveMs = TIMES.glideMs + TIMES.pressMs;
      cues.push({ kind: "click", atMs: TIMES.glideMs });
      if (opens) {
        pageAt = moveMs;
        moveMs += TIMES.pageMs;
        cues.push({ kind: "chime", atMs: pageAt });
      }
      break;
    case "card":
      moveMs = TIMES.inMs;
      cues.push({ kind: "whoosh", atMs: 0 });
      break;
    case "talk":
      break;
  }
  // A new part of the video is heard, also when what starts it is silent.
  if (step.part && !cues.some((c) => c.atMs === 0)) cues.unshift({ kind: "whoosh", atMs: 0 });
  return { moveMs, pageAt, cues };
}

// ------------------------------------------------------------------ cleaning what was stored

const has = <T extends string>(options: Options<T>, v: unknown): v is T => options.some((o) => o.id === v);
const words = (v: unknown, max: number) => (typeof v === "string" ? Array.from(v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")).slice(0, max).join("") : "");
const within = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 100) / 100)) : fallback);
const ID = /^[A-Za-z0-9_-]{1,60}$/;

/** A part of a page, kept inside it and never thinner than a hair. */
export function cleanBox(raw: unknown): WalkBox | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (![o.x, o.y, o.w, o.h].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const w = within(o.w, 1, 100, 100);
  const h = within(o.h, 0.5, 100, 100);
  return { x: within(o.x, 0, 100 - w, 0), y: within(o.y, 0, 100 - h, 0), w, h };
}

function cleanPage(raw: unknown): WalkPage | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID.test(o.id)) return null;
  const media = sanitizeMediaRef(o.media);
  return {
    id: o.id,
    title: words(o.title, 80).trim() || "Page",
    url: words(o.url, 200).trim(),
    ...(media ? { media } : {}),
    blurs: (Array.isArray(o.blurs) ? o.blurs : []).map(cleanBox).filter((b): b is WalkBox => !!b).slice(0, 12),
  };
}

export function cleanCard(raw: unknown): WalkCard {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    kind: has(CARD_KINDS, o.kind) ? o.kind : "list",
    title: words(o.title, 120),
    items: (Array.isArray(o.items) ? o.items : []).map((i) => words(i, 160).trim()).filter(Boolean).slice(0, MAX_ITEMS),
  };
}

function cleanStep(raw: unknown, pages: WalkPage[]): WalkStep | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID.test(o.id)) return null;
  const action = has(ACTIONS, o.action) ? o.action : "talk";
  const part = words(o.part, 80).trim();
  const box = takesBox(action) ? cleanBox(o.box) : null;
  const label = action === "box" ? words(o.label, 60).trim() : "";
  const page = takesPage(action) && pages.some((p) => p.id === o.page) ? (o.page as string) : undefined;
  return {
    id: o.id,
    action,
    say: words(o.say, 600),
    ...(part ? { part } : {}),
    ...(page ? { page } : {}),
    ...(box ? { box } : {}),
    ...(box && typeof o.zoom === "number" ? { zoom: within(o.zoom, ZOOM.min, ZOOM.max, 1) } : {}),
    ...(label ? { label } : {}),
    ...(action === "card" ? { card: cleanCard(o.card) } : {}),
    holdMs: Math.round(within(o.holdMs, HOLD.min, HOLD.max, HOLD.usual)),
  };
}

/** A stored walkthrough with only what is known, or undefined when it is not one. */
export function cleanWalk(raw: unknown): PageWalk | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.steps) || !Array.isArray(o.pages)) return undefined;
  const seen = new Set<string>();
  const once = <T extends { id: string }>(x: T | null): x is T => !!x && !seen.has(x.id) && !!seen.add(x.id);
  const pages = o.pages.map(cleanPage).filter(once).slice(0, MAX_PAGES);
  return {
    version: 1,
    templateId: words(o.templateId, 60) || "own",
    title: words(o.title, 80),
    layout: has(LAYOUTS, o.layout) ? o.layout : "auto",
    window: o.window === "plain" ? "plain" : "browser",
    presenter: has(PRESENTERS, o.presenter) ? o.presenter : "cartoon",
    style: TALK_STYLES.includes(o.style as never) ? (o.style as PageWalk["style"]) : "explainer",
    color: has(COLORS, o.color) ? o.color : "accent",
    sounds: o.sounds !== false,
    soundLevel: within(o.soundLevel, 0, 1, 0.7),
    pages,
    steps: o.steps.map((s) => cleanStep(s, pages)).filter(once).slice(0, MAX_STEPS),
  };
}

/** What would make the walkthrough clearer, most important first. Nothing here stops anyone. */
export function adviceFor(walk: PageWalk): string[] {
  const out: string[] = [];
  if (!walk.steps.length) return ["Add the first step."];
  if (!walk.steps.some((s) => s.say.trim())) out.push("No step says anything yet. Write what is said while the page moves.");
  const first = walk.steps.find((s) => s.action !== "card" && s.action !== "talk");
  if (first && !takesPage(first.action)) out.push("The first step on a page should open it.");
  for (const [i, s] of walk.steps.entries()) {
    if (takesPage(s.action) && s.action !== "click" && !s.page) out.push(`Step ${i + 1} opens no page yet.`);
    if (takesBox(s.action) && !s.box) out.push(`Step ${i + 1} has no part of the page yet.`);
  }
  const missing = walk.pages.filter((p) => !p.media && walk.steps.some((s) => s.page === p.id));
  if (missing.length) out.push(`${missing.length === 1 ? "One page has" : `${missing.length} pages have`} no picture yet; a drawn page stands in.`);
  const long = walk.steps.findIndex((s) => Array.from(plainSay(s.say)).length > 140);
  if (long >= 0) out.push(`Step ${long + 1} says a lot at once. Two shorter steps are easier to follow.`);
  return out.slice(0, 5);
}
