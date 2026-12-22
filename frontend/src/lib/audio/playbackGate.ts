/**
 * Holds the playback clocks while a scene's sound is being mixed, so the picture and the sound
 * start together instead of the first words being lost. The clocks (the timeline's and the lesson
 * preview's) ask `playbackHeld` on every frame and stand still while it is true.
 */
let holds = 0;

/** Holds the clocks; call the returned function once the sound has started or will not. */
export function holdPlayback(): () => void {
  holds++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holds--;
  };
}

export const playbackHeld = () => holds > 0;
