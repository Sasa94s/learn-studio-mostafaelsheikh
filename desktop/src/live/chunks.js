"use strict";

// The RTMP chunk stream: messages cut into chunks and put back together (RTMP 1.0, section 5.3).

const TYPE = {
  SET_CHUNK_SIZE: 1,
  ABORT: 2,
  ACK: 3,
  USER_CONTROL: 4,
  WINDOW_ACK_SIZE: 5,
  SET_PEER_BANDWIDTH: 6,
  AUDIO: 8,
  VIDEO: 9,
  COMMAND_AMF3: 17,
  DATA_AMF0: 18,
  COMMAND_AMF0: 20,
};

/** One message as bytes: a full header on the first chunk, one-byte headers on the rest. */
function writeMessage({ chunkStreamId, type, streamId = 0, timestamp = 0, payload }, chunkSize) {
  const time = timestamp >>> 0;
  const extended = time >= 0xffffff;
  const head = Buffer.alloc(extended ? 16 : 12);
  head[0] = chunkStreamId;
  head.writeUIntBE(extended ? 0xffffff : time, 1, 3);
  head.writeUIntBE(payload.length, 4, 3);
  head[7] = type;
  head.writeUInt32LE(streamId, 8);
  if (extended) head.writeUInt32BE(time, 12);
  const next = Buffer.alloc(extended ? 5 : 1);
  next[0] = 0xc0 | chunkStreamId;
  // The extended timestamp is repeated on every following chunk of the message.
  if (extended) next.writeUInt32BE(time, 1);
  const parts = [head];
  for (let at = 0; at < payload.length; at += chunkSize) {
    if (at > 0) parts.push(next);
    parts.push(payload.subarray(at, at + chunkSize));
  }
  return Buffer.concat(parts);
}

const MAX_MESSAGE = 16 * 1024 * 1024;

/** Reads chunks as they arrive and calls onMessage for each whole message. */
function createReader(onMessage) {
  let chunkSize = 128;
  let pending = Buffer.alloc(0);
  const streams = new Map();

  /** Takes one chunk from the front of `pending`; false when more bytes are needed. */
  function takeChunk() {
    const b = pending;
    if (b.length < 1) return false;
    const format = b[0] >> 6;
    let id = b[0] & 0x3f;
    let at = 1;
    if (id === 0) {
      if (b.length < 2) return false;
      id = b[1] + 64;
      at = 2;
    } else if (id === 1) {
      if (b.length < 3) return false;
      id = b[2] * 256 + b[1] + 64;
      at = 3;
    }
    const headerSize = [11, 7, 3, 0][format];
    if (b.length < at + headerSize) return false;
    const old = streams.get(id);
    if (!old && format !== 0) throw new Error("The server sent a broken RTMP chunk.");
    const s = old ? { ...old } : { timestamp: 0, delta: 0, length: 0, type: 0, streamId: 0, extended: false, parts: [], got: 0 };
    const starts = s.got === 0;
    let stamp = 0;
    if (format < 3) {
      stamp = b.readUIntBE(at, 3);
      s.extended = stamp === 0xffffff;
      if (format < 2) {
        s.length = b.readUIntBE(at + 3, 3);
        s.type = b[at + 6];
      }
      if (format === 0) s.streamId = b.readUInt32LE(at + 7);
      at += headerSize;
    }
    if (s.extended) {
      if (b.length < at + 4) return false;
      stamp = b.readUInt32BE(at);
      at += 4;
    }
    if (s.length > MAX_MESSAGE) throw new Error("The server sent an RTMP message that is too large.");
    const size = Math.min(chunkSize, s.length - s.got);
    if (b.length < at + size) return false;
    if (starts) {
      if (format === 0) {
        s.timestamp = stamp;
        s.delta = 0;
      } else {
        if (format < 3) s.delta = stamp;
        s.timestamp = (s.timestamp + s.delta) >>> 0;
      }
    }
    s.parts = [...s.parts, b.subarray(at, at + size)];
    s.got += size;
    pending = b.subarray(at + size);
    if (s.got < s.length) {
      streams.set(id, s);
      return true;
    }
    const payload = Buffer.concat(s.parts);
    streams.set(id, { ...s, parts: [], got: 0 });
    if (s.type === TYPE.SET_CHUNK_SIZE && payload.length >= 4) chunkSize = Math.max(1, payload.readUInt32BE(0) & 0x7fffffff);
    else if (s.type === TYPE.ABORT && payload.length >= 4) {
      const other = streams.get(payload.readUInt32BE(0));
      if (other) Object.assign(other, { parts: [], got: 0 });
    } else onMessage({ type: s.type, streamId: s.streamId, timestamp: s.timestamp, payload });
    return true;
  }

  return {
    push(data) {
      pending = pending.length ? Buffer.concat([pending, data]) : data;
      while (takeChunk());
    },
  };
}

module.exports = { TYPE, writeMessage, createReader };
