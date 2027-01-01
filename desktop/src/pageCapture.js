"use strict";

/**
 * Captures one web page as a picture for a page walkthrough. It runs only when the person presses
 * "Capture" for a page they typed the address of: nothing is crawled, and nothing is captured in
 * the background. The page loads in a hidden window with its own empty session (no cookies, no
 * saved logins, no downloads, no permissions), which is thrown away at the end. Only http and
 * https addresses are taken. The picture is returned to the app and stored on this device.
 */

const CAPTURE_WIDTH = 1280;
const MIN_HEIGHT = 400;
const MAX_HEIGHT = 6000;
const LOAD_MS = 20000;
const SETTLE_MS = 1500;
const MAX_PICTURE_BYTES = 40 * 1024 * 1024;

/** The address as a web address, or null when it is not one we take: only http and https, no logins. */
function capturableUrl(text) {
  if (typeof text !== "string" || text.length === 0 || text.length > 2000) return null;
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  return url.href;
}

/**
 * Scrolls down the page, then back up, and gives back its height. Runs in the page, and is our own
 * text. Each step waits for a frame, so a scroll event is seen where it happened; the bottom waits
 * until the page stops changing (its late parts are in), up to a limit. Nothing here waits a fixed
 * time for the late parts: the page says when it is done.
 */
const SCROLL_THROUGH = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => {
    let done = false;
    const go = () => { if (!done) { done = true; r(); } };
    requestAnimationFrame(go);
    setTimeout(go, 150);
  });
  const height = () => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
  const settled = () => new Promise((resolve) => {
    let quiet;
    const finish = () => { mo.disconnect(); clearTimeout(quiet); clearTimeout(limit); resolve(); };
    const mo = new MutationObserver(() => { clearTimeout(quiet); quiet = setTimeout(finish, 500); });
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    quiet = setTimeout(finish, 500);
    const limit = setTimeout(finish, 4000);
  });
  const step = Math.max(200, window.innerHeight);
  let y = 0;
  for (let i = 0; i < 300 && y < height(); i++) {
    window.scrollTo(0, y);
    await frame();
    await wait(60);
    y += step;
  }
  window.scrollTo(0, height());
  await frame();
  await settled();
  window.scrollTo(0, 0);
  await frame();
  await wait(100);
  return height();
})()`;

/** The height to take a page at: the whole page, kept between a screen and a sane limit. */
function pageHeight(scrollHeight) {
  const n = Number.isFinite(scrollHeight) ? Math.round(scrollHeight) : MIN_HEIGHT;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, n));
}

/**
 * Loads the address in a hidden window and returns its picture as PNG bytes. `electron` supplies
 * BrowserWindow and session, so this file can be tested without the app running.
 */
async function capturePage(text, { BrowserWindow, session }) {
  const target = capturableUrl(text);
  if (!target) throw new Error("Only a web address (http or https) can be captured.");

  const ses = session.fromPartition(`page-capture-${Date.now()}-${Math.random().toString(36).slice(2)}`, { cache: false });
  ses.setPermissionCheckHandler(() => false);
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.on("will-download", (event) => event.preventDefault());

  const win = new BrowserWindow({
    show: false,
    width: CAPTURE_WIDTH,
    height: MIN_HEIGHT,
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false,
      backgroundThrottling: false,
    },
  });
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  const stayOnWeb = (event, url) => {
    if (!capturableUrl(url)) event.preventDefault();
  };
  contents.on("will-navigate", stayOnWeb);
  contents.on("will-redirect", stayOnWeb);

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    await Promise.race([
      new Promise((resolve, reject) => {
        contents.once("did-finish-load", resolve);
        contents.once("did-fail-load", (_e, code, desc, _url, isMainFrame) => {
          if (isMainFrame) reject(new Error(`The page did not load (${desc || code}).`));
        });
        win.loadURL(target).catch(reject);
      }),
      wait(LOAD_MS).then(() => {
        throw new Error("The page took too long to load.");
      }),
    ]);
    // Shown almost transparent, unfocused and click-through: a hidden window is not painted, so a
    // tall page never comes back from capturePage.
    win.setIgnoreMouseEvents(true);
    win.setOpacity(0.01);
    win.showInactive();
    await wait(SETTLE_MS);
    // Many sites load pictures and text only as they scroll into view: go down the whole page once
    // so that they load, then back to the top. Capped in steps and in time.
    const scroll = await contents.executeJavaScript(SCROLL_THROUGH);
    const height = pageHeight(scroll);
    win.setContentSize(CAPTURE_WIDTH, height);
    await wait(300);
    const image = await contents.capturePage();
    const png = image.toPNG();
    if (png.length > MAX_PICTURE_BYTES) throw new Error("The picture of this page is too big.");
    const size = image.getSize();
    return { png, width: size.width, height: size.height };
  } finally {
    // The partition has no "persist:" name, so nothing it stored outlives this window.
    if (!win.isDestroyed()) win.destroy();
  }
}

module.exports = { capturableUrl, capturePage, pageHeight };
