import schemaJson from "@shared/blueprint-schema.json";
import type { BlueprintPreset } from "@/types/blueprint";

export type DomainKey = "primaryChar" | "secondaryChar" | "background" | "dialogueTheme" | "droneDesign";
export type DomainTab = "primary" | "secondary" | "background" | "dialogue" | "drone";

export interface FieldGuardrail {
  equals?: boolean | string | number;
  max?: number;
  min?: number;
  reason: string;
}

export interface FieldDef {
  key: string;
  label: string;
  kind: "range" | "select" | "multiselect" | "toggle" | "text" | "color";
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: string[];
  readOnly?: boolean;
  guardrail?: FieldGuardrail;
  /** Background colors to check WCAG contrast against, keyed by a short label. */
  contrastAgainst?: Record<string, string>;
  minContrast?: number;
  contrastNote?: string;
  /** Low contrast is shown as advisory rather than a failure. */
  contrastAdvisory?: boolean;
  /** Name of a toggle in the same domain that makes this field irrelevant when true. */
  disabledWhen?: string;
}

export interface FieldGroup {
  title: string;
  fields: FieldDef[];
}

export interface DomainDef {
  key: DomainKey;
  tab: DomainTab;
  title: string;
  groups: FieldGroup[];
}

export const BLUEPRINT_SCHEMA = schemaJson as unknown as {
  schemaVersion: string;
  domains: DomainDef[];
};

export const DOMAINS: DomainDef[] = BLUEPRINT_SCHEMA.domains;

export function domainFields(domain: DomainKey): FieldDef[] {
  const def = DOMAINS.find((d) => d.key === domain);
  return def ? def.groups.flatMap((g) => g.fields) : [];
}

export function getField(domain: DomainKey, key: string): FieldDef | undefined {
  return domainFields(domain).find((f) => f.key === key);
}

/** True when the field cannot be edited in the studio (read-only or pinned by a guardrail). */
export function isLocked(field: FieldDef): boolean {
  return Boolean(field.readOnly || (field.guardrail && field.guardrail.equals !== undefined));
}

/** Formats a value the same way in TypeScript and Python so prompts and checksums match. */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  return String(value);
}

/** "Label: value unit" lines for one domain, in schema order. Used by the prompt compiler. */
export function parameterSheet(domain: DomainKey, values: Record<string, unknown>): string {
  return DOMAINS.find((d) => d.key === domain)!
    .groups.map((g) => {
      const lines = g.fields.map((f) => {
        const unit = f.unit ? (f.unit === "f/" ? "" : ` ${f.unit}`) : "";
        const prefix = f.unit === "f/" ? "f/" : "";
        return `- ${f.label}: ${prefix}${formatValue(values[f.key])}${unit}`;
      });
      return [`[${g.title}]`, ...lines].join("\n");
    })
    .join("\n");
}

export interface GuardrailViolation {
  domain: DomainKey;
  key: string;
  label: string;
  reason: string;
  found: unknown;
  enforced: unknown;
}

/**
 * Returns a copy of the preset with every guardrail and read-only field forced to its
 * required value, plus the list of fields that had to change. Read-only fields take
 * their value from `canonical` (the shipped master preset).
 */
export function applyGuardrails(
  preset: BlueprintPreset,
  canonical: BlueprintPreset
): { preset: BlueprintPreset; violations: GuardrailViolation[] } {
  const next = JSON.parse(JSON.stringify(preset)) as BlueprintPreset;
  const violations: GuardrailViolation[] = [];
  for (const d of DOMAINS) {
    const values = next[d.key] as unknown as Record<string, unknown>;
    const canon = canonical[d.key] as unknown as Record<string, unknown>;
    for (const f of d.groups.flatMap((g) => g.fields)) {
      let enforced: unknown = values[f.key];
      if (f.guardrail?.equals !== undefined) enforced = f.guardrail.equals;
      else if (f.readOnly) enforced = canon[f.key];
      if (typeof enforced === "number" && f.guardrail?.max !== undefined) enforced = Math.min(enforced, f.guardrail.max);
      if (typeof enforced === "number" && f.guardrail?.min !== undefined) enforced = Math.max(enforced, f.guardrail.min);
      if (JSON.stringify(enforced) !== JSON.stringify(values[f.key])) {
        violations.push({
          domain: d.key,
          key: f.key,
          label: f.label,
          reason: f.guardrail?.reason ?? "Synced read-only value.",
          found: values[f.key],
          enforced,
        });
        values[f.key] = enforced;
      }
    }
  }
  return { preset: next, violations };
}

/** Fills fields missing from older saved presets with canonical values, then applies guardrails. */
export function normalizePreset(raw: BlueprintPreset, canonical: BlueprintPreset): BlueprintPreset {
  const merged = JSON.parse(JSON.stringify(raw)) as BlueprintPreset;
  for (const d of DOMAINS) {
    const target = ((merged as unknown as Record<string, unknown>)[d.key] ?? {}) as Record<string, unknown>;
    const canon = canonical[d.key] as unknown as Record<string, unknown>;
    for (const f of d.groups.flatMap((g) => g.fields)) {
      if (target[f.key] === undefined) target[f.key] = JSON.parse(JSON.stringify(canon[f.key]));
    }
    (merged as unknown as Record<string, unknown>)[d.key] = target;
  }
  return applyGuardrails(merged, canonical).preset;
}

/** Bumps the patch number of a semver string ("1.0.0" -> "1.0.1"). */
export function bumpPatch(version: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) return "1.0.1";
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

/** Numeric semver comparison of the major.minor.patch part. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}
