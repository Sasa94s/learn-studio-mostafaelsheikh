"use client";

import React, { useMemo, useState } from "react";
import { GitCompare } from "lucide-react";
import type { BlueprintPreset } from "@/types/blueprint";
import { DOMAINS, formatValue } from "@/lib/blueprint/schema";

interface Props {
  presets: BlueprintPreset[];
  defaultLeftId?: string;
  defaultRightId?: string;
}

interface DiffRow {
  domain: string;
  group: string;
  key: string;
  label: string;
  left: unknown;
  right: unknown;
}

const META_KEYS = ["name", "slug", "version", "description", "tags"] as const;

export function diffPresets(a: BlueprintPreset, b: BlueprintPreset): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const k of META_KEYS) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      rows.push({ domain: "Preset", group: "Metadata", key: k, label: k, left: a[k], right: b[k] });
    }
  }
  for (const d of DOMAINS) {
    const av = a[d.key] as unknown as Record<string, unknown>;
    const bv = b[d.key] as unknown as Record<string, unknown>;
    for (const g of d.groups) {
      for (const f of g.fields) {
        if (JSON.stringify(av?.[f.key]) !== JSON.stringify(bv?.[f.key])) {
          rows.push({ domain: d.title, group: g.title, key: `${d.key}.${f.key}`, label: f.label, left: av?.[f.key], right: bv?.[f.key] });
        }
      }
    }
  }
  return rows;
}

export function PresetDiffViewer({ presets, defaultLeftId, defaultRightId }: Props) {
  const [leftId, setLeftId] = useState(defaultLeftId ?? presets[0]?.id ?? "");
  const [rightId, setRightId] = useState(defaultRightId ?? presets[1]?.id ?? presets[0]?.id ?? "");
  const [showJson, setShowJson] = useState(false);
  const left = presets.find((p) => p.id === leftId);
  const right = presets.find((p) => p.id === rightId);
  const rows = useMemo(() => (left && right ? diffPresets(left, right) : []), [left, right]);

  const picker = (value: string, set: (v: string) => void, label: string) => (
    <label className="text-xs">
      <span className="text-ink-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => set(e.target.value)}
        className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-xs text-ink"
      >
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} (v{p.version})
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="preset-diff-title">
      <div className="mb-4 flex items-center gap-2">
        <GitCompare className="h-4 w-4 text-accent" />
        <h2 id="preset-diff-title" className="text-base font-bold text-ink">
          Preset diff
        </h2>
      </div>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {picker(leftId, setLeftId, "Base")}
        {picker(rightId, setRightId, "Compare")}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-ink-muted">No differences across the 5 domains.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Changed parameters between the two presets</caption>
            <thead className="border-b border-line text-ink-muted">
              <tr>
                <th scope="col" className="py-1.5 pr-3 font-medium">Domain / group</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">Parameter</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">v{left?.version}</th>
                <th scope="col" className="py-1.5 font-medium">v{right?.version}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-line/60 align-top">
                  <td className="py-1.5 pr-3 text-ink-muted">
                    {r.domain} / {r.group}
                  </td>
                  <td className="py-1.5 pr-3 font-medium text-ink">{r.label}</td>
                  <td className="py-1.5 pr-3 font-mono text-danger line-through decoration-1">{formatValue(r.left)}</td>
                  <td className="py-1.5 font-mono font-semibold text-ok">{formatValue(r.right)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-ink-muted">{rows.length} changed parameters.</p>
        </div>
      )}

      <button
        type="button"
        onClick={() => setShowJson(!showJson)}
        className="mt-3 rounded border border-edge bg-raised px-2.5 py-1 text-xs text-ink hover:border-accent"
        aria-expanded={showJson}
      >
        {showJson ? "Hide" : "Show"} side-by-side JSON
      </button>
      {showJson && left && right && (
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {[left, right].map((p, i) => (
            <pre
              key={`${p.id}-${i}`}
              className="max-h-96 overflow-auto rounded-lg border border-line bg-ground p-3 font-mono text-[10px] leading-relaxed text-ink-body"
            >
              {JSON.stringify(p, null, 2)}
            </pre>
          ))}
        </div>
      )}
    </section>
  );
}
