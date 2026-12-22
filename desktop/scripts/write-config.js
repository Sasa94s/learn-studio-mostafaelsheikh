"use strict";

// Writes desktop/app-config.json from environment variables (or desktop/.env). The file is ignored
// by git: the Google desktop client values and the update feed URL never go into the repository.
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const envFile = path.join(root, ".env");
const fromFile = {};
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith("#")) fromFile[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const env = { ...fromFile, ...process.env };

const config = {
  mode: env.LEARN_STUDIO_MODE === "preview" ? "preview" : "bundled",
  previewUrl: env.LEARN_STUDIO_PREVIEW_URL || "http://localhost:3100",
  googleClientId: env.LEARN_STUDIO_GOOGLE_CLIENT_ID || "",
  googleClientSecret: env.LEARN_STUDIO_GOOGLE_CLIENT_SECRET || "",
  xClientId: env.LEARN_STUDIO_X_CLIENT_ID || "",
  updateFeedUrl: env.LEARN_STUDIO_UPDATE_FEED_URL || "",
};
fs.writeFileSync(path.join(root, "app-config.json"), JSON.stringify(config, null, 2) + "\n");
console.log(`Wrote app-config.json (mode: ${config.mode}, Google sign-in: ${config.googleClientId ? "set" : "not set"}, update feed: ${config.updateFeedUrl ? "set" : "off"})`);
