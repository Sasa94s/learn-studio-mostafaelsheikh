import { describe, expect, it } from "vitest";
import { ReadyDevices, cameraRequest, micRequest } from "./devices";
import type { StreamLike, TrackLike } from "./session";

function setup(label = "Built-in") {
  const opened: { request: Record<string, unknown>; tracks: (TrackLike & { end(): void })[]; arrive: () => void }[] = [];
  const stream = (): { s: StreamLike; tracks: (TrackLike & { end(): void })[] } => {
    let ended = () => {};
    const track = { kind: "audio", readyState: "live", label, stop: () => void (track.readyState = "ended"), addEventListener: (_: "ended", fn: () => void) => void (ended = fn), end: () => ((track.readyState = "ended"), ended()) };
    return { s: { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [track] }, tracks: [track] };
  };
  const copies: StreamLike[] = [];
  const devices = new ReadyDevices(
    (request) =>
      new Promise((resolve) => {
        const { s, tracks } = stream();
        opened.push({ request, tracks, arrive: () => resolve(s) });
      }),
    () => {
      const { s } = stream();
      copies.push(s);
      return s;
    }
  );
  return { devices, opened, copies };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("devices kept ready", () => {
  it("opens both at once, and gives each recording a copy while the device stays open", async () => {
    const { devices, opened, copies } = setup();
    devices.keep({ camera: true, mic: true });
    expect(opened).toHaveLength(2);
    expect(devices.state("camera")).toBe("opening");
    // Asked for while it still opens: it waits for the same one.
    const early = devices.take(micRequest({}));
    opened.forEach((o) => o.arrive());
    const got = await early;
    expect(got).toBe(copies[0]);
    got.getTracks()[0].stop();
    expect(devices.state("mic")).toBe("ready");
    await devices.take(cameraRequest({}));
    expect([opened.length, copies.length]).toEqual([2, 2]);
  });

  it("opens the device itself for another request, and lets go of what is not wanted", async () => {
    const { devices, opened } = setup();
    devices.keep({ camera: true, mic: true });
    opened.forEach((o) => o.arrive());
    await settle();
    void devices.take(micRequest({ micId: "other" }));
    expect(opened).toHaveLength(3);
    devices.keep({ camera: false, mic: true });
    expect(opened[0].tracks[0].readyState).toBe("ended");
    expect(devices.state("camera")).toBe("off");
    expect(opened).toHaveLength(3);
    devices.letGo();
    expect(opened[1].tracks[0].readyState).toBe("ended");
  });

  it("closes a device that opens after it was let go of, and notices one that was unplugged", async () => {
    const { devices, opened } = setup();
    devices.keep({ camera: false, mic: true });
    devices.letGo();
    opened[0].arrive();
    await settle();
    expect(opened[0].tracks[0].readyState).toBe("ended");
    devices.keep({ camera: false, mic: true });
    opened[1].arrive();
    await settle();
    expect(devices.state("mic")).toBe("ready");
    opened[1].tracks[0].end();
    expect(devices.state("mic")).toBe("off");
  });

  it("does not hold a Bluetooth microphone, which spoils what is heard", async () => {
    const { devices, opened } = setup("AirPods Pro");
    devices.keep({ camera: false, mic: true });
    opened[0].arrive();
    await settle();
    expect(devices.state("mic")).toBe("off");
    expect(opened[0].tracks[0].readyState).toBe("ended");
  });
});
