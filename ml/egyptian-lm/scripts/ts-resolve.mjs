/**
 * Lets node load the studio's .ts files as the app's bundler does: a relative import without an
 * extension is the .ts file, and "@/x" is frontend/src/x. Registered by the scripts here; set
 * LEARN_STUDIO_SRC to the frontend/src folder in use.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export async function resolve(specifier, context, next) {
  const src = process.env.LEARN_STUDIO_SRC;
  let spec = specifier;
  if (src && spec.startsWith("@/")) spec = pathToFileURL(join(src, spec.slice(2))).href;
  const relative = spec.startsWith("./") || spec.startsWith("../") || spec.startsWith("file:");
  if (relative && context.parentURL && !/\.[cm]?[jt]s$/.test(spec)) {
    const url = new URL(spec, context.parentURL);
    for (const ending of [".ts", "/index.ts"]) {
      const file = fileURLToPath(url) + ending;
      if (existsSync(file)) return next(pathToFileURL(file).href, context);
    }
  }
  return next(spec, context);
}
