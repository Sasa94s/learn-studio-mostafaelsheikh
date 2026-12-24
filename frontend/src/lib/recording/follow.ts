/**
 * Side by side, the takes nobody hears follow the one that is heard. Each take pauses in its own places, so a picture
 * can get ahead of its word. It then waits there; going back to say it again would look like a stutter.
 */

/** A picture may be this far ahead of its word before it waits. */
const AHEAD_S = 0.15;
/** This far behind, it jumps to its word. */
const BEHIND_S = 0.35;
/** Further ahead than a pause explains: the playhead was moved back. */
const MOVED_BACK_S = 1;

export type FollowStep = "play" | "wait" | "jump";

/** What a picture at `atS` does when its word is at `wantS`. One that waits goes on when its word reaches it. */
export function followStep(atS: number, wantS: number, waiting: boolean): FollowStep {
  const ahead = atS - wantS;
  if (ahead > MOVED_BACK_S || -ahead > BEHIND_S) return "jump";
  return ahead > (waiting ? 0 : AHEAD_S) ? "wait" : "play";
}
