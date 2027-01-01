/**
 * OneDrive through Microsoft Graph, in the app's own folder (Apps/Learn Studio) with the
 * Files.ReadWrite.AppFolder permission: the studio cannot see the rest of the user's OneDrive.
 */

import type { CloudMediaLocation } from "@/types/cloud";
import { CHUNK_BYTES, expectOk, type CloudConnector, type ConnectorContext, type UploadInput } from "../connector";
import { remoteFileName } from "../providers";

const GRAPH = "https://graph.microsoft.com/v1.0";
/** Graph's simple upload is for small files; anything larger goes through an upload session. */
export const SIMPLE_UPLOAD_MAX = 4 * 1024 * 1024;

export function oneDriveConnector(ctx: ConnectorContext): CloudConnector {
  const auth = async () => ({ authorization: `Bearer ${await ctx.accessToken()}` });

  return {
    async upload({ blob, sha256, mimeType }: UploadInput) {
      const name = remoteFileName(sha256, mimeType);
      const itemPath = `${GRAPH}/me/drive/special/approot:/media/${name}:`;
      let item: { id: string };
      if (blob.size <= SIMPLE_UPLOAD_MAX) {
        const res = await expectOk(
          await ctx.fetchImpl(`${itemPath}/content?@microsoft.graph.conflictBehavior=replace`, {
            method: "PUT",
            headers: { ...(await auth()), "content-type": mimeType || "application/octet-stream" },
            body: blob,
          }),
          "OneDrive upload"
        );
        item = await res.json();
      } else {
        const session = await expectOk(
          await ctx.fetchImpl(`${itemPath}/createUploadSession`, {
            method: "POST",
            headers: { ...(await auth()), "content-type": "application/json" },
            body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace", name } }),
          }),
          "OneDrive upload session"
        );
        const { uploadUrl } = (await session.json()) as { uploadUrl: string };
        let last: Response | null = null;
        for (let start = 0; start < blob.size; start += CHUNK_BYTES) {
          const end = Math.min(start + CHUNK_BYTES, blob.size);
          // The upload URL is pre-authorized: Graph refuses an Authorization header on it.
          last = await expectOk(
            await ctx.fetchImpl(uploadUrl, {
              method: "PUT",
              headers: { "content-range": `bytes ${start}-${end - 1}/${blob.size}` },
              body: blob.slice(start, end),
            }),
            "OneDrive upload"
          );
        }
        item = (await last!.json()) as { id: string };
      }
      return { remoteId: item.id, remotePath: `Apps/Learn Studio/media/${name}` };
    },

    async putNamed(name: string, blob: Blob, mimeType: string) {
      if (blob.size > SIMPLE_UPLOAD_MAX) throw new Error("This backup is too large for one OneDrive upload.");
      const res = await expectOk(
        await ctx.fetchImpl(`${GRAPH}/me/drive/special/approot:/backups/${name}:/content?@microsoft.graph.conflictBehavior=replace`, {
          method: "PUT",
          headers: { ...(await auth()), "content-type": mimeType || "application/octet-stream" },
          body: blob,
        }),
        "OneDrive backup"
      );
      const item = (await res.json()) as { id: string };
      return { remoteId: item.id, remotePath: `Apps/Learn Studio/backups/${name}` };
    },

    async getNamed(name: string) {
      const res = await ctx.fetchImpl(`${GRAPH}/me/drive/special/approot:/backups/${name}:/content`, { headers: await auth() });
      if (res.status === 404) return null;
      return (await expectOk(res, "OneDrive backup download")).blob();
    },

    async download(location: CloudMediaLocation) {
      const res = await expectOk(
        await ctx.fetchImpl(`${GRAPH}/me/drive/items/${encodeURIComponent(location.remoteId)}/content`, { headers: await auth() }),
        "OneDrive download"
      );
      return res.blob();
    },

    async remove(location: CloudMediaLocation) {
      const res = await ctx.fetchImpl(`${GRAPH}/me/drive/items/${encodeURIComponent(location.remoteId)}`, {
        method: "DELETE",
        headers: await auth(),
      });
      if (res.status !== 404) await expectOk(res, "OneDrive delete");
    },

    async check() {
      const res = await expectOk(await ctx.fetchImpl(`${GRAPH}/me/drive/special/approot`, { headers: await auth() }), "OneDrive check");
      const me = await ctx.fetchImpl(`${GRAPH}/me?$select=userPrincipalName,mail`, { headers: await auth() });
      await res.body?.cancel();
      if (!me.ok) return {};
      const json = (await me.json()) as { mail?: string; userPrincipalName?: string };
      return { account: json.mail || json.userPrincipalName };
    },
  };
}
