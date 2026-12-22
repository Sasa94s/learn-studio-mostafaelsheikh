import assert from "node:assert/strict";
import test from "node:test";
import { auc, frameErrors, jitter, paired, report } from "./score.mjs";

const face = (open = 10, dx = 0) => ({
  mouthR: [80 + dx, 200], mouthL: [140 + dx, 200], lipTop: [110 + dx, 200 - open / 2], lipBottom: [110 + dx, 200 + open / 2],
  eyeRTop: [60, 95], eyeRBottom: [60, 105], eyeLTop: [160, 95], eyeLBottom: [160, 105],
});

test("errors are in percent of the distance between the eyes", () => {
  const e = frameErrors(face(10), face(15));
  assert.equal(e.lipOpening, 5);
  assert.equal(e.mouthWidth, 0);
  assert.equal(frameErrors(face(), face(10, 3)).lipPoints, 3);
});

test("a winner needs the whole range on its side", () => {
  const good = Array.from({ length: 40 }, (_, i) => 2 + (i % 3));
  assert.equal(paired(good, good.map((x) => x + 1)).winner, "ours");
  assert.equal(paired(good.map((x) => x + 1), good).winner, "theirs");
  assert.equal(paired(good, good.map((x, i) => x + (i % 2 ? 3 : -3))).winner, "tie");
  assert.equal(paired([1, 2], [3, 4]).winner, "few");
});

test("signs and jitter", () => {
  assert.equal(auc([0.9, 0.8, 0.7, 0.1, 0.2, 0.3], [true, true, true, false, false, false]), 1);
  assert.equal(auc([1, 2], [true, false]), null);
  assert.equal(jitter(Array.from({ length: 10 }, () => face())), 0);
  assert.equal(jitter(Array.from({ length: 10 }, (_, i) => face(10, i % 2))), 1);
});

test("a frame a tracker missed is not compared, and is counted as missed", () => {
  const ok = { points: face(), tongue: 0, roll: 0 };
  const marks = Array.from({ length: 20 }, (_, i) => ({ index: i, points: face(), tongue: false, lipUnderTeeth: false, hand: i > 9 }));
  const r = report(marks, { ours: marks.map(() => ok), theirs: marks.map((_, i) => (i < 5 ? null : ok)) }, [0, 10]);
  assert.equal(r.compared, 15);
  assert.equal(r.found.theirs, 0.75);
  assert.equal(r.measures.lipPointsWithHand.n, 10);
});
