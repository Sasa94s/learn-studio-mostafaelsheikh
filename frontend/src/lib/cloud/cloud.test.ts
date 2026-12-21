import { describe, expect, it } from "vitest";
import type { CloudConnection, OAuthConnection, S3Connection, WebDavConnection } from "@/types/cloud";
import type { DesktopBridge } from "@/lib/desktop";
import { base64url, createPkce, sha256Bytes, sha256Hex } from "./crypto";
import { signRequest, EMPTY_SHA256 } from "./sigv4";
import { buildAuthorizeUrl, ensureAccessToken, exchangeCode, NeedsReconnectError, parseCallback } from "./oauth";
import { extensionFor, oauthClientIds, remoteFileName } from "./providers";
import { ConnectionStore, describeConnection, isAllowedServerUrl, localStorageStore, parseConnections } from "./connectionStore";
import { LocationStore, addLocation, forgetConnection, parseLocationIndex, removeLocation } from "./mediaLocations";
import { HashMismatchError, disconnect, openFromCloud, removeFromCloud, saveInCloud, type CloudStorageDeps } from "./cloudStorage";
import { dropboxArg } from "./connectors/dropbox";
import { objectUrl, normalizePrefix } from "./connectors/s3";
import { davUrl } from "./connectors/webdav";
import { CHUNK_BYTES } from "./connector";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: BodyInit | null | undefined;
}

/** A fetch that records calls and answers from a list of handlers. */
function fakeFetch(handler: (call: Call, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const call = { url: String(input), method: init?.method ?? "GET", headers, body: init?.body };
    calls.push(call);
    return handler(call, calls.length - 1);
  }) as typeof fetch;
  return { impl, calls };
}

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", ...headers } });

const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);

async function fileOf(text: string, type = "video/mp4") {
  const blob = new Blob([text], { type });
  return { blob, ref: { sha256: await sha256Hex(text), mimeType: type } };
}

function deps(connections: CloudConnection[], fetchImpl: typeof fetch, extra: Partial<CloudStorageDeps> = {}): CloudStorageDeps {
  const store = localStorageStore(memoryStorage());
  void store.set("me_learn_studio_cloud_connections_v1", JSON.stringify(connections));
  return {
    connections: new ConnectionStore(store),
    locations: new LocationStore(memoryStorage()),
    fetchImpl,
    bridge: null,
    clientIds: { onedrive: "ms-client", "google-drive": "g-client", dropbox: "db-key" },
    now: () => NOW,
    ...extra,
  };
}

const oauth = (provider: OAuthConnection["provider"], over: Partial<OAuthConnection> = {}): OAuthConnection => ({
  id: `c-${provider}`,
  provider,
  label: provider,
  createdAt: "2026-12-21T00:00:00.000Z",
  tokens: { accessToken: "AT", refreshToken: "RT", expiresAt: NOW + 3_600_000 },
  ...over,
});

const s3: S3Connection = {
  id: "c-s3",
  provider: "s3",
  label: "R2",
  createdAt: "2026-12-21T00:00:00.000Z",
  endpoint: "https://acct.r2.cloudflarestorage.com",
  region: "auto",
  bucket: "media",
  prefix: "learn-studio",
  accessKeyId: "AKID",
  secretAccessKey: "SECRET",
  pathStyle: true,
};

const dav: WebDavConnection = {
  id: "c-dav",
  provider: "webdav",
  label: "Nextcloud",
  createdAt: "2026-12-21T00:00:00.000Z",
  baseUrl: "https://cloud.example.com/remote.php/dav/files/me/",
  username: "me",
  password: "pw",
};

describe("crypto helpers", () => {
  it("hashes like the standard SHA-256", async () => {
    expect(await sha256Hex("")).toBe(EMPTY_SHA256);
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("makes an S256 PKCE pair", async () => {
    const { verifier, challenge } = await createPkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(base64url(await sha256Bytes(verifier)));
  });
});

describe("SigV4", () => {
  it("matches AWS's published GET Object example", async () => {
    const headers = await signRequest(
      { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" },
      {
        method: "GET",
        url: "https://examplebucket.s3.amazonaws.com/test.txt",
        region: "us-east-1",
        payloadHash: EMPTY_SHA256,
        headers: { range: "bytes=0-9" },
        date: new Date(Date.UTC(2013, 4, 24)),
      }
    );
    expect(headers.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
    );
    expect(headers.host).toBeUndefined();
  });

  it("builds path-style and virtual-hosted object URLs", () => {
    expect(objectUrl(s3, "learn-studio/media/a b.mp4")).toBe("https://acct.r2.cloudflarestorage.com/media/learn-studio/media/a%20b.mp4");
    expect(objectUrl({ ...s3, pathStyle: false }, "k")).toBe("https://media.acct.r2.cloudflarestorage.com/k");
    expect(normalizePrefix("/x")).toBe("x/");
    expect(normalizePrefix("")).toBe("");
  });
});

describe("OAuth", () => {
  it("asks each provider for the least access, with PKCE", () => {
    const od = new URL(buildAuthorizeUrl("onedrive", { clientId: "id", redirectUri: "https://s/cloud/callback", state: "st", codeChallenge: "ch", flow: "code" }));
    expect(od.searchParams.get("scope")).toBe("Files.ReadWrite.AppFolder User.Read offline_access");
    expect(od.searchParams.get("code_challenge_method")).toBe("S256");
    const db = new URL(buildAuthorizeUrl("dropbox", { clientId: "id", redirectUri: "r", state: "st", codeChallenge: "ch", flow: "code" }));
    expect(db.searchParams.get("token_access_type")).toBe("offline");
    const g = new URL(buildAuthorizeUrl("google-drive", { clientId: "id", redirectUri: "r", state: "st", flow: "token" }));
    expect(g.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(g.searchParams.get("response_type")).toBe("token");
    expect(g.searchParams.get("code_challenge")).toBeNull();
    expect(() => buildAuthorizeUrl("onedrive", { clientId: "id", redirectUri: "r", state: "s", flow: "code" })).toThrow(/PKCE/);
  });

  it("reads the code from the query and tokens from the fragment", () => {
    expect(parseCallback("https://s/cloud/callback?code=abc&state=st")).toMatchObject({ code: "abc", state: "st", error: null });
    expect(parseCallback("https://s/cloud/callback#access_token=t&expires_in=3599&state=st")).toMatchObject({ accessToken: "t", expiresIn: 3599, state: "st" });
    expect(parseCallback("https://s/cloud/callback?error=access_denied&state=st").error).toBe("access_denied");
  });

  it("exchanges a code without any client secret", async () => {
    const f = fakeFetch(() => json({ access_token: "A", refresh_token: "R", expires_in: 3600 }));
    const tokens = await exchangeCode("dropbox", { code: "c", verifier: "v", clientId: "db-key", redirectUri: "r" }, { fetchImpl: f.impl, now: NOW });
    expect(tokens).toEqual({ accessToken: "A", refreshToken: "R", expiresAt: NOW + 3_600_000 });
    const body = new URLSearchParams(String(f.calls[0].body));
    expect(body.get("code_verifier")).toBe("v");
    expect(body.has("client_secret")).toBe(false);
  });

  it("refreshes a token that is about to run out, keeping the old refresh token", async () => {
    const f = fakeFetch(() => json({ access_token: "A2", expires_in: 3600 }));
    const conn = oauth("onedrive", { tokens: { accessToken: "A1", refreshToken: "R1", expiresAt: NOW + 10_000 } });
    const res = await ensureAccessToken(conn, { bridge: null, clientIds: oauthClientIds({ NEXT_PUBLIC_ONEDRIVE_CLIENT_ID: "ms" }), fetchImpl: f.impl, now: NOW });
    expect(res.accessToken).toBe("A2");
    expect(res.updated?.refreshToken).toBe("R1");
    expect(new URLSearchParams(String(f.calls[0].body)).get("grant_type")).toBe("refresh_token");
  });

  it("refreshes through the Mac app when it is there", async () => {
    const bridge = {
      cloudRefresh: async () => ({ accessToken: "D", refreshToken: null, expiresIn: 60 }),
    } as unknown as DesktopBridge;
    const conn = oauth("google-drive", { tokens: { accessToken: "old", refreshToken: "R", expiresAt: NOW - 1 } });
    const res = await ensureAccessToken(conn, { bridge, clientIds: oauthClientIds({}), now: NOW });
    expect(res.accessToken).toBe("D");
  });

  it("asks to reconnect when there is no refresh token", async () => {
    const conn = oauth("google-drive", { tokens: { accessToken: "x", expiresAt: NOW - 1 } });
    await expect(ensureAccessToken(conn, { bridge: null, now: NOW })).rejects.toBeInstanceOf(NeedsReconnectError);
  });
});

describe("connections on the device", () => {
  it("keeps only well-formed connections and refuses plain http to remote servers", () => {
    const good = [oauth("dropbox"), s3, dav];
    const bad = [{ ...s3, id: "x", endpoint: "http://evil.example.com" }, { ...dav, id: "y", baseUrl: "https://u:p@h/" }, { id: "z", provider: "ftp" }];
    expect(parseConnections(JSON.stringify([...good, ...bad])).map((c) => c.id)).toEqual(["c-dropbox", "c-s3", "c-dav"]);
    expect(parseConnections("not json")).toEqual([]);
    expect(isAllowedServerUrl("http://localhost:9000")).toBe(true);
    expect(isAllowedServerUrl("http://192.168.1.2")).toBe(false);
  });

  it("saves, updates and removes connections", async () => {
    const store = new ConnectionStore(localStorageStore(memoryStorage()));
    await store.save(s3);
    await store.save(oauth("onedrive"));
    await store.update("c-s3", { label: "Backblaze" });
    expect((await store.list()).map((c) => c.label)).toEqual(["onedrive", "Backblaze"]);
    expect(await store.remove("c-onedrive")).toHaveLength(1);
  });

  it("never shows a secret", () => {
    const shown = JSON.stringify([s3, dav, oauth("onedrive")].map(describeConnection));
    for (const secret of ["SECRET", "AKID", "pw", "AT", "RT"]) expect(shown).not.toContain(`"${secret}"`);
    expect(shown).not.toContain("SECRET");
  });
});

describe("media locations", () => {
  const sha = "a".repeat(64);
  const loc = (connectionId: string) => ({
    sha256: sha,
    provider: "s3" as const,
    connectionId,
    remoteId: "k",
    remotePath: "p",
    sizeBytes: 1,
    mimeType: "video/mp4",
    savedAt: "t",
  });

  it("keeps one copy per connection and forgets a removed connection", () => {
    let idx = addLocation({}, loc("a"));
    idx = addLocation(idx, loc("a"));
    idx = addLocation(idx, loc("b"));
    expect(idx[sha]).toHaveLength(2);
    expect(removeLocation(idx, sha, "a")[sha]).toHaveLength(1);
    expect(forgetConnection(idx, "a")[sha].map((l) => l.connectionId)).toEqual(["b"]);
    expect(forgetConnection(forgetConnection(idx, "a"), "b")).toEqual({});
  });

  it("drops entries whose key is not their SHA-256", () => {
    expect(parseLocationIndex(JSON.stringify({ [sha]: [loc("a"), { ...loc("b"), sha256: "b".repeat(64) }], nothex: [loc("c")] }))).toEqual({ [sha]: [loc("a")] });
  });
});

describe("naming", () => {
  it("names cloud copies by their hash", () => {
    expect(remoteFileName("f".repeat(64), "video/mp4; codecs=avc1")).toBe(`${"f".repeat(64)}.mp4`);
    expect(extensionFor("application/x-unknown")).toBe("bin");
    expect(dropboxArg({ path: "/مرحبا" })).toBe('{"path":"/\\u0645\\u0631\\u062d\\u0628\\u0627"}');
    expect(davUrl("https://h/dav", "Learn Studio", "media")).toBe("https://h/dav/Learn%20Studio/media");
  });
});

describe("save in cloud", () => {
  it("refuses a file whose hash does not match the reference", async () => {
    const { blob } = await fileOf("one");
    const f = fakeFetch(() => json({}));
    await expect(saveInCloud({ sha256: "0".repeat(64), mimeType: "video/mp4" }, blob, s3, deps([s3], f.impl))).rejects.toBeInstanceOf(HashMismatchError);
    expect(f.calls).toHaveLength(0);
  });

  it("OneDrive: simple upload into the app folder, then open and verify", async () => {
    const { blob, ref } = await fileOf("hello onedrive");
    const f = fakeFetch((c) => (c.method === "PUT" ? json({ id: "ITEM1" }) : new Response("hello onedrive")));
    const d = deps([oauth("onedrive")], f.impl);
    const location = await saveInCloud(ref, blob, oauth("onedrive"), d);
    expect(f.calls[0].url).toBe(`https://graph.microsoft.com/v1.0/me/drive/special/approot:/media/${ref.sha256}.mp4:/content?@microsoft.graph.conflictBehavior=replace`);
    expect(f.calls[0].headers.authorization).toBe("Bearer AT");
    expect(location).toMatchObject({ remoteId: "ITEM1", provider: "onedrive", sizeBytes: blob.size });
    expect(d.locations.read()[ref.sha256]).toHaveLength(1);
    const back = await openFromCloud(location, d);
    expect(await back.text()).toBe("hello onedrive");
  });

  it("OneDrive: large files go up in 320 KiB-aligned chunks without the bearer token", async () => {
    const text = "x".repeat(CHUNK_BYTES + 5);
    const { blob, ref } = await fileOf(text);
    const f = fakeFetch((c) => {
      if (c.url.endsWith("createUploadSession")) return json({ uploadUrl: "https://up.example/session" });
      return c.headers["content-range"]?.endsWith(`/${blob.size}`) && c.headers["content-range"].startsWith(`bytes ${CHUNK_BYTES}`) ? json({ id: "BIG" }) : json({}, 202);
    });
    const location = await saveInCloud(ref, blob, oauth("onedrive"), deps([oauth("onedrive")], f.impl));
    expect(location.remoteId).toBe("BIG");
    const chunks = f.calls.filter((c) => c.url === "https://up.example/session");
    expect(chunks.map((c) => c.headers["content-range"])).toEqual([`bytes 0-${CHUNK_BYTES - 1}/${blob.size}`, `bytes ${CHUNK_BYTES}-${blob.size - 1}/${blob.size}`]);
    expect(chunks.every((c) => !c.headers.authorization)).toBe(true);
    expect(CHUNK_BYTES % (320 * 1024)).toBe(0);
  });

  it("Google Drive: makes its folder once, stores the hash in appProperties", async () => {
    const { blob, ref } = await fileOf("hello drive");
    const f = fakeFetch((c) => {
      if (c.url.includes("/drive/v3/files?fields=id") && c.method === "POST") return json({ id: "FOLDER" });
      if (c.url.includes("/drive/v3/files?fields=files")) return json({ files: [] });
      if (c.url.includes("uploadType=multipart")) return json({ id: "FILE" });
      return json({});
    });
    const d = deps([oauth("google-drive")], f.impl);
    const location = await saveInCloud(ref, blob, oauth("google-drive"), d);
    expect(location).toMatchObject({ remoteId: "FILE", remotePath: `Learn Studio/${ref.sha256}.mp4` });
    const upload = f.calls.find((c) => c.url.includes("uploadType=multipart"))!;
    expect(await new Response(upload.body as Blob).text()).toContain(`"appProperties":{"sha256":"${ref.sha256}"`);
    expect(((await d.connections.list())[0] as OAuthConnection).folderId).toBe("FOLDER");
  });

  it("Google Drive: keeps an existing copy instead of uploading again", async () => {
    const { blob, ref } = await fileOf("again");
    const f = fakeFetch((c) => (c.url.includes("fields=files") ? json({ files: [{ id: "OLD" }] }) : json({})));
    const conn = oauth("google-drive", { folderId: "FOLDER" });
    const location = await saveInCloud(ref, blob, conn, deps([conn], f.impl));
    expect(location.remoteId).toBe("OLD");
    expect(f.calls).toHaveLength(1);
  });

  it("Dropbox: overwrites by hash name in the app folder", async () => {
    const { blob, ref } = await fileOf("hello dropbox");
    const f = fakeFetch(() => json({ id: "id:1", path_display: `/media/${ref.sha256}.mp4` }));
    const location = await saveInCloud(ref, blob, oauth("dropbox"), deps([oauth("dropbox")], f.impl));
    expect(JSON.parse(f.calls[0].headers["dropbox-api-arg"])).toEqual({ path: `/media/${ref.sha256}.mp4`, mode: "overwrite", mute: true, autorename: false });
    expect(location.remotePath).toBe(`Apps/Learn Studio/media/${ref.sha256}.mp4`);
  });

  it("S3: signs the PUT with the file's own SHA-256", async () => {
    const { blob, ref } = await fileOf("hello s3");
    const f = fakeFetch(() => new Response(null, { status: 200 }));
    const location = await saveInCloud(ref, blob, s3, deps([s3], f.impl));
    expect(f.calls[0].url).toBe(`https://acct.r2.cloudflarestorage.com/media/learn-studio/media/${ref.sha256}.mp4`);
    expect(f.calls[0].headers["x-amz-content-sha256"]).toBe(ref.sha256);
    expect(f.calls[0].headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/auto\/s3\/aws4_request/);
    expect(location.remoteId).toBe(`learn-studio/media/${ref.sha256}.mp4`);
  });

  it("WebDAV: makes the folders, uploads, and refuses a tampered copy on open", async () => {
    const { blob, ref } = await fileOf("hello dav");
    const f = fakeFetch((c) => {
      if (c.method === "MKCOL") return new Response(null, { status: 405 });
      if (c.method === "PUT") return new Response(null, { status: 201 });
      return new Response("tampered");
    });
    const d = deps([dav], f.impl);
    const location = await saveInCloud(ref, blob, dav, d);
    expect(f.calls.map((c) => c.method)).toEqual(["MKCOL", "MKCOL", "PUT"]);
    expect(f.calls[2].headers.authorization).toBe(`Basic ${btoa("me:pw")}`);
    await expect(openFromCloud(location, d)).rejects.toBeInstanceOf(HashMismatchError);
  });

  it("removing a copy or a connection leaves the device copy alone", async () => {
    const { blob, ref } = await fileOf("bye");
    const f = fakeFetch(() => new Response(null, { status: 204 }));
    const d = deps([s3], f.impl);
    const location = await saveInCloud(ref, blob, s3, d);
    await removeFromCloud(location, d);
    expect(f.calls.at(-1)?.method).toBe("DELETE");
    expect(d.locations.read()).toEqual({});
    await saveInCloud(ref, blob, s3, d);
    expect(await disconnect("c-s3", d)).toEqual([]);
    expect(d.locations.read()).toEqual({});
  });

  it("stores refreshed tokens back on the device", async () => {
    const { blob, ref } = await fileOf("refresh");
    const expired = oauth("dropbox", { tokens: { accessToken: "OLD", refreshToken: "R", expiresAt: NOW - 1 } });
    const f = fakeFetch((c) => (c.url.includes("oauth2/token") ? json({ access_token: "NEW", expires_in: 14400 }) : json({ id: "id:2" })));
    const d = deps([expired], f.impl);
    await saveInCloud(ref, blob, expired, d);
    expect(f.calls[1].headers.authorization).toBe("Bearer NEW");
    expect(((await d.connections.list())[0] as OAuthConnection).tokens).toMatchObject({ accessToken: "NEW", refreshToken: "R" });
  });
});
