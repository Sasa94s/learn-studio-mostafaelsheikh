"use client";

/** The Cinema panel's small controls. */
import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] text-ink hover:border-accent disabled:opacity-40";
export const pressed = (on: boolean) => `${btn} ${on ? "!border-accent !bg-accent !text-accent-ink" : ""}`;
export const field = "w-full rounded border border-edge bg-surface px-1.5 py-1 text-ink disabled:opacity-40";

/** A slider that saves once, when it is let go, so one drag is one undo step. */
export function Range({ label, value, min, max, step, unit = "", disabled, onCommit }: { label: string; value: number; min: number; max: number; step: number; unit?: string; disabled?: boolean; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const done = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <label className="block">
      <span className="flex justify-between text-ink-muted">
        <span>{label}</span>
        <span className="font-mono">
          {Math.round((draft ?? value) * 100) / 100}
          {unit}
        </span>
      </span>
      <input type="range" aria-label={label} className="w-full accent-[var(--accent)]" min={min} max={max} step={step} value={draft ?? value} disabled={disabled} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} />
    </label>
  );
}

/** A text box that saves when it is left, so typing is one undo step. */
export function Words({ label, value, max, lines, disabled, onCommit }: { label: string; value: string; max: number; lines?: number; disabled?: boolean; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const props = {
    "aria-label": label,
    dir: "auto" as const,
    className: `${field} ${lines ? "font-mono" : ""}`,
    maxLength: max,
    disabled,
    value: draft ?? value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: () => {
      if (draft !== null && draft !== value) onCommit(draft);
      setDraft(null);
    },
  };
  return (
    <label className="block">
      <span className="text-ink-muted">{label}</span>
      {lines ? <textarea rows={lines} {...props} /> : <input {...props} />}
    </label>
  );
}

export function Pick<T extends string>({ label, value, options, disabled, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; disabled?: boolean; onChange: (v: T) => void }) {
  return (
    <label className="block">
      <span className="text-ink-muted">{label}</span>
      <select aria-label={label} className={field} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-ink">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export function Section({ title, children, open = true }: { title: string; children: React.ReactNode; open?: boolean }) {
  const [shown, setShown] = useState(open);
  return (
    <section className="border-t border-edge pt-2">
      <button type="button" aria-expanded={shown} onClick={() => setShown((v) => !v)} className="flex w-full items-center gap-1 text-left font-semibold text-ink">
        {shown ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />} {title}
      </button>
      {shown ? <div className="mt-2 space-y-2">{children}</div> : null}
    </section>
  );
}
