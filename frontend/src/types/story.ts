/**
 * A picture story: a narrator speaks without stopping while a simple figure acts each sentence out
 * with props, and the key words of the sentence appear in the picture. It is kept on the
 * timeline's scene (`Scene.story`); the shots here are the source, and the scene's captions and
 * speech are made from them (lib/story/scene.ts). See docs/Picture-Stories.md.
 *
 * This file is the contract between the pieces of picture stories. A shot names its parts by id;
 * the drawings themselves come from the pieces that own them (figures, props and places, key
 * phrase looks, number beats), through the lists in lib/story/parts.ts.
 */

// ------------------------------------------------------------------ what every piece draws with

/** A place in the picture, in pixels of the canvas it is drawn on. */
export interface StoryBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * How every part of a shot is drawn: a pure function of the time. `t` is in milliseconds from the
 * moment the part comes in (a prop's own start, a phrase's word, the shot's start for a figure and
 * a place), and may be negative just before it. No clock, no `Math.random()`, nothing kept from
 * the frame before: the same `t` gives the same picture, on the stage and in the export.
 * It draws inside `box` and leaves the canvas state as it found it.
 */
export type StoryDraw<P> = (ctx: CanvasRenderingContext2D, t: number, params: P, box: StoryBox) => void;

/** One choice in a list: its id is what a shot stores. */
export interface StoryOption {
  id: string;
  label: string;
  /**
   * Words of a sentence (Arabic or English, without diacritics) that make the rules pick this one.
   * A word matches when the sentence has it as a whole word, also after ال, و, ب, ل, ف or ك.
   */
  words?: readonly string[];
}

/** A move of a prop, a phrase or a number. */
export interface StoryMotion extends StoryOption {
  /** How long the move takes, in ms. The still-picture check counts the picture as moving for this long. */
  ms: number;
  /** It keeps moving for as long as it is shown (rain, a swarm, a ticking hand). */
  loops?: true;
}

// ------------------------------------------------------------------ the parts of a shot

/** What a figure feels; its face marks and its body follow it. */
export type StoryFeeling = "calm" | "happy" | "surprised" | "worried" | "sad" | "angry" | "thinking" | "proud" | "dizzy";

/** Where a part stands in the picture window. */
export type StorySide = "left" | "middle" | "right";

/** Who is in the shot. */
export interface ShotFigure {
  /** The figure's look: an id of the figures list (lib/story/parts.ts). */
  look: string;
  /** What it does: an id of the poses list. */
  pose: string;
  feeling: StoryFeeling;
  side: StorySide;
}

/** A thing in the shot, and how it moves. */
export interface ShotProp {
  /** An id of the props list. */
  prop: string;
  /** An id of that prop's motions. */
  motion: string;
  /** The start: the word of the shot's sentence it comes in on, counted from 0. 0 comes in with the shot. */
  word: number;
  side: StorySide;
  /** The prop has a face and is a character of its own (the brain with boxing gloves). */
  face?: true;
}

/** The key words of the sentence, in the picture. At most one a shot. */
export interface ShotPhrase {
  text: string;
  /** An id of the phrase looks list (stamp, ribbon, tag, note, two colors). */
  look: string;
  /** The word of the sentence that brings the phrase in, counted from 0. */
  word: number;
  /** For a look with a second color: the word of the phrase itself that takes it, counted from 0. */
  accent?: number;
}

/** A number that is shown, not only said. */
export interface ShotNumber {
  /** An id of the number beats list (count, bar, timer, dial, diagram). */
  kind: string;
  value: number;
  /** What it counts, as it is written after the number: %, دقيقة, steps. */
  unit: string;
  /** A few words under it. */
  label: string;
  /** The word of the sentence that brings it in, counted from 0. */
  word: number;
}

/**
 * What a shot does in the story. The kinds are the parts of the reel that was studied
 * (docs/Picture-Stories.md#part-by-part).
 */
export type StoryBeat = "hook" | "problem" | "groups" | "rule" | "number" | "metaphor" | "story" | "viewer" | "steps";

/** The parts of a shot the author can set by hand. */
export type ShotPart = "beat" | "figures" | "props" | "place" | "phrase" | "number";

/** One picture, for one sentence of the narration. */
export interface StoryShot {
  id: string;
  /** What the narrator says during it. */
  text: string;
  beat: StoryBeat;
  /** Nobody, one or two. */
  figures: ShotFigure[];
  /** Up to three. */
  props: ShotProp[];
  /** An id of the places list. */
  place: string;
  phrase?: ShotPhrase;
  number?: ShotNumber;
  /** Quiet after the sentence, in ms. The narrator of a picture story hardly stops. */
  pauseMs: number;
  /**
   * The parts the author set by hand. The rules choose the others again whenever the sentence
   * changes, and never touch these.
   */
  byHand?: ShotPart[];
}

/** How shots follow each other. */
export type StoryChange = "cut" | "fade";

export interface Story {
  version: 1;
  /** The idea the story is for, in a sentence or two. */
  idea: string;
  /** The figure who plays everyone unless a shot says otherwise: an id of the figures list. */
  lead: string;
  /** The place of a shot whose sentence names none: an id of the places list. */
  place: string;
  /** The longest sentence the rules leave in one shot, in words. A longer one is split. */
  maxWords: number;
  /** The still-picture check warns when nothing moves in the picture for longer than this, in ms. */
  maxStillMs: number;
  change: StoryChange;
  /** The narrator's pace: 1 is their own. */
  pace: number;
  /** Shows the sentences as running subtitles too. The reel has none, so they are off from the start. */
  subtitles: boolean;
  shots: StoryShot[];
}

// ------------------------------------------------------------------ what each piece gives

/**
 * What is behind a part: a light place (plain paper, a lab) or a dark one (a chalkboard, a stage
 * in the dark). Every drawing picks its ink from it, so a story reads on both. It comes from the
 * shot's place, not from the app's light or dark theme.
 */
export type StoryGround = "light" | "dark";

export interface FigureParams extends ShotFigure {
  /** The pose of the same figure in the shot before, to move from; missing when it was not there. */
  from?: string;
  /** Whether it speaks now. A narrator tells a picture story, so this is false until a figure has lines. */
  speaking: boolean;
  ground: StoryGround;
}

export interface PropParams {
  prop: string;
  motion: string;
  face: boolean;
  /** How long the prop is shown, in ms, so a move can end with the shot. */
  showMs: number;
  ground: StoryGround;
}

export interface PlaceParams {
  place: string;
  theme: "light" | "dark";
}

export interface PhraseParams {
  text: string;
  look: string;
  accent?: number;
  showMs: number;
  /** The font families of the open preset, as CSS, for Arabic and Latin text. */
  font: string;
  ground: StoryGround;
}

export interface NumberParams {
  kind: string;
  value: number;
  unit: string;
  label: string;
  showMs: number;
  /** The font families of the open preset, as CSS. */
  font: string;
  ground: StoryGround;
}

/** Simple figures (piece B). */
export interface StoryFigures {
  looks: readonly StoryOption[];
  poses: readonly StoryOption[];
  /** How long a figure takes from one pose to the next, in ms. */
  moveMs: number;
  /** Draws the whole figure inside the box. Nothing of it may leave the box, moving or still. */
  draw: StoryDraw<FigureParams>;
}

export interface StoryPropKind extends StoryOption {
  motions: readonly StoryMotion[];
}

/** Props (piece C). */
export interface StoryProps {
  items: readonly StoryPropKind[];
  draw: StoryDraw<PropParams>;
}

export interface StoryPlaceKind extends StoryOption {
  /** What is drawn over this place stands on a dark ground. Missing: a light one. */
  dark?: true;
}

/** Places (piece C). A place fills the whole box. */
export interface StoryPlaces {
  items: readonly StoryPlaceKind[];
  draw: StoryDraw<PlaceParams>;
}

/** Key-phrase looks (piece D). */
export interface StoryPhrases {
  looks: readonly StoryMotion[];
  draw: StoryDraw<PhraseParams>;
}

/** Number beats (piece E). */
export interface StoryNumbers {
  kinds: readonly StoryMotion[];
  draw: StoryDraw<NumberParams>;
}

/** Everything a story is drawn with. */
export interface StoryParts {
  figures: StoryFigures;
  props: StoryProps;
  places: StoryPlaces;
  phrases: StoryPhrases;
  numbers: StoryNumbers;
}

// ------------------------------------------------------------------ ready to draw

/** A shot with its place in time, in ms from the start of the project. */
export interface TimedShot extends StoryShot {
  startMs: number;
  /** The end of the speech; the pause comes after it. */
  endMs: number;
  /** When the picture gives way to the next shot. */
  untilMs: number;
  /** When each word of the sentence starts. */
  wordMs: number[];
}

/** A picture story in the project manifest. */
export interface ManifestStory extends Omit<Story, "shots"> {
  shots: TimedShot[];
  endMs: number;
}

/** What is drawn at a moment. */
export interface StoryState {
  /** The shot in the picture, or -1 before the first sentence. */
  shot: number;
  /** Ms since that shot came in. */
  localMs: number;
  /** While a shot fades in over the one before: how far, 0 to 1. Missing: the shot is alone. */
  fade?: number;
}
