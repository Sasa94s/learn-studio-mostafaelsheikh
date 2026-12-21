"use client";

import React from "react";
import { Lock } from "lucide-react";
import type { FieldDef } from "@/lib/blueprint/schema";
import { isLocked } from "@/lib/blueprint/schema";
import { contrastRatio, isBluePurple } from "@/lib/blueprint/contrast";

interface Props {
  field: FieldDef;
  value: unknown;
  canWrite: boolean;
  /** True when another field (field.disabledWhen) makes this one irrelevant. */
  inactive?: boolean;
  onChange: (value: unknown) => void;
}

const box = "block rounded-lg border border-line bg-ground p-3";

export function SchemaField({ field, value, canWrite, inactive, onChange }: Props) {
  const locked = isLocked(field);
  const disabled = !canWrite || locked || Boolean(inactive);
  const lockTitle = field.guardrail?.reason ?? (field.readOnly ? "Synced from the brand kit; read-only." : undefined);

  const header = (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <span className="flex items-center gap-1 font-medium text-ink-body">
        {field.label}
        {locked && (
          <span title={lockTitle} aria-label={`Locked: ${lockTitle}`}>
            <Lock className="h-3 w-3 text-ink-muted" />
          </span>
        )}
      </span>
      {field.kind === "range" && (
        <span className="font-mono font-semibold text-accent">
          {String(value)}
          {field.unit ? ` ${field.unit}` : ""}
        </span>
      )}
    </div>
  );

  if (field.kind === "toggle") {
    return (
      <label className={`flex items-center justify-between ${box} ${disabled ? "" : "cursor-pointer"}`} title={lockTitle}>
        <span className="flex items-center gap-1 font-medium text-ink-body">
          {field.label}
          {locked && <Lock className="h-3 w-3 text-ink-muted" aria-label={`Locked: ${lockTitle}`} />}
        </span>
        <input
          type="checkbox"
          disabled={disabled}
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
      </label>
    );
  }

  if (field.kind === "range") {
    const max = field.guardrail?.max ?? field.max;
    return (
      <label className={box} title={lockTitle}>
        {header}
        <input
          type="range"
          disabled={disabled}
          min={field.min}
          max={max}
          step={field.step}
          value={Number(value)}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="w-full accent-[var(--accent)]"
        />
        {field.guardrail?.max !== undefined && (
          <p className="mt-1 text-[10px] text-ink-muted">Capped at {field.guardrail.max}: {field.guardrail.reason}</p>
        )}
      </label>
    );
  }

  if (field.kind === "select") {
    return (
      <label className={box} title={lockTitle}>
        {header}
        <select
          disabled={disabled}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.kind === "multiselect") {
    const selected = Array.isArray(value) ? (value as string[]) : [];
    return (
      <fieldset className={box}>
        <legend className="sr-only">{field.label}</legend>
        {header}
        <div className="flex flex-wrap gap-3">
          {(field.options ?? []).map((opt) => (
            <label key={opt} className="flex items-center gap-1.5 font-mono text-xs text-ink">
              <input
                type="checkbox"
                disabled={disabled}
                checked={selected.includes(opt)}
                onChange={(e) => {
                  const next = e.target.checked ? [...selected, opt] : selected.filter((s) => s !== opt);
                  // Keep schema order so exports stay deterministic.
                  onChange((field.options ?? []).filter((o) => next.includes(o)));
                }}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              {opt}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (field.kind === "color") {
    const hex = String(value ?? "");
    return (
      <div className={box}>
        {header}
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${field.label} picker`}
            disabled={disabled}
            value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : "#000000"}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="h-8 w-10 rounded border border-edge bg-surface"
          />
          <input
            aria-label={field.label}
            disabled={disabled}
            value={hex}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
          />
        </div>
        <ContrastBadges field={field} hex={hex} />
      </div>
    );
  }

  return (
    <label className={box} title={lockTitle}>
      {header}
      <input
        dir="auto"
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded border border-edge bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
      />
    </label>
  );
}

/** Inline WCAG contrast results for a custom color override. */
export function ContrastBadges({ field, hex }: { field: FieldDef; hex: string }) {
  if (!field.contrastAgainst) return null;
  const min = field.minContrast ?? 3;
  const neon = isBluePurple(hex);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {Object.entries(field.contrastAgainst).map(([label, against]) => {
        const ratio = contrastRatio(hex, against);
        const pass = ratio !== null && ratio >= min;
        return (
          <span
            key={label}
            title={field.contrastNote ?? `Needs at least ${min}:1 against ${label} (${against}).`}
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              pass ? "border-ok text-ok" : field.contrastAdvisory ? "border-edge text-ink-muted" : "border-danger text-danger"
            }`}
          >
            {pass ? "Pass" : field.contrastAdvisory ? "Low" : "Fail"} {ratio === null ? "invalid hex" : `${ratio.toFixed(2)}:1`} vs {label} (min {min}:1)
          </span>
        );
      })}
      {neon && (
        <span className="rounded-full border border-danger px-2 py-0.5 text-[10px] font-semibold text-danger">
          Off-palette blue/purple
        </span>
      )}
    </div>
  );
}
