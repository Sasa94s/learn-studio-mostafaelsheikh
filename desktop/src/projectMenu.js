"use strict";

const EMPTY = { recent: [], open: false, tabs: 0, canWrite: false, canRevert: false };
const MAX_RECENT = 8;

/** Checks what the page sent for the File menu; anything malformed is dropped. */
function parseProjectMenu(value) {
  if (!value || typeof value !== "object") return EMPTY;
  const recent = (Array.isArray(value.recent) ? value.recent : [])
    .filter((r) => r && typeof r.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(r.id) && typeof r.name === "string")
    .slice(0, MAX_RECENT)
    .map((r) => ({ id: r.id, name: r.name.slice(0, 80) }));
  const tabs = Number.isInteger(value.tabs) && value.tabs > 0 ? value.tabs : 0;
  return { recent, open: value.open === true, tabs, canWrite: value.canWrite === true, canRevert: value.canRevert === true };
}

/** The native File menu. `send` passes a command to the page; the page checks it again. */
function fileMenu(state, send) {
  const edit = state.open && state.canWrite;
  const others = state.tabs > (state.open ? 1 : 0);
  return {
    label: "File",
    submenu: [
      { label: "New Project…", accelerator: "CmdOrCtrl+N", enabled: state.canWrite, click: () => send({ type: "file", command: "new-project" }) },
      { label: "Open Project…", accelerator: "CmdOrCtrl+O", click: () => send({ type: "file", command: "open-project" }) },
      {
        label: "Open Recent",
        enabled: state.recent.length > 0,
        // "&" would mark a keyboard mnemonic on some systems.
        submenu: state.recent.map((r) => ({ label: r.name.replace(/&/g, "&&"), click: () => send({ type: "file", command: "open-recent", id: r.id }) })),
      },
      { type: "separator" },
      { label: "Close Project", accelerator: "CmdOrCtrl+W", enabled: state.open, click: () => send({ type: "file", command: "close-project" }) },
      { label: "Close All Projects", enabled: state.tabs > 0, click: () => send({ type: "file", command: "close-all-projects" }) },
      { label: "Next Project", accelerator: "Ctrl+Tab", enabled: others, click: () => send({ type: "file", command: "next-project" }) },
      { label: "Previous Project", accelerator: "Ctrl+Shift+Tab", enabled: others, click: () => send({ type: "file", command: "previous-project" }) },
      { type: "separator" },
      { label: "Save", accelerator: "CmdOrCtrl+S", enabled: edit, click: () => send({ type: "file", command: "save-project" }) },
      { label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", enabled: edit, click: () => send({ type: "file", command: "save-project-as" }) },
      { label: "Rename Project…", enabled: edit, click: () => send({ type: "file", command: "rename-project" }) },
      { label: "Revert to Saved…", enabled: edit && state.canRevert, click: () => send({ type: "file", command: "revert-project" }) },
      { type: "separator" },
      { label: "Import…", accelerator: "CmdOrCtrl+Shift+I", enabled: edit, click: () => send({ type: "file", command: "import" }) },
      { label: "Export Project File…", enabled: state.open, click: () => send({ type: "file", command: "export-project" }) },
      { label: "Export Video…", enabled: state.open, click: () => send({ type: "file", command: "export-video" }) },
      { label: "Publish to Social Media…", enabled: state.open, click: () => send({ type: "file", command: "publish-social" }) },
      { type: "separator" },
      { label: "Change Template…", enabled: edit, click: () => send({ type: "file", command: "new-from-template" }) },
      { label: "Save as Template…", enabled: state.open, click: () => send({ type: "file", command: "save-template" }) },
      { type: "separator" },
      { label: "Play Preview", accelerator: "K", registerAccelerator: false, enabled: state.open, click: () => send({ type: "file", command: "play-preview" }) },
      { type: "separator" },
      { role: "close", accelerator: "CmdOrCtrl+Shift+W" },
    ],
  };
}

module.exports = { EMPTY, parseProjectMenu, fileMenu };
