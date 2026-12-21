// Python runner for Learn Studio code problems. A plain module worker served as-is:
// webpack turns bundled workers into classic workers, and Pyodide only runs in module workers.
// The main thread sends the harness source (src/lib/runners/pythonHarness.ts) with each run.
let pyodidePromise = null;

function getPyodide(indexURL) {
  if (!pyodidePromise) {
    pyodidePromise = import(`${indexURL}pyodide.mjs`).then((mod) => mod.loadPyodide({ indexURL }));
  }
  return pyodidePromise;
}

self.onmessage = async (event) => {
  const { code, criteria, indexURL, harness } = event.data;
  try {
    const pyodide = await getPyodide(indexURL);
    pyodide.runPython(harness);
    const run = pyodide.globals.get("__learn_studio_run");
    const outcomes = JSON.parse(run(code, JSON.stringify(criteria)));
    run.destroy?.();
    self.postMessage({ ok: true, outcomes });
  } catch (err) {
    pyodidePromise = null;
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
