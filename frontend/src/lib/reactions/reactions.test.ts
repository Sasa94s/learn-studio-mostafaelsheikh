import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Skit } from "@/types/skit";
import type { Clip, Scene } from "@/types/timeline";
import { createMediaStore, memoryBackend, withReactions } from "@/lib/media/localStore";
import { setLine } from "@/lib/skits/edit";
import { editSkit, lineSpans, sceneFromSkit } from "@/lib/skits/scene";
import { cleanSkit, isTold } from "@/lib/skits/skit";
import { SKIT_TEMPLATES, skitFromTemplate, skitTemplate } from "@/lib/skits/templates";
import { clipEnd, createScene } from "@/lib/timeline";
import { REACTIONS, addReaction, reactionById, reactionRef, reactionUrl } from "./library";
import { reactionAfter, voiceOf } from "./skitSounds";

const FOLDER = path.resolve(__dirname, "../../../public/reactions");
const film = (id: string, change: (s: Skit) => Skit = (s) => s) => sceneFromSkit(change(skitFromTemplate(skitTemplate(id)!)), { title: "t" });
const track = (s: Scene) => s.tracks.find((t) => t.skitSounds);
const sounds = (s: Scene) => (track(s)?.clips ?? []) as Clip<"audio">[];
const soundOf = (c: Clip<"audio">) => REACTIONS.find((r) => reactionRef(r).mediaId === c.payload.media.mediaId)!;

describe("the reaction sounds that come with the studio", () => {
  it("every file is there, is the one in the list, and says where it is from", () => {
    const notice = readFileSync(path.join(FOLDER, "NOTICE.txt"), "utf8");
    for (const r of REACTIONS) {
      expect(createHash("sha256").update(readFileSync(path.join(FOLDER, r.file))).digest("hex"), r.file).toBe(r.sha256);
      expect(notice).toContain(r.source);
      expect(r.arabic).toMatch(/[\u0600-\u06ff]/);
    }
    expect(readdirSync(FOLDER).filter((f) => f.endsWith(".mp3"))).toHaveLength(REACTIONS.length);
    expect(new Set(REACTIONS.map((r) => r.id)).size).toBe(REACTIONS.length);
    for (const who of ["woman", "man", "child"]) for (const kind of ["laugh", "gasp"]) expect(REACTIONS.some((r) => r.who === who && r.kind === kind)).toBe(true);
  });

  it("goes on a sound-effects track at the playhead, and on another one when the place is taken", () => {
    const sound = REACTIONS[0];
    const one = addReaction(createScene(), sound, 1000);
    const two = addReaction(one, sound, 1100);
    const three = addReaction(two, sound, 9000);
    const tracks = (s: Scene) => s.tracks.filter((t) => t.audioTrack?.role === "sfx");
    expect([one, two, three].map((s) => tracks(s).length)).toEqual([1, 2, 2]);
    expect(tracks(one)[0].clips[0]).toMatchObject({ startMs: 1000, durationMs: sound.durationMs });
    expect(addReaction(one, sound, one.durationMs).durationMs).toBe(one.durationMs + sound.durationMs);
  });
});

describe("the media store finds them", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads one from the studio's own files, and nothing it does not know", async () => {
    const get = vi.fn(async (url: string) => {
      const file = path.join(FOLDER, path.basename(url));
      return existsSync(file) ? new Response(new Uint8Array(readFileSync(file))) : new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", get);
    const store = withReactions(createMediaStore(memoryBackend()));
    const sound = REACTIONS[3];
    const got = await store.getMedia(reactionRef(sound).mediaId);
    expect(get).toHaveBeenCalledWith(reactionUrl(sound));
    expect(got!.record).toMatchObject({ sha256: sound.sha256, mime: "audio/mpeg", durationMs: sound.durationMs });
    expect(got!.blob.size).toBe(got!.record.bytes);
    expect(await store.getMedia("med_" + "0".repeat(24))).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
    expect(await store.listMedia()).toEqual([]);
  });
});

describe("an acted scene's sounds", () => {
  it("in every template the joke is laughed at, never over words, and nothing sounds after what is taught", () => {
    for (const t of SKIT_TEMPLATES) {
      const scene = film(t.id);
      const skit = scene.skit!;
      const spans = lineSpans(scene);
      const heard = sounds(scene);
      const joke = skit.lines.find((l) => l.beat === "joke")!;
      expect(heard.some((c) => c.skitSound === joke.id), t.id).toBe(true);
      for (const c of heard) {
        expect(spans.some((s) => s.startMs < clipEnd(c) && s.endMs > c.startMs), `${t.id} ${c.label}`).toBe(false);
        const i = skit.lines.findIndex((l) => l.id === c.skitSound);
        expect(isTold(skit.lines[i].beat)).toBe(false);
        expect(soundOf(c).who).toBe(voiceOf(reactionAfter(skit, i)!.member));
      }
      expect(track(scene)!.audioTrack!.role).toBe("sfx");
    }
  });

  it("follows a change, keeps a level that was set, and is the same when nothing changed", () => {
    const scene = film("two-countries");
    const [first] = sounds(scene);
    const louder: Scene = { ...scene, tracks: scene.tracks.map((t) => (t.skitSounds ? { ...t, clips: t.clips.map((c) => ({ ...c, payload: { ...(c as Clip<"audio">).payload, volume: 0.5 } }) as Clip) } : t)) };
    const later = editSkit(louder, (s) => setLine(s, s.lines[0].id, { text: `${s.lines[0].text} ${s.lines[0].text}` }));
    expect(sounds(later)[0]).toMatchObject({ id: first.id, payload: { volume: 0.5, media: first.payload.media } });
    expect(sounds(later)[0].startMs).toBeGreaterThan(first.startMs);
    const again = editSkit(scene, (s) => ({ ...s }));
    expect(sounds(again)).toEqual(sounds(scene));
  });

  it("a picked sound gets its room, none is silent, and one switch turns them all off", () => {
    const scene = film("two-countries");
    const joke = scene.skit!.lines.find((l) => l.beat === "joke")!;
    const long = REACTIONS.find((r) => r.durationMs > 4000)!;
    const picked = editSkit(scene, (s) => setLine(s, joke.id, { sound: long.id }));
    expect(sounds(picked).find((c) => c.skitSound === joke.id)).toMatchObject({ durationMs: long.durationMs, payload: { fadeOutMs: 0 } });
    expect(picked.durationMs).toBeGreaterThan(scene.durationMs);
    expect(cleanSkit(picked.skit)).toEqual(picked.skit);
    const silent = editSkit(picked, (s) => setLine(s, joke.id, { sound: "none" }));
    expect(sounds(silent).some((c) => c.skitSound === joke.id)).toBe(false);
    expect(silent.durationMs).toBe(scene.durationMs);
    const off = editSkit(picked, (s) => ({ ...s, sounds: false as const }));
    expect(track(off)).toBeUndefined();
    expect(cleanSkit(off.skit)!.sounds).toBe(false);
    expect(cleanSkit({ ...scene.skit, lines: [{ ...joke, sound: "../x" }] })!.lines[0].sound).toBeUndefined();
  });

  it("leaves what the author put on the track, and a locked track", () => {
    const scene = film("two-countries");
    const mine = addReaction(scene, reactionById("cheer-61288")!, 0);
    const own = (s: Scene) => s.tracks.flatMap((t) => t.clips).filter((c) => c.label === "Polite applause");
    expect(own(editSkit(mine, (s) => ({ ...s, sounds: false as const })))).toHaveLength(1);
    const locked: Scene = { ...scene, tracks: scene.tracks.map((t) => (t.skitSounds ? { ...t, locked: true } : t)) };
    expect(sounds(editSkit(locked, (s) => ({ ...s, sounds: false as const })))).toEqual(sounds(scene));
  });
});
