/**
 * Named backup files (putNamed / getNamed) on each connector, against fetch stand-ins that answer
 * the way each provider's API does for these calls. No real account is used anywhere here.
 */
import { describe, expect, it } from "vitest";
import type { ConnectorContext } from "./connector";
import type { OAuthConnection, S3Connection, WebDavConnection } from "@/types/cloud";
import { dropboxConnector } from "./connectors/dropbox";
import { oneDriveConnector } from "./connectors/onedrive";
import { googleDriveConnector } from "./connectors/googleDrive";
import { s3Connector } from "./connectors/s3";
import { webDavConnector } from "./connectors/webdav";

const text = (b: Blob) => b.text();
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

function ctxWith(fetchImpl: typeof fetch): ConnectorContext {
  return { fetchImpl, accessToken: async () => "token", update: async () => {} };
}

describe("Dropbox named file", () => {
  it("saves under /backups and reads it back; a missing file reads as null", async () => {
    const files = new Map<string, Blob>();
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      const arg = JSON.parse((init.headers as Record<string, string>)["dropbox-api-arg"]);
      if (url.endsWith("/files/upload")) {
        files.set(arg.path, init.body as Blob);
        return json({ path_display: arg.path });
      }
      if (url.endsWith("/files/download")) {
        const f = files.get(arg.path);
        return f ? new Response(f) : new Response("{}", { status: 409 });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;
    const c = dropboxConnector(ctxWith(fetchImpl));
    const r = await c.putNamed!("series-a.json", new Blob(["[]"]), "application/json");
    expect(r.remoteId).toBe("/backups/series-a.json");
    expect(await text((await c.getNamed!("series-a.json"))!)).toBe("[]");
    expect(await c.getNamed!("series-missing.json")).toBeNull();
  });
});

describe("OneDrive named file", () => {
  it("writes under approot/backups, replacing, and reads a missing one as null", async () => {
    const files = new Map<string, Blob>();
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      const m = url.match(/approot:\/backups\/([^:]+):\/content/);
      if (!m) throw new Error(`unexpected ${url}`);
      if (init.method === "PUT") {
        files.set(m[1], init.body as Blob);
        return json({ id: `item-${m[1]}` });
      }
      const f = files.get(m[1]);
      return f ? new Response(f) : new Response("", { status: 404 });
    }) as typeof fetch;
    const c = oneDriveConnector(ctxWith(fetchImpl));
    expect((await c.putNamed!("series-b.json", new Blob(["x"]), "application/json")).remoteId).toBe("item-series-b.json");
    expect(await text((await c.getNamed!("series-b.json"))!)).toBe("x");
    expect(await c.getNamed!("series-none.json")).toBeNull();
  });
});

describe("WebDAV named file", () => {
  it("makes the folders, writes under backups, and reads a missing one as null", async () => {
    const files = new Map<string, Blob>();
    const made: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      if (init.method === "MKCOL") {
        made.push(url);
        return new Response("", { status: 201 });
      }
      if (init.method === "PUT") {
        files.set(url, init.body as Blob);
        return new Response("", { status: 201 });
      }
      const f = files.get(url);
      return f ? new Response(f) : new Response("", { status: 404 });
    }) as typeof fetch;
    const conn = { id: "w", provider: "webdav", baseUrl: "https://dav.example/remote/", username: "u", password: "p" } as WebDavConnection;
    const c = webDavConnector(conn, ctxWith(fetchImpl));
    const r = await c.putNamed!("series-c.json", new Blob(["y"]), "application/json");
    expect(r.remoteId).toBe("https://dav.example/remote/Learn%20Studio/backups/series-c.json");
    expect(made[1]).toMatch(/\/Learn%20Studio\/backups\/$/);
    expect(made.length).toBe(2);
    expect(await text((await c.getNamed!("series-c.json"))!)).toBe("y");
    expect(await c.getNamed!("series-none.json")).toBeNull();
  });
});

describe("Google Drive named file", () => {
  it("creates the folder once, then saves by name and updates the same file", async () => {
    const byName = new Map<string, { id: string; blob: Blob }>();
    let next = 0;
    let folderMade = 0;
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      if (url.includes("/upload/drive/v3/files") && method === "POST") {
        // multipart create: the name is inside the metadata part
        const body = (await new Response(init.body as BodyInit).text()) as string;
        const name = /"name":"([^"]+)"/.exec(body)![1];
        const id = `file-${++next}`;
        byName.set(name, { id, blob: new Blob([body]) });
        return json({ id });
      }
      if (url.includes("/upload/drive/v3/files/") && method === "PATCH") {
        const id = decodeURIComponent(url.split("/files/")[1].split("?")[0]);
        for (const v of byName.values()) if (v.id === id) v.blob = init.body as Blob;
        return json({ id });
      }
      if (url.includes("/drive/v3/files?") && method === "GET") {
        const q = decodeURIComponent(url.split("q=")[1]);
        const name = /name = '([^']+)'/.exec(q)![1];
        const hit = byName.get(name);
        return json({ files: hit ? [{ id: hit.id }] : [] });
      }
      if (url.endsWith("/drive/v3/files?fields=id") && method === "POST") {
        folderMade++;
        return json({ id: "folder-1" });
      }
      if (url.includes("alt=media")) {
        const id = decodeURIComponent(url.split("/files/")[1].split("?")[0]);
        const hit = [...byName.values()].find((v) => v.id === id);
        return hit ? new Response(hit.blob) : new Response("", { status: 404 });
      }
      throw new Error(`unexpected ${method} ${url}`);
    }) as typeof fetch;
    const conn = { id: "g", provider: "google-drive", label: "", tokens: {} } as unknown as OAuthConnection;
    const c = googleDriveConnector(conn, ctxWith(fetchImpl));
    expect(await c.getNamed!("series-g.json")).toBeNull(); // no folder yet: nothing to read, no folder made
    expect(folderMade).toBe(0);
    await c.putNamed!("series-g.json", new Blob(["first"]), "application/json");
    await c.putNamed!("series-g.json", new Blob(["second"]), "application/json");
    expect(folderMade).toBe(1);
    expect(byName.size).toBe(1);
    expect(await text((await c.getNamed!("series-g.json"))!)).toBe("second");
    expect(await c.getNamed!("series-other.json")).toBeNull();
  });
});

describe("S3 named file", () => {
  it("writes under backups/ and reads a missing key as null", async () => {
    const objects = new Map<string, Blob>();
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      const key = new URL(url).pathname.replace(/^\/bucket\//, "");
      if (init.method === "PUT") {
        objects.set(key, init.body as Blob);
        return new Response("", { status: 200 });
      }
      const f = objects.get(key);
      return f ? new Response(f) : new Response("", { status: 404 });
    }) as typeof fetch;
    const conn = {
      id: "s",
      provider: "s3",
      endpoint: "https://s3.example.com",
      bucket: "bucket",
      pathStyle: true,
      region: "auto",
      prefix: "studio/",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
    } as unknown as S3Connection;
    const c = s3Connector(conn, ctxWith(fetchImpl));
    const r = await c.putNamed!("series-s.json", new Blob(["s3"]), "application/json");
    expect(r.remoteId).toBe("studio/backups/series-s.json");
    expect(await text((await c.getNamed!("series-s.json"))!)).toBe("s3");
    expect(await c.getNamed!("series-none.json")).toBeNull();
  });
});
