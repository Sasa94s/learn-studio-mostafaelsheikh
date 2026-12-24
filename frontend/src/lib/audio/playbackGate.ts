/**
 * The time the playheads (the timeline's and the lesson preview's) run on. While a scene's sound
 * plays, the sound is the clock: the time is the speakers' own, so the picture cannot drift from
 * the voice. Without sound it is the page's clock. It stands still while a scene's sound is being
 * mixed, so the two start together instead of the first words being lost. It does not depend on
 * frames being drawn: a frame that comes late still finds out exactly how long the scene has played.
 */

/** Milliseconds of the sound that is playing, or null when it is not running. */
export type SoundClock = () => number | null;

let sound: SoundClock | null = null;
let holds = 0;
/** The time when the clock was last changed, and what the running clock said then. */
let base = 0;
let since = 0;
let onSound = false;

/** Goes on from `value` with the sound when it runs, else with the page's clock. */
function restart(value: number) {
  base = value;
  const heard = sound?.() ?? null;
  onSound = heard !== null;
  since = heard ?? performance.now();
}

/** Milliseconds that count as playing. Only differences mean something. */
export function playClock(): number {
  if (holds) return base;
  const heard = onSound ? sound?.() ?? null : null;
  if (onSound && heard === null) {
    // The sound stopped by itself (another device took the speakers): go on with the page's clock.
    onSound = false;
    since = performance.now();
  }
  const now = heard ?? performance.now();
  base += Math.max(0, now - since);
  since = now;
  return base;
}

/** Stops the time; call the returned function once the sound has started or will not. */
export function holdPlayback(): () => void {
  if (!holds) base = playClock();
  holds++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (!--holds) restart(base);
  };
}

/** Runs the time on a sound that has started; the returned function gives it back to the page's clock. */
export function followSound(clock: SoundClock): () => void {
  const now = playClock();
  sound = clock;
  if (!holds) restart(now);
  return () => {
    if (sound !== clock) return;
    const last = playClock();
    sound = null;
    if (!holds) restart(last);
  };
}

let jumps = 0;

/** Someone moved the playhead (a click on the timeline, a seek), so the sound has to follow it. */
export function playheadJumped(): void {
  jumps++;
}

/** Counts the jumps: a new number means the playhead was moved since. */
export const playheadJumps = () => jumps;
