"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".wasm": "application/wasm",
  ".zip": "application/zip",
};

function mimeType(file) {
  return MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * Maps a URL path to a file in the Next.js static export, the way Cloudflare Pages does:
 * /docs -> docs.html, /a/ -> a/index.html, / -> index.html, anything else missing -> 404.html.
 * Paths that try to leave the export folder are refused.
 */
function resolveStaticPath(root, pathname) {
  const base = path.resolve(root);
  let decoded;
  try {
    decoded = decodeURIComponent(pathname || "/");
  } catch {
    return { file: path.join(base, "404.html"), status: 404 };
  }
  if (decoded.includes("\0")) return { file: path.join(base, "404.html"), status: 404 };
  const target = path.resolve(base, "." + path.posix.normalize("/" + decoded));
  if (target !== base && !target.startsWith(base + path.sep)) {
    return { file: path.join(base, "404.html"), status: 404 };
  }
  const candidates = [target, `${target}.html`, path.join(target, "index.html")];
  for (const file of candidates) {
    if (isFile(file)) return { file, status: 200 };
  }
  return { file: path.join(base, "404.html"), status: 404 };
}

module.exports = { resolveStaticPath, mimeType };
