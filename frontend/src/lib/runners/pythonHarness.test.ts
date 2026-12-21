import { beforeAll, describe, expect, it } from "vitest";
import { dirname } from "node:path";
import { createRequire } from "node:module";
import { loadPyodide } from "pyodide";
import type { CompletionCriterion } from "@/types/course";
import { runPythonCriteria, type PyodideLike } from "./pythonHarness";

let py: PyodideLike;

beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve("pyodide/package.json"))}/`;
  py = (await loadPyodide({ indexURL })) as unknown as PyodideLike;
}, 120_000);

const crit = (c: Partial<CompletionCriterion> & { id: string; kind: CompletionCriterion["kind"] }): CompletionCriterion => ({
  label: c.id,
  expression: "",
  weight: 10,
  ...c,
});

describe("Pyodide harness", () => {
  it("runs io-case and py-assertion criteria", () => {
    const code = "def add(a, b):\n    return a + b\n";
    const out = runPythonCriteria(py, code, [
      crit({ id: "1", kind: "io-case", functionName: "add", argsJson: "[2, 3]", expectedJson: "5" }),
      crit({ id: "2", kind: "io-case", functionName: "add", argsJson: "[[1], [2]]", expectedJson: "[1, 2]" }),
      crit({ id: "3", kind: "py-assertion", expression: "return add(1, 1) == 2" }),
      crit({ id: "4", kind: "io-case", functionName: "add", argsJson: "[1, 1]", expectedJson: "3" }),
    ]);
    expect(out.map((o) => o.passed)).toEqual([true, true, true, false]);
    expect(out[3].message).toBe("Expected 3, got 2.");
  });

  it("reports errors in learner code and in tests without crashing", () => {
    const out = runPythonCriteria(py, "def f(:\n  pass", [crit({ id: "s", kind: "io-case", functionName: "f", expectedJson: "1" })]);
    expect(out[0].passed).toBe(false);
    expect(out[0].message).toContain("SyntaxError");
    const out2 = runPythonCriteria(py, "def f():\n    return 1 / 0", [crit({ id: "z", kind: "io-case", functionName: "f", expectedJson: "1" })]);
    expect(out2[0].message).toContain("ZeroDivisionError");
  });

  it("gives every criterion a fresh namespace", () => {
    const code = "calls = []\ndef f():\n    calls.append(1)\n    return len(calls)\n";
    const out = runPythonCriteria(py, code, [
      crit({ id: "a", kind: "io-case", functionName: "f", expectedJson: "1" }),
      crit({ id: "b", kind: "io-case", functionName: "f", expectedJson: "1" }),
    ]);
    expect(out.every((o) => o.passed)).toBe(true);
  });
}, 120_000);
