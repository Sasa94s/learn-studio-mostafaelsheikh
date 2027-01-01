/**
 * The ids of picture-story props, places and faces. A shot keeps these ids, so they never change:
 * a new prop or place is added to the end of its list.
 */
export const PROP_IDS = ["clock", "stopwatch", "calendar", "scroll", "cloud", "scales", "boxes", "brain"] as const;
export type StoryPropId = (typeof PROP_IDS)[number];

export const PLACE_IDS = ["paper", "board", "lab", "old-room", "stage"] as const;
export type StoryPlaceId = (typeof PLACE_IDS)[number];

/** A place in the picture, in pixels of the canvas it is drawn on. */
export interface StoryBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a prop draw is given: which prop, how it moves, and whether it has a face. */
export interface StoryPropParams {
  prop: StoryPropId;
  motion: string;
  /** The prop is a character of its own. */
  face?: true;
}

export interface StoryPlaceParams {
  place: StoryPlaceId;
}
