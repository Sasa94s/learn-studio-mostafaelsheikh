/**
 * Dropbox with an "App folder" app: files go to Apps/Learn Studio and the studio sees nothing
 * else. Paths below are relative to that folder.
 */

import type { CloudMediaLocation } from "@/types/cloud";
import { CHUNK_BYTES, expectOk, type CloudConnector, type ConnectorContext, type UploadInput } from "../connector";
import { remoteFileName } from "../providers";

const CONTENT = "https://content.dropboxapi.com/2";
const RPC = "https://api.dropboxapi.com/2";
/** /files/upload takes up to 150 MB; larger files use an upload session. */
export const SINGLE_UPLOAD_MAX = 150 * 1024 * 1024;

/** Dropbox-API-Arg must be ASCII: non-ASCII characters are escaped as \uXXXX. */
export function dropboxArg(value: unknown): string {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

export function dropboxConnector(ctx: ConnectorContext): CloudConnector {
  const auth = async () => ({ authorization: `Bearer ${await ctx.accessToken()}` });

  return {
    async upload({ blob, sha256, mimeType }: UploadInput) {
      const path = `/media/${remoteFileName(sha256, mimeType)}`;
      const commit = { path, mode: "overwrite", mute: true, autorename: false };
      let result: { id: string; path_display?: string };
      if (blob.size <= SINGLE_UPLOAD_MAX) {
        const res = await expectOk(
          await ctx.fetchImpl(`${CONTENT}/files/upload`, {
            method: "POST",
            headers: { ...(await auth()), "content-type": "application/octet-stream", "dropbox-api-arg": dropboxArg(commit) },
            body: blob,
          }),
          "Dropbox upload"
        );
        result = await res.json();
      } else {
        const start = await expectOk(
          await ctx.fetchImpl(`${CONTENT}/files/upload_session/start`, {
            method: "POST",
            headers: { ...(await auth()), "content-type": "application/octet-stream", "dropbox-api-arg": dropboxArg({ close: false }) },
            body: blob.slice(0, CHUNK_BYTES),
          }),
          "Dropbox upload session"
        );
        const { session_id } = (await start.json()) as { session_id: string };
        let offset = Math.min(CHUNK_BYTES, blob.size);
        while (blob.size - offset > CHUNK_BYTES) {
          await expectOk(
            await ctx.fetchImpl(`${CONTENT}/files/upload_session/append_v2`, {
              method: "POST",
              headers: {
                ...(await auth()),
                "content-type": "application/octet-stream",
                "dropbox-api-arg": dropboxArg({ cursor: { session_id, offset }, close: false }),
              },
              body: blob.slice(offset, offset + CHUNK_BYTES),
            }),
            "Dropbox upload"
          );
          offset += CHUNK_BYTES;
        }
        const finish = await expectOk(
          await ctx.fetchImpl(`${CONTENT}/files/upload_session/finish`, {
            method: "POST",
            headers: {
              ...(await auth()),
              "content-type": "application/octet-stream",
              "dropbox-api-arg": dropboxArg({ cursor: { session_id, offset }, commit }),
            },
            body: blob.slice(offset),
          }),
          "Dropbox upload"
        );
        result = await finish.json();
      }
      return { remoteId: path, remotePath: `Apps/Learn Studio${result.path_display || path}` };
    },

    async putNamed(name: string, blob: Blob) {
      if (blob.size > SINGLE_UPLOAD_MAX) throw new Error("This backup is too large for one Dropbox upload.");
      const path = `/backups/${name}`;
      const res = await expectOk(
        await ctx.fetchImpl(`${CONTENT}/files/upload`, {
          method: "POST",
          headers: { ...(await auth()), "content-type": "application/octet-stream", "dropbox-api-arg": dropboxArg({ path, mode: "overwrite", mute: true, autorename: false }) },
          body: blob,
        }),
        "Dropbox backup"
      );
      const json = (await res.json()) as { path_display?: string };
      return { remoteId: path, remotePath: `Apps/Learn Studio${json.path_display || path}` };
    },

    async getNamed(name: string) {
      const res = await ctx.fetchImpl(`${CONTENT}/files/download`, {
        method: "POST",
        headers: { ...(await auth()), "dropbox-api-arg": dropboxArg({ path: `/backups/${name}` }) },
      });
      // 409: no file at that path.
      if (res.status === 409) return null;
      return (await expectOk(res, "Dropbox backup download")).blob();
    },

    async download(location: CloudMediaLocation) {
      const res = await expectOk(
        await ctx.fetchImpl(`${CONTENT}/files/download`, {
          method: "POST",
          headers: { ...(await auth()), "dropbox-api-arg": dropboxArg({ path: location.remoteId }) },
        }),
        "Dropbox download"
      );
      return res.blob();
    },

    async remove(location: CloudMediaLocation) {
      const res = await ctx.fetchImpl(`${RPC}/files/delete_v2`, {
        method: "POST",
        headers: { ...(await auth()), "content-type": "application/json" },
        body: JSON.stringify({ path: location.remoteId }),
      });
      // 409 path/not_found: already gone.
      if (res.status !== 409) await expectOk(res, "Dropbox delete");
    },

    async check() {
      const res = await expectOk(
        await ctx.fetchImpl(`${RPC}/users/get_current_account`, { method: "POST", headers: await auth() }),
        "Dropbox check"
      );
      const json = (await res.json()) as { email?: string };
      return { account: json.email };
    },
  };
}
