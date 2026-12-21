import type {
  CodeProblemSpec,
  CompletionCriterion,
  Concept,
  ConceptType,
  Lesson,
  ProjectSubmissionSpec,
  QuizQuestion,
  ScriptSegment,
} from "@/types/course";

let counter = 0;
/** Unique-enough id for client-side records. */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}`;
}

export const CONCEPT_LABELS: Record<ConceptType, string> = {
  reading: "Reading",
  "video-reading": "Video + reading",
  exercise: "Guided exercise",
  quiz: "Quiz",
  "code-problem": "Code problem",
  "project-overview": "Project overview",
};

export function defaultSegment(startSec = 0): ScriptSegment {
  return {
    id: newId("seg"),
    shotCode: "S01",
    startSec,
    endSec: startSec + 10,
    spokenText: "",
    visualNote: "",
    droneCue: "calm_idle",
    expression: "warm_explaining",
  };
}

export function defaultQuestion(): QuizQuestion {
  return {
    id: newId("q"),
    prompt: "",
    multiSelect: false,
    correctOptionIds: [],
    options: [
      { id: newId("opt"), text: "", explanation: "" },
      { id: newId("opt"), text: "", explanation: "" },
    ],
  };
}

export function defaultCriterion(language: CodeProblemSpec["language"]): CompletionCriterion {
  return {
    id: newId("crit"),
    label: "",
    kind: "io-case",
    expression: "",
    functionName: language === "python" ? "solve" : "solve",
    argsJson: "[]",
    expectedJson: "null",
    weight: 10,
  };
}

export function defaultCodeProblem(language: CodeProblemSpec["language"] = "javascript"): CodeProblemSpec {
  const py = language === "python";
  return {
    language,
    instructions: py ? "اكتب الدالة `solve(x)` اللي بترجّع `x * 2`." : "Write `solve(x)` that returns `x * 2`.",
    starterCode: py ? "def solve(x):\n    return x\n" : "function solve(x) {\n  return x;\n}\n",
    solutionCode: py ? "def solve(x):\n    return x * 2\n" : "function solve(x) {\n  return x * 2;\n}\n",
    criteria: [
      { id: newId("crit"), label: "solve(21) returns 42", kind: "io-case", expression: "", functionName: "solve", argsJson: "[21]", expectedJson: "42", weight: 50 },
      { id: newId("crit"), label: "Negative input", kind: "io-case", expression: "", functionName: "solve", argsJson: "[-4]", expectedJson: "-8", weight: 50, hidden: true },
    ],
  };
}

export function defaultProjectSpec(): ProjectSubmissionSpec {
  return {
    mode: "both",
    deliverableChecklist: ["Working solution", "Tests that prove it"],
    acceptedFileExtensions: [".zip", ".pdf", ".md"],
    maxUploadMb: 25,
    rubricNotes: "Clarity, correctness and failure handling.",
    starterWorkspaceCode: "// Start your project solution here\n",
  };
}

/** Fills the fields a concept type needs, keeping anything already there. */
export function ensureConceptShape(concept: Concept, lesson?: Lesson): Concept {
  const c = { ...concept };
  if ((c.type === "video-reading" || c.type === "project-overview") && !c.videoMeta) {
    c.videoMeta = {
      durationSec: 30,
      audioPath: lesson?.contentSource === "human-supervised" ? "path-a-human-recording" : "path-b-synthesized-script",
      diagramSnippet: "",
      scriptSegments: [defaultSegment(0)],
    };
  }
  if (c.type === "exercise") {
    c.exerciseSteps ??= [""];
    c.exerciseHints ??= [];
    c.exerciseSolution ??= "";
  }
  if (c.type === "quiz" && !c.quizQuestions?.length) c.quizQuestions = [defaultQuestion()];
  if (c.type === "code-problem" && !c.codeProblem) c.codeProblem = defaultCodeProblem();
  if (c.type === "project-overview" && lesson?.kind !== "project" && !c.projectSubmission) {
    c.projectSubmission = defaultProjectSpec();
  }
  return c;
}

export function newConcept(type: ConceptType, lesson?: Lesson): Concept {
  return ensureConceptShape(
    {
      id: newId("concept"),
      title: CONCEPT_LABELS[type],
      type,
      estimatedMinutes: 5,
      readingMarkdown: "### الفكرة\nابدأ بمشكلة عملية، اشرح ليه مهمة، وبعدين مثال صغير.",
    },
    lesson
  );
}

export function moveItem<T>(items: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const next = items.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function totalCriteriaWeight(criteria: CompletionCriterion[]): number {
  return criteria.reduce((acc, c) => acc + (Number.isFinite(c.weight) ? c.weight : 0), 0);
}

/** Author-facing problems with a quiz question, or null when it is valid. */
export function quizQuestionProblem(q: QuizQuestion): string | null {
  if (!q.prompt.trim()) return "Add a question prompt.";
  if (q.options.length < 2) return "Add at least two options.";
  if (q.options.some((o) => !o.text.trim())) return "Every option needs text.";
  if (q.correctOptionIds.length === 0) return "Mark the correct answer.";
  if (!q.multiSelect && q.correctOptionIds.length > 1) return "Single-select questions need exactly one correct answer.";
  return null;
}

/** Author-facing problems with a criterion, or null when it is valid. */
export function criterionProblem(c: CompletionCriterion, language: CodeProblemSpec["language"]): string | null {
  if (!c.label.trim()) return "Add a label.";
  if (!(c.weight > 0)) return "Weight must be above 0.";
  if (c.kind === "io-case") {
    if (!c.functionName || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(c.functionName)) return "Function name must be an identifier.";
    try {
      if (!Array.isArray(JSON.parse(c.argsJson || "[]"))) return "Arguments must be a JSON array.";
    } catch {
      return "Arguments are not valid JSON.";
    }
    try {
      JSON.parse(c.expectedJson ?? "");
    } catch {
      return "Expected value is not valid JSON.";
    }
    return null;
  }
  if (c.kind === "regex-required" || c.kind === "regex-forbidden") {
    try {
      new RegExp(c.expression);
    } catch {
      return "Pattern is not a valid regular expression.";
    }
  }
  if (!c.expression.trim()) return "Add an expression.";
  if (c.kind === "js-assertion" && language === "python") return "Use a Python assertion for a Python problem.";
  if (c.kind === "py-assertion" && language !== "python") return "Python assertions only run on Python problems.";
  return null;
}

/** Problems with a timed script, as author-facing messages. */
export function segmentProblems(segments: ScriptSegment[], durationSec: number): string[] {
  const out: string[] = [];
  segments.forEach((s, i) => {
    if (!(s.endSec > s.startSec)) out.push(`${s.shotCode || `Segment ${i + 1}`}: end must be after start.`);
    if (s.endSec > durationSec) out.push(`${s.shotCode || `Segment ${i + 1}`}: ends after the video (${durationSec}s).`);
    const prev = segments[i - 1];
    if (prev && s.startSec < prev.endSec) out.push(`${s.shotCode || `Segment ${i + 1}`}: overlaps the previous segment.`);
  });
  return out;
}

export function fileAccepted(name: string, sizeBytes: number, spec: ProjectSubmissionSpec): string | null {
  const lower = name.toLowerCase();
  if (spec.acceptedFileExtensions.length && !spec.acceptedFileExtensions.some((ext) => lower.endsWith(ext.toLowerCase()))) {
    return `Accepted files: ${spec.acceptedFileExtensions.join(", ")}.`;
  }
  if (sizeBytes > spec.maxUploadMb * 1024 * 1024) return `Files must be ${spec.maxUploadMb} MB or smaller.`;
  return null;
}

export function repoUrlProblem(url: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return "Use an https:// link.";
    return null;
  } catch {
    return "That is not a valid link.";
  }
}
