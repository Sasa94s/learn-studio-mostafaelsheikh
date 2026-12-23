import { describe, expect, it } from "vitest";
import { RecordingSession, describeCaptureError, optionsProblem, pickMimeType, type MediaEnv, type RecorderLike, type StreamLike, type TrackLike } from "./session";

function track(kind: string, settings: { width?: number; height?: number } = {}, readyState = "live"): TrackLike & { stopped: boolean; end: () => void } {
  let ended: (() => void) | null = null;
  const t = {
    kind,
    readyState,
    label: `${kind} device`,
    stopped: false,
    stop() {
      t.stopped = true;
    },
    getSettings: () => settings,
    addEventListener: (_: "ended", fn: () => void) => {
      ended = fn;
    },
    end: () => ended?.(),
  };
  return t;
}

function stream(tracks: TrackLike[]): StreamLike {
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
    getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
  };
}

function fakeEnv(opts: { displayAudio?: boolean; denyCamera?: boolean } = {}) {
  let clock = 0;
  const recorders: (RecorderLike & { mime?: string })[] = [];
  const screenTrack = track("video", { width: 1920, height: 1080 });
  const sysTrack = track("audio");
  const env: MediaEnv = {
    getDisplayMedia: async () => stream(opts.displayAudio ? [screenTrack, sysTrack] : [screenTrack]),
    getUserMedia: async (c) => {
      if (c.video) {
        if (opts.denyCamera) throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
        return stream([track("video", { width: 1280, height: 720 })]);
      }
      return stream([track("audio")]);
    },
    streamOf: (t) => stream([t]),
    createRecorder: (_s, mime) => {
      const r: RecorderLike & { mime?: string } = {
        mime,
        state: "inactive",
        ondataavailable: null,
        onstop: null,
        start() {
          r.state = "recording";
        },
        pause() {
          r.state = "paused";
        },
        resume() {
          r.state = "recording";
        },
        stop() {
          r.state = "inactive";
          r.ondataavailable?.({ data: new Blob([`data-${recorders.indexOf(r)}`]) });
          r.onstop?.();
        },
      };
      recorders.push(r);
      return r;
    },
    isTypeSupported: (t) => t === "video/webm;codecs=vp9" || t === "audio/webm;codecs=opus",
    now: () => clock,
  };
  return { env, recorders, screenTrack, tick: (ms: number) => (clock += ms) };
}

describe("recording session", () => {
  it("checks the options", () => {
    expect(optionsProblem({ screen: false, camera: false, mic: false, systemAudio: false, cursor: false })).toMatch(/at least one/);
    expect(optionsProblem({ screen: false, camera: true, mic: false, systemAudio: true, cursor: false })).toMatch(/System audio/);
    expect(optionsProblem({ screen: true, camera: false, mic: false, systemAudio: true, cursor: true })).toBeNull();
  });

  it("picks the first supported type", () => {
    expect(pickMimeType(["a", "b"], (t) => t === "b")).toBe("b");
    expect(pickMimeType(["a"], () => {
      throw new Error("x");
    })).toBeUndefined();
  });

  it("records each source on its own recorder, leaving pauses out", async () => {
    const f = fakeEnv({ displayAudio: true });
    const s = new RecordingSession(f.env, { screen: true, camera: true, mic: true, systemAudio: true, cursor: true }, { width: 1440, height: 900 });
    await s.start();
    expect(f.recorders).toHaveLength(4);
    expect(f.recorders.map((r) => r.mime)).toEqual(["video/webm;codecs=vp9", "audio/webm;codecs=opus", "video/webm;codecs=vp9", "audio/webm;codecs=opus"]);
    f.tick(1000);
    s.cursor!.move(s.elapsed(), 10, 10);
    s.pause();
    expect(s.capturing).toBe(false);
    f.tick(5000);
    s.resume();
    f.tick(500);
    s.cursor!.move(s.elapsed(), 20, 20);
    const res = await s.stop();
    expect(res.durationMs).toBe(1500);
    expect(res.sources.map((x) => x.kind)).toEqual(["screen", "system-audio", "camera", "mic"]);
    expect(res.sources[0]).toMatchObject({ mimeType: "video/webm", width: 1920, height: 1080, durationMs: 1500 });
    expect(res.cursor?.samples).toEqual([
      { t: 1000, x: 10, y: 10 },
      { t: 1500, x: 20, y: 20 },
    ]);
    expect(f.screenTrack.stopped).toBe(true);
    expect(res.warnings).toEqual([]);
  });

  it("leaves a countdown out of the take", async () => {
    const f = fakeEnv();
    const s = new RecordingSession(f.env, { screen: true, camera: false, mic: false, systemAudio: false, cursor: false });
    await s.start({ hold: true });
    expect(f.recorders.every((r) => r.state === "inactive")).toBe(true);
    expect(s.elapsed()).toBe(0);
    f.tick(3000);
    s.beginNow();
    f.tick(250);
    expect((await s.stop()).durationMs).toBe(250);
  });

  it("warns when system audio was not shared", async () => {
    const f = fakeEnv();
    const s = new RecordingSession(f.env, { screen: true, camera: false, mic: false, systemAudio: true, cursor: false });
    await s.start();
    const res = await s.stop();
    expect(res.sources.map((x) => x.kind)).toEqual(["screen"]);
    expect(res.warnings[0]).toMatch(/System audio was not shared/);
    expect(res.cursor).toBeNull();
  });

  it("releases devices and explains a refused permission", async () => {
    const f = fakeEnv({ denyCamera: true });
    const s = new RecordingSession(f.env, { screen: true, camera: true, mic: false, systemAudio: false, cursor: false });
    await expect(s.start()).rejects.toThrow(/Camera: permission was refused/);
    expect(f.screenTrack.stopped).toBe(true);
    expect(s.state).toBe("idle");
  });

  it("reports when the user stops sharing from the browser", async () => {
    const f = fakeEnv();
    const s = new RecordingSession(f.env, { screen: true, camera: false, mic: false, systemAudio: false, cursor: false });
    let ended = false;
    s.onEnded = () => (ended = true);
    await s.start();
    f.screenTrack.end();
    expect(ended).toBe(true);
  });

  it("uses whole-screen cursor samples from the Mac app", async () => {
    const f = fakeEnv();
    const s = new RecordingSession(f.env, { screen: true, camera: false, mic: false, systemAudio: false, cursor: true }, { width: 800, height: 600 });
    await s.start();
    f.tick(100);
    const res = await s.stop({ width: 1512, height: 982, scale: 2, samples: [{ t: 0, x: 1, y: 1 }, { t: 50, x: 100, y: 100 }] });
    expect(res.cursor).toMatchObject({ source: "screen", width: 1512, scale: 2 });
  });

  it("names capture errors", () => {
    expect(describeCaptureError({ name: "NotFoundError" }, "Microphone")).toBe("Microphone: no such device was found.");
    expect(describeCaptureError(new Error("boom"), "Screen")).toBe("Screen: boom");
  });

  it("gives the live camera stream while recording, for the self view", async () => {
    const { env } = fakeEnv();
    const s = new RecordingSession(env, { screen: false, camera: true, mic: true, systemAudio: false, cursor: false });
    expect(s.streamFor("camera")).toBeNull();
    await s.start();
    expect(s.streamFor("camera")?.getVideoTracks()).toHaveLength(1);
    expect(s.streamFor("screen")).toBeNull();
  });

  it("opens the camera and the microphone together, and closes the one that opened when the other fails", async () => {
    const asked: string[] = [];
    const mic = track("audio");
    let refuse = () => {};
    const { env } = fakeEnv();
    env.getUserMedia = (c) => {
      asked.push(c.video ? "camera" : "mic");
      return c.video ? new Promise((_, no) => (refuse = () => no(Object.assign(new Error("denied"), { name: "NotAllowedError" })))) : Promise.resolve(stream([mic]));
    };
    const s = new RecordingSession(env, { screen: false, camera: true, mic: true, systemAudio: false, cursor: false });
    const started = s.start();
    expect(asked).toEqual(["camera", "mic"]);
    refuse();
    await expect(started).rejects.toThrow(/Camera: permission/);
    expect(mic.stopped).toBe(true);
  });
});
