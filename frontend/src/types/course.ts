import { AudioPathType, ContentSourceType, RoleLensId } from "./blueprint";

export type LessonKind = "standard" | "project";

export type ConceptType =
  | "reading"
  | "video-reading"
  | "exercise"
  | "quiz"
  | "code-problem"
  | "project-overview";

export interface ScriptSegment {
  id: string;
  shotCode: string;
  startSec: number;
  endSec: number;
  spokenText: string;
  visualNote: string;
  droneCue: "calm_idle" | "intro_lens_pulse" | "concept_cue" | "subtle_nod" | "lens_switch_preview";
  expression: "neutral_approachable" | "warm_explaining" | "focused_problem" | "confident_solution";
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: { id: string; text: string; explanation: string }[];
  correctOptionIds: string[];
  multiSelect: boolean;
}

export interface CompletionCriterion {
  id: string;
  label: string;
  kind: "js-assertion" | "regex-required" | "regex-forbidden";
  expression: string; // JS boolean expression against user export or regex pattern
  weight: number;
  hidden?: boolean;
}

export interface CodeProblemSpec {
  language: "javascript" | "typescript" | "python" | "sql";
  starterCode: string;
  solutionCode: string;
  instructions: string;
  criteria: CompletionCriterion[];
}

export interface ProjectSubmissionSpec {
  mode: "coding-workspace" | "manual-upload" | "both";
  deliverableChecklist: string[];
  acceptedFileExtensions: string[];
  maxUploadMb: number;
  rubricNotes: string;
  starterWorkspaceCode?: string;
}

export interface Concept {
  id: string;
  title: string;
  type: ConceptType;
  estimatedMinutes: number;
  lensOverride?: RoleLensId;
  // Reading / shared explanation markdown
  readingMarkdown: string;
  // Video side-by-side metadata
  videoMeta?: {
    durationSec: number;
    audioPath: AudioPathType;
    scriptSegments: ScriptSegment[];
    diagramSnippet: string;
  };
  // Guided exercise
  exerciseSteps?: string[];
  exerciseHints?: string[];
  exerciseSolution?: string;
  // Multi-choice quiz
  quizQuestions?: QuizQuestion[];
  // Auto-evaluated code problem
  codeProblem?: CodeProblemSpec;
  // Project brief & submission rules
  projectSubmission?: ProjectSubmissionSpec;
}

export interface Lesson {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  kind: LessonKind;
  activeLens: RoleLensId;
  contentSource: ContentSourceType;
  presetId: string;
  summary: string;
  reviewerSignoff?: {
    approvedBy: string;
    approvedAt: string;
  };
  concepts: Concept[];
  projectConfig?: ProjectSubmissionSpec;
}

export interface Course {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  domain: "Software Engineering" | "Cloud Services" | "AI" | "Data Science" | "Data Engineering";
  level: "Beginner" | "Intermediate" | "Senior";
  description: string;
  defaultPresetId: string;
  updatedAt: string;
  lessons: Lesson[];
}

export interface ProjectSubmissionRecord {
  id: string;
  courseId: string;
  lessonId: string;
  learnerEmail: string;
  mode: "coding-workspace" | "manual-upload";
  codeSnapshot?: string;
  uploadedFileName?: string;
  uploadedFileSizeBytes?: number;
  repoUrl?: string;
  notes: string;
  submittedAt: string;
  status: "submitted" | "reviewed";
}
