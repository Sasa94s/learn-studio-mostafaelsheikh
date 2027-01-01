import { expect, it } from "vitest";

// Its own file: a fresh module graph in which the bundle is loaded before the labels. The labels
// read the brand tokens from the bundle, which imports the labels back; drawing must still work.
it("a phrase is drawn when the bundle is loaded first", async () => {
  const bundle = await import("@/lib/bundle/compile");
  expect(bundle.BRAND_TOKENS.light).toBeTruthy();
  const { drawPhrase } = await import("./draw");
  const ctx = stubContext();
  expect(() => drawPhrase(ctx, 1000, { text: "ختم", look: "stamp", showMs: 2000 } as never, { x: 0, y: 0, w: 1000, h: 1000 } as never)).not.toThrow();
});

/** Any method does nothing, and any measurement is a small number. */
function stubContext(): CanvasRenderingContext2D {
  const measure = { width: 10, actualBoundingBoxAscent: 5, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10 };
  return new Proxy({}, { get: (_t, key) => (key === "measureText" ? () => measure : () => undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
}
