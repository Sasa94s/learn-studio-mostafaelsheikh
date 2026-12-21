import type { CodeProblemSpec, CompletionCriterion } from "@/types/course";

export interface CriterionResult {
  criterionId: string;
  label: string;
  passed: boolean;
  weight: number;
  message: string;
  hidden?: boolean;
}

export interface EvaluationReport {
  passedAll: boolean;
  scorePercent: number;
  results: CriterionResult[];
}

/** Raw outcome from a runner, before weights and labels are attached. */
export interface RawOutcome {
  id: string;
  passed: boolean;
  message: string;
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function isValidIdentifier(name: string | undefined): boolean {
  return Boolean(name && IDENTIFIER.test(name));
}

/** Structural equality for JSON-like values (order-insensitive for object keys). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function evaluateRegex(code: string, c: CompletionCriterion): RawOutcome {
  let re: RegExp;
  try {
    re = new RegExp(c.expression, "m");
  } catch {
    return { id: c.id, passed: false, message: `Invalid pattern /${c.expression}/.` };
  }
  const found = re.test(code);
  if (c.kind === "regex-required") {
    return { id: c.id, passed: found, message: found ? "Required pattern found." : `Expected pattern /${c.expression}/ not found.` };
  }
  return { id: c.id, passed: !found, message: found ? `Forbidden pattern /${c.expression}/ found.` : "No forbidden pattern." };
}

/**
 * Runs one JS/TS criterion against learner code. Learner code is evaluated fresh for every
 * criterion so one test cannot leak state into another. Call this inside a Web Worker in
 * the browser (see lib/runners) so infinite loops can be stopped.
 */
export function evaluateJsCriterion(code: string, c: CompletionCriterion): RawOutcome {
  try {
    if (c.kind === "io-case") {
      if (!isValidIdentifier(c.functionName)) {
        return { id: c.id, passed: false, message: "Test case has no valid function name." };
      }
      const args = JSON.parse(c.argsJson || "[]");
      if (!Array.isArray(args)) return { id: c.id, passed: false, message: "Test arguments must be a JSON array." };
      const expected = JSON.parse(c.expectedJson ?? "null");
      const runner = new Function(
        "__args",
        `"use strict";\n${code}\nif (typeof ${c.functionName} !== "function") throw new Error("${c.functionName} is not defined");\nreturn ${c.functionName}(...__args);`
      );
      const got = runner(args);
      const passed = deepEqual(got, expected);
      return {
        id: c.id,
        passed,
        message: passed ? "Returned the expected value." : `Expected ${safeJson(expected)}, got ${safeJson(got)}.`,
      };
    }
    const runner = new Function(`"use strict";\n${code}\nreturn (function(){ ${c.expression} })();`);
    const passed = Boolean(runner());
    return { id: c.id, passed, message: passed ? "Assertion passed." : "Assertion returned false." };
  } catch (err) {
    return { id: c.id, passed: false, message: err instanceof Error ? `Runtime error: ${err.message}` : "Execution failed." };
  }
}

/** Which criteria need code execution for a language (regex ones never do). */
export function needsExecution(c: CompletionCriterion): boolean {
  return c.kind !== "regex-required" && c.kind !== "regex-forbidden";
}

export function criterionAppliesTo(c: CompletionCriterion, language: CodeProblemSpec["language"]): boolean {
  if (c.kind === "js-assertion") return language === "javascript" || language === "typescript";
  if (c.kind === "py-assertion") return language === "python";
  return true;
}

/** Attaches labels and weights and computes the weighted score. */
export function buildReport(criteria: CompletionCriterion[], outcomes: RawOutcome[]): EvaluationReport {
  const byId = new Map(outcomes.map((o) => [o.id, o]));
  const results: CriterionResult[] = criteria.map((c) => {
    const o = byId.get(c.id) ?? { id: c.id, passed: false, message: "Not evaluated." };
    return { criterionId: c.id, label: c.label, passed: o.passed, weight: c.weight, message: o.message, hidden: c.hidden };
  });
  const total = results.reduce((acc, r) => acc + r.weight, 0) || 1;
  const earned = results.filter((r) => r.passed).reduce((acc, r) => acc + r.weight, 0);
  return { passedAll: results.every((r) => r.passed), scorePercent: Math.round((earned / total) * 100), results };
}

/** Learners never see a hidden test's label or failure detail. */
export function redactForLearner(report: EvaluationReport): EvaluationReport {
  let n = 0;
  return {
    ...report,
    results: report.results.map((r) => {
      if (!r.hidden) return r;
      n += 1;
      return { ...r, label: `Hidden test ${n}`, message: r.passed ? "Passed." : "Failed." };
    }),
  };
}

/**
 * Synchronous JS/TS evaluation on the current thread. Used by tests and by the JS worker.
 * Python and SQL criteria report that they need their runner.
 */
export function evaluateCodeSubmission(code: string, language: string, criteria: CompletionCriterion[]): EvaluationReport {
  const outcomes = criteria.map((c): RawOutcome => {
    if (!needsExecution(c)) return evaluateRegex(code, c);
    if (language === "javascript" || language === "typescript") {
      if (c.kind === "py-assertion") return { id: c.id, passed: false, message: "Python assertion on a JavaScript problem." };
      return evaluateJsCriterion(code, c);
    }
    return { id: c.id, passed: false, message: `Language '${language}' runs in its own sandbox runner.` };
  });
  return buildReport(criteria, outcomes);
}
