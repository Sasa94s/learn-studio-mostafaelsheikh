/** What the browser does with full screen, so the queue can be tested without one. */
export interface FullScreenHost<E> {
  current: () => E | null;
  request: (el: E) => Promise<void>;
  exit: () => Promise<void>;
  /** Answers when the window has finished moving; `on` is whether something is full screen now. */
  settled: (on: boolean) => Promise<void>;
}

interface Ask<E> {
  /** Go into `el`, or out of it. */
  into: boolean;
  el: E;
  done: (taken: boolean) => void;
  failed: (why: unknown) => void;
}

/**
 * Goes in and out of full screen one move at a time. macOS animates the window, and a page that
 * asks for the way back before it has arrived gets stuck, so a move waits for the one before.
 * Only the last thing asked for while waiting is done: the browser allows one way in for each
 * press, so in, out and in again must not become two of them.
 */
export function fullScreenQueue<E>(host: FullScreenHost<E>) {
  let running = false;
  /** While the browser is being asked, what it reports is this queue's own doing. */
  let asking = false;
  let target: E | null = null;
  let waiting: Ask<E> | null = null;

  const next = (): E | null => (running ? target : host.current());

  const run = async () => {
    while (waiting) {
      const { into, el, done, failed }: Ask<E> = waiting;
      waiting = null;
      asking = true;
      try {
        if (into && host.current() !== el) await host.request(el);
        else if (!into && host.current() === el) await host.exit();
        done(true);
      } catch (why) {
        if (!waiting) target = host.current();
        failed(why);
      }
      asking = false;
      await host.settled(!!host.current()).catch(() => {});
    }
    running = false;
  };

  const ask = (into: boolean, el: E) =>
    new Promise<boolean>((done, failed) => {
      waiting?.done(false);
      waiting = { into, el, done, failed };
      target = into ? el : null;
      if (running) return;
      running = true;
      void run();
    });

  return {
    /** What is full screen once everything asked for is done. */
    next,
    /** Whether the window is still on its way. */
    moving: () => running,
    /** Tells the queue that the browser went in or out, which it also does by itself. */
    changed: () => {
      if (running && !asking && !waiting) target = host.current();
    },
    /** Answers false when something else was asked for before its turn came. */
    enter: (el: E): Promise<boolean> => ask(true, el),
    /** Leaves only if `el` is what is, or is about to be, full screen. */
    leave: (el: E): Promise<boolean> => (next() === el ? ask(false, el) : Promise.resolve(false)),
  };
}
