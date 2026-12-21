import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { diffPresets } from "@/components/blueprint/PresetDiffViewer";
import { DOMAINS, applyGuardrails, bumpPatch, domainFields, normalizePreset } from "./schema";
import { contrastRatio, isBluePurple, wcagTextLevel } from "./contrast";
import type { BlueprintPreset } from "@/types/blueprint";

const master = DEFAULT_PRESETS[0];

describe("blueprint schema", () => {
  it("covers every field of every preset domain, and nothing else", () => {
    for (const preset of DEFAULT_PRESETS) {
      for (const d of DOMAINS) {
        const presetKeys = Object.keys(preset[d.key]).sort();
        const schemaKeys = domainFields(d.key).map((f) => f.key).sort();
        expect(schemaKeys, `${preset.id}.${d.key}`).toEqual(presetKeys);
      }
    }
  });

  it("keeps every shipped preset inside its ranges and options", () => {
    for (const preset of DEFAULT_PRESETS) {
      for (const d of DOMAINS) {
        const values = preset[d.key] as unknown as Record<string, unknown>;
        for (const f of domainFields(d.key)) {
          const v = values[f.key];
          if (f.kind === "range") {
            expect(v as number, `${preset.id}.${d.key}.${f.key}`).toBeGreaterThanOrEqual(f.min!);
            expect(v as number, `${preset.id}.${d.key}.${f.key}`).toBeLessThanOrEqual(f.max!);
          }
          if (f.kind === "select") expect(f.options, `${preset.id}.${d.key}.${f.key}`).toContain(v);
        }
      }
    }
  });

  it("ships presets that already satisfy every guardrail", () => {
    for (const preset of DEFAULT_PRESETS) {
      expect(applyGuardrails(preset, master).violations, preset.id).toEqual([]);
    }
  });

  it("forces guardrails over edits", () => {
    const bad: BlueprintPreset = JSON.parse(JSON.stringify(master));
    bad.primaryChar.noGlassesEnforced = false;
    bad.secondaryChar.exaggerationCap = 0.4;
    bad.secondaryChar.badgeTextAr = "بإشراف مصطفى";
    bad.background.forbidBluePurpleNeon = false;
    bad.droneDesign.switchTransitionMs = 500;
    const { preset, violations } = applyGuardrails(bad, master);
    // Glasses and neon are look settings now (per avatar and preset), not locks.
    expect(preset.primaryChar.noGlassesEnforced).toBe(false);
    expect(preset.secondaryChar.exaggerationCap).toBe(0.25);
    expect(preset.secondaryChar.badgeTextAr).toBe("مولّد بالذكاء الاصطناعي");
    expect(preset.background.forbidBluePurpleNeon).toBe(false);
    expect(preset.droneDesign.switchTransitionMs).toBe(330);
    expect(violations).toHaveLength(3);
  });

  it("fills fields missing from older saved presets", () => {
    const old = JSON.parse(JSON.stringify(master));
    delete old.background.vignetteOpacity;
    delete old.droneDesign.switchTransitionOrigin;
    const fixed = normalizePreset(old, master);
    expect(fixed.background.vignetteOpacity).toBe(master.background.vignetteOpacity);
    expect(fixed.droneDesign.switchTransitionOrigin).toBe("synced-roleLens.motion.ts@d328f34");
  });

  it("bumps patch versions", () => {
    expect(bumpPatch("1.0.0")).toBe("1.0.1");
    expect(bumpPatch("2.3.9")).toBe("2.3.10");
  });

  it("diffs v1.0.0 against v1.0.1", () => {
    const v101 = DEFAULT_PRESETS.find((p) => p.version === "1.0.1")!;
    const keys = diffPresets(master, v101).map((r) => r.key);
    expect(keys).toEqual(
      expect.arrayContaining(["version", "primaryChar.shotType", "primaryChar.focalLengthMm", "background.keyLightKelvinDarkTheme"])
    );
  });
});

describe("contrast", () => {
  it("matches known WCAG ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#7a4e0d", "#f3f2eb")!).toBeGreaterThan(4.5);
    expect(wcagTextLevel(4.6)).toBe("AA");
    expect(wcagTextLevel(2.5)).toBe("fail");
  });

  it("flags blue and purple overrides but not brand colors", () => {
    expect(isBluePurple("#3355ff")).toBe(true);
    expect(isBluePurple("#9b30ff")).toBe(true);
    expect(isBluePurple("#7a4e0d")).toBe(false);
    expect(isBluePurple("#2F3336")).toBe(false);
  });

  it("keeps the shipped drone bezel readable behind the lens strokes", () => {
    expect(contrastRatio(master.droneDesign.bezelHex, "#f2f3ee")!).toBeGreaterThanOrEqual(4.5);
  });
});
