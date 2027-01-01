/**
 * Any S3-compatible store: Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO and others.
 * Requests are signed on the device (SigV4). The bucket needs a CORS rule that allows the
 * studio's origin (docs/Cloud-Storage.md).
 */

import type { CloudMediaLocation, S3Connection } from "@/types/cloud";
import { expectOk, type CloudConnector, type ConnectorContext, type UploadInput } from "../connector";
import { remoteFileName } from "../providers";
import { sha256OfBlob } from "../crypto";
import { EMPTY_SHA256, encodeS3Path, signRequest } from "../sigv4";

export function normalizePrefix(prefix: string): string {
  const p = prefix.trim().replace(/^\/+/, "");
  return p === "" || p.endsWith("/") ? p : `${p}/`;
}

/** The object URL for a key, path-style or virtual-hosted. */
export function objectUrl(conn: Pick<S3Connection, "endpoint" | "bucket" | "pathStyle">, key: string): string {
  const endpoint = new URL(conn.endpoint);
  const base = endpoint.origin;
  if (conn.pathStyle) return `${base}/${encodeS3Path(conn.bucket)}/${encodeS3Path(key)}`;
  return `${endpoint.protocol}//${conn.bucket}.${endpoint.host}/${encodeS3Path(key)}`;
}

export function s3Connector(conn: S3Connection, ctx: ConnectorContext): CloudConnector {
  const creds = { accessKeyId: conn.accessKeyId, secretAccessKey: conn.secretAccessKey, sessionToken: conn.sessionToken || undefined };

  async function send(method: string, url: string, payloadHash: string, extra: Record<string, string> = {}, body?: Blob) {
    const headers = await signRequest(creds, { method, url, region: conn.region || "auto", payloadHash, headers: extra });
    return ctx.fetchImpl(url, { method, headers, body });
  }

  return {
    async upload({ blob, sha256, mimeType }: UploadInput) {
      const key = `${normalizePrefix(conn.prefix)}media/${remoteFileName(sha256, mimeType)}`;
      // The body's SHA-256 is already known, so the payload is signed, not UNSIGNED-PAYLOAD.
      await expectOk(
        await send("PUT", objectUrl(conn, key), sha256, { "content-type": mimeType || "application/octet-stream" }, blob),
        "S3 upload"
      );
      return { remoteId: key, remotePath: `${conn.bucket}/${key}` };
    },

    async putNamed(name: string, blob: Blob, mimeType: string) {
      const key = `${normalizePrefix(conn.prefix)}backups/${name}`;
      const sha256 = await sha256OfBlob(blob);
      await expectOk(await send("PUT", objectUrl(conn, key), sha256, { "content-type": mimeType || "application/octet-stream" }, blob), "S3 backup");
      return { remoteId: key, remotePath: `${conn.bucket}/${key}` };
    },

    async getNamed(name: string) {
      const res = await send("GET", objectUrl(conn, `${normalizePrefix(conn.prefix)}backups/${name}`), EMPTY_SHA256);
      if (res.status === 404) return null;
      return (await expectOk(res, "S3 backup download")).blob();
    },

    async download(location: CloudMediaLocation) {
      const res = await expectOk(await send("GET", objectUrl(conn, location.remoteId), EMPTY_SHA256), "S3 download");
      return res.blob();
    },

    async remove(location: CloudMediaLocation) {
      const res = await send("DELETE", objectUrl(conn, location.remoteId), EMPTY_SHA256);
      if (res.status !== 404) await expectOk(res, "S3 delete");
    },

    async check() {
      // A HEAD on a key that may not exist: 200 or 404 both prove the keys and CORS work.
      const res = await send("HEAD", objectUrl(conn, `${normalizePrefix(conn.prefix)}media/.learn-studio-check`), EMPTY_SHA256);
      if (res.status !== 404) await expectOk(res, "S3 check");
      return { account: `${conn.bucket} (${new URL(conn.endpoint).host})` };
    },
  };
}
