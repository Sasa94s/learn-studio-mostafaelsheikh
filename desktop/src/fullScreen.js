"use strict";

/**
 * macOS moves a window in and out of full screen with an animation of under a second. A page that
 * leaves before the way in has ended stays stuck: the window is small again and the page still
 * believes it fills the screen. This follows the window, so the page can wait for its turn.
 */
const TOO_LONG_MS = 3000;

function watchFullScreen(win) {
  /** Whether the page asked for full screen, and whether the window has reached it. */
  let page = false;
  let native = win.isFullScreen();
  /** The person's own full screen (the green button) was on before the page asked; it stays after. */
  let before = false;
  let moving = false;
  const waiting = new Set();

  const check = () => waiting.forEach((one) => one());
  win.on("enter-html-full-screen", () => {
    page = true;
    before = native;
    moving = !native;
    check();
  });
  win.on("leave-html-full-screen", () => {
    page = false;
    moving = native && !before;
    check();
  });
  win.on("enter-full-screen", () => {
    native = true;
    moving = false;
    check();
  });
  win.on("leave-full-screen", () => {
    native = false;
    moving = false;
    check();
  });

  return {
    /** Answers when the window has stopped moving and the page's full screen is `on`, or after 3 seconds. */
    settled: (on) =>
      new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          waiting.delete(one);
          resolve();
        };
        const one = () => page === !!on && !moving && done();
        const timer = setTimeout(done, TOO_LONG_MS);
        waiting.add(one);
        one();
      }),
  };
}

module.exports = { watchFullScreen };
