import type { CompletionCriterion } from "@/types/course";
import type { RawOutcome } from "@/lib/evaluator";

/**
 * Python run inside Pyodide. Learner code runs in a fresh namespace for every criterion.
 * Only io-case and py-assertion criteria come here; regex criteria are checked in JS.
 */
export const PYTHON_HARNESS = String.raw`
import json

def __learn_studio_run(code, criteria_json):
    criteria = json.loads(criteria_json)
    out = []
    for c in criteria:
        ns = {"__name__": "__learner__"}
        try:
            exec(compile(code, "<your code>", "exec"), ns)
        except BaseException as e:
            out.append({"id": c["id"], "passed": False, "message": f"Your code raised {type(e).__name__}: {e}"})
            continue
        try:
            if c["kind"] == "io-case":
                name = c.get("functionName") or ""
                fn = ns.get(name)
                if not callable(fn):
                    raise NameError(f"{name} is not defined")
                args = json.loads(c.get("argsJson") or "[]")
                expected = json.loads(c.get("expectedJson") or "null")
                got = fn(*args)
                passed = got == expected
                message = "Returned the expected value." if passed else f"Expected {json.dumps(expected)}, got {json.dumps(got, default=repr)}."
            else:
                lines = (c.get("expression") or "return False").splitlines()
                body = "\n".join("    " + line for line in lines)
                exec(compile("def __criterion():\n" + body, "<criterion>", "exec"), ns)
                passed = bool(ns["__criterion"]())
                message = "Assertion passed." if passed else "Assertion returned False."
        except BaseException as e:
            passed = False
            message = f"Runtime error: {type(e).__name__}: {e}"
        out.append({"id": c["id"], "passed": passed, "message": message})
    return json.dumps(out)
`;

/** The subset of the Pyodide API the harness needs (works with the browser and Node builds). */
export interface PyodideLike {
  runPython(code: string): unknown;
  globals: { get(name: string): (...args: unknown[]) => unknown };
}

export function runPythonCriteria(pyodide: PyodideLike, code: string, criteria: CompletionCriterion[]): RawOutcome[] {
  pyodide.runPython(PYTHON_HARNESS);
  const run = pyodide.globals.get("__learn_studio_run");
  const json = run(code, JSON.stringify(criteria)) as string;
  return JSON.parse(json) as RawOutcome[];
}
