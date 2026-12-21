"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { resolveStaticPath, mimeType } = require("../src/staticFiles");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ls-web-"));
fs.writeFileSync(path.join(root, "index.html"), "home");
fs.writeFileSync(path.join(root, "docs.html"), "docs");
fs.writeFileSync(path.join(root, "404.html"), "missing");
fs.mkdirSync(path.join(root, "_next", "static"), { recursive: true });
fs.writeFileSync(path.join(root, "_next", "static", "app.js"), "js");
fs.mkdirSync(path.join(root, "guide"));
fs.writeFileSync(path.join(root, "guide", "index.html"), "guide");

const rel = (p) => path.relative(root, resolveStaticPath(root, p).file);

test("maps routes the way the static host does", () => {
  assert.equal(rel("/"), "index.html");
  assert.equal(rel("/docs"), "docs.html");
  assert.equal(rel("/guide/"), path.join("guide", "index.html"));
  assert.equal(rel("/_next/static/app.js"), path.join("_next", "static", "app.js"));
});

test("unknown paths fall back to 404.html with status 404", () => {
  const r = resolveStaticPath(root, "/nope");
  assert.equal(r.status, 404);
  assert.equal(path.basename(r.file), "404.html");
});

test("paths cannot leave the export folder", () => {
  for (const p of ["/../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/..%2f..%2fsecret", "/a%00b", "/%E0%A4%A"]) {
    const r = resolveStaticPath(root, p);
    assert.equal(r.status, 404, p);
    assert.ok(r.file.startsWith(root), p);
  }
});

test("content types", () => {
  assert.equal(mimeType("a.js"), "text/javascript; charset=utf-8");
  assert.equal(mimeType("a.wasm"), "application/wasm");
  assert.equal(mimeType("a.unknown"), "application/octet-stream");
});
