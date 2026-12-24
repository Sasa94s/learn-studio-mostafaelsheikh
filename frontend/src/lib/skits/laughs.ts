/**
 * Who laughs in the quiet after a line. The faces (acting.ts) and the sounds (lib/reactions/skitSounds.ts)
 * both ask here, so nobody laughs without being heard and no laugh comes from a straight face.
 */
import type { Skit, SkitEmotion } from "@/types/skit";

/** How somebody can be about to answer a joke and still laugh at it first. */
const AMUSED: readonly SkitEmotion[] = ["calm", "happy", "proud", "laughing"];

/** The ids of the people who laugh after line `i`. -1 is the moment before the first line. */
export function laughersAfter(skit: Pick<Skit, "cast"> & { lines: readonly Pick<Skit["lines"][number], "who" | "beat" | "emotion">[] }, i: number): string[] {
  const line = skit.lines[i];
  const next = skit.lines[i + 1];
  // A line that is said laughing starts with the laugh.
  const first = next?.emotion === "laughing" ? next.who : null;
  if (line?.beat !== "joke") return first ? [first] : [];
  return skit.cast.filter((m) => m.id === first || (m.id !== line.who && (next?.who !== m.id || AMUSED.includes(next.emotion)))).map((m) => m.id);
}
