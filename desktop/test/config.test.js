"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveConfig, isAppUrl } = require("../src/config");

test("bundled mode serves the app:// export and keeps the update feed", () => {
  const c = resolveConfig({ updateFeedUrl: "https://example.test/feed.json" }, {});
  assert.equal(c.mode, "bundled");
  assert.equal(c.startUrl, "app://studio/");
  assert.equal(c.updateFeedUrl, "https://example.test/feed.json");
});

test("preview mode shows localhost:3100 and never self-updates", () => {
  const c = resolveConfig({ mode: "preview", updateFeedUrl: "https://example.test/feed.json" }, {});
  assert.equal(c.startUrl, "http://localhost:3100/");
  assert.equal(c.updateFeedUrl, "");
});

test("environment variables override the file", () => {
  const c = resolveConfig({ mode: "bundled" }, { LEARN_STUDIO_MODE: "preview", LEARN_STUDIO_PREVIEW_URL: "http://127.0.0.1:4000" });
  assert.equal(c.startUrl, "http://127.0.0.1:4000/");
});

test("a non-http preview URL is refused", () => {
  assert.throws(() => resolveConfig({ mode: "preview", previewUrl: "file:///etc/passwd" }, {}));
});

test("isAppUrl accepts only the app's own origin", () => {
  const bundled = resolveConfig({}, {});
  assert.equal(isAppUrl("app://studio/docs", bundled), true);
  assert.equal(isAppUrl("app://other/", bundled), false);
  assert.equal(isAppUrl("https://accounts.google.com/", bundled), false);
  assert.equal(isAppUrl("not a url", bundled), false);
  const preview = resolveConfig({ mode: "preview" }, {});
  assert.equal(isAppUrl("http://localhost:3100/docs", preview), true);
  assert.equal(isAppUrl("http://localhost:3101/", preview), false);
});
