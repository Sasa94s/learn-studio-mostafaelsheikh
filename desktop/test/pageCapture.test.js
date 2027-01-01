"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { capturableUrl, pageHeight } = require("../src/pageCapture");

test("only web addresses are taken", () => {
  assert.strictEqual(capturableUrl("https://example.com/a"), "https://example.com/a");
  assert.strictEqual(capturableUrl("  http://example.org  "), "http://example.org/");
  assert.strictEqual(capturableUrl("file:///etc/passwd"), null);
  assert.strictEqual(capturableUrl("javascript:alert(1)"), null);
  assert.strictEqual(capturableUrl("ftp://example.com"), null);
  assert.strictEqual(capturableUrl("https://user:pass@example.com"), null);
  assert.strictEqual(capturableUrl("not a url"), null);
  assert.strictEqual(capturableUrl(""), null);
  assert.strictEqual(capturableUrl(42), null);
  assert.strictEqual(capturableUrl("https://example.com/" + "a".repeat(2000)), null);
});

test("the height stays between a screen and a sane limit", () => {
  assert.strictEqual(pageHeight(120), 400);
  assert.strictEqual(pageHeight(1157.4), 1157);
  assert.strictEqual(pageHeight(99999), 6000);
  assert.strictEqual(pageHeight(NaN), 400);
});
