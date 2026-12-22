"use strict";

const crypto = require("node:crypto");
const { call } = require("./http");

/**
 * Instagram fetches pictures from a public address and has no way to receive the file itself. The
 * picture is lent to it from the user's own cloud (an S3-compatible store or Dropbox, linked in
 * Cloud storage) under a random name, through a link that ends within hours, and deleted after.
 */

const LINK_SECONDS = 3600;
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
const sha = (data) => crypto.createHash("sha256").update(data).digest("hex");
const encode = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encodePath = (p) => p.split("/").map(encode).join("/");

/** A presigned S3 URL (SigV4 in the query): it carries no key and works for one method on one file. */
function presign(conn, method, key, now = new Date(), seconds = LINK_SECONDS) {
  const endpoint = new URL(conn.endpoint);
  const host = conn.pathStyle ? endpoint.host : `${conn.bucket}.${endpoint.host}`;
  const path = conn.pathStyle ? `/${encode(conn.bucket)}/${encodePath(key)}` : `/${encodePath(key)}`;
  const long = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = long.slice(0, 8);
  const region = conn.region || "auto";
  const scope = `${day}/${region}/s3/aws4_request`;
  const params = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${conn.accessKeyId}/${scope}`,
    "X-Amz-Date": long,
    "X-Amz-Expires": String(seconds),
    "X-Amz-SignedHeaders": "host",
    ...(conn.sessionToken ? { "X-Amz-Security-Token": conn.sessionToken } : {}),
  };
  const query = Object.keys(params).sort().map((k) => `${encode(k)}=${encode(params[k])}`).join("&");
  const canonical = [method, path, query, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", long, scope, sha(canonical)].join("\n");
  const signing = ["s3", "aws4_request"].reduce(hmac, hmac(hmac(`AWS4${conn.secretAccessKey}`, day), region));
  return `${endpoint.protocol}//${host}${path}?${query}&X-Amz-Signature=${crypto.createHmac("sha256", signing).update(toSign).digest("hex")}`;
}

async function lendFromS3(conn, file, name, fetch) {
  const prefix = String(conn.prefix || "").trim().replace(/^\/+|\/+$/g, "");
  const key = `${prefix ? `${prefix}/` : ""}social-temp/${name}`;
  await call(fetch, "Cloud upload for Instagram", presign(conn, "PUT", key), { method: "PUT", body: file });
  return { url: presign(conn, "GET", key), remove: () => call(fetch, "Cloud clean-up", presign(conn, "DELETE", key), { method: "DELETE" }) };
}

async function lendFromDropbox(token, file, name, fetch) {
  const path = `/social-temp/${name}`;
  const auth = { authorization: `Bearer ${token}` };
  const rpc = (route) => call(fetch, "Dropbox", `https://api.dropboxapi.com/2/files/${route}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ path }) });
  await call(fetch, "Cloud upload for Instagram", "https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: { ...auth, "content-type": "application/octet-stream", "dropbox-api-arg": JSON.stringify({ path, mode: "overwrite", mute: true }) },
    body: file,
  });
  const { json } = await rpc("get_temporary_link");
  if (!json || typeof json.link !== "string") throw new Error("Dropbox gave no link for the picture.");
  return { url: json.link, remove: () => rpc("delete_v2") };
}

/** Puts a picture at a public address for a short while. `remove` takes it down. */
async function lend({ connection, dropboxToken, file, ext, fetch }) {
  if (!connection) throw new Error("Instagram pictures need a linked cloud. Pick one in Publish → Accounts.");
  const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  if (connection.provider === "s3") return lendFromS3(connection, file, name, fetch);
  if (connection.provider === "dropbox") return lendFromDropbox(await dropboxToken(connection), file, name, fetch);
  throw new Error("Instagram pictures can go through an S3-compatible store or Dropbox only.");
}

module.exports = { LINK_SECONDS, presign, lend };
