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
  // Local media files, named <sha256>.<ext> (frontend/src/lib/media/localStore.ts).
  media: {
    write: (name, data) => ipcRenderer.invoke("desktop:media-write", name, data),
    read: (name) => ipcRenderer.invoke("desktop:media-read", name),
    remove: (name) => ipcRenderer.invoke("desktop:media-remove", name),
    list: () => ipcRenderer.invoke("desktop:media-list"),
  },
});
