"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Moon, Sun, ShieldCheck } from "lucide-react";
import { RoleLensId } from "@/types/blueprint";
import { StudioUser, UserRole } from "@/types/auth";
import { DEMO_USERS, getRoleLabel } from "@/lib/auth";
import { RoleLensMark } from "@/components/brand/RoleLensMark";
import { showDocsLink } from "@/lib/docs/access";

export type StudioTab = "blueprint" | "courses" | "presets" | "publish" | "governance";

interface Props {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  /** Shows the Publish tab. */
  canPublish: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  user: StudioUser;
  /** Demo mode only; otherwise the navbar shows the account and a sign-out button. */
  onSwitchRole: ((role: UserRole) => void) | null;
  onSignOut: () => void;
  activeLens: RoleLensId;
  /** The canvas's Window menu, shown while the canvas is open. */
  windowMenu?: React.ReactNode;
  fileMenu?: React.ReactNode;
  /** The open project, shown under the wordmark as a document window shows its title. */
  project?: { name: string; dirty: boolean; temporary: boolean } | null;
}

export function StudioNavbar({
  activeTab,
  onTabChange,
  canPublish,
  theme,
  onToggleTheme,
  user,
  onSwitchRole,
  onSignOut,
  activeLens,
  windowMenu,
  fileMenu,
  project,
}: Props) {
  const domain = process.env.NEXT_PUBLIC_APP_DOMAIN || "studio.learn.mostafaelsheikh.com";
  // The docs link depends on the host (never on learn.mostafaelsheikh.com), so decide in the browser.
  const [docsLink, setDocsLink] = useState(false);
  useEffect(() => setDocsLink(showDocsLink(window.location.hostname, user)), [user]);

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-line bg-ground/90 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-edge bg-surface text-ink">
            <RoleLensMark lens={activeLens} size={30} />
          </div>
          <div>
            <div className="flex items-center gap-2 text-base font-bold tracking-tight text-ink">
              <span>Mostafa ElSheikh</span>
              <span className="text-accent">|</span>
              <span className="text-accent">Learn Studio</span>
            </div>
            {project ? (
              <div className="flex max-w-[16rem] items-center gap-1.5 text-[11px] text-ink-muted" title={project.name}>
                <span className="truncate" dir="auto">{project.name}</span>
                {(project.dirty || project.temporary) && (
                  <span className="shrink-0 rounded bg-raised px-1 text-[10px]">{project.dirty ? "unsaved changes" : "not saved"}</span>
                )}
              </div>
            ) : (
              <div className="font-mono text-[11px] text-ink-muted">{domain}</div>
            )}
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-lg border border-line bg-surface p-1 text-xs font-medium">
          {(
            [
              ["blueprint", "Stage Canvas"],
              ["courses", "Course & Concepts"],
              ["presets", "Preset Vault & Kits"],
              ...(canPublish ? ([["publish", "Publish"]] as const) : []),
              ["governance", "Auth & RBAC"],
            ] as [StudioTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`rounded-md px-3 py-1.5 transition ${
                activeTab === id
                  ? "bg-accent text-accent-ink"
                  : "text-ink-body hover:bg-raised hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {fileMenu}
          {windowMenu}
          {onSwitchRole ? (
            <div className="flex items-center gap-1.5 rounded-md border border-edge bg-surface px-2.5 py-1.5 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              <select
                aria-label="Switch demo role"
                value={user.role}
                onChange={(e) => onSwitchRole(e.target.value as UserRole)}
                className="bg-transparent font-medium text-ink focus:outline-none"
              >
                {(Object.keys(DEMO_USERS) as UserRole[]).map((r) => (
                  <option key={r} value={r} className="bg-surface text-ink">
                    {getRoleLabel(r).title}
                  </option>
                ))}
              </select>
              <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">demo</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-edge bg-surface px-2.5 py-1.5 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              <span className="font-medium text-ink" title={user.email}>
                {user.name}
              </span>
              <span className="text-ink-muted">{getRoleLabel(user.role).title}</span>
              <button type="button" onClick={onSignOut} className="ml-1 rounded px-1.5 py-0.5 text-ink-body hover:bg-raised hover:text-ink">
                Sign out
              </button>
            </div>
          )}

          {docsLink && (
            <Link
              href="/docs"
              className="flex h-9 items-center gap-1.5 rounded-md border border-edge bg-surface px-2.5 text-xs font-medium text-ink hover:border-accent"
              title="Documentation (owner only)"
            >
              <BookOpen className="h-4 w-4 text-accent" /> <span className="max-[1360px]:sr-only">Docs</span>
            </Link>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-edge bg-surface text-ink hover:border-accent"
            title="Toggle Light / Dark theme"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-accent" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
