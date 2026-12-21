import { describe, expect, it } from "vitest";
import { CloudSettingsStore, SETTINGS_KEY, defaultCloudSettings, effectiveClientIds, parseCloudSettings } from "./settings";
import { localStorageStore } from "./connectionStore";
import { connectOAuth } from "./oauth";
import type { DesktopBridge } from "@/lib/desktop";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("cloud connector settings", () => {
  it("offers every connector and no client ids by default", () => {
    const d = defaultCloudSettings();
    expect(Object.values(d.enabled).every(Boolean)).toBe(true);
    expect(d.clientIds).toEqual({ onedrive: "", "google-drive": "", dropbox: "" });
  });

  it("keeps valid values and drops malformed ones", () => {
    const s = parseCloudSettings(
      JSON.stringify({
        enabled: { s3: false, dropbox: "yes" },
        clientIds: { onedrive: " 0f1e2d3c-1111-2222-3333-444455556666 ", dropbox: "bad id <script>" },
        googleDesktop: { clientId: "123-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-x_y" },
      })
    );
    expect(s.enabled.s3).toBe(false);
    expect(s.enabled.dropbox).toBe(true);
    expect(s.clientIds.onedrive).toBe("0f1e2d3c-1111-2222-3333-444455556666");
    expect(s.clientIds.dropbox).toBe("");
    expect(s.googleDesktop).toEqual({ clientId: "123-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-x_y" });
    expect(parseCloudSettings("{nope")).toEqual(defaultCloudSettings());
  });

  it("uses the id set in the app before the build setting", () => {
    const s = { ...defaultCloudSettings(), clientIds: { onedrive: "from-app", "google-drive": "", dropbox: "" } };
    expect(effectiveClientIds(s, { onedrive: "from-build", "google-drive": "g-build", dropbox: "" })).toEqual({
      onedrive: "from-app",
      "google-drive": "g-build",
      dropbox: "",
    });
  });

  it("stores only cleaned settings", async () => {
    const kv = localStorageStore(memory());
    const store = new CloudSettingsStore(kv);
    const bad = { ...defaultCloudSettings(), clientIds: { onedrive: "a b", "google-drive": "", dropbox: "dbkey123" } };
    const saved = await store.write(bad);
    expect(saved.clientIds).toEqual({ onedrive: "", "google-drive": "", dropbox: "dbkey123" });
    expect(JSON.parse((await kv.get(SETTINGS_KEY))!).clientIds.dropbox).toBe("dbkey123");
  });

  it("passes the Google desktop client from settings to the Mac app", async () => {
    let seen: unknown = null;
    const bridge = {
      cloudSignIn: async (req: unknown) => {
        seen = req;
        return { accessToken: "A", refreshToken: "R", expiresIn: 3600 };
      },
    } as unknown as DesktopBridge;
    await connectOAuth("google-drive", { bridge, clientIds: { onedrive: "", "google-drive": "", dropbox: "" }, googleDesktop: { clientId: "g.apps", clientSecret: "sec1" } });
    expect(seen).toEqual({ provider: "google-drive", clientId: "g.apps", clientSecret: "sec1" });
    await expect(connectOAuth("dropbox", { bridge, clientIds: { onedrive: "", "google-drive": "", dropbox: "" } })).rejects.toThrow(/Cloud storage settings/);
  });
});
