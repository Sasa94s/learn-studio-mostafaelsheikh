import { expect, it } from "vitest";

// Its own file: the labels are loaded first, then the bundle that imports them back.
it("the story phrases and the bundle load when the labels come first", async () => {
  const { STORY_PHRASES } = await import("./story");
  expect(typeof STORY_PHRASES.draw).toBe("function");
  const bundle = await import("@/lib/bundle/compile");
  expect(bundle.BRAND_TOKENS.light).toBeTruthy();
});
