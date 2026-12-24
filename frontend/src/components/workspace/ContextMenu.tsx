"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight } from "lucide-react";

export type MenuEntry =
  | {
      kind?: "item";
      label: string;
      onSelect?: () => void;
      disabled?: boolean;
      /** Shows a check (for toggles and radio choices). */
      checked?: boolean;
      shortcut?: string;
      /** Why the item is disabled, shown as its tooltip. */
      hint?: string;
      submenu?: MenuEntry[];
    }
  | { kind: "separator" }
  | { kind: "heading"; label: string };

interface Props {
  entries: MenuEntry[];
  /** Viewport position of the click. */
  x: number;
  y: number;
  onClose: () => void;
  label: string;
}

type Item = Extract<MenuEntry, { label: string; kind?: "item" }>;
const isItem = (e: MenuEntry): e is Item => e.kind === undefined || e.kind === "item";

/**
 * A right-click menu: arrow keys move, Enter or Space chooses, Right opens a submenu, Left or
 * Escape closes it. It stays inside the window and closes on any outside click. It is drawn on
 * top of the page, or of the box that fills the screen, so no bar covers a tall menu.
 */
export function ContextMenu({ entries, x, y, onClose, label }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return createPortal(
    <div ref={root} onContextMenu={(e) => e.preventDefault()}>
      <MenuList entries={entries} x={x} y={y} onClose={onClose} label={label} autoFocus />
    </div>,
    document.fullscreenElement ?? document.body,
  );
}

function MenuList({
  entries,
  x,
  y,
  onClose,
  label,
  autoFocus,
  onBack,
  flipFrom,
}: {
  entries: MenuEntry[];
  x: number;
  y: number;
  onClose: () => void;
  label: string;
  autoFocus?: boolean;
  /** For a submenu: Left arrow goes back to the parent. */
  onBack?: () => void;
  /** For a submenu: the parent item's left edge, used when there is no room on the right. */
  flipFrom?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [openSub, setOpenSub] = useState<number | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Keep the menu inside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = x;
    if (left + w > window.innerWidth - 4) left = flipFrom !== undefined ? flipFrom - w : window.innerWidth - w - 4;
    setPos({ left: Math.max(4, left), top: Math.max(4, Math.min(y, window.innerHeight - h - 4)) });
  }, [x, y, flipFrom]);

  useEffect(() => {
    if (autoFocus) itemRefs.current.find((b) => b && !b.disabled)?.focus();
  }, [autoFocus]);

  const focusable = () => itemRefs.current.filter((b): b is HTMLButtonElement => !!b && !b.disabled);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const list = focusable();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const next = e.key === "ArrowDown" ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[next]?.focus();
    } else if (e.key === "ArrowLeft" && onBack) {
      e.preventDefault();
      e.stopPropagation();
      onBack();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      (e.key === "Home" ? list[0] : list[list.length - 1])?.focus();
    }
  };

  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="fixed z-[200] max-h-[calc(100vh-8px)] min-w-[220px] max-w-[320px] overflow-y-auto rounded-lg border border-edge bg-surface p-1 text-xs text-ink shadow-brand"
      style={pos}
    >
      {entries.map((entry, idx) => {
        if (entry.kind === "separator") return <div key={idx} role="separator" className="my-1 border-t border-line" />;
        if (entry.kind === "heading")
          return (
            <div key={idx} className="truncate px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              {entry.label}
            </div>
          );
        if (!isItem(entry)) return null;
        const hasSub = !!entry.submenu?.length;
        const open = openSub === idx;
        return (
          <div key={idx} className="relative" onMouseEnter={() => setOpenSub(hasSub ? idx : null)}>
            <button
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role={entry.checked !== undefined ? "menuitemcheckbox" : "menuitem"}
              aria-checked={entry.checked}
              aria-haspopup={hasSub ? "menu" : undefined}
              aria-expanded={hasSub ? open : undefined}
              disabled={entry.disabled}
              title={entry.disabled ? entry.hint : undefined}
              onClick={() => {
                if (hasSub) setOpenSub(idx); // the pointer opened it already, so a click must not close it
                else {
                  onClose();
                  entry.onSelect?.();
                }
              }}
              onKeyDown={(e) => {
                if (hasSub && e.key === "ArrowRight") {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpenSub(idx);
                }
              }}
              className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-start outline-none hover:bg-raised focus:bg-raised disabled:opacity-40 disabled:hover:bg-transparent ${
                open ? "bg-raised" : ""
              }`}
            >
              <span className="w-3.5 shrink-0">{entry.checked && <Check className="h-3.5 w-3.5 text-accent" />}</span>
              <span className="flex-1 truncate">{entry.label}</span>
              {entry.shortcut && <kbd className="font-mono text-[10px] text-ink-muted">{entry.shortcut}</kbd>}
              {hasSub && <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />}
            </button>
            {hasSub && open && (
              <SubMenu
                anchor={itemRefs.current[idx]}
                entries={entry.submenu!}
                label={entry.label}
                onClose={onClose}
                onBack={() => {
                  setOpenSub(null);
                  itemRefs.current[idx]?.focus();
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function SubMenu({
  anchor,
  entries,
  label,
  onClose,
  onBack,
}: {
  anchor: HTMLButtonElement | null;
  entries: MenuEntry[];
  label: string;
  onClose: () => void;
  onBack: () => void;
}) {
  const r = anchor?.getBoundingClientRect();
  if (!r) return null;
  return <MenuList entries={entries} x={r.right + 2} y={r.top - 4} flipFrom={r.left - 2} onClose={onClose} label={label} autoFocus onBack={onBack} />;
}
