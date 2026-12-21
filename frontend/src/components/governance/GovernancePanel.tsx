"use client";

import React from "react";
import { Shield, RotateCcw } from "lucide-react";
import { Permission, StudioUser, UserRole } from "@/types/auth";
import { DEMO_USERS, getRoleLabel, hasPermission } from "@/lib/auth";

interface Props {
  user: StudioUser;
  /** Demo mode only: real sign-in takes the role from the account. */
  onSwitchRole: ((role: UserRole) => void) | null;
  onResetDemoData: (() => Promise<void>) | null;
  /** Firebase mode, owner only: assign roles by email. */
  roleAdmin?: React.ReactNode;
}

const PERM_LIST: { id: Permission; label: string }[] = [
  { id: "course:read", label: "Read Courses & Concepts" },
  { id: "course:write", label: "Author / Edit Courses & Concepts" },
  { id: "concept:submit", label: "Submit Quizzes, Code & Projects" },
  { id: "blueprint:read", label: "Inspect 5-Domain Blueprints" },
  { id: "blueprint:write", label: "Fine-Tune Blueprint Parameters" },
  { id: "preset:manage", label: "Save / Clone / Delete Presets" },
  { id: "avatar:manage", label: "Create / Edit / Clone Avatars, Upload Portraits" },
  { id: "voice:manage", label: "Add / Remove Versions of the Owner's Own Voice" },
  { id: "bundle:export", label: "Download AI Video Generator Kits (.zip)" },
  { id: "governance:approve_human", label: "Approve بإشراف مصطفى Badge" },
  { id: "governance:assign_ai", label: "Assign مولّد بالذكاء الاصطناعي Badge" },
  { id: "admin:manage_roles", label: "Manage Subdomain Auth & Roles" },
];

export function GovernancePanel({ user, onSwitchRole, onResetDemoData, roleAdmin }: Props) {
  const roles = Object.keys(DEMO_USERS) as UserRole[];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-accent" />
            <div>
              <h2 className="text-base font-bold text-ink">Subdomain Authentication &amp; Role-Based Access Control</h2>
              <p className="text-xs text-ink-muted">
                Active session: <strong className="text-ink">{user.name}</strong> ({user.email}) · Scope{" "}
                <code className="font-mono text-accent">{user.subdomainScope}</code>
              </p>
            </div>
          </div>

          {onResetDemoData && (
            <button
              type="button"
              onClick={onResetDemoData}
              className="flex items-center gap-1.5 rounded-md border border-edge bg-raised px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Local Prototype Data
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
          {roles.map((r) => {
            const meta = getRoleLabel(r);
            const active = user.role === r;
            return (
              <button
                key={r}
                type="button"
                disabled={!onSwitchRole}
                aria-pressed={active}
                onClick={() => onSwitchRole?.(r)}
                className={`rounded-lg border p-3 text-left transition disabled:cursor-default ${
                  active ? "border-accent bg-ground" : "border-line bg-surface hover:border-edge"
                }`}
              >
                <div className="text-xs font-bold text-ink">{meta.title}</div>
                <div className="mt-1 text-[11px] leading-snug text-ink-muted">{meta.summary}</div>
              </button>
            );
          })}
        </div>
      </div>

      {roleAdmin}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface p-5">
        <h3 className="mb-3 text-sm font-bold text-ink">RBAC Permission Matrix</h3>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line text-ink-muted">
              <th className="py-2 pr-4">Capability</th>
              {roles.map((r) => (
                <th key={r} className="px-3 py-2 text-center font-mono uppercase">
                  {r}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERM_LIST.map((p) => (
              <tr key={p.id} className="border-b border-line/60">
                <td className="py-2 pr-4 font-medium text-ink-body">{p.label}</td>
                {roles.map((r) => {
                  const ok = hasPermission(r, p.id);
                  return (
                    <td key={r} className="px-3 py-2 text-center font-mono">
                      <span className={ok ? "font-bold text-ok" : "text-ink-muted/40"}>
                        {ok ? "YES" : "—"}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
