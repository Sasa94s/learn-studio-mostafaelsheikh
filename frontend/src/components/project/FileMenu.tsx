"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FolderClosed } from "lucide-react";
import { ContextMenu, type MenuEntry } from "@/components/workspace/ContextMenu";
import { sendFileCommand } from "@/components/workspace/useWorkspaceLayout";
import { isDesktopApp } from "@/lib/desktop";
import { RECENT_LIMIT } from "@/lib/project/project";
import type { FileCommand } from "@/lib/workspace/panels";
import type { Projects } from "./useProjects";

/** The File menu in the top bar. The Mac app's menu bar has the same items (desktop/src/projectMenu.js). */
export function FileMenu({ projects, canWrite, canPublish, onCanvas }: { projects: Projects; canWrite: boolean; canPublish: boolean; onCanvas: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [desktop, setDesktop] = useState(false);
  const [mod, setMod] = useState("Ctrl+");
  useEffect(() => {
    setDesktop(isDesktopApp());
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setMod("⌘");
  }, []);
  // The menu closes on the press that also lands on the button; that press must not open it again.
  const closedAt = useRef(0);
  const closedByThisPress = useRef(false);
  const close = useCallback(() => {
    closedAt.current = performance.now();
    setAt(null);
  }, []);

  const open = projects.status === "open";
  const key = (k: string, shift = false) => (mod === "⌘" ? `${shift ? "⇧" : ""}⌘${k}` : `${mod}${shift ? "Shift+" : ""}${k}`);
  const item = (label: string, command: FileCommand, enabled: boolean, shortcut?: string, hint?: string): MenuEntry => ({
    label,
    shortcut,
    disabled: !enabled,
    hint,
    onSelect: () => sendFileCommand(command),
  });
  const others = projects.tabs.length > (open ? 1 : 0);
  const readOnly = canWrite ? undefined : "Read-only for your role";
  const onStage = onCanvas ? undefined : "Open the Stage Canvas tab first";
  // The browser keeps Cmd+N and Cmd+W for itself, so those two are shown only in the Mac app.
  const entries = (): MenuEntry[] => [
    item("New Project…", "new-project", canWrite, desktop ? key("N") : undefined, readOnly),
    item("Open Project…", "open-project", true, key("O")),
    {
      label: "Open Recent",
      disabled: !projects.library.length,
      submenu: projects.library.slice(0, RECENT_LIMIT).map((p) => ({
        label: p.name,
        checked: p.id === projects.project?.id,
        onSelect: () => sendFileCommand("open-recent", p.id),
      })),
    },
    { kind: "separator" },
    item("Close Project", "close-project", open, desktop ? key("W") : undefined),
    item("Close All Projects", "close-all-projects", projects.tabs.length > 0),
    item("Next Project", "next-project", others, desktop ? "⌃Tab" : mod === "⌘" ? "⌥⇧]" : "Alt+Shift+]"),
    item("Previous Project", "previous-project", others, desktop ? "⌃⇧Tab" : mod === "⌘" ? "⌥⇧[" : "Alt+Shift+["),
    { kind: "separator" },
    item("Save", "save-project", open && canWrite, key("S"), readOnly),
    item("Save As…", "save-project-as", open && canWrite, key("S", true), readOnly),
    item("Rename Project…", "rename-project", open && canWrite, undefined, readOnly),
    item("Revert to Saved…", "revert-project", projects.canRevert && canWrite, undefined, readOnly),
    { kind: "separator" },
    item("Import…", "import", open && canWrite && onCanvas, key("I", true), readOnly ?? onStage),
    item("Export Project File…", "export-project", open),
    item("Export Video…", "export-video", open && onCanvas, undefined, onStage),
    item("Publish to Social Media…", "publish-social", open && canPublish, undefined, canPublish ? undefined : "Only the owner publishes"),
    { kind: "separator" },
    item("Change Template…", "new-from-template", open && canWrite && onCanvas, undefined, readOnly ?? onStage),
    item("Save as Template…", "save-template", open && onCanvas, undefined, onStage),
  ];

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!at}
        onPointerDown={() => (closedByThisPress.current = performance.now() - closedAt.current < 30)}
        onClick={() => {
          const skip = closedByThisPress.current;
          closedByThisPress.current = false;
          if (at || skip) return;
          const r = button.current!.getBoundingClientRect();
          setAt({ x: r.left, y: r.bottom + 4 });
        }}
        className={`flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium text-ink hover:border-accent ${at ? "border-accent bg-raised" : "border-edge bg-surface"}`}
      >
        <FolderClosed className="h-4 w-4 text-accent max-[1360px]:hidden" /> File
      </button>
      {/* In the body: the blurred top bar would clip and offset a fixed menu inside it. */}
      {at && createPortal(<ContextMenu entries={entries()} x={at.x} y={at.y} label="File" onClose={close} />, document.body)}
    </>
  );
}
