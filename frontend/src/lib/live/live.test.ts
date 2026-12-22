import { describe, expect, it } from "vitest";
import {
  LIVE_PLATFORMS,
  LIVE_QUALITIES,
  adaptBitrate,
  defaultLiveSettings,
  liveRequest,
  liveShapes,
  outputProblem,
  parseLiveSettings,
  uploadNeeded,
  uploadVerdict,
  type LivePlatformId,
  type LiveSettings,
} from "./platforms";
import { AAC_FRAME, DEFAULT_SCENE, createAudioClock, fitBox, sceneRects } from "./scene";

const withPlatforms = (ids: LivePlatformId[], patch: Partial<LiveSettings> = {}): LiveSettings => {
  const s = { ...defaultLiveSettings(), ...patch };
  for (const id of ids) s.outputs[id].enabled = true;
  return s;
};

describe("live platforms", () => {
  it("only YouTube and Facebook can start a live through an account", () => {
    expect(LIVE_PLATFORMS.filter((p) => p.viaAccount).map((p) => p.id)).toEqual(["youtube", "facebook"]);
  });

  it("draws and encodes each shape once, however many platforms share it", () => {
    expect(liveShapes(withPlatforms(["youtube", "facebook", "x"]))).toEqual(["landscape"]);
    expect(liveShapes(withPlatforms(["youtube", "instagram"]))).toEqual(["landscape", "portrait"]);
  });

  it("says what is missing before a platform can go live", () => {
    const s = withPlatforms(["youtube", "x"]);
    expect(outputProblem("x", s, [], {})).toMatch(/stream key/);
    expect(outputProblem("x", s, [], { x: { url: "rtmps://x", hasKey: true } })).toBeNull();
    s.outputs.youtube.accountId = "a1";
    expect(outputProblem("youtube", s, [], {})).toMatch(/connected account/);
    const accounts = [{ id: "a1", platform: "youtube", name: "Channel" }];
    expect(outputProblem("youtube", s, accounts, {})).toMatch(/title/);
    expect(outputProblem("youtube", { ...s, title: "Lesson" }, accounts, {})).toBeNull();
  });

  it("sends the title and privacy only to platforms that go live through an account", () => {
    const s = withPlatforms(["youtube", "x"], { title: " Lesson ", quality: "720p30" });
    Object.assign(s.outputs.youtube, { accountId: "a1", privacy: "unlisted" });
    expect(liveRequest(s)).toEqual({
      outputs: [
        { id: "youtube", platform: "youtube", shape: "landscape", accountId: "a1", title: "Lesson", description: "", privacy: "unlisted", madeForKids: false },
        { id: "x", platform: "x", shape: "landscape" },
      ],
      bitrates: { landscape: 4_000_000 },
    });
  });

  it("remembers choices but never which platforms were on", () => {
    const s = withPlatforms(["youtube"], { title: "T" });
    s.outputs.youtube.privacy = "private";
    const back = parseLiveSettings(JSON.stringify(s));
    expect(back.outputs.youtube).toMatchObject({ enabled: false, privacy: "private" });
    expect(back.title).toBe("T");
    expect(parseLiveSettings("{broken")).toEqual(defaultLiveSettings());
    expect(parseLiveSettings('{"outputs":{"x":{"shape":"round","privacy":"?"}},"quality":"8k"}')).toEqual(defaultLiveSettings());
  });
});

describe("upload speed", () => {
  it("counts one copy for each platform", () => {
    const one = uploadNeeded(1, LIVE_QUALITIES[0]);
    expect(one / 1e6).toBeCloseTo(6.43, 1);
    expect(uploadNeeded(4, LIVE_QUALITIES[0])).toBeCloseTo(one * 4, -1);
  });

  it("suggests the best quality that fits with room to spare", () => {
    expect(uploadVerdict(50e6, 4, LIVE_QUALITIES[0]).fits).toBe("yes");
    const slow = uploadVerdict(27e6, 4, LIVE_QUALITIES[0]);
    expect(slow.fits).toBe("no");
    expect(slow.best?.id).toBe("720p30");
    expect(uploadVerdict(5e6, 4, LIVE_QUALITIES[0]).best).toBeNull();
  });

  it("gets lighter only when most platforms fall behind, and climbs back when calm", () => {
    const ok = { state: "live", behind: false, droppedNow: 0 };
    const late = { state: "live", behind: true, droppedNow: 5 };
    expect(adaptBitrate({ bitrate: 6e6, calmSec: 0 }, 6e6, [late, ok, ok]).bitrate).toBe(6e6);
    let now = adaptBitrate({ bitrate: 6e6, calmSec: 0 }, 6e6, [late, late, ok]);
    expect(now.bitrate).toBe(4.5e6);
    for (let i = 0; i < 30; i++) now = adaptBitrate(now, 6e6, [ok, ok, ok]);
    expect(now.bitrate).toBe(5.4e6);
    expect(adaptBitrate({ bitrate: 1e6, calmSec: 0 }, 6e6, [late]).bitrate).toBe(1e6);
  });
});

describe("live picture", () => {
  it("uses the recording layouts for a wide picture and stacks an upright one", () => {
    expect(sceneRects("landscape", DEFAULT_SCENE, true).camera).toEqual({ x: 77, y: 73, w: 20, h: 20 });
    expect(sceneRects("landscape", { ...DEFAULT_SCENE, mirror: true }, true).camera?.x).toBe(3);
    expect(sceneRects("landscape", DEFAULT_SCENE, false).camera).toBeNull();
    const { content, camera } = sceneRects("portrait", DEFAULT_SCENE, true);
    // The content keeps 16:9 on a 9:16 picture, and the camera starts where it ends.
    expect(((content!.w / content!.h) * 9) / 16).toBeCloseTo(16 / 9, 2);
    expect(camera!.y).toBeCloseTo(content!.y + content!.h, 5);
    expect(camera!.y + camera!.h).toBeCloseTo(100, 5);
    expect(sceneRects("portrait", { ...DEFAULT_SCENE, layout: "camera-only" }, true).camera?.h).toBe(100);
  });

  it("fits whole or fills", () => {
    const box = { x: 10, y: 0, w: 100, h: 100 };
    expect(fitBox(200, 100, box, "contain")).toEqual({ x: 10, y: 25, w: 100, h: 50 });
    expect(fitBox(200, 100, box, "cover")).toEqual({ x: -40, y: 0, w: 200, h: 100 });
  });
});

describe("sound times", () => {
  const step = (AAC_FRAME * 1000) / 48_000;

  it("counts samples, ignoring small jitter", () => {
    const clock = createAudioClock(48_000);
    expect(clock.next(140)).toBe(100);
    expect(clock.next(150)).toBeCloseTo(100 + step);
    expect(clock.next(190)).toBeCloseTo(100 + 2 * step);
  });

  it("catches up after a gap and drops a packet when it runs ahead, never going back", () => {
    const clock = createAudioClock(48_000);
    clock.next(40);
    expect(clock.next(1040)).toBe(1000);
    let last = 1000;
    let left = 0;
    for (let i = 0; i < 20; i++) {
      const t = clock.next(1040);
      if (t === null) left++;
      else {
        expect(t).toBeGreaterThan(last);
        last = t;
      }
    }
    expect(left).toBeGreaterThan(0);
    expect(last).toBeLessThan(1000 + 150);
  });
});
