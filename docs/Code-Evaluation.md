# Code Evaluation

Code problems are graded against **completion criteria**: weighted tests written by the
author. Grading runs in the learner's browser, inside Web Workers that are stopped on a
timeout, so it costs nothing on the server. The FastAPI back end has a static grader for the
regex criteria only.

## Criteria

Each `CompletionCriterion` has an `id`, a `label`, a `kind`, a `weight` (above 0), an optional
`hidden` flag, and the fields for its kind.

| Kind | Runs on | What it checks | Fields |
| --- | --- | --- | --- |
| `io-case` | JavaScript, TypeScript, Python | Calls `functionName(...args)` and compares the result with the expected value (deep equality; object key order does not matter in JavaScript). | `functionName` (an identifier), `argsJson` (a JSON array), `expectedJson` (JSON) |
| `js-assertion` | JavaScript, TypeScript | A function body run after the learner's code; passes if it returns a truthy value. | `expression` |
| `py-assertion` | Python | A function body run after the learner's code; passes if it returns a truthy value. | `expression` |
| `regex-required` | Any language | The code must match the pattern (multiline). | `expression` (the pattern) |
| `regex-forbidden` | Any language | The code must not match the pattern. | `expression` |

The editor reports problems as you type: a missing label, a weight of 0 or less, an invalid
function name, arguments that are not a JSON array, expected values that are not JSON, an
invalid regular expression, an empty expression, or an assertion in the wrong language.

### Hidden tests

A criterion marked `hidden` is graded like any other, but learners never see its label,
inputs or message. In the results they see only "Hidden test N" with "Passed." or "Failed."
(`redactForLearner` in the browser; the FastAPI grader does the same for the learner role).
The learner view always shows the redacted results, for staff too; authors see a hidden test's
full definition in the criteria editor.

### Scoring

`scorePercent` is the sum of the weights of passed criteria divided by the total weight,
rounded to a whole percent. `passedAll` is true only when every criterion passed. A criterion
that does not apply to the problem's language fails with a message saying so.

## Browser runners

`frontend/src/lib/runners/client.ts` decides where each criterion runs:

1. **Regex criteria** run on the page directly; they never execute learner code.
2. **JavaScript and TypeScript** criteria run in a module Web Worker (`js.worker.ts`). The
   worker is stopped after **4 seconds**, so an infinite loop reports "Stopped after 4s.
   Check for an infinite loop." TypeScript runs as JavaScript: type syntax is not supported yet.
3. **Python** criteria run in a Pyodide (Python compiled to WebAssembly) module worker served
   from `frontend/public/runners/python-worker.mjs`. The first run downloads Pyodide and may
   take up to **60 seconds**; later runs are stopped after **8 seconds**. After a timeout the
   worker is discarded and a fresh one loads next time.
4. **SQL** has no runner yet: its executable criteria fail with "runs on the backend grader
   (not available yet)". Regex criteria still work on SQL problems.

### Isolation

Learner code is evaluated **fresh for every criterion**: in JavaScript a new function scope
per criterion, in Python a new namespace (`exec` into a new dictionary) per criterion
(`pythonHarness.ts`). State set by one test cannot leak into the next. An error in the
learner's code or in a test is reported as that criterion's failure; it never crashes the
runner.

### Pyodide source

Pyodide version `314.0.8` is loaded from jsDelivr by default
(`https://cdn.jsdelivr.net/pyodide/v314.0.8/full/`). Set `NEXT_PUBLIC_PYODIDE_INDEX_URL` to
serve it from elsewhere, for example a self-hosted copy. The `pyodide` npm package is a dev
dependency used by the tests to run the same harness under Node.

## FastAPI grader

`POST /api/evaluator/evaluate` (permission `concept:submit`) takes `{ language, code,
criteria }` (code up to 100,000 characters, up to 100 criteria) and returns the same report
shape. It grades `regex-required` and `regex-forbidden` only. Every executable criterion is
reported as failed with "Runtime execution assertions require isolated sandbox runner
(Phase 3)." Hidden criteria are redacted for learners.

A sandboxed server grader (containers or microVMs with no network, limited memory and CPU,
and a short timeout) for heavier languages and for SQL is planned in Phase 3 of the
[Roadmap](Roadmap.md).

## Writing good criteria

- Use `io-case` for behavior. It works in JavaScript and Python, so a problem can be ported
  between them.
- Use assertions for things an input and output cannot express, such as "calling twice with
  the same key returns the same object".
- Use `regex-required` and `regex-forbidden` sparingly, for structure (for example "uses an
  `Idempotency-Key` header", "does not call `eval`").
- Mark the tests that would give away the answer as hidden.
- Check that the reference solution passes everything and the starter code does not. The
  shipped course is checked this way by `defaults.test.ts`.
