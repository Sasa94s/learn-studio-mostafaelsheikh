import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { Sha256 } from "./sha256";

it("matches the platform's SHA-256 however the bytes are cut", () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 1000, 70_001]) {
    const data = Uint8Array.from({ length: size }, (_, i) => (i * 31 + size) & 255);
    const h = new Sha256();
    for (let at = 0, step = 1; at < size; at += step, step = (step * 7 + 3) % 997 || 1) h.update(data.subarray(at, Math.min(size, at + step)));
    expect(h.hex()).toBe(createHash("sha256").update(data).digest("hex"));
  }
});
