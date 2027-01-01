"use strict";

// Runs sandboxed in the page before it loads. It exposes a small, fixed bridge; the main process
// also checks that each call comes from the app's own page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("learnStudioDesktop", {
  platform: process.platform,
  info: () => ipcRenderer.invoke("desktop:info"),
  googleSignIn: () => ipcRenderer.invoke("desktop:google-sign-in"),
  checkForUpdates: () => ipcRenderer.invoke("desktop:check-for-updates"),
  // Save in cloud: browser sign-in to OneDrive, Google Drive or Dropbox, and token refresh.
  cloudSignIn: (request) => ipcRenderer.invoke("desktop:cloud-sign-in", request),
  cloudRefresh: (request) => ipcRenderer.invoke("desktop:cloud-refresh", request),
  // Cloud connections, encrypted with the macOS keychain.
  secretStore: {
    get: (key) => ipcRenderer.invoke("desktop:secret-get", key),
    set: (key, value) => ipcRenderer.invoke("desktop:secret-set", key, value),
    delete: (key) => ipcRenderer.invoke("desktop:secret-delete", key),
  },
  // Commands from the native Window menu (show or hide a canvas panel). Returns an unsubscribe.
  onPanelCommand: (listener) => {
    const handler = (_event, command) => listener(command);
    ipcRenderer.on("studio:panel-command", handler);
    return () => ipcRenderer.removeListener("studio:panel-command", handler);
  },
  // Answers when the window has finished moving in or out of full screen (src/fullScreen.js).
  fullScreenSettled: (on) => ipcRenderer.invoke("desktop:full-screen-settled", on),
  // File > Open Recent, and which project items are on.
  setProjectMenu: (state) => ipcRenderer.invoke("desktop:project-menu", state),
  // A picture of one web page at an address the person typed (src/pageCapture.js).
  pageCapture: (url) => ipcRenderer.invoke("desktop:page-capture", url),
  // Local media files, named <sha256>.<ext> (frontend/src/lib/media/localStore.ts).
  media: {
    write: (name, data) => ipcRenderer.invoke("desktop:media-write", name, data),
    read: (name) => ipcRenderer.invoke("desktop:media-read", name),
    remove: (name) => ipcRenderer.invoke("desktop:media-remove", name),
    list: () => ipcRenderer.invoke("desktop:media-list"),
    // Files being written, and files too big for one message (src/parts.js).
    parts: Object.fromEntries(
      ["write", "put", "read", "remove", "list", "keep", "mediaSize", "readMedia", "free"].map((method) => [method, (...args) => ipcRenderer.invoke("desktop:media-parts", method, ...args)])
    ),
  },
  // The local voice engine (frontend/src/lib/voice/engine.ts) and voice trainer (trainer.ts).
  voice: {
    request: (request) => ipcRenderer.invoke("desktop:voice-request", request),
    trainer: (request) => ipcRenderer.invoke("desktop:voice-trainer", request),
    start: () => ipcRenderer.invoke("desktop:voice-start"),
  },
  // Social publishing: the page plans posts; accounts, tokens and the queue stay in the main process.
  social: {
    call: (method, ...args) => ipcRenderer.invoke("desktop:social", method, ...args),
    onChange: (listener) => {
      const handler = () => listener();
      ipcRenderer.on("studio:social-changed", handler);
      return () => ipcRenderer.removeListener("studio:social-changed", handler);
    },
  },
  // Live streaming: the page sends encoded packets; keys and connections stay in the main process.
  live: {
    call: (method, ...args) => ipcRenderer.invoke("desktop:live", method, ...args),
    packet: (packet) => ipcRenderer.send("desktop:live-packet", packet),
    onChange: (listener) => {
      const handler = () => listener();
      ipcRenderer.on("studio:live-changed", handler);
      return () => ipcRenderer.removeListener("studio:live-changed", handler);
    },
  },
  // Screen recording: the page's own source picker, permissions and the whole-screen cursor.
  recording: {
    sources: () => ipcRenderer.invoke("desktop:recording-sources"),
    choose: (id, options) => ipcRenderer.invoke("desktop:recording-choose", id, options),
    permissions: (kinds) => ipcRenderer.invoke("desktop:recording-permissions", kinds),
    permissionStatus: () => ipcRenderer.invoke("desktop:recording-permission-status"),
    cursorStart: () => ipcRenderer.invoke("desktop:cursor-start"),
    cursorPause: () => ipcRenderer.invoke("desktop:cursor-pause"),
    cursorResume: () => ipcRenderer.invoke("desktop:cursor-resume"),
    cursorStop: () => ipcRenderer.invoke("desktop:cursor-stop"),
    // The menu bar item and the shortcuts in every app while a take runs (src/recordingControls.js).
    status: (status) => ipcRenderer.invoke("desktop:recording-status", status),
    onCommand: (listener) => {
      const handler = (_event, command) => listener(command);
      ipcRenderer.on("studio:recording-command", handler);
      return () => ipcRenderer.removeListener("studio:recording-command", handler);
    },
  },
});
