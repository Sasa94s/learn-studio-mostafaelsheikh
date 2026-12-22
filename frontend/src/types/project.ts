import type { BlueprintPreset, ContentSourceType } from "./blueprint";
import type { Lesson } from "./course";

/**
 * What the Stage Canvas has open: a stage (its own copy of a preset) and a lesson whose `video`
 * is the timeline. Projects are kept on this device; see docs/Projects.md.
 */
export interface StudioProject {
  id: string;
  name: string;
  createdAt: string;
  /** Last save, or the creation time of a project that was never saved. */
  updatedAt: string;
  /** Opened by the app (the first project, or a lesson sent to the canvas) and never saved by the user. */
  temporary: boolean;
  preset: BlueprintPreset;
  /**
   * The lesson whose `video` is the timeline. For a linked project this is a snapshot: the
   * course's live lesson is used while it exists.
   */
  lesson: Lesson;
  /** True when the lesson belongs to a course, false when it belongs to this project only. */
  linked: boolean;
  /** Stage theme picked for this project; missing means the track's theme. */
  themeId?: string;
  /** How the stage was last looked at. Changing it is not an edit. */
  view?: ProjectView;
}

export interface ProjectView {
  tone: "light" | "dark";
  source: ContentSourceType;
}

/** What was open when the app was last used, with edits that were not saved. */
export interface ProjectSessionRecord {
  /** Null when the user closed the project and was on the start screen. */
  project: StudioProject | null;
  dirty: boolean;
}
