"use strict";

/**
 * Runtime settings for the Mac app. They come from app-config.json (written at build time by
 * scripts/write-config.js, never committed) and can be overridden by environment variables.
 *
 * Two modes:
 * - "bundled": the app serves the static web export it carries, at app://studio/. Works offline.
 * - "preview": the app shows the local web preview (http://localhost:3100 by default), so it is
 *   always the same build as the web preview on Mostafa's Mac.
 */

const BUNDLED_URL = "app://studio/";
const DEFAULT_PREVIEW_URL = "http://localhost:3100";

function pick(env, name, fallback) {
  const value = env[name];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}

function resolveConfig(fileConfig = {}, env = {}) {
  const file = fileConfig && typeof fileConfig === "object" ? fileConfig : {};
  const mode = pick(env, "LEARN_STUDIO_MODE", file.mode) === "preview" ? "preview" : "bundled";
  const previewUrl = pick(env, "LEARN_STUDIO_PREVIEW_URL", file.previewUrl || DEFAULT_PREVIEW_URL);
  const preview = new URL(previewUrl);
  if (!["http:", "https:"].includes(preview.protocol)) {
    throw new Error(`Preview URL must be http or https: ${previewUrl}`);
  }
  return {
    mode,
    previewUrl: preview.toString(),
    startUrl: mode === "preview" ? preview.toString() : BUNDLED_URL,
    googleClientId: pick(env, "LEARN_STUDIO_GOOGLE_CLIENT_ID", file.googleClientId || ""),
    googleClientSecret: pick(env, "LEARN_STUDIO_GOOGLE_CLIENT_SECRET", file.googleClientSecret || ""),
    // Public by design (OAuth native app with PKCE, no secret).
    xClientId: pick(env, "LEARN_STUDIO_X_CLIENT_ID", file.xClientId || ""),
    updateFeedUrl: mode === "preview" ? "" : pick(env, "LEARN_STUDIO_UPDATE_FEED_URL", file.updateFeedUrl || ""),
  };
}

/** True when the URL belongs to the app itself (the bundled export or the configured preview). */
function isAppUrl(url, config) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const start = new URL(config.startUrl);
  return parsed.protocol === start.protocol && parsed.host === start.host;
}

module.exports = { BUNDLED_URL, DEFAULT_PREVIEW_URL, resolveConfig, isAppUrl };
