import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Skit } from "@/types/skit";
import type { Clip, Scene } from "@/types/timeline";
import { createMediaStore, memoryBackend, withReactions } from "@/lib/media/localStore";
import { setLine } from "@/lib/skits/edit";
import { editSkit, lineSpans, sceneFromSkit } from "@/lib/skits/scene";
import { memberPose } from "@/lib/skits/acting";
import { cleanSkit, isTold } from "@/lib/skits/skit";
import { SKIT_TEMPLATES, skitFromTemplate, skitTemplate } from "@/lib/skits/templates";
import { clipEnd, createScene } from "@/lib/timeline";
import { REACTIONS, addReaction, reactionById, reactionRef, reactionUrl } from "./library";
import { ownLaughs, reactionAfter, voiceOf } from "./skitSounds";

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
  it("in every template the joke is laughed at, never over words, and only a laugh sounds after what is taught", () => {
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
        const { members, kind } = reactionAfter(skit, i)!;
        expect(isTold(skit.lines[i].beat) && kind !== "laugh").toBe(false);
        expect(soundOf(c)).toMatchObject({ kind, who: members.length > 1 ? "group" : voiceOf(members[0]) });
      }
      expect(track(scene)!.audioTrack!.role).toBe("sfx");
    }
  });

  /** Each time somebody's face laughs while they do not speak: from, to, and the laugh heard meanwhile. */
  const laughsSeen = (scene: Scene) => {
    const skit = scene.skit!;
    const spans = new Map(lineSpans(scene).map((s) => [s.id, s]));
    const lines = skit.lines.map((l) => ({ ...l, startMs: spans.get(l.id)!.startMs, endMs: spans.get(l.id)!.endMs, visemes: [] }));
    const manifest = { ...skit, lines, endMs: scene.durationMs };
    const laughs = sounds(scene).filter((c) => soundOf(c).kind === "laugh");
    return skit.cast.flatMap((m, who) => {
      const out: { who: string; from: number; to: number; heard: number }[] = [];
      let from: number | null = null;
      for (let t = 0; t <= scene.durationMs; t += 40) {
        const laughing = memberPose(manifest, who, t).face.squint > 0.5 && !lines.some((l) => l.who === m.id && t >= l.startMs && t < l.endMs);
        if (laughing) from ??= t;
        else if (from !== null) {
          const [a, b] = [from, t];
          out.push({ who: m.name, from: a, to: b, heard: Math.max(0, ...laughs.map((c) => Math.min(b, clipEnd(c)) - Math.max(a, c.startMs))) });
          from = null;
        }
      }
      return out;
    });
  };

  it("nobody is seen laughing without being heard, in any template and in scripts of every shape", () => {
    const shapes: [string, Scene][] = SKIT_TEMPLATES.flatMap((t) => [
      [t.id, film(t.id)],
      // Everybody laughs their lines, also the first one and the ones that teach, with no quiet left for it.
      [`${t.id}, all laughing`, film(t.id, (s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, emotion: "laughing" as const, pauseMs: 0 })) }))],
      [`${t.id}, a joke at the end`, film(t.id, (s) => ({ ...s, lines: s.lines.map((l, i) => (i === s.lines.length - 1 ? { ...l, beat: "joke" as const, pauseMs: 0 } : l)) }))],
    ]);
    for (const [name, scene] of shapes) {
      const seen = laughsSeen(scene);
      if (name.endsWith("all laughing")) expect(seen.length, name).toBeGreaterThanOrEqual(scene.skit!.lines.length);
      // Short of the whole laugh by a breath at most.
      for (const l of seen) if (l.to - l.from > 250) expect(l.heard, `${name}: ${l.who} at ${l.from}`).toBeGreaterThan((l.to - l.from) * 0.6);
    }
  });

  it("who says the joke laughing is heard laughing before it, and then the other one is", () => {
    const scene = film("two-countries");
    const joke = scene.skit!.lines.findIndex((l) => l.beat === "joke");
    const heard = scene.skit!.lines.slice(joke - 1, joke + 1).map((l) => sounds(scene).find((c) => c.skitSound === l.id)!);
    expect(heard.map((c) => soundOf(c).kind)).toEqual(["laugh", "laugh"]);
    expect(soundOf(heard[0]).id).not.toBe(soundOf(heard[1]).id);
    expect(laughsSeen(scene).map((l) => l.who)).toEqual(["كريم", "ماركو"]);
  });

  const pitchOf = (c: Clip<"audio">) => c.audio!.pitchSemitones;

  it("two people never have the same laugh: somebody else recorded it, and at another pitch", () => {
    for (const t of SKIT_TEMPLATES) {
      const scene = film(t.id, (s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, emotion: "laughing" as const })) }));
      const skit = scene.skit!;
      const heard = new Map<string, Set<string>>();
      for (const c of sounds(scene)) {
        const members = reactionAfter(skit, skit.lines.findIndex((l) => l.id === c.skitSound))!.members;
        if (members.length === 1) heard.set(members[0].id, (heard.get(members[0].id) ?? new Set()).add(soundOf(c).by));
      }
      expect(heard.size, t.id).toBeGreaterThan(1);
      const by = [...heard.values()].flatMap((s) => [...s]);
      expect(by.length, t.id).toBe(heard.size);
      expect(new Set(by).size, t.id).toBe(by.length);
    }
    // Four of the same kind, all with the same voice.
    for (const from of ["two-countries", "grandparent"]) {
      for (const m of skitFromTemplate(skitTemplate(from)!).cast) {
        const laughs = [...ownLaughs(["a", "b", "c", "d"].map((id) => ({ ...m, id }))).values()];
        expect(new Set(laughs.map((l) => l.by)).size).toBeGreaterThanOrEqual(voiceOf(m) === "child" ? 2 : 4);
        expect(new Set(laughs.map((l) => l.pitch)).size).toBe(4);
      }
    }
  });

  it("the same recording is never the same sound twice in a scene, also when the author picked it", () => {
    const scene = film("two-countries", (s) => ({ ...s, lines: s.lines.map((l, i) => (i < 6 ? { ...l, sound: "laugh-154504" } : l)) }));
    const same = sounds(scene).filter((c) => soundOf(c).id === "laugh-154504");
    expect(same.length).toBeGreaterThanOrEqual(6);
    expect(new Set(same.map(pitchOf)).size).toBe(same.length);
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
