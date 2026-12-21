"use strict";

// Runs sandboxed in the page before it loads. It exposes a small, fixed bridge; the main process
// also checks that each call comes from the app's own page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("learnStudioDesktop", {
  platform: process.platform,
  info: () => ipcRenderer.invoke("desktop:info"),
  googleSignIn: () => ipcRenderer.invoke("desktop:google-sign-in"),
  checkForUpdates: () => ipcRenderer.invoke("desktop:check-for-updates"),
  // Commands from the native Window menu (show or hide a canvas panel). Returns an unsubscribe.
  onPanelCommand: (listener) => {
    const handler = (_event, command) => listener(command);
    ipcRenderer.on("studio:panel-command", handler);
    return () => ipcRenderer.removeListener("studio:panel-command", handler);
  },
});
