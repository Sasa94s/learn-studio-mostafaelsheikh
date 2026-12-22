"use strict";

/** Small helpers the connectors share. */

const FILES = ["photos", "video", "carousel"];

const count = (v) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v) => (typeof v === "string" ? v : "");
const https = (v) => (/^https:\/\//.test(str(v)) ? v : null);
const bearer = (token) => ({ authorization: `Bearer ${token}` });
const query = (base, fields) => `${base}?${new URLSearchParams(Object.entries(fields).filter(([, v]) => v !== undefined && v !== null && v !== ""))}`;
const isVideo = (m) => m.mime.startsWith("video/");
/** An ending the platforms know the file by. */
const fileName = (m) => (m.name && !/[\r\n"\\/]/.test(m.name) ? m.name : m.file);

/** What the person typed for a connection, trimmed; anything missing or too long is named. */
function typed(fields, name, what, pattern = /^\S{1,2000}$/) {
  const value = fields && typeof fields[name] === "string" ? fields[name].trim() : "";
  if (!pattern.test(value)) throw new Error(`${what} is missing or does not look right.`);
  return value;
}

/** An https address without a path's trailing slash. `example.com` is taken as https://example.com. */
function webAddress(value, what) {
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    throw new Error(`${what} is not a web address.`);
  }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error(`${what} must start with https://.`);
  return url;
}

/** A page's HTML as plain text, for lists. */
function plain(html) {
  return str(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*/gi, "\n\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ""))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => (parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : ""))
    .replace(/&(lt|gt|quot|apos|nbsp|amp|hellip);/g, (_, n) => ({ lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&", hellip: "…" })[n])
    .trim();
}

module.exports = { FILES, bearer, count, fileName, https, isVideo, plain, query, str, typed, webAddress };
