import { describe, expect, it } from "vitest";
import { getDesktopBridge, isDesktopApp, type DesktopBridge } from "./desktop";

const bridge: DesktopBridge = {
  platform: "darwin",
  info: async () => ({ version: "0.1.0", mode: "bundled", platform: "darwin" }),
  googleSignIn: async () => ({ idToken: "id", accessToken: null }),
  checkForUpdates: async () => ({}),
};

describe("desktop bridge", () => {
  it("is found only when the Mac app exposes it", () => {
    expect(getDesktopBridge({ learnStudioDesktop: bridge })).toBe(bridge);
    expect(isDesktopApp({ learnStudioDesktop: bridge })).toBe(true);
    expect(getDesktopBridge({})).toBeNull();
    expect(getDesktopBridge(undefined)).toBeNull();
  });

  it("ignores a look-alike object without the sign-in call", () => {
    expect(isDesktopApp({ learnStudioDesktop: { platform: "darwin" } as unknown as DesktopBridge })).toBe(false);
  });
});
