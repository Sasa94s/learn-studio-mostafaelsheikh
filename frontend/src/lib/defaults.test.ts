import { beforeAll, describe, expect, it } from "vitest";
import { dirname } from "node:path";
import { createRequire } from "node:module";
import { loadPyodide } from "pyodide";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { buildReport, evaluateCodeSubmission, evaluateRegex, needsExecution } from "@/lib/evaluator";
import { runPythonCriteria, type PyodideLike } from "@/lib/runners/pythonHarness";
import { criterionProblem, quizQuestionProblem, segmentProblems } from "@/lib/course";
import type { CodeProblemSpec } from "@/types/course";

let py: PyodideLike;
beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve("pyodide/package.json"))}/`;
  py = (await loadPyodide({ indexURL })) as unknown as PyodideLike;
}, 120_000);

function evaluate(problem: CodeProblemSpec, code: string) {
  if (problem.language !== "python") return evaluateCodeSubmission(code, problem.language, problem.criteria);
  const regex = problem.criteria.filter((c) => !needsExecution(c)).map((c) => evaluateRegex(code, c));
  const exec = runPythonCriteria(py, code, problem.criteria.filter(needsExecution));
  return buildReport(problem.criteria, [...regex, ...exec]);
}

const concepts = DEFAULT_COURSES.flatMap((c) => c.lessons.flatMap((l) => l.concepts));

describe("shipped course content", () => {
  it("every code problem: solution passes all criteria, starter does not", () => {
    const problems = concepts.filter((c) => c.codeProblem);
    expect(problems.length).toBeGreaterThanOrEqual(2);
    for (const c of problems) {
      const p = c.codeProblem!;
      expect(evaluate(p, p.solutionCode).passedAll, `${c.id} solution`).toBe(true);
      expect(evaluate(p, p.starterCode).passedAll, `${c.id} starter`).toBe(false);
      for (const crit of p.criteria) expect(criterionProblem(crit, p.language), `${c.id}/${crit.id}`).toBeNull();
    }
  });

  it("every quiz question is answerable", () => {
    for (const c of concepts.filter((x) => x.quizQuestions)) {
      for (const q of c.quizQuestions!) expect(quizQuestionProblem(q), `${c.id}/${q.id}`).toBeNull();
    }
  });

  it("every timed script fits its video and does not overlap", () => {
    for (const c of concepts.filter((x) => x.videoMeta)) {
      expect(segmentProblems(c.videoMeta!.scriptSegments, c.videoMeta!.durationSec), c.id).toEqual([]);
    }
  });
});
