"use strict";

const crypto = require("node:crypto");
const net = require("node:net");
const tls = require("node:tls");
const amf0 = require("./amf0");
const { TYPE, writeMessage, createReader } = require("./chunks");

/**
 * Publishes one live stream to one RTMP or RTMPS server. Plain Node: no native module and no
 * bundled ffmpeg. RTMPS certificates are always checked.
 */

const OUT_CHUNK_SIZE = 4096;
const HANDSHAKE_SIZE = 1536;
const DEFAULT_TIMEOUT_MS = 15_000;

/** An error the server gave on purpose (such as a wrong key), so trying again at once will not help. */
class RtmpRefused extends Error {
  constructor(message) {
    super(message);
    this.name = "RtmpRefused";
  }
}

/**
 * Splits an ingest address and stream key into what RTMP needs. Platforms give either a server
 * address plus a key, or one address with the key at its end (Facebook's API).
 */
function parseIngest(url, key = "") {
  let u;
  try {
    u = new URL(String(url).trim());
  } catch {
    throw new Error("The server address is not valid. It starts with rtmps:// or rtmp://.");
  }
  if (u.protocol !== "rtmp:" && u.protocol !== "rtmps:") throw new Error("The server address must start with rtmps:// or rtmp://.");
  if (!u.hostname) throw new Error("The server address has no host.");
  const secure = u.protocol === "rtmps:";
  const path = u.pathname.replace(/^\/+/, "");
  const cleanKey = String(key || "").trim();
  let app;
  let name;
  if (cleanKey) {
    app = path.replace(/\/+$/, "") + u.search;
    name = cleanKey;
  } else {
    const cut = path.lastIndexOf("/");
    app = cut > 0 ? path.slice(0, cut) : "";
    name = cut > 0 ? path.slice(cut + 1) + u.search : "";
  }
  if (!name) throw new Error("The stream key is missing.");
  if (!app) throw new Error("The server address has no app name, such as /live2 or /rtmp.");
  const port = Number(u.port) || (secure ? 443 : 1935);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const portText = u.port ? `:${u.port}` : "";
  return { secure, host, port, app, streamName: name, tcUrl: `${u.protocol}//${u.hostname}${portText}/${app}` };
}

/**
 * Connects and starts publishing. Resolves with { sendVideo, sendAudio, sendMetadata, close,
 * buffered } once the server accepts the stream. `onClose(error | null)` is called once if the
 * connection ends later.
 */
function publish(target, { onClose = () => {}, timeoutMs = DEFAULT_TIMEOUT_MS, connectSocket } = {}) {
  return new Promise((resolve, reject) => {
    const open =
      connectSocket ||
      ((t, ready) =>
        t.secure
          ? tls.connect({ host: t.host, port: t.port, ...(net.isIP(t.host) ? {} : { servername: t.host }) }, ready)
          : net.connect({ host: t.host, port: t.port }, ready));
    let phase = "handshake"; // handshake, commands, live, closed
    let hello = Buffer.alloc(0);
    let received = 0;
    let acked = 0;
    let ackWindow = 0;
    let streamId = 0;
    let bytesSent = 0;

    const socket = open(target, () => {
      socket.setNoDelay(true);
      const c1 = crypto.randomBytes(HANDSHAKE_SIZE);
      c1.fill(0, 0, 8);
      write(Buffer.concat([Buffer.from([3]), c1]));
    });
    const timer = setTimeout(() => end(new Error("The server did not answer in time.")), timeoutMs);

    function write(data) {
      if (socket.destroyed) return;
      bytesSent += data.length;
      socket.write(data);
    }
    function send(message, chunkSize = OUT_CHUNK_SIZE) {
      write(writeMessage(message, chunkSize));
    }
    function control(type, value) {
      const payload = Buffer.alloc(4);
      payload.writeUInt32BE(value >>> 0, 0);
      send({ chunkStreamId: 2, type, payload });
    }
    function command(...values) {
      send({ chunkStreamId: 3, type: TYPE.COMMAND_AMF0, payload: amf0.encode(...values) });
    }

    function end(error) {
      if (phase === "closed") return;
      const wasLive = phase === "live";
      phase = "closed";
      clearTimeout(timer);
      socket.destroy();
      if (wasLive) onClose(error);
      else reject(error || new Error("The server closed the connection before the stream started."));
    }

    function startCommands() {
      phase = "commands";
      const size = Buffer.alloc(4);
      size.writeUInt32BE(OUT_CHUNK_SIZE, 0);
      // The new size applies after this message, which itself fits in one chunk.
      send({ chunkStreamId: 2, type: TYPE.SET_CHUNK_SIZE, payload: size });
      command("connect", 1, { app: target.app, type: "nonprivate", flashVer: "FMLE/3.0 (compatible; LearnStudio)", tcUrl: target.tcUrl });
    }

    function onCommand([name, id, , info]) {
      if (name === "_result" && id === 1) {
        command("releaseStream", 2, null, target.streamName);
        command("FCPublish", 3, null, target.streamName);
        command("createStream", 4, null);
      } else if (name === "_result" && id === 4) {
        streamId = Number(info) || 1;
        send({ chunkStreamId: 4, type: TYPE.COMMAND_AMF0, streamId, payload: amf0.encode("publish", 5, null, target.streamName, "live") });
      } else if (name === "_error" && (id === 1 || id === 4 || id === 5)) {
        end(new RtmpRefused(describeStatus(info)));
      } else if (name === "onStatus" && info && typeof info === "object") {
        if (info.code === "NetStream.Publish.Start") {
          if (phase === "commands") {
            phase = "live";
            clearTimeout(timer);
            resolve(publisher);
          }
        } else if (info.level === "error" || /BadName|Rejected|Denied|Failed/i.test(String(info.code))) {
          end(new RtmpRefused(describeStatus(info)));
        } else if (/Unpublish/i.test(String(info.code))) {
          end(new Error("The platform ended the stream."));
        }
      } else if (name === "close") {
        end(new Error("The platform closed the connection."));
      }
    }

    const reader = createReader(({ type, payload }) => {
      if (phase === "closed") return;
      if (type === TYPE.WINDOW_ACK_SIZE && payload.length >= 4) ackWindow = payload.readUInt32BE(0);
      else if (type === TYPE.SET_PEER_BANDWIDTH && payload.length >= 4) control(TYPE.WINDOW_ACK_SIZE, payload.readUInt32BE(0));
      else if (type === TYPE.USER_CONTROL && payload.length >= 6 && payload.readUInt16BE(0) === 6) {
        const pong = Buffer.from(payload.subarray(0, 6));
        pong.writeUInt16BE(7, 0);
        send({ chunkStreamId: 2, type: TYPE.USER_CONTROL, payload: pong });
      } else if (type === TYPE.COMMAND_AMF0) onCommand(amf0.decodeAll(payload));
      else if (type === TYPE.COMMAND_AMF3) onCommand(amf0.decodeAll(payload.subarray(1)));
    });

    socket.on("data", (data) => {
      if (phase === "closed") return;
      try {
        received += data.length;
        if (phase === "handshake") {
          hello = Buffer.concat([hello, data]);
          if (hello.length < 1 + 2 * HANDSHAKE_SIZE) return;
          if (hello[0] !== 3) throw new Error("The server does not speak RTMP.");
          write(hello.subarray(1, 1 + HANDSHAKE_SIZE));
          const rest = hello.subarray(1 + 2 * HANDSHAKE_SIZE);
          hello = Buffer.alloc(0);
          startCommands();
          if (rest.length) reader.push(rest);
        } else {
          reader.push(data);
        }
        if (phase !== "closed" && ackWindow && received - acked >= ackWindow / 2) {
          acked = received;
          control(TYPE.ACK, received);
        }
      } catch (err) {
        end(err);
      }
    });
    socket.on("error", (err) => end(new Error(describeSocketError(err))));
    socket.on("close", () => end(phase === "live" ? new Error("The connection was lost.") : null));

    const publisher = {
      sendVideo: (payload, timestamp) => phase === "live" && send({ chunkStreamId: 6, type: TYPE.VIDEO, streamId, timestamp, payload }),
      sendAudio: (payload, timestamp) => phase === "live" && send({ chunkStreamId: 4, type: TYPE.AUDIO, streamId, timestamp, payload }),
      sendMetadata: (metadata) =>
        phase === "live" &&
        send({ chunkStreamId: 4, type: TYPE.DATA_AMF0, streamId, payload: Buffer.concat([amf0.encode("@setDataFrame", "onMetaData"), amf0.encodeEcmaArray(metadata)]) }),
      /** Bytes waiting on this Mac for the network. */
      buffered: () => socket.writableLength,
      bytesSent: () => bytesSent,
      /** Tells the server the stream is over, then closes. */
      close() {
        if (phase !== "live") return;
        command("FCUnpublish", 6, null, target.streamName);
        command("deleteStream", 7, null, streamId);
        phase = "closed";
        socket.end();
        const kill = setTimeout(() => socket.destroy(), 3000);
        if (kill.unref) kill.unref();
      },
    };
  });
}

function describeStatus(info) {
  const text = info && typeof info === "object" ? info.description || info.code : "";
  return text ? `The platform refused the stream: ${String(text).slice(0, 200)}` : "The platform refused the stream. Check the stream key.";
}

function describeSocketError(err) {
  const code = err && err.code;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "The server was not found. Check the server address and the internet connection.";
  if (code === "ECONNREFUSED") return "The server refused the connection.";
  if (code === "ETIMEDOUT" || code === "EHOSTUNREACH" || code === "ENETUNREACH" || code === "ENETDOWN") return "The server cannot be reached. Check the internet connection.";
  if (code === "ECONNRESET" || code === "EPIPE") return "The platform closed the connection. If it keeps happening, check the stream key.";
  if (code && /CERT|TLS|SSL/.test(code)) return "The server's security certificate is not valid.";
  return `The connection failed${code ? ` (${code})` : ""}.`;
}

module.exports = { publish, parseIngest, RtmpRefused };
