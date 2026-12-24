import { describe, expect, it } from "vitest";
import { released, watchPresses } from "./press";

const later = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe("waiting for a press to end", () => {
  it("does not wait when nothing is pressed", async () => {
    const page = new EventTarget();
    const stop = watchPresses(page as Window);
    let done = false;
    void released().then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(true);
    stop();
  });

  it.each(["pointerup", "pointercancel", "blur"])("waits for %s, and for the click after it", async (end) => {
    const page = new EventTarget();
    const stop = watchPresses(page as Window);
    const order: string[] = [];
    page.addEventListener("click", () => order.push("click"));
    page.dispatchEvent(new Event("pointerdown"));
    void released().then(() => order.push("ready"));
    await later();
    expect(order).toEqual([]);
    page.dispatchEvent(new Event(end));
    page.dispatchEvent(new Event("click"));
    await later();
    expect(order).toEqual(["click", "ready"]);
    stop();
  });

  it("keeps waiting when it is pressed again at once", async () => {
    const page = new EventTarget();
    const stop = watchPresses(page as Window);
    page.dispatchEvent(new Event("pointerdown"));
    let done = false;
    void released().then(() => (done = true));
    page.dispatchEvent(new Event("pointerup"));
    page.dispatchEvent(new Event("pointerdown"));
    await later();
    expect(done).toBe(false);
    page.dispatchEvent(new Event("pointerup"));
    await later();
    expect(done).toBe(true);
    stop();
  });

  it("keeps nothing waiting when the page stops being followed", async () => {
    const page = new EventTarget();
    const stop = watchPresses(page as Window);
    page.dispatchEvent(new Event("pointerdown"));
    let done = false;
    void released().then(() => (done = true));
    stop();
    await later();
    expect(done).toBe(true);
  });
});
