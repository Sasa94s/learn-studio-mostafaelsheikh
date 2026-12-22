"use strict";

// AMF0, the value format RTMP commands and stream metadata use. Only the types RTMP publishing
// needs: number, boolean, string, object, null, undefined, ECMA array, strict array, date.

function encodeString(value) {
  const body = Buffer.from(value, "utf8");
  if (body.length > 0xffff) {
    const head = Buffer.alloc(5);
    head[0] = 0x0c;
    head.writeUInt32BE(body.length, 1);
    return Buffer.concat([head, body]);
  }
  const head = Buffer.alloc(3);
  head[0] = 0x02;
  head.writeUInt16BE(body.length, 1);
  return Buffer.concat([head, body]);
}

function encodeProperties(object) {
  const parts = [];
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined) continue;
    const name = Buffer.from(key, "utf8");
    const len = Buffer.alloc(2);
    len.writeUInt16BE(name.length, 0);
    parts.push(len, name, encodeValue(value));
  }
  parts.push(Buffer.from([0, 0, 9]));
  return Buffer.concat(parts);
}

function encodeValue(value) {
  if (value === null || value === undefined) return Buffer.from([0x05]);
  if (typeof value === "number") {
    const out = Buffer.alloc(9);
    out.writeDoubleBE(value, 1);
    return out;
  }
  if (typeof value === "boolean") return Buffer.from([0x01, value ? 1 : 0]);
  if (typeof value === "string") return encodeString(value);
  if (typeof value === "object") return Buffer.concat([Buffer.from([0x03]), encodeProperties(value)]);
  throw new Error(`AMF0 cannot carry a ${typeof value}.`);
}

/** Several values one after the other, as in an RTMP command. */
function encode(...values) {
  return Buffer.concat(values.map(encodeValue));
}

/** Metadata is an ECMA array. */
function encodeEcmaArray(object) {
  const head = Buffer.alloc(5);
  head[0] = 0x08;
  head.writeUInt32BE(Object.keys(object).length, 1);
  return Buffer.concat([head, encodeProperties(object)]);
}

const MAX_DEPTH = 16;

function decodeAll(buffer) {
  let at = 0;
  const need = (n) => {
    if (at + n > buffer.length) throw new Error("AMF0 data ended early.");
  };
  const text = (n) => {
    need(n);
    const s = buffer.toString("utf8", at, at + n);
    at += n;
    return s;
  };
  const u16 = () => {
    need(2);
    at += 2;
    return buffer.readUInt16BE(at - 2);
  };
  const u32 = () => {
    need(4);
    at += 4;
    return buffer.readUInt32BE(at - 4);
  };
  const properties = (depth) => {
    const out = Object.create(null);
    for (;;) {
      const key = text(u16());
      need(1);
      if (key === "" && buffer[at] === 0x09) {
        at += 1;
        return out;
      }
      out[key] = value(depth + 1);
    }
  };
  const value = (depth) => {
    if (depth > MAX_DEPTH) throw new Error("AMF0 data is nested too deep.");
    need(1);
    const type = buffer[at++];
    switch (type) {
      case 0x00:
        need(8);
        at += 8;
        return buffer.readDoubleBE(at - 8);
      case 0x01:
        need(1);
        return buffer[at++] !== 0;
      case 0x02:
        return text(u16());
      case 0x03:
        return properties(depth);
      case 0x05:
      case 0x06:
        return null;
      case 0x08:
        u32();
        return properties(depth);
      case 0x0a: {
        const n = u32();
        const list = [];
        for (let i = 0; i < n; i++) list.push(value(depth + 1));
        return list;
      }
      case 0x0b:
        need(10);
        at += 10;
        return buffer.readDoubleBE(at - 10);
      case 0x0c:
        return text(u32());
      default:
        throw new Error(`AMF0 type ${type} is not supported.`);
    }
  };
  const out = [];
  while (at < buffer.length) out.push(value(0));
  return out;
}

module.exports = { encode, encodeEcmaArray, decodeAll };
