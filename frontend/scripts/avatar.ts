/**
 * The avatar designer without its screen, for a script or an assistant. It draws with the same code
 * as the studio. See docs/Avatar-Designer.md.
 *
 *   npm run -s avatar -- list [tab]                       every setting and what it takes
 *   npm run -s avatar -- new <file> [setting=value ...]   a recipe, from a ready face with start=<id>
 *   npm run -s avatar -- check <file>                     what is wrong in a recipe
 *   npm run -s avatar -- draw <file> <picture.png>        the avatar, without a background
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { readRecipe, writeRecipe } from "../src/lib/avatars/designer/designedAvatar";
import { designPicture } from "../src/lib/avatars/designer/draw";
import { TABS, designProblems, settingById, type DesignValue, type Setting } from "../src/lib/avatars/designer/settings";
import { STARTERS } from "../src/lib/avatars/designer/starters";

const takes = (s: Setting) =>
  s.type === "choice" ? s.options.map((o) => o.id).join(" | ") : s.type === "color" ? `a color like ${s.swatches[0]}${s.auto ? `, or empty for "${s.auto.toLowerCase()}"` : ""}` : s.type === "slider" ? `${s.min} to ${s.max}` : "true | false";

function parse(id: string, text: string): DesignValue {
  const type = settingById(id)?.type;
  return type === "slider" ? Number(text) : type === "switch" ? text === "true" : text;
}

async function main([command, ...args]: string[]): Promise<void> {
  switch (command) {
    case "list": {
      const tabs = args[0] ? TABS.filter((t) => t.id === args[0]) : TABS;
      if (!tabs.length) throw new Error(`There is no tab "${args[0]}". The tabs are ${TABS.map((t) => t.id).join(", ")}.`);
      for (const tab of tabs) {
        console.log(`\n${tab.label} (${tab.id})`);
        for (const s of tab.settings) console.log(`  ${s.id}: ${s.label}. ${takes(s)}`);
      }
      if (!args[0]) console.log(`\nReady faces: ${STARTERS.map((s) => s.id).join(", ")}`);
      return;
    }
    case "new": {
      const [file, ...pairs] = args;
      if (!file) throw new Error("Name the recipe file to write.");
      const values = pairs.map((p): [string, string] => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]);
      const given = (id: string) => values.find(([k]) => k === id)?.[1];
      const start = STARTERS.find((s) => s.id === (given("start") ?? STARTERS[0].id));
      if (!start) throw new Error(`There is no ready face "${given("start")}". There are ${STARTERS.map((s) => s.id).join(", ")}.`);
      const design = { ...start.design, values: { ...start.design.values, ...Object.fromEntries(values.filter(([k]) => k !== "start" && k !== "name").map(([k, v]) => [k, parse(k, v)])) } };
      const problems = designProblems(design);
      if (problems.length) throw new Error(problems.join("\n"));
      writeFileSync(file, writeRecipe(given("name") ?? start.name, design), { flag: "wx" });
      return console.log(`Written: ${file}`);
    }
    case "check":
      return console.log(`${readRecipe(readFileSync(args[0], "utf8")).name}: this recipe is right.`);
    case "draw": {
      const { design } = readRecipe(readFileSync(args[0], "utf8"));
      await sharp(Buffer.from(designPicture(design).whole)).png().toFile(args[1]);
      return console.log(`Written: ${args[1]}`);
    }
    default:
      throw new Error("Use: list [tab] | new <file> [setting=value ...] | check <file> | draw <file> <picture.png>");
  }
}

main(process.argv.slice(2)).catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
