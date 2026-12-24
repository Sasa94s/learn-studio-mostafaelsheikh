import { EncodedPacket } from "mediabunny";
import { describe, expect, it } from "vitest";

import type { AudioAnalysis } from "@/types/cinema";
import { graphFor } from "@/lib/cinema/compositor";
import { setActing, startActing } from "@/lib/cinema/timeline";
import { prepareCinema } from "@/lib/cinema/prepare";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { narrationClips, narrationLines, placeNarration, type NarrationTake } from "@/lib/voice/narration";
import { sceneFromSkit } from "@/lib/skits/scene";
import { skitFromTemplate, skitTemplate } from "@/lib/skits/templates";
import type { LessonVideo } from "@/types/timeline";
import { PartStore, loudnessThatShows, sameEncoder, type EncodedPart } from "./reuse";
import type { ExportSource } from "./source";

const part = (bytes: number, header = 1): EncodedPart => ({ packets: [new EncodedPacket(new Uint8Array(bytes), "key", 0, 1)], meta: { decoderConfig: { codec: "avc1", description: new Uint8Array([header]) } } });

describe("an export that uses an earlier one", () => {
  it("keeps the parts used last, within its memory", () => {
    const store = new PartStore(250);
    store.set("a", part(100));
    store.set("b", part(100));
    store.get("a");
    store.set("c", part(100));
    expect([store.get("a"), store.get("b"), store.get("c")].map(Boolean)).toEqual([true, false, true]);
    store.set("a", part(120));
    expect(store.get("c")).toBeDefined();
    store.clear();
    expect(store.get("a")).toBeUndefined();
  });

  it("does not mix the parts of two encoders", () => {
    expect(sameEncoder(part(1).meta, part(9).meta)).toBe(true);
    expect(sameEncoder(part(1, 1).meta, part(1, 2).meta)).toBe(false);
  });

  it("sees the same picture for another version of a trained voice, and another one for an edit", async () => {
    const preset = DEFAULT_PRESETS[0];
    const skit = skitFromTemplate(skitTemplate("know-it-all")!);
    const lead = skit.cast.find((m) => !m.look)!.id;
    // The presenter also speaks live, which is what loudness is worked out for.
    const bare = setActing(sceneFromSkit(skit, { title: "Scene" }), startActing([]));
    const loud = (seed: number): AudioAnalysis => {
      const v = Array.from({ length: 200 }, (_, i) => Math.abs(Math.sin(i * seed)));
      return { hopMs: 20, rms: v, low: v, mid: v, high: v };
    };
    const shown = async (version: string, durationMs = 2500, change?: (s: typeof bare) => typeof bare) => {
      const analysis = new Map<string, AudioAnalysis>();
      const takes = narrationLines(bare, []).map((l, i): NarrationTake => {
        const mine = skit.lines.find((x) => x.id === l.segmentId)!.who === lead;
        const mediaId = `${mine ? version : "other"}-${i}`;
        analysis.set(mediaId, loud(mine && version === "v2" ? 0.7 : 0.3));
        return {
          segmentId: l.segmentId,
          media: { mediaId, fileName: "a.wav", mimeType: "audio/wav", sizeBytes: 1, durationMs, sha256: mediaId } as unknown as NarrationTake["media"],
          voice: "VoiceTut-Mostafa",
          ...(mine ? { trained: version } : {}),
          words: l.words.map((w, k) => ({ text: w.text, startMs: k * 100, endMs: k * 100 + 90 })),
        };
      });
      const placed = placeNarration(bare, [], takes);
      expect(narrationClips(placed)).toHaveLength(takes.length);
      const scene = change ? change(placed) : placed;
      const video = { scenes: [scene] } as unknown as LessonVideo;
      const source = { id: "x", title: "", durationSec: 20, captions: [], audio: [], badgeAr: "", cinema: { video, sceneId: null, offsetMs: 0 } } as unknown as ExportSource;
      const cinema = await prepareCinema(source, preset, { resolveMedia: async () => null }).catch(() => ({ analysis }) as unknown as Awaited<ReturnType<typeof prepareCinema>>);
      const graphs = (a: ReadonlyMap<string, AudioAnalysis>) => JSON.stringify(Array.from({ length: 60 }, (_, i) => graphFor(source, preset, { width: 320, height: 180 }, i / 3, { ...cinema, analysis: a })));
      return { key: graphs(loudnessThatShows(source, analysis)), all: graphs(analysis) };
    };
    const [one, two] = [await shown("v1"), await shown("v2")];
    expect(two.key).toBe(one.key);
    // In a lesson that nobody acts, the loudness does move the presenter, and still does not count.
    const lesson = (s: typeof bare) => ({ ...s, skit: undefined });
    const [first, second] = [await shown("v1", 2500, lesson), await shown("v2", 2500, lesson)];
    expect(second.all).not.toBe(first.all);
    expect(second.key).toBe(first.key);
    expect((await shown("v1", 2900)).key).not.toBe(one.key);
    expect((await shown("v1", 2500, (s) => ({ ...s, skit: { ...s.skit!, info: undefined, place: "kitchen" } as unknown as typeof s.skit }))).key).not.toBe(one.key);
  });
});
