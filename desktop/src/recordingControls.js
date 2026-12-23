"use strict";

// Recording controls outside the studio's window (see docs/Recording.md). While a take runs, the
// Mac's menu bar shows its time with a menu, and shortcuts work whatever app is in front, because the
// studio is behind the thing being recorded. All of it goes away when the take ends.

/** Three modifiers, so they do not take a shortcut from the app being recorded. */
const COMMANDS = [
  { command: "pause", label: "Pause", accelerator: "Control+Alt+Command+P" },
  { command: "again", label: "Say It Again", accelerator: "Control+Alt+Command+R" },
  { command: "mark", label: "Mark This Moment", accelerator: "Control+Alt+Command+M" },
  { command: "stop", label: "Stop Recording", accelerator: "Control+Alt+Command+S" },
];

function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ""}${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** The title beside the clock in the menu bar. */
function statusTitle({ paused, elapsedMs, warning }) {
  return `${warning ? "⚠︎" : paused ? "❚❚" : "●"} ${clock(elapsedMs)}`;
}

/**
 * `makeTray` gives the menu bar item (null where there is none), `send` passes a command to the
 * page and `keepAwake` holds the Mac awake and the window running at full speed.
 */
function createRecordingControls({ globalShortcut, makeTray, buildMenu, send, keepAwake }) {
  let on = false;
  let tray = null;
  let shown = "";

  function draw(status) {
    if (!tray) return;
    tray.setTitle(statusTitle(status), { fontType: "monospacedDigit" });
    // Setting the menu again would close it under the pointer, so only when it changes.
    const key = `${status.paused}|${status.warning || ""}`;
    if (key === shown) return;
    shown = key;
    tray.setToolTip(status.warning || "Learn Studio is recording");
    tray.setContextMenu(
      buildMenu([
        ...(status.warning ? [{ label: status.warning, enabled: false }, { type: "separator" }] : []),
        ...COMMANDS.map((c) => ({ label: c.command === "pause" && status.paused ? "Resume" : c.label, accelerator: c.accelerator, registerAccelerator: false, click: () => send(c.command) })),
      ])
    );
  }

  function end() {
    if (!on) return;
    on = false;
    for (const c of COMMANDS) globalShortcut.unregister(c.accelerator);
    if (tray) tray.destroy();
    tray = null;
    shown = "";
    keepAwake(false);
  }

  return {
    update(status) {
      if (!status) return end();
      const clean = { paused: status.paused === true, elapsedMs: Number(status.elapsedMs) || 0, warning: typeof status.warning === "string" ? status.warning.slice(0, 200) : null };
      if (!on) {
        on = true;
        keepAwake(true);
        // Another app may own a shortcut; the menu and the red bar still work.
        for (const c of COMMANDS) {
          try {
            globalShortcut.register(c.accelerator, () => send(c.command));
          } catch (err) {
            console.error(`Shortcut ${c.accelerator}:`, err);
          }
        }
        try {
          tray = makeTray();
        } catch (err) {
          console.error("Menu bar item:", err);
        }
      }
      draw(clean);
    },
    end,
    get active() {
      return on;
    },
  };
}

module.exports = { COMMANDS, statusTitle, createRecordingControls };
