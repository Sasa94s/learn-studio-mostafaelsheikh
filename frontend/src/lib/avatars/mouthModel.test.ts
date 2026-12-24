/** The studio character's mouth: nothing but its own dark inside may show between the lips. */
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { resetRig, type rigModel } from "./rigPose";
import { loadCharacter } from "./testCharacter";

const SHAPES = ["jawOpen", "mouthSmileLeft", "mouthSmileRight", "mouthFrownLeft", "mouthStretchLeft", "mouthUpperUpLeft", "mouthLowerDownRight", "mouthFunnel", "mouthPucker", "mouthLeft", "mouthClose"];

describe("the character's mouth", () => {
  let rig: ReturnType<typeof rigModel>;
  const mesh = (name: string): THREE.Mesh => {
    let found: THREE.Mesh | undefined;
    rig.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.replace(/_\d+$/, "") === name) found = o; // three.js numbers a mesh named like a bone
    });
    if (!found) throw new Error(`no mesh ${name}`);
    return found;
  };
  /** Every point of a mesh in metres, with one face shape fully on. */
  const points = (name: string, shape?: string): THREE.Vector3[] => {
    const m = mesh(name);
    const pos = m.geometry.getAttribute("position");
    const index = shape === undefined ? undefined : m.morphTargetDictionary?.[shape];
    const by = index === undefined ? undefined : m.geometry.morphAttributes.position?.[index];
    return Array.from({ length: pos.count }, (_, i) => {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i);
      return by ? p.add(new THREE.Vector3().fromBufferAttribute(by, i)) : p;
    });
  };
  beforeAll(async () => {
    rig = await loadCharacter();
    resetRig(rig);
  });

  it("keeps its inside fixed to the lips in every mouth shape, so no gap opens in the corners", () => {
    const head = points("Head");
    const inside = points("MouthInside");
    const pairs = inside.flatMap((p, i) => {
      const k = head.findIndex((q) => q.distanceTo(p) < 1e-5);
      return k < 0 ? [] : [[i, k] as const];
    });
    expect(pairs.length).toBeGreaterThan(40);
    for (const shape of SHAPES) {
      const a = points("MouthInside", shape);
      const b = points("Head", shape);
      expect(Math.max(...pairs.map(([i, k]) => a[i].distanceTo(b[k]))), shape).toBeLessThan(3e-4);
    }
  });
  it("has rows of teeth almost as wide as the lips", () => {
    const width = (list: THREE.Vector3[]) => Math.max(...list.map((p) => p.x)) - Math.min(...list.map((p) => p.x));
    const edge = points("MouthInside");
    expect(width(points("TeethUpper")) / width(edge)).toBeGreaterThan(0.75);
    expect(width(points("TeethLower")) / width(edge)).toBeGreaterThan(0.7);
  });
});
