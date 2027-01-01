/**
 * The story frame: an upright page around a wide picture window, with the name of the series, the
 * name of the episode and the part number as tiles. It is kept with the project
 * (`preset.storyFrame`), so a series can hand the same frame to each of its parts.
 * See docs/Picture-Stories.md#a-story-frame.
 */

/** How a tile is cut: sharp corners, soft corners, a pill, or only a line around the letter. */
export type TileStyle = "square" | "rounded" | "circle" | "outline";

/** A tile for every letter, or one tile for the whole word (joined scripts read better that way). */
export type TileMode = "letters" | "word";

/** How the tiles come in: they are there from the first frame, or they pop in one after another. */
export type StoryFrameIntro = "none" | "tiles";

export interface StoryFrameColors {
  /** The page behind everything. */
  page: string;
  series: string;
  episode: string;
  tile: string;
  tileText: string;
  /** The tile of the part number. */
  number: string;
  numberText: string;
}

export interface StoryFrameSettings {
  /** On: every export and publish of the project comes out upright, inside the frame. */
  enabled: boolean;
  seriesName: string;
  episodeName: string;
  /** Puts the episode's name in quotes. */
  episodeQuotes: boolean;
  showPart: boolean;
  /** The word on the tiles before the number, such as "جزء" or "PART". */
  partLabel: string;
  partNumber: number;
  tileMode: TileMode;
  tileStyle: TileStyle;
  /** The look the colours came from; "custom" once one of them is changed by hand. */
  lookId: string;
  colors: StoryFrameColors;
  seriesFont: string;
  episodeFont: string;
  tileFont: string;
  /** Sizes, as a share of the look's own size. */
  seriesScale: number;
  episodeScale: number;
  tileScale: number;
  /** Width of the picture window in percent of the page; its height follows the scene's shape. */
  windowWidthPercent: number;
  /** Where the middle of the window sits, in percent of the page's height. */
  windowCenterPercent: number;
  /** Corner radius in percent of the window's width. */
  windowRadiusPercent: number;
  /** 0 to 1: how far the page's colour creeps in over the window's edges. */
  softEdges: number;
  /** The share of the page kept empty at the bottom, where apps put their caption and buttons. */
  lowerSafePercent: number;
  intro: StoryFrameIntro;
}

export interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StoryTile {
  box: FrameBox;
  text: string;
  /** The part number's tile. */
  number: boolean;
}

export interface StoryLayout {
  /** The line the series name is written on; null when there is no name. */
  series: FrameBox | null;
  episode: FrameBox | null;
  /** Where the scene plays. */
  window: FrameBox;
  tiles: StoryTile[];
  /** The empty part at the bottom. */
  safe: FrameBox;
  fontPx: { series: number; episode: number; tile: number };
  /** The text runs right to left. */
  rtl: boolean;
}
