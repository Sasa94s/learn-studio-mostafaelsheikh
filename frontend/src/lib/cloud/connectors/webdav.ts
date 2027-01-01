/**
 * Any WebDAV server: Nextcloud, ownCloud, pCloud, Box, a Synology or other NAS. Files go to
 * <base>/Learn Studio/media/. The server must allow the studio's origin (CORS) when used from
 * the website.
 */

import type { CloudMediaLocation, WebDavConnection } from "@/types/cloud";
import { CloudRequestError, expectOk, type CloudConnector, type ConnectorContext, type UploadInput } from "../connector";
import { remoteFileName } from "../providers";

export const WEBDAV_FOLDER = "Learn Studio";

export function davUrl(baseUrl: string, ...segments: string[]): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return base + segments.map(encodeURIComponent).join("/");
}

function basicAuth(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `Basic ${btoa(bin)}`;
}

export function webDavConnector(conn: WebDavConnection, ctx: ConnectorContext): CloudConnector {
  const headers = () => ({ authorization: basicAuth(conn.username, conn.password) });

  async function mkcol(url: string) {
    const res = await ctx.fetchImpl(`${url}/`, { method: "MKCOL", headers: headers() });
    // 201 created; 405 already exists (some servers answer 301 or 409 for an existing folder).
    if (![201, 301, 405].includes(res.status)) await expectOk(res, "WebDAV folder");
  }

  return {
    async upload({ blob, sha256, mimeType }: UploadInput) {
      await mkcol(davUrl(conn.baseUrl, WEBDAV_FOLDER));
      await mkcol(davUrl(conn.baseUrl, WEBDAV_FOLDER, "media"));
      const name = remoteFileName(sha256, mimeType);
      const url = davUrl(conn.baseUrl, WEBDAV_FOLDER, "media", name);
      await expectOk(
        await ctx.fetchImpl(url, { method: "PUT", headers: { ...headers(), "content-type": mimeType || "application/octet-stream" }, body: blob }),
        "WebDAV upload"
      );
      return { remoteId: url, remotePath: `${WEBDAV_FOLDER}/media/${name}` };
    },

    async putNamed(name: string, blob: Blob, mimeType: string) {
      await mkcol(davUrl(conn.baseUrl, WEBDAV_FOLDER));
      await mkcol(davUrl(conn.baseUrl, WEBDAV_FOLDER, "backups"));
      const url = davUrl(conn.baseUrl, WEBDAV_FOLDER, "backups", name);
      await expectOk(await ctx.fetchImpl(url, { method: "PUT", headers: { ...headers(), "content-type": mimeType || "application/octet-stream" }, body: blob }), "WebDAV backup");
      return { remoteId: url, remotePath: `${WEBDAV_FOLDER}/backups/${name}` };
    },

    async getNamed(name: string) {
      const res = await ctx.fetchImpl(davUrl(conn.baseUrl, WEBDAV_FOLDER, "backups", name), { headers: headers() });
      if (res.status === 404) return null;
      return (await expectOk(res, "WebDAV backup download")).blob();
    },

    async download(location: CloudMediaLocation) {
      if (!location.remoteId.startsWith(conn.baseUrl)) throw new CloudRequestError("This copy is not under the connection's folder.", 400);
      const res = await expectOk(await ctx.fetchImpl(location.remoteId, { headers: headers() }), "WebDAV download");
      return res.blob();
    },

    async remove(location: CloudMediaLocation) {
      if (!location.remoteId.startsWith(conn.baseUrl)) throw new CloudRequestError("This copy is not under the connection's folder.", 400);
      const res = await ctx.fetchImpl(location.remoteId, { method: "DELETE", headers: headers() });
      if (res.status !== 404) await expectOk(res, "WebDAV delete");
    },

    async check() {
      const res = await ctx.fetchImpl(conn.baseUrl, { method: "PROPFIND", headers: { ...headers(), depth: "0" } });
      if (res.status !== 207) await expectOk(res, "WebDAV check");
      return { account: `${conn.username} @ ${new URL(conn.baseUrl).host}` };
    },
  };
}
