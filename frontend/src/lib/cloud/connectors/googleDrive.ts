/**
 * Google Drive with the drive.file scope: the studio sees only the files it made, kept in a
 * "Learn Studio" folder it creates. Each file carries its SHA-256 in appProperties.
 */

import type { CloudMediaLocation, OAuthConnection } from "@/types/cloud";
import { CHUNK_BYTES, expectOk, type CloudConnector, type ConnectorContext, type UploadInput } from "../connector";
import { remoteFileName } from "../providers";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
export const FOLDER_NAME = "Learn Studio";
export const MULTIPART_MAX = 5 * 1024 * 1024;

export function googleDriveConnector(connection: OAuthConnection, ctx: ConnectorContext): CloudConnector {
  const auth = async () => ({ authorization: `Bearer ${await ctx.accessToken()}` });
  let folderId = connection.folderId;

  async function findExisting(name: string, parent: string): Promise<string | null> {
    const q = `name = '${name}' and '${parent}' in parents and trashed = false`;
    const res = await expectOk(
      await ctx.fetchImpl(`${API}/files?fields=files(id)&q=${encodeURIComponent(q)}`, { headers: await auth() }),
      "Google Drive search"
    );
    const json = (await res.json()) as { files?: { id: string }[] };
    return json.files?.[0]?.id ?? null;
  }

  async function ensureFolder(): Promise<string> {
    if (folderId) return folderId;
    const created = await expectOk(
      await ctx.fetchImpl(`${API}/files?fields=id`, {
        method: "POST",
        headers: { ...(await auth()), "content-type": "application/json" },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder", appProperties: { learnStudio: "media" } }),
      }),
      "Google Drive folder"
    );
    folderId = ((await created.json()) as { id: string }).id;
    await ctx.update({ folderId } as Partial<OAuthConnection>);
    return folderId;
  }

  return {
    async upload({ blob, sha256, mimeType }: UploadInput) {
      const parent = await ensureFolder();
      const name = remoteFileName(sha256, mimeType);
      // Content-addressed: the same file is already there, so keep it.
      const existing = await findExisting(name, parent);
      if (existing) return { remoteId: existing, remotePath: `${FOLDER_NAME}/${name}` };
      const metadata = { name, parents: [parent], mimeType, appProperties: { sha256, learnStudio: "media" } };
      let id: string;
      if (blob.size <= MULTIPART_MAX) {
        const boundary = `learnstudio${sha256.slice(0, 16)}`;
        const body = new Blob([
          `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
          `--${boundary}\r\ncontent-type: ${mimeType || "application/octet-stream"}\r\n\r\n`,
          blob,
          `\r\n--${boundary}--`,
        ]);
        const res = await expectOk(
          await ctx.fetchImpl(`${UPLOAD}?uploadType=multipart&fields=id`, {
            method: "POST",
            headers: { ...(await auth()), "content-type": `multipart/related; boundary=${boundary}` },
            body,
          }),
          "Google Drive upload"
        );
        id = ((await res.json()) as { id: string }).id;
      } else {
        const start = await expectOk(
          await ctx.fetchImpl(`${UPLOAD}?uploadType=resumable&fields=id`, {
            method: "POST",
            headers: {
              ...(await auth()),
              "content-type": "application/json; charset=UTF-8",
              "x-upload-content-type": mimeType || "application/octet-stream",
              "x-upload-content-length": String(blob.size),
            },
            body: JSON.stringify(metadata),
          }),
          "Google Drive upload session"
        );
        const sessionUrl = start.headers.get("location");
        if (!sessionUrl) throw new Error("Google Drive did not return an upload session.");
        let last: Response | null = null;
        for (let offset = 0; offset < blob.size; offset += CHUNK_BYTES) {
          const end = Math.min(offset + CHUNK_BYTES, blob.size);
          last = await ctx.fetchImpl(sessionUrl, {
            method: "PUT",
            headers: { "content-range": `bytes ${offset}-${end - 1}/${blob.size}` },
            body: blob.slice(offset, end),
          });
          // 308 means "keep going"; the last chunk answers 200 or 201 with the file.
          if (last.status !== 308) await expectOk(last, "Google Drive upload");
        }
        id = ((await last!.json()) as { id: string }).id;
      }
      return { remoteId: id, remotePath: `${FOLDER_NAME}/${name}` };
    },

    async putNamed(name: string, blob: Blob, mimeType: string) {
      const parent = await ensureFolder();
      const existing = await findExisting(name, parent);
      if (existing) {
        const res = await expectOk(
          await ctx.fetchImpl(`${UPLOAD}/${encodeURIComponent(existing)}?uploadType=media&fields=id`, {
            method: "PATCH",
            headers: { ...(await auth()), "content-type": mimeType || "application/octet-stream" },
            body: blob,
          }),
          "Google Drive backup"
        );
        return { remoteId: ((await res.json()) as { id: string }).id, remotePath: `${FOLDER_NAME}/${name}` };
      }
      const metadata = { name, parents: [parent], mimeType, appProperties: { learnStudio: "backup" } };
      const boundary = `learnstudiobackup${name.slice(0, 12)}`;
      const body = new Blob([
        `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
        `--${boundary}\r\ncontent-type: ${mimeType || "application/octet-stream"}\r\n\r\n`,
        blob,
        `\r\n--${boundary}--`,
      ]);
      const res = await expectOk(
        await ctx.fetchImpl(`${UPLOAD}?uploadType=multipart&fields=id`, {
          method: "POST",
          headers: { ...(await auth()), "content-type": `multipart/related; boundary=${boundary}` },
          body,
        }),
        "Google Drive backup"
      );
      return { remoteId: ((await res.json()) as { id: string }).id, remotePath: `${FOLDER_NAME}/${name}` };
    },

    async getNamed(name: string) {
      // Nothing was ever saved when the studio has no folder yet.
      if (!folderId) return null;
      const id = await findExisting(name, folderId);
      if (!id) return null;
      return (await expectOk(await ctx.fetchImpl(`${API}/files/${encodeURIComponent(id)}?alt=media`, { headers: await auth() }), "Google Drive backup download")).blob();
    },

    async download(location: CloudMediaLocation) {
      const res = await expectOk(
        await ctx.fetchImpl(`${API}/files/${encodeURIComponent(location.remoteId)}?alt=media`, { headers: await auth() }),
        "Google Drive download"
      );
      return res.blob();
    },

    async remove(location: CloudMediaLocation) {
      const res = await ctx.fetchImpl(`${API}/files/${encodeURIComponent(location.remoteId)}`, { method: "DELETE", headers: await auth() });
      if (res.status !== 404) await expectOk(res, "Google Drive delete");
    },

    async check() {
      const res = await expectOk(await ctx.fetchImpl(`${API}/about?fields=user(emailAddress)`, { headers: await auth() }), "Google Drive check");
      const json = (await res.json()) as { user?: { emailAddress?: string } };
      return { account: json.user?.emailAddress };
    },
  };
}
