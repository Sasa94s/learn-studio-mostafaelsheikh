/**
 * A series: videos that belong together and are told in order, as parts 1, 2, 3 ... Kept on this
 * device (localStorage, per signed-in user). See docs/Series.md.
 */
import type { StoryFrameSettings } from "@/lib/storyFrame/types";

export interface Series {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /**
   * The shared frame of the series (picture stories, lib/storyFrame). Each part gets its own copy
   * with its name and number (partFrame). Null: parts have no frame.
   */
  frame: StoryFrameSettings | null;
  /** Kept in order of their number, which runs 1, 2, 3 ... with no gaps. */
  parts: SeriesPart[];
}

export interface SeriesPart {
  id: string;
  /** Its place in the series, 1 for the first part. */
  number: number;
  title: string;
  /** The project this part's video comes from, if any. Its name is kept in case the project is removed. */
  projectId: string | null;
  projectName: string;
  /** The caption that goes with the post. */
  caption: string;
  /** Hashtags, each starting with #. */
  hashtags: string[];
  createdAt: string;
}
