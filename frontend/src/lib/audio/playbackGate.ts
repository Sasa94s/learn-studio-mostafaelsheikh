/**
 * The time the playheads (the timeline's and the lesson preview's) run on. It stands still while a
 * scene's sound is being mixed, so the picture and the sound start together instead of the first
 * words being lost. It does not depend on frames being drawn: a frame that comes late still finds
 * out exactly how long the scene has played.
 */
let holds = 0;
let heldSince = 0;
let heldMs = 0;

/** Stops the time; call the returned function once the sound has started or will not. */
export function holdPlayback(): () => void {
  if (!holds++) heldSince = performance.now();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (!--holds) heldMs += performance.now() - heldSince;
  };
}

/** Milliseconds that count as playing. Only differences mean something. */
export const playClock = () => (holds ? heldSince : performance.now()) - heldMs;

let jumps = 0;

/** Someone moved the playhead (a click on the timeline, a seek), so the sound has to follow it. */
export function playheadJumped(): void {
  jumps++;
}

/** Counts the jumps: a new number means the playhead was moved since. */
export const playheadJumps = () => jumps;
