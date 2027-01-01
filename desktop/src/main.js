"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, Menu, Tray, desktopCapturer, dialog, globalShortcut, ipcMain, nativeImage, powerMonitor, powerSaveBlocker, protocol, safeStorage, screen, session, shell, systemPreferences } = require("electron");
const { resolveConfig, isAppUrl } = require("./config");
const { watchFullScreen } = require("./fullScreen");
const { capturePage } = require("./pageCapture");
const { resolveStaticPath, mimeType } = require("./staticFiles");
const { signInWithBrowser } = require("./googleAuth");
const { cloudSignIn, cloudRefresh } = require("./cloudAuth");
const { createSecretStore } = require("./secretStore");
const { createSocialService } = require("./social/service");
const { createLiveService } = require("./live/service");
const { measureUpload } = require("./live/uploadSpeed");
const { checkForUpdate, stageUpdate } = require("./updater");
const { readBuildInfo, isNewBuild } = require("./buildInfo");
const { createMediaFolder } = require("./media");
const { createPartsFolder } = require("./parts");
const { createEngineStarter, trainerRequest, voiceRequest } = require("./voice");
const { EMPTY: EMPTY_PROJECT_MENU, parseProjectMenu, fileMenu } = require("./projectMenu");
const { CAPTURE_TYPES, describeSources, pickSource, displayFor, createCursorPoller } = require("./recording");
const { createRecordingControls } = require("./recordingControls");

// The end-to-end tests (desktop/e2e) put stand-ins for the network, the keychain and the browser
// here, so that no test reaches a real account. A packaged app never reads this.
const standIns = !app.isPackaged && process.env.LEARN_STUDIO_E2E ? require(path.resolve(process.env.LEARN_STUDIO_E2E))(app) : {};
const openExternal = standIns.openExternal || ((url) => shell.openExternal(url));
const keychain = standIns.safeStorage || safeStorage;

const APP_DIR = app.isPackaged ? process.resourcesPath : path.join(__dirname, "..");
const WEB_ROOT = path.join(APP_DIR, "web");

function readFileConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(APP_DIR, "app-config.json"), "utf8"));
  } catch {
    return {};
  }
}

const config = resolveConfig(readFileConfig(), process.env);
if (config.mode === "preview") app.setName("Learn Studio Preview");

// app://studio/ is a secure, standard origin, so IndexedDB (Firestore's offline cache and the
// Firebase sign-in state), fetch and service APIs behave as they do on https.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
]);

let mainWindow = null;
let fullScreen = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

app.on("second-instance", () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

function serveBundledExport() {
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    if (url.host !== "studio") return new Response("Not found", { status: 404 });
    const { file, status } = resolveStaticPath(WEB_ROOT, url.pathname);
    try {
      const body = await fs.promises.readFile(file);
      return new Response(body, { status, headers: { "content-type": mimeType(file) } });
    } catch {
      return new Response("The web build is missing. Run `npm run web` in desktop/.", { status: 500 });
    }
  });
}

function openOutside(url) {
  if (/^https?:|^mailto:/i.test(url)) openExternal(url);
}

function waitingPage(url) {
  const html = `<!doctype html><meta charset="utf-8"><title>Learn Studio Preview</title>
<body style="font-family:-apple-system,system-ui,sans-serif;padding:3rem;text-align:center">
<h1>Waiting for the local preview</h1><p>Learn Studio Preview shows ${url}.<br>
It reloads by itself as soon as the preview is up again.</p></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/** Preview mode: reload when localhost:3100 comes back after a rebuild or restart. */
function watchPreview(win) {
  let up = true;
  const timer = setInterval(async () => {
    // Reloading would cut a live or a recording off.
    if ((live && live.active) || recordingControls.active) return;
    let nowUp = false;
    try {
      const res = await fetch(config.previewUrl, { method: "HEAD", cache: "no-store" });
      nowUp = res.status < 500;
    } catch {
      nowUp = false;
    }
    if (nowUp && !up && !win.isDestroyed()) win.loadURL(config.startUrl);
    if (!nowUp && up && !win.isDestroyed()) win.loadURL(waitingPage(config.previewUrl));
    up = nowUp;
  }, 3000);
  win.on("closed", () => clearInterval(timer));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: app.getName(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
      // A test runs without a window on the screen, and has to draw as if it had one.
      ...(standIns.hidden ? { backgroundThrottling: false } : {}),
    },
  });
  if (!standIns.hidden) mainWindow.once("ready-to-show", () => mainWindow.show());
  if (standIns.muted) mainWindow.webContents.setAudioMuted(true);

  // Only the app's own pages load in the window; every other link opens in the browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isAppUrl(url, config)) return;
    event.preventDefault();
    // A file dropped outside the canvas would open in place of the app; the canvas imports drops itself.
    if (url.startsWith("file:")) return;
    openOutside(url);
  });

  if (config.mode === "preview") {
    mainWindow.webContents.on("did-fail-load", (_e, _code, _desc, url, isMainFrame) => {
      if (isMainFrame && isAppUrl(url, config)) mainWindow.loadURL(waitingPage(config.previewUrl));
    });
    watchPreview(mainWindow);
  }

  // The page that was recording is gone; its take is on the disk and is offered when the page is back.
  mainWindow.webContents.on("did-start-loading", () => recordingControls.end());
  mainWindow.webContents.on("render-process-gone", () => recordingControls.end());

  fullScreen = watchFullScreen(mainWindow);
  mainWindow.loadURL(config.startUrl);
  mainWindow.on("closed", () => {
    recordingControls.end();
    mainWindow = null;
  });
}

function assertAppSender(event) {
  const url = event.senderFrame ? event.senderFrame.url : "";
  if (!isAppUrl(url, config)) throw new Error("Refused: the request did not come from Learn Studio.");
}

async function runUpdateCheck({ quiet }) {
  if (!config.updateFeedUrl) {
    if (!quiet) {
      await dialog.showMessageBox({
        message: "Updates are not set up",
        detail:
          config.mode === "preview"
            ? "Learn Studio Preview always shows the local web preview, so it never needs updating."
            : "This build has no update feed. It is rebuilt on this Mac after every merge to main.",
      });
    }
    return { available: false };
  }
  try {
    const feed = await checkForUpdate({ feedUrl: config.updateFeedUrl, currentVersion: app.getVersion() });
    if (!feed) {
      if (!quiet) await dialog.showMessageBox({ message: `Learn Studio ${app.getVersion()} is up to date.` });
      return { available: false };
    }
    const { response } = await dialog.showMessageBox({
      message: `Learn Studio ${feed.version} is available`,
      detail: feed.notes || "Install it now? The app restarts.",
      buttons: ["Install and Restart", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) {
      await stageUpdate({ feed, execPath: process.execPath, pid: process.pid });
      app.quit();
    }
    return { available: true, version: feed.version };
  } catch (err) {
    if (!quiet) dialog.showErrorBox("Update failed", String(err && err.message ? err.message : err));
    return { available: false, error: String(err && err.message ? err.message : err) };
  }
}

// The studio canvas's panels (docked or floating), as in frontend/src/lib/workspace/panels.ts (id, title, Alt key).
const STUDIO_PANELS = [
  ["preset", "Preset & Export", "1"],
  ["layers", "Layers", "2"],
  ["parameters", "Parameters", "3"],
  ["animation", "Animation", "4"],
  ["typography", "Typography", "5"],
  ["effects", "Effects"],
  ["avatars", "Avatars", "6"],
  ["voices", "Voices", "7"],
  ["versions", "Versions", "8"],
  ["timeline", "Timeline", "9"],
  ["cloud", "Cloud Storage"],
  ["annotations", "Annotations"],
  ["export", "Video Export"],
  ["motion", "Motion"],
  ["cursor", "Cursor Effects"],
  ["interactions", "Interactions"],
  ["media", "Media bin"],
  ["review", "Review"],
  ["recording", "Recording"],
  ["live", "Live stream"],
  ["audio", "Audio"],
  ["mocap", "Motion capture"],
  ["captions", "Captions"],
  ["cinema", "Cinema"],
  ["skit", "Acted scene"],
  ["walk", "Page walkthrough"],
  ["reactions", "Reaction sounds"],
  ["storyFrame", "Story frame"],
];

// The canvas's workspaces, as in frontend/src/lib/workspace/workspaces.ts, in menu order
// (Alt+Shift+1..6, as in Premiere Pro). Saved custom workspaces are switched from the page.
const STUDIO_WORKSPACES = [
  { id: "edit", label: "Edit" },
  { id: "design", label: "Design" },
  { id: "record", label: "Record" },
  { id: "audio", label: "Audio" },
  { id: "review", label: "Review" },
  { id: "export", label: "Export" },
];

/** Sends a Window menu command to the focused studio window; the page ignores unknown ones. */
function sendPanelCommand(command) {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  if (win) win.webContents.send("studio:panel-command", command);
}

// What the page last said about its projects; the menu starts with only Open Project on.
let projectMenu = EMPTY_PROJECT_MENU;

function buildMenu() {
  const template = [
    {
      label: app.getName(),
      submenu: [
        { role: "about" },
        { label: "Check for Updates…", click: () => runUpdateCheck({ quiet: false }) },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    fileMenu(projectMenu, sendPanelCommand),
    { role: "editMenu" },
    {
      // The canvas zooms itself; page zoom would blur the stage and the panels together.
      label: "View",
      submenu: [
        { label: "Zoom In", accelerator: "CmdOrCtrl+=", click: () => sendPanelCommand({ type: "canvas", command: "zoom-in" }) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+Plus", visible: false, click: () => sendPanelCommand({ type: "canvas", command: "zoom-in" }) },
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => sendPanelCommand({ type: "canvas", command: "zoom-out" }) },
        { label: "Zoom to Fit", accelerator: "CmdOrCtrl+0", click: () => sendPanelCommand({ type: "canvas", command: "zoom-fit" }) },
        { label: "Actual Size", accelerator: "CmdOrCtrl+1", click: () => sendPanelCommand({ type: "canvas", command: "zoom-100" }) },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      role: "windowMenu",
      submenu: [
        {
          label: "Workspaces",
          submenu: [
            ...STUDIO_WORKSPACES.map(({ id, label }, i) => ({
              label,
              accelerator: `Alt+Shift+${i + 1}`,
              click: () => sendPanelCommand({ type: "workspace", id }),
            })),
            { type: "separator" },
            { label: "Reset to Saved Layout", click: () => sendPanelCommand({ type: "reset" }) },
          ],
        },
        { type: "separator" },
        ...STUDIO_PANELS.map(([id, label, key]) => ({
          label: `Show/Hide ${label}`,
          // Only the first nine panels have an Alt+digit shortcut.
          ...(key ? { accelerator: `Alt+${key}` } : {}),
          click: () => sendPanelCommand({ type: "toggle", id }),
        })),
        { type: "separator" },
        { label: "Show All Panels", click: () => sendPanelCommand({ type: "show-all" }) },
        { label: "Hide Interface (Canvas Only)", accelerator: "CmdOrCtrl+\\", click: () => sendPanelCommand({ type: "hide-all" }) },
        { label: "Reset Workspace", click: () => sendPanelCommand({ type: "reset" }) },
        { type: "separator" },
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { role: "front" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle("desktop:info", (event) => {
  assertAppSender(event);
  return { version: app.getVersion(), mode: config.mode, platform: process.platform };
});

ipcMain.handle("desktop:full-screen-settled", (event, on) => {
  assertAppSender(event);
  return fullScreen.settled(on === true);
});

ipcMain.handle("desktop:project-menu", (event, state) => {
  assertAppSender(event);
  projectMenu = parseProjectMenu(state);
  buildMenu();
});

ipcMain.handle("desktop:google-sign-in", (event) => {
  assertAppSender(event);
  return signInWithBrowser({
    clientId: config.googleClientId,
    clientSecret: config.googleClientSecret,
    openExternal,
  });
});

// Cloud storage (Save in cloud): sign-in and refresh run here; tokens go back to the page only.
ipcMain.handle("desktop:cloud-sign-in", (event, request) => {
  assertAppSender(event);
  const { provider, clientId, clientSecret } = request || {};
  return cloudSignIn({ provider, clientId, clientSecret, config, openExternal });
});

ipcMain.handle("desktop:cloud-refresh", (event, request) => {
  assertAppSender(event);
  const { provider, clientId, clientSecret, refreshToken } = request || {};
  return cloudRefresh({ provider, clientId, clientSecret, refreshToken, config });
});

let secretStore = null;
function secrets() {
  if (!secretStore) secretStore = createSecretStore({ file: path.join(app.getPath("userData"), "cloud-secrets.json"), safeStorage: keychain });
  return secretStore;
}

ipcMain.handle("desktop:secret-get", (event, key) => {
  assertAppSender(event);
  return secrets().get(key);
});

ipcMain.handle("desktop:secret-set", (event, key, value) => {
  assertAppSender(event);
  secrets().set(key, value);
});

ipcMain.handle("desktop:secret-delete", (event, key) => {
  assertAppSender(event);
  secrets().delete(key);
});

ipcMain.handle("desktop:check-for-updates", (event) => {
  assertAppSender(event);
  return runUpdateCheck({ quiet: false });
});

// Local media (recordings, uploads): files stay in this Mac's app data folder, never uploaded.
let mediaFolder = null;
const media = () => (mediaFolder ??= createMediaFolder(path.join(app.getPath("userData"), "Media")));

ipcMain.handle("desktop:media-write", (event, name, data) => {
  assertAppSender(event);
  return media().write(name, data);
});
ipcMain.handle("desktop:media-read", (event, name) => {
  assertAppSender(event);
  return media().read(name);
});
ipcMain.handle("desktop:media-remove", (event, name) => {
  assertAppSender(event);
  if (social && social.needsFile(name)) throw new Error("This file is part of a post that has not gone out yet.");
  return media().remove(name);
});
ipcMain.handle("desktop:media-list", (event) => {
  assertAppSender(event);
  return media().list();
});

// A page walkthrough's picture of a page the person typed the address of (src/pageCapture.js).
// One at a time; nothing is captured unless the person asks.
let pageCaptureBusy = false;
ipcMain.handle("desktop:page-capture", async (event, url) => {
  assertAppSender(event);
  if (pageCaptureBusy) throw new Error("A page is already being captured.");
  pageCaptureBusy = true;
  try {
    const shot = await capturePage(url, { BrowserWindow, session });
    return { png: new Uint8Array(shot.png), width: shot.width, height: shot.height };
  } finally {
    pageCaptureBusy = false;
  }
});

// Takes while they record, and media files too big for one message.
let partsFolder = null;
const parts = () => (partsFolder ??= createPartsFolder(media().dir));
const PART_CALLS = ["write", "put", "read", "remove", "list", "keep", "mediaSize", "readMedia", "free"];
ipcMain.handle("desktop:media-parts", (event, method, ...args) => {
  assertAppSender(event);
  if (!PART_CALLS.includes(method)) throw new Error("Refused: unknown request.");
  return parts()[method](...args);
});

// The local voice engine: only its own loopback address and calls (voice.js).
if (standIns.hidden) app.dock?.hide();
const sendToEngine = standIns.voice?.fetch || fetch;
const engineStarter = standIns.voice || createEngineStarter({ send: sendToEngine });
ipcMain.handle("desktop:voice-request", (event, request) => {
  assertAppSender(event);
  return voiceRequest(request, sendToEngine);
});
ipcMain.handle("desktop:voice-trainer", (event, request) => {
  assertAppSender(event);
  return trainerRequest(request, sendToEngine);
});
ipcMain.handle("desktop:voice-start", (event) => {
  assertAppSender(event);
  return engineStarter.start();
});
app.on("will-quit", () => engineStarter.stop());

// Social publishing (docs/Social-Publishing.md): accounts, the queue and the posting live here, so
// tokens never reach the page and a scheduled post goes out with the window closed.
let social = null;
let awake = null;

/** Tells the page, at most four times a second, and keeps the Mac awake while a post waits if asked to. */
let socialNotice = null;
function socialChanged() {
  if (socialNotice) return;
  socialNotice = setTimeout(() => {
    socialNotice = null;
    const hold = social.snapshot().prefs.keepAwake && social.nextLocal() !== null;
    if (hold && awake === null) awake = powerSaveBlocker.start("prevent-app-suspension");
    if (!hold && awake !== null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send("studio:social-changed");
  }, 250);
}

function startSocial() {
  const userData = app.getPath("userData");
  social = createSocialService({
    queueFile: path.join(userData, "social-queue.json"),
    libraryFile: path.join(userData, "social-library.json"),
    mediaDir: media().dir,
    secrets: createSecretStore({ file: path.join(userData, "social-secrets.json"), safeStorage: keychain }),
    cloudSecrets: secrets(),
    cloudRefresh,
    config,
    openExternal,
    onChange: socialChanged,
    ...standIns.social,
  });
  const tick = () => social.tick().catch((err) => console.error("Social queue:", err));
  setInterval(tick, 15_000);
  // After sleep, give the network a moment.
  powerMonitor.on("resume", () => setTimeout(tick, 10_000));
  setTimeout(tick, 5000);
  socialChanged();
}

const SOCIAL_CALLS = ["connect", "disconnect", "saveApp", "savePrefs", "publish", "retry", "reschedule", "markPublished", "remove"];
/** Calls that answer the page directly instead of changing what it shows. */
const ASK_CALLS = ["comments", "reply", "likeComment", "playlists", "createPlaylist"];
const LIBRARY_CALLS = ["library", "libraryRead", "libraryUpdate", "libraryRemove"];
ipcMain.handle("desktop:social", async (event, method, ...args) => {
  assertAppSender(event);
  if (LIBRARY_CALLS.includes(method)) {
    await social[method](...args);
    return social.library();
  }
  if (ASK_CALLS.includes(method)) return social[method](...args);
  if (method === "openAtLogin") app.setLoginItemSettings({ openAtLogin: args[0] === true });
  else if (method !== "snapshot") {
    if (!SOCIAL_CALLS.includes(method)) throw new Error("Refused: unknown request.");
    await social[method](...args);
  }
  return { ...social.snapshot(), openAtLogin: app.getLoginItemSettings().openAtLogin };
});

// Live streaming (docs/Live-Streaming.md): the page sends encoded packets, this side sends them to
// every chosen platform. Stream keys and tokens stay here.
let live = null;
let liveAwake = null;

/** While live the window must keep drawing at full speed when it is hidden, and the Mac must stay awake. */
function liveActive(on) {
  if (on && liveAwake === null) liveAwake = powerSaveBlocker.start("prevent-display-sleep");
  if (!on && liveAwake !== null) {
    powerSaveBlocker.stop(liveAwake);
    liveAwake = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.setBackgroundThrottling(!on && !recordingControls.active);
}

function startLive() {
  live = createLiveService({
    secrets: createSecretStore({ file: path.join(app.getPath("userData"), "live-secrets.json"), safeStorage: keychain }),
    social,
    onActive: liveActive,
    onChange: () => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send("studio:live-changed");
    },
  });
  // Quitting ends the live on every platform first.
  let ending = false;
  app.on("before-quit", (event) => {
    if (!live.active && !ending) return;
    event.preventDefault();
    if (ending) return;
    const choice = dialog.showMessageBoxSync({
      type: "warning",
      message: "You are live now",
      detail: "Quitting ends the live on every platform.",
      buttons: ["Keep Streaming", "End Live and Quit"],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice !== 1) return;
    ending = true;
    const timeout = new Promise((resolve) => setTimeout(resolve, 10_000));
    void Promise.race([live.stop(), timeout]).finally(() => {
      ending = false;
      app.quit();
    });
  });
}

const LIVE_CALLS = ["savedKeys", "saveKey", "start", "stop", "stopOne", "again", "status", "setBitrate"];
ipcMain.handle("desktop:live", (event, method, ...args) => {
  assertAppSender(event);
  if (method === "measureUpload") return measureUpload();
  if (!LIVE_CALLS.includes(method)) throw new Error("Refused: unknown request.");
  return live[method](...args);
});
ipcMain.on("desktop:live-packet", (event, packet) => {
  assertAppSender(event);
  live.packet(packet);
});

// Screen recording: the page picks a screen or window in its own picker (desktop:recording-sources
// and desktop:recording-choose), then calls getDisplayMedia, which this handler answers.
let chosenCapture = { id: null, systemAudio: false };
let cursorPoller = null;

/** macOS 14.2+ can record system audio for the app (CoreAudio tap), with the user's consent. */
function supportsSystemAudio() {
  if (standIns.systemAudio !== undefined) return standIns.systemAudio;
  if (process.platform !== "darwin") return process.platform === "win32";
  const [major, minor] = String(process.getSystemVersion ? process.getSystemVersion() : "0").split(".").map(Number);
  return major > 14 || (major === 14 && minor >= 2);
}

async function captureSources() {
  const from = standIns.desktopCapturer || desktopCapturer;
  return from.getSources({ types: CAPTURE_TYPES, thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
}

ipcMain.handle("desktop:recording-sources", async (event) => {
  assertAppSender(event);
  return { sources: describeSources(await captureSources()), systemAudio: supportsSystemAudio() };
});

ipcMain.handle("desktop:recording-choose", (event, id, options) => {
  assertAppSender(event);
  chosenCapture = { id: typeof id === "string" ? id : null, systemAudio: !!(options && options.systemAudio) };
  return true;
});

ipcMain.handle("desktop:recording-permissions", async (event, kinds) => {
  assertAppSender(event);
  const out = {};
  for (const kind of Array.isArray(kinds) ? kinds : []) {
    if (standIns.mediaAccess) out[kind] = standIns.mediaAccess(kind);
    else if (process.platform !== "darwin") out[kind] = "granted";
    else if (kind === "camera" || kind === "microphone") out[kind] = (await systemPreferences.askForMediaAccess(kind)) ? "granted" : "denied";
    else if (kind === "screen") out[kind] = systemPreferences.getMediaAccessStatus("screen");
  }
  return out;
});

ipcMain.handle("desktop:recording-permission-status", (event) => {
  assertAppSender(event);
  const status = (kind) => (standIns.mediaAccess ? standIns.mediaAccess(kind) : process.platform === "darwin" ? systemPreferences.getMediaAccessStatus(kind) : "granted");
  return { camera: status("camera"), microphone: status("microphone") };
});

ipcMain.handle("desktop:cursor-start", async (event) => {
  assertAppSender(event);
  if (cursorPoller) cursorPoller.stop();
  cursorPoller = null;
  const sources = await captureSources();
  const display = displayFor(pickSource(sources, chosenCapture.id), screen.getAllDisplays(), screen.getPrimaryDisplay());
  if (!display) return false;
  cursorPoller = createCursorPoller({ getPoint: () => screen.getCursorScreenPoint(), bounds: display.bounds, scale: display.scaleFactor });
  cursorPoller.start();
  return true;
});
ipcMain.handle("desktop:cursor-pause", (event) => {
  assertAppSender(event);
  if (cursorPoller) cursorPoller.pause();
});
ipcMain.handle("desktop:cursor-resume", (event) => {
  assertAppSender(event);
  if (cursorPoller) cursorPoller.resume();
});
ipcMain.handle("desktop:cursor-stop", (event) => {
  assertAppSender(event);
  const result = cursorPoller ? cursorPoller.stop() : null;
  cursorPoller = null;
  return result;
});

// The menu bar item, the shortcuts in every app and the awake Mac while a take runs.
let recordingAwake = null;
const recordingControls = createRecordingControls({
  globalShortcut: standIns.globalShortcut || globalShortcut,
  // Only macOS shows text in the menu bar; elsewhere the red bar in the window has the controls.
  makeTray: () => (process.platform === "darwin" && !standIns.hidden ? new Tray(nativeImage.createEmpty()) : null),
  buildMenu: (items) => Menu.buildFromTemplate(items),
  send: (command) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("studio:recording-command", command);
  },
  keepAwake: (on) => {
    if (on && recordingAwake === null) recordingAwake = powerSaveBlocker.start("prevent-display-sleep");
    if (!on && recordingAwake !== null) {
      powerSaveBlocker.stop(recordingAwake);
      recordingAwake = null;
    }
    // The studio is behind what is being recorded, and has to keep its clock and meters running there.
    if (mainWindow && !mainWindow.isDestroyed() && !standIns.hidden) mainWindow.webContents.setBackgroundThrottling(!on && !(live && live.active));
  },
});
ipcMain.handle("desktop:recording-status", (event, status) => {
  assertAppSender(event);
  recordingControls.update(status);
});
app.on("before-quit", (event) => {
  // A test that failed while it recorded must not leave this question on the screen.
  if (!recordingControls.active || standIns.hidden) return;
  const choice = dialog.showMessageBoxSync({
    type: "warning",
    message: "A recording is running",
    detail: "What is recorded so far is on this Mac, and Learn Studio offers it when it opens again.",
    buttons: ["Keep Recording", "Quit"],
    defaultId: 0,
    cancelId: 0,
  });
  if (choice !== 1) event.preventDefault();
  else recordingControls.end();
});

function setUpCapture() {
  const ses = session.defaultSession;
  // Camera, microphone and screen are only for the app's own pages.
  ses.setPermissionRequestHandler((webContents, _permission, callback) => callback(isAppUrl(webContents.getURL(), config)));
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      if (!request.frame || !isAppUrl(request.frame.url, config)) return callback({});
      const source = pickSource(await captureSources(), chosenCapture.id);
      if (!source) return callback({});
      const audio = chosenCapture.systemAudio && request.audioRequested && supportsSystemAudio() ? { audio: "loopback" } : {};
      callback({ video: source, ...audio });
    } catch {
      callback({});
    }
  });
}

/**
 * Bundled mode: mac-refresh.sh can install a new build while the app is open. The window keeps
 * running the old build, so offer a restart once per new build. The app never restarts by itself
 * (Mostafa's choice, 2026-12-21): unsaved work in the window would be lost.
 */
function watchInstalledBuild() {
  if (config.mode !== "bundled") return;
  const launched = readBuildInfo(WEB_ROOT);
  let offered = null;
  setInterval(async () => {
    const current = readBuildInfo(WEB_ROOT);
    if (!isNewBuild(launched, current) || !mainWindow || mainWindow.isDestroyed() || recordingControls.active) return;
    const key = `${current.commit}@${current.builtAt}`;
    if (offered === key) return;
    offered = key;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info",
      message: "A new version of Learn Studio is ready",
      detail: `Built from ${current.commit.slice(0, 7)}. Restart to use it. Save your work first; until you restart, this window keeps the version it opened with.`,
      buttons: ["Restart Now", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) {
      app.relaunch();
      app.exit(0);
    }
  }, 30_000);
}

app.whenReady().then(() => {
  serveBundledExport();
  watchInstalledBuild();
  setUpCapture();
  startSocial();
  startLive();
  buildMenu();
  createWindow();
  if (config.updateFeedUrl) {
    setTimeout(() => runUpdateCheck({ quiet: true }), 10_000);
    setInterval(() => runUpdateCheck({ quiet: true }), 6 * 60 * 60 * 1000);
  }
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
