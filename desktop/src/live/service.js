"use strict";

const { parseIngest } = require("./rtmpClient");
const { createDestination } = require("./destination");
const { BROADCASTS } = require("./broadcasts");

/**
 * Live streaming for the Mac app. The page draws and encodes the picture and the sound once (once
 * more if a platform wants it upright) and hands over the encoded packets; this side sends them
 * to every chosen platform. Stream keys and tokens stay here: the page can save a key and see
 * that one is saved, never read it back.
 */

const KEYS = "me_learn_studio_live_keys_v1";
const PLATFORMS = ["youtube", "facebook", "instagram", "x", "custom"];
const PRIVACY = ["public", "unlisted", "private"];
const SHAPES = ["landscape", "portrait"];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** With no packets for this long the page is gone (closed, reloaded, crashed), so the live ends. */
const SILENT_MS = 20_000;

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function parseOutput(value) {
  const v = value || {};
  if (!ID.test(String(v.id))) throw new Error("Unknown destination.");
  if (!PLATFORMS.includes(v.platform)) throw new Error("Unknown platform.");
  if (!SHAPES.includes(v.shape)) throw new Error("Unknown picture shape.");
  const viaAccount = v.accountId !== undefined && v.accountId !== null;
  if (viaAccount && !BROADCASTS[v.platform]) throw new Error("This platform needs a stream key.");
  const out = { id: v.id, platform: v.platform, shape: v.shape, accountId: viaAccount ? String(v.accountId) : null };
  if (viaAccount) {
    out.title = text(v.title, 100);
    if (!out.title) throw new Error("Give the live a title first.");
    out.description = text(v.description, 5000);
    // Anything unclear stays private.
    out.privacy = PRIVACY.includes(v.privacy) ? v.privacy : "private";
    out.madeForKids = v.madeForKids === true;
  }
  return out;
}

const bytes = (value) => {
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  throw new Error("Refused: not a media packet.");
};

function createLiveService({ secrets, social, onChange = () => {}, onActive = () => {}, fetch = globalThis.fetch, now = Date.now, destination = createDestination, watchEveryMs = 5000 }) {
  let session = null; // { outputs, broadcasts, bitrates, startedAt, lastPacket, watch }

  const keys = () => {
    try {
      return JSON.parse(secrets.get(KEYS) || "null") || {};
    } catch {
      return {};
    }
  };

  function saveKey(id, value) {
    if (!ID.test(String(id))) throw new Error("Unknown destination.");
    const all = keys();
    if (value === null) delete all[id];
    else {
      const url = text(value && value.url, 1000);
      // A blank key keeps the saved one, but only for the same address, so a key never goes to another server.
      const key = text(value && value.key, 1000) || (all[id] && all[id].url === url && all[id].key) || "";
      parseIngest(url, key); // says what is wrong before it is saved
      all[id] = { url, key };
    }
    secrets.set(KEYS, JSON.stringify(all));
    return savedKeys();
  }

  /** The addresses, and that a key is there. Never the key. */
  function savedKeys() {
    return Object.fromEntries(Object.entries(keys()).map(([id, k]) => [id, { url: k.url, hasKey: true }]));
  }

  async function endBroadcasts(broadcasts) {
    const results = await Promise.all(
      broadcasts.map((b) =>
        b.end().then(
          () => null,
          (err) => `${b.name}: ${err.message} End it on the platform.`
        )
      )
    );
    return results.filter(Boolean);
  }

  async function start({ outputs, bitrates } = {}) {
    if (session) throw new Error("A live is already running.");
    const list = (Array.isArray(outputs) ? outputs : []).slice(0, 12).map(parseOutput);
    if (!list.length) throw new Error("Pick at least one platform.");
    if (new Set(list.map((o) => o.id)).size !== list.length) throw new Error("A platform is in the list twice.");
    const rates = {};
    for (const shape of SHAPES) rates[shape] = Math.min(20_000_000, Math.max(200_000, Number(bitrates && bitrates[shape]) || 4_000_000));
    const saved = keys();
    const mine = { outputs: [], broadcasts: [], bitrates: rates, startedAt: now(), lastPacket: now(), watch: null, over: false };
    // Everything that can be wrong here is found before any platform is told to go live.
    const fixed = new Map();
    for (const o of list) {
      if (o.accountId) {
        const account = social.account(o.accountId);
        if (!account || account.platform !== o.platform) throw new Error("This account is no longer connected.");
      } else {
        const k = saved[o.id];
        if (!k) throw new Error("A platform has no stream key yet.");
        fixed.set(o.id, parseIngest(k.url, k.key));
      }
    }
    session = mine;
    onActive(true);
    const watch = {};
    const failures = {};
    await Promise.all(
      list.map(async (o) => {
        let target = fixed.get(o.id);
        if (o.accountId) {
          try {
            const account = social.account(o.accountId);
            const made = await BROADCASTS[o.platform]({ fetch, now, account, accessToken: () => social.accessToken(o.accountId) }, o);
            mine.broadcasts.push({ name: account.name, end: made.end });
            if (mine.over) return;
            target = parseIngest(made.url, made.key);
            watch[o.id] = made.watchUrl;
          } catch (err) {
            failures[o.id] = err.message;
            return;
          }
        }
        if (mine.over) return;
        const d = destination({ id: o.id, target, videoBitrate: () => mine.bitrates[o.shape], onChange, now });
        mine.outputs.push({ shape: o.shape, d });
        for (const config of Object.values(mine.configs || {})) if (config.shape === o.shape) d.push(config);
        d.start();
      })
    );
    if (mine.over) {
      await endBroadcasts(mine.broadcasts);
      throw new Error("The live was stopped before it started.");
    }
    if (!mine.outputs.length) {
      session = null;
      onActive(false);
      throw new Error(Object.values(failures).join(" "));
    }
    mine.failures = failures;
    mine.lastPacket = now();
    mine.watch = setInterval(() => {
      if (now() - mine.lastPacket > SILENT_MS) stop().catch((err) => console.error("Live:", err.message));
    }, watchEveryMs);
    if (mine.watch.unref) mine.watch.unref();
    onChange();
    return { watch, failures };
  }

  /** One encoded packet from the page. Bad ones are ignored: this runs many times a second. */
  function packet(value) {
    if (!session || !value) return;
    session.lastPacket = now();
    try {
      let p;
      if (value.kind === "config") {
        if (!SHAPES.includes(value.shape)) return;
        const m = value.metadata || {};
        p = {
          kind: "config",
          shape: value.shape,
          avcC: bytes(value.avcC),
          asc: bytes(value.asc),
          metadata: {
            width: Number(m.width) || 0,
            height: Number(m.height) || 0,
            framerate: Number(m.framerate) || 30,
            videocodecid: 7,
            videodatarate: Math.round((Number(m.videoBitrate) || 0) / 1000),
            audiocodecid: 10,
            audiodatarate: Math.round((Number(m.audioBitrate) || 0) / 1000),
            audiosamplerate: Number(m.sampleRate) || 48_000,
            audiosamplesize: 16,
            stereo: true,
            encoder: "Learn Studio",
          },
        };
        session.configs = { ...session.configs, [value.shape]: p };
      } else if (value.kind === "video" || value.kind === "audio") {
        const timestamp = Number(value.timestamp);
        if (!Number.isFinite(timestamp)) return;
        p = { kind: value.kind, shape: value.shape, key: value.key === true, timestamp, data: bytes(value.data) };
      } else return;
      // Sound is shared by every shape.
      for (const o of session.outputs) if (p.kind === "audio" || o.shape === p.shape) o.d.push(p);
    } catch {
      // Not a packet.
    }
  }

  function status() {
    if (!session) return { active: false, outputs: [] };
    return { active: true, startedAt: session.startedAt, outputs: session.outputs.map((o) => ({ ...o.d.stats(), shape: o.shape })) };
  }

  /** Ends the live everywhere. Resolves with what could not be ended, in words. */
  async function stop() {
    const old = session;
    if (!old) return { problems: [] };
    session = null;
    old.over = true;
    clearInterval(old.watch);
    for (const o of old.outputs) o.d.stop();
    onActive(false);
    onChange();
    return { problems: await endBroadcasts(old.broadcasts) };
  }

  return {
    savedKeys,
    saveKey,
    start,
    packet,
    status,
    stop,
    again: (id) => {
      const o = session && session.outputs.find((x) => x.d.id === id);
      if (o) o.d.again();
    },
    /** Ends one platform's stream and leaves the others on. */
    stopOne: (id) => {
      const o = session && session.outputs.find((x) => x.d.id === id);
      if (o) o.d.stop();
    },
    setBitrate(shape, value) {
      if (session && SHAPES.includes(shape) && Number(value) > 0) session.bitrates[shape] = Number(value);
    },
    get active() {
      return session !== null;
    },
  };
}

module.exports = { createLiveService, KEYS };
