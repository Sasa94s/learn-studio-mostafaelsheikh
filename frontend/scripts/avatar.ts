/**
 * The avatar designer without its screen, for a script or an assistant. It draws with the same code
 * as the studio. See docs/Avatar-Designer.md.
 *
 *   npm run -s avatar -- list [tab]                       every setting and what it takes (figure: the simple figure's)
 *   npm run -s avatar -- new <file> [setting=value ...]   a recipe, from a ready face or figure with start=<id>
 *   npm run -s avatar -- check <file>                     what is wrong in a recipe
 *   npm run -s avatar -- draw <file> <picture.png> [setting=value ...]   the avatar, without a background; a simple figure in any pose=<id> feeling=<id>
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { readRecipe, writeRecipe } from "../src/lib/avatars/designer/designedAvatar";
import { designPicture } from "../src/lib/avatars/designer/draw";
import { BASES, designProblems, settingById, tabsOf, type AvatarDesign, type DesignBase, type DesignValue, type Setting } from "../src/lib/avatars/designer/settings";
import { STARTERS as FACES } from "../src/lib/avatars/designer/starters";
import { FIGURE_STARTERS } from "../src/lib/figures";

const STARTERS = [...FACES, ...FIGURE_STARTERS];

const takes = (s: Setting) =>
  s.type === "choice" ? s.options.map((o) => o.id).join(" | ") : s.type === "color" ? `a color like ${s.swatches[0]}${s.auto ? `, or empty for "${s.auto.toLowerCase()}"` : ""}` : s.type === "slider" ? `${s.min} to ${s.max}` : "true | false";

function parse(id: string, text: string, base: DesignBase): DesignValue {
  const type = settingById(id, base)?.type;
  return type === "slider" ? Number(text) : type === "switch" ? text === "true" : text;
}

async function main([command, ...args]: string[]): Promise<void> {
  switch (command) {
    case "list": {
      for (const base of BASES) {
        const all = tabsOf(base.id);
        // "figure" names the simple figure's own first tab, so it lists all of that base.
        const tabs = !args[0] || (args[0] === "figure" && base.id === "figure") ? all : all.filter((t) => t.id === args[0] && args[0] !== "figure");
        if (tabs.length) console.log(`\n== ${base.label} (base ${base.id}) ==`);
        for (const tab of tabs) {
          console.log(`\n${tab.label} (${tab.id})`);
          for (const s of tab.settings) console.log(`  ${s.id}: ${s.label}. ${takes(s)}`);
        }
      }
      if (args[0] && !BASES.some((b) => tabsOf(b.id).some((t) => t.id === args[0]))) throw new Error(`There is no tab "${args[0]}". The tabs are ${[...new Set(BASES.flatMap((b) => tabsOf(b.id).map((t) => t.id)))].join(", ")}.`);
      if (!args[0]) console.log(`\nReady faces: ${FACES.map((s) => s.id).join(", ")}\nReady figures: ${FIGURE_STARTERS.map((s) => s.id).join(", ")}`);
      return;
    }
    case "new": {
      const [file, ...pairs] = args;
      if (!file) throw new Error("Name the recipe file to write.");
      const values = pairs.map((p): [string, string] => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]);
      const given = (id: string) => values.find(([k]) => k === id)?.[1];
      const start = STARTERS.find((s) => s.id === (given("start") ?? STARTERS[0].id));
      if (!start) throw new Error(`There is no ready face "${given("start")}". There are ${STARTERS.map((s) => s.id).join(", ")}.`);
      const design = { ...start.design, values: { ...start.design.values, ...Object.fromEntries(values.filter(([k]) => k !== "start" && k !== "name").map(([k, v]) => [k, parse(k, v, start.design.base)])) } };
      const problems = designProblems(design);
      if (problems.length) throw new Error(problems.join("\n"));
      writeFileSync(file, writeRecipe(given("name") ?? start.name, design), { flag: "wx" });
      return console.log(`Written: ${file}`);
    }
    case "check":
      return console.log(`${readRecipe(readFileSync(args[0], "utf8")).name}: this recipe is right.`);
    case "draw": {
      const read = readRecipe(readFileSync(args[0], "utf8")).design;
      const over = args.slice(2).map((p): [string, DesignValue] => [p.slice(0, p.indexOf("=")), parse(p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1), read.base)]);
      const design: AvatarDesign = { ...read, values: { ...read.values, ...Object.fromEntries(over) } };
      const problems = designProblems(design);
      if (problems.length) throw new Error(problems.join("\n"));
      await sharp(Buffer.from(designPicture(design).whole)).png().toFile(args[1]);
      return console.log(`Written: ${args[1]}`);
    }
    default:
      throw new Error("Use: list [tab] | new <file> [setting=value ...] | check <file> | draw <file> <picture.png> [setting=value ...]");
  }
}

main(process.argv.slice(2)).catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
