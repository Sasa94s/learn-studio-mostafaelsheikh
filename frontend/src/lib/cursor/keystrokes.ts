/**
 * Keystroke callouts: the cursor track's keys turned into short on-screen labels such as
 * "⌘ ⇧ P" or the words being typed. Shortcuts get their own callout; plain typing that comes
 * in one burst joins one callout. Keys typed in a sensitive field arrive redacted from the
 * recorder and are shown only as dots.
 */
import type { CursorEffects, CursorKey, KeyLabelStyle } from "./types";

export interface KeystrokeCallout {
  start: number;
  end: number;
  /** "combo" for shortcuts and named keys, "text" for typing. */
  kind: "combo" | "text";
  label: string;
  /** Right-to-left when the typed text is Arabic. */
  rtl: boolean;
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn", "OS", "Hyper", "Super"]);

const NAMED: Record<string, { mac: string; windows: string }> = {
  Enter: { mac: "↩", windows: "Enter" },
  Escape: { mac: "esc", windows: "Esc" },
  Tab: { mac: "⇥", windows: "Tab" },
  Backspace: { mac: "⌫", windows: "Backspace" },
  Delete: { mac: "⌦", windows: "Del" },
  ArrowUp: { mac: "↑", windows: "↑" },
  ArrowDown: { mac: "↓", windows: "↓" },
  ArrowLeft: { mac: "←", windows: "←" },
  ArrowRight: { mac: "→", windows: "→" },
  Home: { mac: "↖", windows: "Home" },
  End: { mac: "↘", windows: "End" },
  PageUp: { mac: "⇞", windows: "PgUp" },
  PageDown: { mac: "⇟", windows: "PgDn" },
  " ": { mac: "Space", windows: "Space" },
  Insert: { mac: "Ins", windows: "Ins" },
  PrintScreen: { mac: "PrtSc", windows: "PrtSc" },
};

const MOD_LABELS: Record<"ctrl" | "alt" | "shift" | "meta", { mac: string; windows: string }> = {
  ctrl: { mac: "⌃", windows: "Ctrl" },
  alt: { mac: "⌥", windows: "Alt" },
  shift: { mac: "⇧", windows: "Shift" },
  meta: { mac: "⌘", windows: "Win" },
};

/** Apple's order for modifiers is ⌃ ⌥ ⇧ ⌘; Windows writes Ctrl + Shift + Alt. */
const MOD_ORDER: Record<KeyLabelStyle, ("ctrl" | "alt" | "shift" | "meta")[]> = {
  mac: ["ctrl", "alt", "shift", "meta"],
  windows: ["ctrl", "shift", "alt", "meta"],
};

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function isModifierOnly(k: CursorKey): boolean {
  return MODIFIER_KEYS.has(k.key);
}

function isFunctionKey(key: string): boolean {
  return /^F([1-9]|1[0-9]|2[0-4])$/.test(key);
}

/** A key that names an action rather than a character. */
export function isNamedKey(key: string): boolean {
  return key in NAMED || isFunctionKey(key) || key.length > 1;
}

/** A shortcut: pressed with Ctrl, Alt or Cmd, or a named key such as Enter or an arrow. */
export function isShortcut(k: CursorKey): boolean {
  if (k.redacted) return false;
  if (k.ctrl || k.meta || (k.alt && k.key.length > 1)) return true;
  if (k.alt && k.code && /^Key|^Digit/.test(k.code)) return true;
  return k.key !== " " && isNamedKey(k.key);
}

/** The key's face: letters upper case, named keys by symbol or word. */
export function keyFace(k: CursorKey, style: KeyLabelStyle): string {
  if (k.redacted) return "•";
  const named = NAMED[k.key];
  if (named) return named[style];
  if (isFunctionKey(k.key)) return k.key;
  // With Alt or Option the key value is often a special character; show the physical key.
  if (k.code && /^Key[A-Z]$/.test(k.code) && (k.alt || k.ctrl || k.meta)) return k.code.slice(3);
  if (k.code && /^Digit\d$/.test(k.code) && (k.alt || k.ctrl || k.meta)) return k.code.slice(5);
  return k.key.length === 1 ? k.key.toUpperCase() : k.key;
}

/** "⌘ ⇧ P" (Mac) or "Ctrl + Shift + P" (Windows). Shift is shown only on shortcuts. */
export function formatCombo(k: CursorKey, style: KeyLabelStyle): string {
  const mods = MOD_ORDER[style].filter((m) => k[m]).map((m) => MOD_LABELS[m][style]);
  const parts = [...mods, keyFace(k, style)];
  return style === "mac" ? parts.join(" ") : parts.join(" + ");
}

/** Build every callout of a clip from its keys. */
export function buildKeystrokeCallouts(keys: CursorKey[], settings: CursorEffects["keystrokes"]): KeystrokeCallout[] {
  if (!settings.enabled) return [];
  const out: (KeystrokeCallout & { last: number; count: number; base: string })[] = [];
  for (const k of keys) {
    if (isModifierOnly(k)) continue;
    const prev = out[out.length - 1];
    const joined = prev && k.t - prev.last <= settings.joinWithinMs;
    if (isShortcut(k)) {
      const label = formatCombo(k, settings.labelStyle);
      if (joined && prev.kind === "text" && k.key === "Backspace" && !k.ctrl && !k.meta && !k.alt) {
        // Backspace while typing takes back the last character, so the callout shows what stays.
        prev.label = Array.from(prev.label).slice(0, -1).join("");
        prev.last = k.t;
        continue;
      }
      if (joined && prev.kind === "combo" && prev.base === label) {
        prev.count += 1;
        prev.label = `${label} ×${prev.count}`;
        prev.last = k.t;
        continue;
      }
      out.push({ start: k.t, end: k.t, last: k.t, kind: "combo", label, base: label, count: 1, rtl: false });
      continue;
    }
    if (!settings.showTyping) continue;
    const ch = k.redacted ? "•" : k.key;
    if (joined && prev.kind === "text") {
      prev.label += ch;
      prev.last = k.t;
      continue;
    }
    out.push({ start: k.t, end: k.t, last: k.t, kind: "text", label: ch, base: "", count: 1, rtl: false });
  }
  const result = out
    .filter((c) => c.label.trim().length > 0 || c.kind === "combo")
    .map((c) => ({ start: c.start, end: c.last + settings.holdMs, kind: c.kind, label: c.label, rtl: ARABIC.test(c.label) }));
  // A callout ends when the next one starts, so two never overlap.
  for (let i = 0; i + 1 < result.length; i++) result[i].end = Math.min(result[i].end, result[i + 1].start);
  return result;
}

/** The callout showing at t, with its fade (0 to 1) for the first and last 120 ms. */
export function calloutAt(callouts: KeystrokeCallout[], t: number): { callout: KeystrokeCallout; opacity: number } | null {
  const c = callouts.find((x) => t >= x.start && t < x.end);
  if (!c) return null;
  const fade = 120;
  const opacity = Math.min(1, (t - c.start) / fade + 0.35, (c.end - t) / fade);
  return { callout: c, opacity: Math.max(0, Math.min(1, opacity)) };
}

/** The text shown on screen at t for a text callout: only what was typed so far. */
export function typedSoFar(keys: CursorKey[], callout: KeystrokeCallout, t: number, settings: CursorEffects["keystrokes"]): string {
  if (callout.kind !== "text") return callout.label;
  const partial = buildKeystrokeCallouts(
    keys.filter((k) => k.t >= callout.start && k.t <= t),
    settings
  )[0];
  return partial?.kind === "text" ? partial.label : callout.label;
}
