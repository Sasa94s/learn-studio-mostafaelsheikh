"use strict";

const { publish, RtmpRefused } = require("./rtmpClient");
const flv = require("./flv");

/**
 * One platform's connection during a live. Each has its own, so a slow or lost platform never
 * stops the others: it drops its own pictures while the network is behind, and connects again by
 * itself when the connection is lost.
 *
 * States: connecting, live, reconnecting, failed, ended.
 */

const RETRY_MS = [1000, 2000, 4000, 8000, 15_000];
/** How long to keep trying before the platform is marked failed. */
const GIVE_UP_MS = 3 * 60 * 1000;
/** Seconds of video waiting for the network before pictures are dropped, and when they start again. */
const BEHIND_SEC = 3;
const CAUGHT_UP_SEC = 0.75;

function createDestination({ id, target, videoBitrate, onChange = () => {}, connect = publish, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let state = "connecting";
  let error = null;
  let link = null;
  let config = null; // { avcC, asc, metadata }
  let sentConfig = null;
  let base = null; // timestamp of the first packet on this connection
  let waitForKey = true;
  let behind = false;
  let retry = 0;
  let timer = null;
  let lostAt = null;
  let wasLive = false;
  let dropped = 0;
  let droppedNow = 0;
  let reconnects = 0;
  let totalBytes = 0;
  let lastBytes = 0;
  let lastStats = now();
  let attempt = 0;

  function set(next, message = null) {
    state = next;
    error = message;
    onChange();
  }

  function open() {
    const mine = ++attempt;
    connect(target, { onClose: (err) => mine === attempt && lost(err) }).then(
      (publisher) => {
        if (mine !== attempt || state === "ended") return publisher.close();
        link = publisher;
        sentConfig = null;
        base = null;
        waitForKey = true;
        behind = false;
        retry = 0;
        lostAt = null;
        wasLive = true;
        set("live");
      },
      (err) => mine === attempt && lost(err)
    );
  }

  function lost(err) {
    if (state === "ended" || state === "failed") return;
    if (link) totalBytes += link.bytesSent();
    lastBytes = totalBytes;
    link = null;
    const message = (err && err.message) || "The connection was lost.";
    if (lostAt === null) lostAt = now();
    // A refusal before the first picture is a wrong key or a stream that is not open: trying again will not help.
    if ((err instanceof RtmpRefused && !wasLive) || now() - lostAt >= GIVE_UP_MS) return set("failed", message);
    if (wasLive) reconnects += 1;
    set(wasLive ? "reconnecting" : "connecting", message);
    timer = setTimer(open, RETRY_MS[Math.min(retry, RETRY_MS.length - 1)]);
    retry += 1;
  }

  function start() {
    open();
  }

  /** Bytes the network may be behind by, for a number of seconds of video. */
  const budget = (seconds) => (videoBitrate() / 8) * seconds;

  function push(packet) {
    if (packet.kind === "config") {
      config = packet;
      return;
    }
    if (state !== "live" || !link || !config) return;
    if (packet.kind === "video") {
      const queued = link.buffered();
      if (!behind && queued > budget(BEHIND_SEC)) behind = true;
      else if (behind && queued < budget(CAUGHT_UP_SEC)) {
        behind = false;
        waitForKey = true;
      }
      if (behind || (waitForKey && !packet.key)) {
        if (behind || base !== null) {
          dropped += 1;
          droppedNow += 1;
        }
        return;
      }
    } else if (base === null) {
      return; // sound starts with the first picture
    }
    if (base === null) base = packet.timestamp;
    const time = Math.max(0, Math.round(packet.timestamp - base));
    if (sentConfig !== config) {
      if (sentConfig === null) link.sendMetadata(config.metadata);
      link.sendVideo(flv.videoConfig(config.avcC), time);
      link.sendAudio(flv.audioConfig(config.asc), time);
      sentConfig = config;
    }
    if (packet.kind === "video") {
      waitForKey = false;
      link.sendVideo(flv.videoFrame(packet.data, packet.key), time);
    } else link.sendAudio(flv.audioFrame(packet.data), time);
  }

  /** Numbers for the page. Speeds are since the last call. */
  function stats() {
    const bytes = totalBytes + (link ? link.bytesSent() - link.buffered() : 0);
    const seconds = Math.max(0.001, (now() - lastStats) / 1000);
    const kbps = Math.max(0, Math.round(((bytes - lastBytes) * 8) / seconds / 1000));
    lastBytes = bytes;
    lastStats = now();
    const out = { id, state, error, kbps, dropped, droppedNow, behind, reconnects };
    droppedNow = 0;
    return out;
  }

  function stop() {
    if (state === "ended") return;
    attempt += 1;
    if (timer) clearTimer(timer);
    if (link) link.close();
    link = null;
    if (state !== "failed") set("ended");
  }

  /** Starts over after a failure, from the button on the page. */
  function again() {
    if (state !== "failed") return;
    retry = 0;
    lostAt = null;
    set("connecting");
    open();
  }

  return { id, start, push, stats, stop, again, get state() { return state; } };
}

module.exports = { createDestination, GIVE_UP_MS };
