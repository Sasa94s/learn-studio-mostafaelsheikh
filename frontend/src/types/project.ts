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

/** One open project. Several can be open at once, each in its own tab. */
export interface ProjectTab {
  project: StudioProject;
  /** Has edits that were not saved. */
  dirty: boolean;
  /** Goes up when the project in this tab is replaced (revert, save as), so the canvas starts fresh. */
  revision: number;
}

/** What was open when the app was last used, with edits that were not saved. */
export interface ProjectSessionRecord {
  tabs: Omit<ProjectTab, "revision">[];
  /** The tab on the canvas; null when the user was on the start screen. */
  activeId: string | null;
}
