import {
  EvaluationReport,
  RawOutcome,
  buildReport,
  criterionAppliesTo,
  evaluateRegex,
  needsExecution,
} from "@/lib/evaluator";
import { PYTHON_HARNESS } from "@/lib/runners/pythonHarness";
import type { CodeProblemSpec, CompletionCriterion } from "@/types/course";

export const PYODIDE_VERSION = "314.0.8";
export const PYODIDE_INDEX_URL =
  process.env.NEXT_PUBLIC_PYODIDE_INDEX_URL || `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** Per-run limit. Python's first run also downloads Pyodide, so it gets longer. */
const JS_TIMEOUT_MS = 4000;
const PY_TIMEOUT_MS = 8000;
const PY_FIRST_LOAD_TIMEOUT_MS = 60000;

let pyWorker: Worker | null = null;
let pyReady = false;

function createWorker(language: "js" | "python"): Worker {
  return language === "js"
    ? new Worker(new URL("./js.worker.ts", import.meta.url), { type: "module" })
    : // Served from public/ untouched: Pyodide needs a module worker, and webpack would emit a classic one.
      new Worker("/runners/python-worker.mjs", { type: "module" });
}

function runInWorker(
  worker: Worker,
  payload: unknown,
  timeoutMs: number
): Promise<{ ok: true; outcomes: RawOutcome[] } | { ok: false; error: string; timedOut?: boolean }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ ok: false, error: `Stopped after ${timeoutMs / 1000}s. Check for an infinite loop.`, timedOut: true });
    }, timeoutMs);
    worker.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      resolve({ ok: false, error: e.message || "Runner crashed." });
    };
    worker.postMessage(payload);
  });
}

/**
 * Evaluates learner code against a code problem. Regex criteria run here; executable
 * criteria run in a Web Worker (JS) or a Pyodide Web Worker (Python), stopped on timeout.
 */
export async function runEvaluation(problem: CodeProblemSpec, code: string): Promise<EvaluationReport> {
  const criteria = problem.criteria;
  const outcomes: RawOutcome[] = [];
  const executable: CompletionCriterion[] = [];

  for (const c of criteria) {
    if (!needsExecution(c)) outcomes.push(evaluateRegex(code, c));
    else if (!criterionAppliesTo(c, problem.language)) {
      outcomes.push({ id: c.id, passed: false, message: `This ${c.kind} test does not apply to ${problem.language}.` });
    } else executable.push(c);
  }

  if (executable.length > 0) {
    if (problem.language === "javascript" || problem.language === "typescript") {
      const worker = createWorker("js");
      const res = await runInWorker(worker, { code, criteria: executable }, JS_TIMEOUT_MS);
      worker.terminate();
      if (res.ok) outcomes.push(...res.outcomes);
      else for (const c of executable) outcomes.push({ id: c.id, passed: false, message: res.error });
    } else if (problem.language === "python") {
      if (!pyWorker) {
        pyWorker = createWorker("python");
        pyReady = false;
      }
      const res = await runInWorker(
        pyWorker,
        { code, criteria: executable, indexURL: PYODIDE_INDEX_URL, harness: PYTHON_HARNESS },
        pyReady ? PY_TIMEOUT_MS : PY_FIRST_LOAD_TIMEOUT_MS
      );
      if (res.ok) {
        pyReady = true;
        outcomes.push(...res.outcomes);
      } else {
        if ("timedOut" in res && res.timedOut) {
          pyWorker = null; // terminated; a fresh worker loads next time
          pyReady = false;
        }
        for (const c of executable) outcomes.push({ id: c.id, passed: false, message: res.error });
      }
    } else {
      for (const c of executable) {
        outcomes.push({ id: c.id, passed: false, message: `${problem.language} runs on the backend grader (not available yet).` });
      }
    }
  }
  return buildReport(criteria, outcomes);
}
