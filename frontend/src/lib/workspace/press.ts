/** Whether something in the page is being pressed, so that nothing moves away from under the pointer. */

let down = false;
let presses = 0;
let waiting: (() => void)[] = [];

function letGo() {
  // The click comes after the pointer is up.
  const mine = presses;
  setTimeout(() => {
    if (mine !== presses) return; // Pressed again since.
    down = false;
    const all = waiting;
    waiting = [];
    for (const go of all) go();
  });
}

/** Follows the pointer from now on. Returns what stops it. */
export function watchPresses(target: Window = window): () => void {
  const press = () => {
    down = true;
    presses++;
  };
  target.addEventListener("pointerdown", press, true);
  target.addEventListener("pointerup", letGo, true);
  target.addEventListener("pointercancel", letGo, true);
  target.addEventListener("blur", letGo);
  return () => {
    target.removeEventListener("pointerdown", press, true);
    target.removeEventListener("pointerup", letGo, true);
    target.removeEventListener("pointercancel", letGo, true);
    target.removeEventListener("blur", letGo);
    letGo();
  };
}

/** Resolves at once, or when what is pressed now has been let go and its click is over. */
export const released = (): Promise<void> => (down ? new Promise((go) => waiting.push(go)) : Promise.resolve());
