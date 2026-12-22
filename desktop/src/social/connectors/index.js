"use strict";

/**
 * Every platform the studio posts to, each through its own official and free API
 * (docs/Social-<Platform>.md is its page). A connector has:
 *
 * - `rules`: how many files one post takes, and which kinds of post;
 * - `connect({ fields, fetch, now, browser })`, or `provider` when signing in is in auth.js;
 * - `publish(ctx, unit, previous)`, and `cancel` when the platform holds scheduled posts (`hold`);
 * - `library`: `list`, `update`, `remove`. `remembers` marks a platform that cannot list posts:
 *   the studio keeps what it sent there;
 * - `comments`, `reply` and `like`, where the platform lets an app do that.
 */
const CONNECTORS = {
  facebook: require("./facebook"),
  instagram: require("./instagram"),
  youtube: require("./youtube"),
  linkedin: require("./linkedin"),
  threads: require("./threads"),
  telegram: require("./telegram"),
  discord: require("./discord"),
  mastodon: require("./mastodon"),
  bluesky: require("./bluesky"),
  wordpress: require("./wordpress"),
  dev: require("./dev"),
};

/** The registered connector, never something inherited from Object. */
const connector = (platform) => (Object.hasOwn(CONNECTORS, String(platform)) ? CONNECTORS[platform] : null);

module.exports = { CONNECTORS, connector };
