import { describe, expect, it } from "vitest";
import { fullScreenQueue } from "./fullScreenQueue";

/** A window as on macOS: a step taken while it still moves breaks it. */
function mac() {
  let current: string | null = null;
  let moving = false;
  const log: string[] = [];
  let land: () => void = () => {};
  const move = (to: string | null) => {
    log.push(to ? `enter ${to}` : "exit");
    if (moving) log.push("STUCK");
    current = to;
    moving = true;
    return Promise.resolve();
  };
  const queue = fullScreenQueue<string>({
    current: () => current,
    request: (el) => (el === "refused" ? Promise.reject(new Error("no")) : move(el)),
    exit: () => move(null),
    settled: () => (moving ? new Promise<void>((r) => (land = () => ((moving = false), r()))) : Promise.resolve()),
  });
  const rest = () => new Promise((r) => setTimeout(r, 0));
  const thrownOut = () => {
    current = null;
    queue.changed();
  };
  return { queue, log, thrownOut, land: async () => (await rest(), land(), await rest()) };
}

describe("fullScreenQueue", () => {
  it("leaves only after the window has arrived", async () => {
    const { queue, log, land } = mac();
    await queue.enter("page");
    void queue.leave("page");
    expect(queue.next()).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    expect(log).toEqual(["enter page"]);
    await land();
    expect(log).toEqual(["enter page", "exit"]);
  });

  it("goes back in after the way out has ended", async () => {
    const { queue, log, land } = mac();
    await queue.enter("page");
    await land();
    await queue.leave("page");
    void queue.enter("page");
    expect(queue.next()).toBe("page");
    await land();
    await land();
    expect(log).toEqual(["enter page", "exit", "enter page"]);
    expect(queue.next()).toBe("page");
  });

  it("does only the last thing asked for while it waits", async () => {
    const { queue, log, land } = mac();
    void queue.enter("page");
    const out = queue.leave("page");
    void queue.enter("page");
    expect(await out).toBe(false);
    await land();
    await land();
    expect(log).toEqual(["enter page"]);
    expect(queue.next()).toBe("page");

    // Three presses while the window is on its way out take one way in.
    await queue.leave("page");
    void queue.enter("page");
    void queue.leave("page");
    void queue.enter("page");
    await land();
    await land();
    expect(log).toEqual(["enter page", "exit", "enter page"]);
  });

  it("does not leave what someone else took full screen", async () => {
    const { queue, log, land } = mac();
    await queue.enter("video");
    await land();
    await queue.leave("page");
    expect(log).toEqual(["enter video"]);
    expect(queue.next()).toBe("video");
  });

  it("knows when the browser left by itself before the window had arrived", async () => {
    const { queue, thrownOut } = mac();
    await queue.enter("page");
    expect(queue.moving()).toBe(true);
    thrownOut();
    expect(queue.next()).toBeNull();
  });

  it("goes on after a refusal", async () => {
    const { queue, log } = mac();
    await expect(queue.enter("refused")).rejects.toThrow("no");
    expect(queue.next()).toBeNull();
    await queue.enter("page");
    expect(log).toEqual(["enter page"]);
  });
});
