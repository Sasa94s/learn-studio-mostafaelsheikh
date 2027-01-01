/**
 * A page walkthrough: web pages that move while they are explained. Steps type addresses, open pages,
 * zoom to a part, frame it and click it, with explainer cards between them. It is kept on the timeline's
 * scene (`Scene.walk`); the steps are the source, and the scene's captions, sounds and movement are made
 * from them (lib/walk/scene.ts). See docs/Page-Walkthrough.md.
 */
import type { AvatarTrackData, FrameColor, SubtitleWord, TalkStyle } from "./cinema";
import type { LocalMediaRef } from "./timeline";

/** Percent of the page's picture. */
export interface WalkBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WalkPage {
  id: string;
  title: string;
  /** What the address bar shows. */
  url: string;
  /** The page's picture on this device. Missing: a drawn stand-in, so a template plays at once. */
  media?: LocalMediaRef;
  /** Parts that are never readable, such as names and keys. */
  blurs: WalkBox[];
}

/**
 * open: the page comes into the window. type: the changed part of the address is selected and typed, then
 * the page opens. look: the window moves to a part. box: a part is framed and the rest goes dim. click: the
 * pointer clicks a part, and may open a page. card: an explainer card takes the window's place. talk: what
 * is there stays.
 */
export type WalkAction = "open" | "type" | "look" | "box" | "click" | "card" | "talk";

export type WalkCardKind = "title" | "list" | "flow" | "compare" | "number" | "bars" | "code" | "recap";

export interface WalkCard {
  kind: WalkCardKind;
  title: string;
  /** One per row. "+ " ticks it, "- " crosses it; "left | right" makes two columns or a bar's value. */
  items: string[];
}

export interface WalkStep {
  id: string;
  action: WalkAction;
  /** What is said during it. *Stars* mark the words to remember. Empty: nothing is said. */
  say: string;
  /** A numbered part of the video starts here, with this title. */
  part?: string;
  /** The page that opens (open, type, click). */
  page?: string;
  /** The part of the page (look, box, click). */
  box?: WalkBox;
  /** How close the window goes; missing fits the part. */
  zoom?: number;
  /** The tag on a framed part. */
  label?: string;
  card?: WalkCard;
  /** Quiet after it. */
  holdMs: number;
}

/** reel: title and step numbers over the window, the presenter and the caption under it. wide: a large window. auto follows the frame's shape. */
export type WalkLayout = "auto" | "reel" | "wide";

export interface PageWalk {
  version: 1;
  templateId: string;
  title: string;
  layout: WalkLayout;
  /** browser: with an address bar. plain: the page alone, its address on a chip. */
  window: "browser" | "plain";
  /** Who explains, beside the window. cartoon is the presenter's Cartoon version. */
  presenter: "none" | "cartoon" | "stage";
  style: TalkStyle;
  /** The color of frames, tags and key words. */
  color: FrameColor;
  sounds: boolean;
  /** 0 to 1. */
  soundLevel: number;
  pages: WalkPage[];
  steps: WalkStep[];
}

/** The part of a page the window shows: its centre in percent, and how close. */
export interface WalkView {
  x: number;
  y: number;
  zoom: number;
}

/** What is on show between two steps. */
export interface WalkStage {
  page: string | null;
  url: string;
  view: WalkView;
  box: WalkBox | null;
  label: string;
  /** The step whose card covers the window. */
  card: string | null;
}

export interface TimedWalkStep extends WalkStep {
  startMs: number;
  endMs: number;
  /** When it is said. */
  sayFrom: number;
  sayTo: number;
  /** The words in time; `key` ones are marked. */
  words: (SubtitleWord & { key: boolean })[];
  before: WalkStage;
  after: WalkStage;
  /** Which part it belongs to, from 1; 0 before the first. */
  partNo: number;
  partStartMs: number;
}

/** A walkthrough ready to draw, in project time. */
export interface ManifestWalk extends Omit<PageWalk, "steps"> {
  steps: TimedWalkStep[];
  parts: string[];
  startMs: number;
  endMs: number;
  presenterData?: AvatarTrackData;
}

export interface WalkState {
  /** The step playing now. */
  step: string;
  /** Since the walkthrough began. */
  ms: number;
  partNo: number;
  /** 0 to 1: the part's title and number coming in. */
  partIn: number;
  /** 0 to 1 through the whole scene. */
  progress: number;
  /** 0 to 1: how much of the window is there. */
  window: number;
  /** Back to front. */
  pages: { id: string; view: WalkView; show: number }[];
  address: { text: string; /** Letters that are marked. */ mark: [from: number, to: number] | null; /** Where the caret stands. */ caret: number | null; busy: boolean };
  /** The framed part, in percent of the page on top. */
  box: { at: WalkBox; show: number; label: string; labelIn: number } | null;
  /** The pointer, in percent of the page on top; `press` 0 to 1 through the click. */
  pointer: { x: number; y: number; show: number; press: number } | null;
  /** The cards, back to front; `localMs` since each came. */
  cards: { step: string; show: number; localMs: number; spanMs: number }[];
  caption: { words: { text: string; key: boolean; said: number }[]; show: number } | null;
}
