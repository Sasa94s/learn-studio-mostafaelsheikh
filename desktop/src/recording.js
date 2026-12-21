"use strict";

// Screen recording in the Mac app (see docs/Recording.md). The page lists the screens and
// windows with their thumbnails in its own picker, chooses one, then calls getDisplayMedia; the
// display media handler in main.js hands over the chosen source. While a screen is recorded, the
// cursor position is sampled for the whole display, since the page only sees its own window.

/** What the studio can record: whole screens and single windows. */
const CAPTURE_TYPES = ["screen", "window"];

/** Sources for the page's picker: plain data, thumbnails as data URLs. */
function describeSources(sources) {
  return sources.map((s) => ({
    id: String(s.id),
    name: String(s.name || (String(s.id).startsWith("screen:") ? "Screen" : "Window")),
    kind: String(s.id).startsWith("screen:") ? "screen" : "window",
    displayId: s.display_id ? String(s.display_id) : null,
    thumbnail: s.thumbnail && typeof s.thumbnail.toDataURL === "function" ? s.thumbnail.toDataURL() : null,
  }));
}

/** The source to hand to getDisplayMedia: the chosen one if it still exists, else the first screen. */
function pickSource(sources, chosenId) {
  return sources.find((s) => s.id === chosenId) || sources.find((s) => String(s.id).startsWith("screen:")) || sources[0] || null;
}

/** The display a screen source shows, by display_id, else the primary display. */
function displayFor(source, displays, primary) {
  if (!source || !String(source.id).startsWith("screen:")) return null;
  return displays.find((d) => String(d.id) === String(source.display_id)) || primary || null;
}

/**
 * Samples the cursor position relative to a display, in its points (DIP), about 60 times a
 * second, only keeping moves. Times are ms from start().
 */
function createCursorPoller({ getPoint, bounds, scale = 1, intervalMs = 16, now = () => Date.now(), setTimer = setInterval, clearTimer = clearInterval, limit = 4 * 3600 * 60 }) {
  let timer = null;
  let t0 = 0;
  let pausedAt = 0;
  let pausedTotal = 0;
  let paused = false;
  const samples = [];
  const sample = () => {
    if (paused || samples.length >= limit) return;
    const p = getPoint();
    const x = Math.round(Math.min(Math.max(p.x - bounds.x, 0), bounds.width));
    const y = Math.round(Math.min(Math.max(p.y - bounds.y, 0), bounds.height));
    const last = samples[samples.length - 1];
    if (last && last.x === x && last.y === y) return;
    samples.push({ t: Math.round(now() - t0 - pausedTotal), x, y });
  };
  return {
    start() {
      t0 = now();
      sample();
      timer = setTimer(sample, intervalMs);
    },
    pause() {
      if (paused) return;
      paused = true;
      pausedAt = now();
    },
    resume() {
      if (!paused) return;
      pausedTotal += now() - pausedAt;
      paused = false;
    },
    stop() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      return { width: bounds.width, height: bounds.height, scale, samples };
    },
  };
}

module.exports = { CAPTURE_TYPES, describeSources, pickSource, displayFor, createCursorPoller };
