import { describe, expect, it } from "vitest";
import type { CompletionCriterion } from "@/types/course";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { deepEqual, evaluateCodeSubmission, redactForLearner } from "./evaluator";

const crit = (c: Partial<CompletionCriterion> & { id: string; kind: CompletionCriterion["kind"] }): CompletionCriterion => ({
  label: c.id,
  expression: "",
  weight: 10,
  ...c,
});

describe("evaluator", () => {
  it("grades the shipped idempotency problem: solution passes, starter fails", () => {
    const concept = DEFAULT_COURSES[0].lessons[0].concepts.find((c) => c.codeProblem?.language === "javascript")!;
    const { solutionCode, starterCode, criteria } = concept.codeProblem!;
    expect(evaluateCodeSubmission(solutionCode, "javascript", criteria).passedAll).toBe(true);
    const starter = evaluateCodeSubmission(starterCode, "javascript", criteria);
    expect(starter.passedAll).toBe(false);
    expect(starter.scorePercent).toBeLessThan(100);
  });

  it("runs io-case tests with deep equality", () => {
    const code = "function pair(a, b) { return { a, b: [b] }; }";
    const report = evaluateCodeSubmission(code, "javascript", [
      crit({ id: "ok", kind: "io-case", functionName: "pair", argsJson: "[1, 2]", expectedJson: '{"b":[2],"a":1}' }),
      crit({ id: "bad", kind: "io-case", functionName: "pair", argsJson: "[1, 3]", expectedJson: '{"a":1,"b":[2]}' }),
      crit({ id: "missing", kind: "io-case", functionName: "nope", argsJson: "[]", expectedJson: "null" }),
    ]);
    expect(report.results.map((r) => r.passed)).toEqual([true, false, false]);
    expect(report.results[1].message).toContain("Expected");
    expect(report.results[2].message).toContain("nope is not defined");
  });

  it("weights the score", () => {
    const report = evaluateCodeSubmission("const x = 1;", "javascript", [
      crit({ id: "a", kind: "regex-required", expression: "const x", weight: 30 }),
      crit({ id: "b", kind: "regex-forbidden", expression: "x = 1", weight: 70 }),
    ]);
    expect(report.scorePercent).toBe(30);
  });

  it("reports an invalid regex instead of throwing", () => {
    const report = evaluateCodeSubmission("x", "javascript", [crit({ id: "r", kind: "regex-required", expression: "(" })]);
    expect(report.results[0].message).toContain("Invalid pattern");
  });

  it("isolates criteria: state from one test does not leak into the next", () => {
    const code = "let calls = 0; function f() { calls += 1; return calls; }";
    const report = evaluateCodeSubmission(code, "javascript", [
      crit({ id: "1", kind: "io-case", functionName: "f", argsJson: "[]", expectedJson: "1" }),
      crit({ id: "2", kind: "io-case", functionName: "f", argsJson: "[]", expectedJson: "1" }),
    ]);
    expect(report.passedAll).toBe(true);
  });

  it("hides hidden test labels and messages from learners", () => {
    const report = evaluateCodeSubmission("function f(){return 2}", "javascript", [
      crit({ id: "v", kind: "io-case", label: "f() is 2", functionName: "f", expectedJson: "2" }),
      crit({ id: "h", kind: "io-case", label: "secret edge case", hidden: true, functionName: "f", expectedJson: "3" }),
    ]);
    const learner = redactForLearner(report);
    expect(learner.results[0].label).toBe("f() is 2");
    expect(learner.results[1].label).toBe("Hidden test 1");
    expect(learner.results[1].message).toBe("Failed.");
    expect(JSON.stringify(learner)).not.toContain("secret");
    expect(JSON.stringify(learner)).not.toContain("Expected 3");
  });

  it("compares structures", () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });
});
