"use strict";

const { createPlatforms, TOKENS } = require("./platforms");
const { createRealVoice } = require("./realVoice");
const { createVoice } = require("./voiceEngine");

/**
 * Loaded by src/main.js in the tests only (LEARN_STUDIO_E2E). It runs in the app's main process,
 * where the tests reach it as globalThis.e2e.
 */
module.exports = (app) => {
  // Before the app takes its single-instance lock, so that a Learn Studio that is open stays out of it.
  app.setPath("userData", process.env.LEARN_STUDIO_E2E_DATA);
  let ahead = 0;
  const now = () => Date.now() + ahead;
  const platforms = createPlatforms({ now });
  const opened = [];

  /** What a person does on the platform's own sign-in page: allow, and be sent back to the app. */
  async function openExternal(address) {
    opened.push(address);
    const url = new URL(address);
    const q = url.searchParams;
    let back = null;
    if (q.get("redirect_uri")) {
      back = new URL(q.get("redirect_uri"));
      back.searchParams.set("code", "granted");
      back.searchParams.set("state", q.get("state"));
    } else if (q.get("success_url")) {
      back = new URL(q.get("success_url"));
      back.searchParams.set("user_login", "mostafa");
      back.searchParams.set("password", TOKENS.wordpress);
    }
    // localhost can also mean ::1 here; the app listens on 127.0.0.1.
    if (back) setTimeout(() => fetch(back.href.replace("//localhost:", "//127.0.0.1:")).catch(() => undefined), 50);
  }

  const voice = process.env.LEARN_STUDIO_E2E_REAL_VOICE === "1" ? createRealVoice() : createVoice();

  globalThis.e2e = { ...platforms, opened, advance: (ms) => void (ahead += ms), state: () => ({ posts: platforms.posts, uploads: platforms.uploads, replies: platforms.replies, lent: [...platforms.lent.keys()], playlists: platforms.playlists, opened }), voice: voice.state };
  return {
    // Set LEARN_STUDIO_E2E_SHOW=1 to watch a test. It is never heard.
    hidden: process.env.LEARN_STUDIO_E2E_SHOW !== "1",
    muted: true,
    voice,
    openExternal,
    // Not encryption: it stands in for the keychain, which would ask the person. It must only not look like plain text.
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)), decryptString: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString("utf8") },
    // The camera is Chromium's fake one and the microphone is made in the page (microphone.js). macOS must not be asked about them: it would ask the person
    // at the Mac and wait, and a test would take the recording shortcuts from the studio they have open.
    mediaAccess: () => "granted",
    desktopCapturer: {
      getSources: async () => {
        // What Electron says on a Mac where Screen Recording is not allowed.
        if (globalThis.e2e.screenRefused) throw new Error("Failed to get sources.");
        return [{ id: "screen:1:0", name: "Screen 1" }, { id: "window:2:0", name: "Notes" }];
      },
    },
    systemAudio: true,
    globalShortcut: { register: () => true, unregister: () => undefined },
    social: { fetch: platforms.fetch, now, sleep: () => new Promise((r) => setTimeout(r, 5)) },
  };
};
