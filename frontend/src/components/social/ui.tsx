"use client";

import React from "react";
import type { SocialPlatform } from "@/types/social";
import { platformLabel } from "@/lib/social/limits";

export const ghost = "inline-flex items-center gap-1.5 rounded border border-edge px-2.5 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-40";
export const primary = "inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink disabled:opacity-40";
export const field = "w-full rounded border border-edge bg-ground px-2 py-1.5 text-xs text-ink";
export const card = "rounded-lg border border-line bg-surface p-3";
export const linkButton = "rounded px-1.5 py-0.5 text-ink-body underline-offset-2 hover:bg-raised hover:text-ink disabled:opacity-40";

/** Letters rather than the platforms' logos, whose brand rules limit how they may be drawn. */
const MARK: Record<SocialPlatform, string> = { facebook: "f", instagram: "ig", x: "X", youtube: "yt" };

export function PlatformMark({ platform }: { platform: SocialPlatform }) {
  return (
    <span title={platformLabel(platform)} aria-label={platformLabel(platform)} role="img" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-raised text-[11px] font-bold text-ink">
      {MARK[platform]}
    </span>
  );
}

export function Check({ label, checked, onChange, disabled }: { label: React.ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-start gap-2 py-0.5">
      <input type="checkbox" className="mt-0.5" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** ms to the value of a datetime-local input, in this Mac's own time zone. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function TimeInput({ value, onChange, label }: { value: number | null; onChange: (ms: number) => void; label: string }) {
  return (
    <input
      type="datetime-local"
      aria-label={label}
      className={`${field} max-w-[14rem]`}
      min={toLocalInput(Date.now())}
      value={value === null ? "" : toLocalInput(value)}
      onChange={(e) => {
        const ms = new Date(e.target.value).getTime();
        if (Number.isFinite(ms)) onChange(ms);
      }}
    />
  );
}

export const showTime = (ms: number | string) => new Date(ms).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
/** Tomorrow at the next full hour, a sensible first pick. */
export const suggestedTime = () => Math.ceil((Date.now() + 24 * 3_600_000) / 3_600_000) * 3_600_000;
export const dollars = (n: number) => `$${n.toFixed(n < 0.1 ? 3 : 2)}`;
