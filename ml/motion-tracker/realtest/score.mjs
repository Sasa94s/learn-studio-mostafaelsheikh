// Scores both trackers against hand-placed marks. Plain functions, tested in score.test.mjs.
// A mark is {mouthR, mouthL, lipTop, lipBottom, eyeRTop, eyeRBottom, eyeLTop, eyeLBottom}, each
// [x, y] in video pixels. R and L are the person's own. A tracker's answer has the same names.

export const POINTS = ["mouthR", "mouthL", "lipTop", "lipBottom", "eyeRTop", "eyeRBottom", "eyeLTop", "eyeLBottom"];

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;

/** Distance between the eyes in pixels: the ruler every other length is divided by. */
export const ruler = (m) => dist(mid(m.eyeRTop, m.eyeRBottom), mid(m.eyeLTop, m.eyeLBottom));

/** The lengths that make lips and lids look right on a character. */
export const MEASURES = {
  lipOpening: (m) => dist(m.lipTop, m.lipBottom),
  mouthWidth: (m) => dist(m.mouthR, m.mouthL),
  eyeOpening: (m) => (dist(m.eyeRTop, m.eyeRBottom) + dist(m.eyeLTop, m.eyeLBottom)) / 2,
};

/** Each frame's errors, in percent of the distance between the eyes. */
export function frameErrors(truth, got) {
  const r = ruler(truth) / 100;
  const out = {};
  for (const [k, f] of Object.entries(MEASURES)) out[k] = Math.abs(f(got) - f(truth)) / r;
  out.lipPoints = mean(["mouthR", "mouthL", "lipTop", "lipBottom"].map((p) => dist(truth[p], got[p]))) / r;
  return out;
}

/** A small repeatable random source, so the same marks always give the same interval. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Average error of both, and the 95% range of (theirs - ours) from resampling the frames. A side
 * wins only when that whole range is on its side of zero; otherwise it is a tie.
 */
export function paired(ours, theirs, seed = 1) {
  const n = ours.length;
  if (n < 8) return { n, ours: n ? mean(ours) : null, theirs: n ? mean(theirs) : null, low: null, high: null, winner: "few" };
  const d = ours.map((x, i) => theirs[i] - x);
  const rnd = random(seed);
  const boots = Array.from({ length: 2000 }, () => mean(d.map(() => d[Math.floor(rnd() * n)]))).sort((a, b) => a - b);
  const [low, high] = [boots[50], boots[1949]];
  return { n, ours: mean(ours), theirs: mean(theirs), low, high, winner: low > 0 ? "ours" : high < 0 ? "theirs" : "tie" };
}

/** Chance that a frame with the sign scores above one without it: 1 perfect, 0.5 a coin toss. */
export function auc(scores, has) {
  const yes = scores.filter((_, i) => has[i]);
  const no = scores.filter((_, i) => !has[i]);
  if (yes.length < 3 || no.length < 3) return null;
  let s = 0;
  for (const a of yes) for (const b of no) s += a > b ? 1 : a === b ? 0.5 : 0;
  return s / (yes.length * no.length);
}

/** How much the lip points move from one frame to the next, in percent of the eye distance. */
export function jitter(frames) {
  const moves = [];
  for (let i = 1; i < frames.length; i++) {
    const [a, b] = [frames[i - 1], frames[i]];
    if (!a || !b) continue;
    moves.push((mean(["mouthR", "mouthL", "lipTop", "lipBottom"].map((p) => dist(a[p], b[p]))) / ruler(a)) * 100);
  }
  if (moves.length < 5) return null;
  return moves.sort((a, b) => a - b)[Math.floor(moves.length / 2)];
}

/**
 * @param marks [{index, points, tongue, lipUnderTeeth, hand}] the marked frames
 * @param runs {ours, theirs}: per analysed frame {points, tongue, roll} or null when not found
 * @param still [from, to) analysed frames where the face was asked to be still
 */
export function report(marks, runs, still) {
  const both = marks.filter((m) => runs.ours[m.index] && runs.theirs[m.index]);
  const errs = both.map((m) => ({ hand: m.hand, ours: frameErrors(m.points, runs.ours[m.index].points), theirs: frameErrors(m.points, runs.theirs[m.index].points) }));
  const measures = {};
  for (const k of [...Object.keys(MEASURES), "lipPoints"]) measures[k] = paired(errs.map((e) => e.ours[k]), errs.map((e) => e.theirs[k]));
  const hands = errs.filter((e) => e.hand);
  measures.lipPointsWithHand = paired(hands.map((e) => e.ours.lipPoints), hands.map((e) => e.theirs.lipPoints));
  const sign = (side, tag, value) => auc(both.map((m) => runs[side][m.index][value]), both.map((m) => m[tag]));
  return {
    marked: marks.length,
    compared: both.length,
    found: { ours: mean(runs.ours.map((x) => (x ? 1 : 0))), theirs: mean(runs.theirs.map((x) => (x ? 1 : 0))) },
    measures,
    signs: {
      tongue: { count: both.filter((m) => m.tongue).length, ours: sign("ours", "tongue", "tongue"), theirs: null },
      lipUnderTeeth: { count: both.filter((m) => m.lipUnderTeeth).length, ours: sign("ours", "lipUnderTeeth", "roll"), theirs: sign("theirs", "lipUnderTeeth", "roll") },
    },
    jitter: { ours: jitter(runs.ours.slice(...still).map((x) => x?.points)), theirs: jitter(runs.theirs.slice(...still).map((x) => x?.points)) },
  };
}
