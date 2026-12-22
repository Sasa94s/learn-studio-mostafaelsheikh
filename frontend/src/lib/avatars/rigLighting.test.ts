import { describe, expect, it } from "vitest";
import {
  LIGHTING_PRESETS,
  LIGHTING_STORAGE_KEY,
  lightDirection,
  lightingFor,
  lightingKey,
  normalizeLighting,
  presetLighting,
  setLightingFor,
  type LightingPresetId,
} from "./rigLighting";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe("rig lighting", () => {
  it("has presets that survive normalising unchanged", () => {
    for (const id of Object.keys(LIGHTING_PRESETS) as LightingPresetId[]) {
      const p = presetLighting(id);
      expect(normalizeLighting(p)).toEqual(p);
    }
  });

  it("keeps values in range and fills what is missing from the preset", () => {
    const l = normalizeLighting({ preset: "cinematic", exposure: 99, key: { intensity: -3, color: "red", azimuth: 400 } });
    expect(l.exposure).toBe(2.5);
    expect(l.key.intensity).toBe(0);
    expect(l.key.color).toBe(LIGHTING_PRESETS.cinematic.key.color);
    expect(l.key.azimuth).toBe(180);
    expect(l.rim).toEqual(LIGHTING_PRESETS.cinematic.rim);
    expect(normalizeLighting("nonsense").preset).toBe("studio");
    expect(normalizeLighting({ preset: "neon" }).preset).toBe("studio");
  });

  it("points lights around a model that faces +Z", () => {
    const front = lightDirection({ azimuth: 0, elevation: 0 });
    expect(front[2]).toBeCloseTo(1);
    const behind = lightDirection({ azimuth: 180, elevation: 0 });
    expect(behind[2]).toBeCloseTo(-1);
    const left = lightDirection({ azimuth: 90, elevation: 0 });
    expect(left[0]).toBeCloseTo(1);
    const above = lightDirection({ azimuth: 0, elevation: 90 });
    expect(above[1]).toBeCloseTo(1);
  });

  it("keeps each avatar's lighting on this device", () => {
    const s = memory();
    expect(lightingFor("a", s).preset).toBe("studio");
    const custom = { ...presetLighting("cartoon"), preset: "custom" as const, exposure: 1.4 };
    setLightingFor("a", custom, s);
    expect(lightingFor("a", s)).toEqual(custom);
    expect(lightingFor("b", s).preset).toBe("studio");
    s.setItem(LIGHTING_STORAGE_KEY, "{broken");
    expect(lightingFor("a", s).preset).toBe("studio");
  });

  it("changes its key only when the light changes", () => {
    const a = presetLighting("soft");
    expect(lightingKey(a)).toBe(lightingKey({ ...a, preset: "custom" }));
    expect(lightingKey(a)).not.toBe(lightingKey({ ...a, exposure: 1.2 }));
  });
});
