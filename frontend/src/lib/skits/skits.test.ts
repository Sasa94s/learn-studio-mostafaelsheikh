import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import type { ManifestSkit, Skit, SkitGesture } from "@/types/skit";
import type { Clip, LessonVideo, LocalMediaRef, Scene } from "@/types/timeline";
import { compileManifest, skitData } from "@/lib/cinema/compile";
import { evaluateProjectAtTime } from "@/lib/cinema/evaluate";
import { parseManifest, serializeManifest } from "@/lib/cinema/manifest";
import { DEFAULT_VOICE, NARRATION_SEED } from "@/lib/voice/engine";
import { APPROVED, APPROVED_WITH } from "@/lib/voice/approvedSpeech";
import { narrationLines, placeNarration, staleLines } from "@/lib/voice/narration";
import { narratorOf, voiceOptions, type NarratorPicks } from "@/lib/voice/narrator";
import type { OwnVoice } from "@/lib/voice/ownVoices";
import { NATURAL } from "@/lib/voice/speaking";
import { clipEnd, createScene, createTrack } from "@/lib/timeline";
import { normalizeScene } from "@/lib/timeline/model";
import { HANDS, bodyOf, memberPose, skitStateAt } from "./acting";
import { addLine, addMember, castAs, ownSkit, removeMember, setLine, setMember } from "./edit";
import { HAND_R, bodyShape } from "./figure";
import { HAIR_COLORS, LOOK_COLORS, PEOPLE } from "./looks";
import { cartoonActs, editSkit, lineSpans, presenterActs, sceneFromSkit } from "./scene";
import { BEAT_PAUSE, MAX_CAST, adviceFor, cleanSkit, isPitched, isTold, parseScript, scriptText, withScript, writingBrief } from "./skit";
import { stagePlaces } from "./stagePlan";
import { SKIT_TEMPLATES, skitFromTemplate, skitTemplate } from "./templates";

const made = (id: string) => skitFromTemplate(skitTemplate(id)!);
const sceneOf = (skit: Skit) => sceneFromSkit(skit, { title: "Scene" });
const drawn = (skit: Skit): ManifestSkit => skitData(sceneOf(skit), skit, 0, []);
let ids = 0;
const nextId = () => `n${ids++}`;
const without = (skit: Skit) => skit.lines.map(({ id: _id, ...l }) => (void _id, l));

describe("templates", () => {
  it.each(SKIT_TEMPLATES.map((t) => [t.id, t] as const))("%s is a whole scene with no advice left", (_, t) => {
    const skit = skitFromTemplate(t);
    expect(cleanSkit(JSON.parse(JSON.stringify(skit)))).toEqual(skit);
    expect(skit.cast.length).toBeGreaterThan(1);
    expect(skit.lines.some((l) => l.beat === "joke")).toBe(true);
    expect(adviceFor(skit)).toEqual([]);
  });

  it("each has its own id, title and script", () => {
    for (const key of ["id", "title", "label", "script"] as const) expect(new Set(SKIT_TEMPLATES.map((t) => t[key])).size).toBe(SKIT_TEMPLATES.length);
  });
});

describe("a script as text", () => {
  it("reads names, moods, beats and what is said to the viewer, and leaves the directions out", () => {
    const { names, lines } = parseScript("**آدم**: (مستغرب) إيه ده؟\nالأب: [إفيه] (بيضحك) ده الراوتر!\nبيزعل لو قفلته.\nالأب: [معلومة] (للكاميرا) الساعة 3:30 بيعمل تحديث.");
    expect(names).toEqual(["آدم", "الأب"]);
    expect(lines.map((l) => [l.name, l.text, l.beat, l.emotion, l.viewer])).toEqual([
      ["آدم", "إيه ده؟", undefined, "surprised", false],
      ["الأب", "ده الراوتر! بيزعل لو قفلته.", "joke", "laughing", false],
      ["الأب", "الساعة 3:30 بيعمل تحديث.", "point", undefined, true],
    ]);
  });

  it.each(SKIT_TEMPLATES.map((t) => [t.id]))("%s comes back the same, line for line", (id) => {
    const skit = made(id);
    const back = withScript(skit, scriptText(skit), nextId);
    expect("skit" in back && without(back.skit)).toEqual(without(skit));
    // The same lines, so their speech is kept.
    expect("skit" in back && back.skit.lines.map((l) => l.id)).toEqual(skit.lines.map((l) => l.id));
  });

  it("gives new names the free parts, and says why when it cannot", () => {
    const two = withScript(ownSkit(), "منى: أهلا\nعلي: أهلا بيكي", nextId);
    expect("skit" in two && two.skit.cast.map((m) => m.name)).toEqual(["منى", "علي"]);
    expect(withScript(ownSkit(), "كلام من غير أسماء", nextId)).toHaveProperty("problem");
    expect(withScript(ownSkit(), "أ: ١\nب: ٢\nج: ٣", nextId)).toHaveProperty("problem");
  });

  it("the brief names the people, the shape and the information", () => {
    const skit = made("waiter");
    const brief = writingBrief(skit, skitTemplate("waiter")!, "Caching");
    for (const part of ["Caching", skit.point, ...skit.cast.map((m) => m.name), "[إفيه]", "[معلومة]"]) expect(brief).toContain(part);
  });
});

describe("the cast and the lines", () => {
  it("a scene holds four people, and a split screen two", () => {
    let skit = made("phone-call");
    expect(skit.layout).toBe("split");
    for (let i = 0; i < 5; i++) skit = addMember(skit, "boy", "شخص");
    expect(skit.cast).toHaveLength(MAX_CAST);
    expect(skit.layout).toBe("together");
    expect(new Set(skit.cast.map((m) => m.name)).size).toBe(MAX_CAST);
  });

  it("removing a person takes what they say, and the last one stays", () => {
    const skit = made("waiter");
    const one = removeMember(skit, skit.cast[0].id);
    expect(one.lines.every((l) => l.who === skit.cast[1].id)).toBe(true);
    expect(removeMember(one, one.cast[0].id)).toBe(one);
  });

  it("a new person in a part keeps the name and the lines and brings their own voice", () => {
    const skit = made("waiter");
    const next = castAs(skit, skit.cast[0].id, "grandmother");
    expect(next.cast[0]).toMatchObject({ name: skit.cast[0].name, voice: { pitch: 3, pace: 0.85 } });
    expect(castAs(skit, skit.cast[0].id, "presenter").cast[0].look).toBeUndefined();
    expect(next.lines).toBe(skit.lines);
  });

  it("the presenter's part is their Cartoon version unless the stage's own picture is picked", () => {
    const skit = skitFromTemplate(skitTemplate("know-it-all")!);
    const lead = skit.cast.find((m) => !m.look)!;
    const video = (s: typeof skit) => ({ version: 1, scenes: [sceneFromSkit(s, { title: "" })] }) as never;
    expect(cartoonActs(video(skit))).toBe(true);
    const own = cleanSkit(JSON.parse(JSON.stringify(setMember(skit, lead.id, { asOnStage: true }))))!;
    expect(own.cast.find((m) => m.id === lead.id)!.asOnStage).toBe(true);
    expect([cartoonActs(video(own)), presenterActs(video(own))]).toEqual([false, true]);
    // A drawn person has no such choice.
    expect(castAs(own, lead.id, "teen").cast.find((m) => m.id === lead.id)).not.toHaveProperty("asOnStage");
    expect(cleanSkit({ ...own, cast: own.cast.map((m) => (m.look ? { ...m, asOnStage: true } : m)) })!.cast.filter((m) => m.asOnStage)).toHaveLength(1);
  });

  it("the presenter plays one part only", () => {
    let skit = made("waiter");
    for (const m of skit.cast) skit = castAs(skit, m.id, "presenter");
    expect(cleanSkit(skit)!.cast.filter((m) => !m.look)).toHaveLength(1);
  });

  it("a line is answered by the other person, and a joke gets time for the laugh", () => {
    let skit = addLine(addLine(ownSkit()));
    expect(skit.lines.map((l) => l.who)).toEqual(skit.cast.map((m) => m.id));
    skit = setLine(skit, skit.lines[0].id, { beat: "joke" });
    expect(skit.lines[0].pauseMs).toBe(BEAT_PAUSE.joke);
  });

  it("wrong stored values never break it, and people wear no neon", () => {
    expect(cleanSkit({ cast: [] })).toBeUndefined();
    const odd = cleanSkit({ camera: "drone", place: 4, cast: [{ id: "a", look: { color: "#0ff", skin: 99 }, energy: 40, voice: { pitch: 99 } }, { id: "a" }, { id: "<b>" }], lines: [{ id: "l", who: "a", emotion: "?" }, { id: "x", who: "nobody" }] })!;
    expect(odd).toMatchObject({ camera: "cuts", place: "studio", cast: [{ energy: 1, voice: { pitch: 10 }, look: { skin: 2 } }], lines: [{ emotion: "calm" }] });
    for (const { hex } of [...LOOK_COLORS, ...HAIR_COLORS]) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      expect(b, hex).toBeLessThanOrEqual(Math.max(r, g));
    }
  });
});

describe("the timeline of an acted scene", () => {
  const media = (durationMs: number): LocalMediaRef => ({ mediaId: "med_1", sha256: "a".repeat(64), mimeType: "audio/wav", durationMs });
  const captions = (s: Scene) => s.tracks.find((t) => t.skitLines)!.clips;

  it("plays the lines one after the other with their pauses", () => {
    const skit = made("parent-child");
    const scene = sceneOf(skit);
    const spans = lineSpans(scene);
    expect(spans.map((s) => s.id)).toEqual(skit.lines.map((l) => l.id));
    spans.slice(1).forEach((s, i) => expect(s.startMs - spans[i].endMs).toBe(skit.lines[i].pauseMs));
    expect(scene.durationMs).toBeGreaterThan(spans[spans.length - 1].endMs);
  });

  it("survives saving", () => {
    const scene = sceneOf(made("court"));
    const back = normalizeScene(JSON.parse(JSON.stringify(scene)))!;
    expect(back.skit).toEqual(scene.skit);
    expect(captions(back).map((c) => c.skitLine)).toEqual(captions(scene).map((c) => c.skitLine));
  });

  it("speech sets how long a line is, and what the author added moves with its line", () => {
    const skit = made("waiter");
    let scene = sceneOf(skit);
    const [first, second] = lineSpans(scene);
    const track = createTrack("audio", "Laughs");
    const laugh = { id: "laugh", kind: "audio", startMs: second.startMs + 100, durationMs: 300, sourceInMs: 0, speed: 1, payload: { media: media(300), volume: 1, fadeInMs: 0, fadeOutMs: 0 } } as Clip;
    scene = { ...scene, tracks: [...scene.tracks, { ...track, clips: [laugh] }] };
    const said = placeNarration(scene, [], [{ segmentId: skit.lines[0].id, media: media(9000), voice: DEFAULT_VOICE }]);
    const after = lineSpans(said);
    expect(after[0]).toMatchObject({ startMs: first.startMs, endMs: first.startMs + 9000 });
    expect(after[1].startMs).toBe(first.startMs + 9000 + skit.lines[0].pauseMs);
    expect(said.tracks.find((t) => t.id === track.id)!.clips[0].startMs).toBe(after[1].startMs + 100);
    expect(captions(said)[0].durationMs).toBe(9000);
    expect(Math.max(...said.tracks.flatMap((t) => t.clips.map(clipEnd)))).toBeLessThanOrEqual(said.durationMs);
  });

  it("takes away only the speech whose voice changed", () => {
    const skit = made("waiter");
    const all = placeNarration(sceneOf(skit), [], skit.lines.map((l) => ({ segmentId: l.id, media: media(1000), voice: DEFAULT_VOICE })));
    const voiced = (s: Scene) => s.tracks.flatMap((t) => t.clips.flatMap((c) => (c.kind === "audio" && c.narration ? [c.narration.segmentId] : [])));
    expect(voiced(all)).toHaveLength(skit.lines.length);
    const [a, b] = skit.cast;
    const next = editSkit(all, (s) => setMember(s, a.id, { voice: { pitch: 5, pace: 1 } }));
    expect(voiced(next).sort()).toEqual(skit.lines.filter((l) => l.who === b.id).map((l) => l.id).sort());
    expect(voiced(editSkit(all, (s) => ({ ...s, place: "street" })))).toHaveLength(skit.lines.length);
    expect(editSkit(all, (s) => s)).toBe(all);
  });
});

describe("a voice for each person", () => {
  const narrator = narratorOf({ picked: null, pickedStyle: null, speaking: NATURAL, voices: [DEFAULT_VOICE, "Other"], mine: [], trained: null, owner: false });

  it("what teaches is told slower and with longer stops than what is acted", () => {
    for (const t of SKIT_TEMPLATES) {
      const skit = skitFromTemplate(t);
      const lines = narrationLines(sceneOf(skit), []);
      const of = (told: boolean) => skit.lines.filter((l) => isTold(l.beat) === told).map((l) => {
        const { role } = lines.find((x) => x.segmentId === l.id)!;
        return { pace: role!.pace / skit.cast.find((m) => m.id === l.who)!.voice.pace, pauses: role!.pauses };
      });
      expect(of(true).length).toBeGreaterThan(1);
      expect(Math.max(...of(true).map((x) => x.pace))).toBeLessThan(Math.min(...of(false).map((x) => x.pace)));
      expect(Math.min(...of(true).map((x) => x.pauses))).toBeGreaterThan(Math.max(...of(false).map((x) => x.pauses)));
    }
    const skit = made("parent-child");
    const scene = sceneOf(skit);
    const slower = editSkit(scene, (s) => ({ ...s, tellPace: 0.75 }));
    expect(slower.durationMs).toBeGreaterThan(scene.durationMs);
  });

  it("an exciting ending has a wider melody, open arms and a closer camera, and can be turned off", () => {
    const n = narrator;
    for (const t of SKIT_TEMPLATES) {
      const skit = skitFromTemplate(t);
      const scene = sceneOf(skit);
      const lines = narrationLines(scene, []);
      const range = (id: string) => n.lineVoice(scene, lines.find((l) => l.segmentId === id)!).range;
      for (const l of skit.lines) expect(range(l.id) > 1).toBe(l.beat === "point" || l.beat === "recap");
      expect(isPitched(skit, skit.lines[skit.lines.length - 1].beat)).toBe(true);
      const calm = { ...skit, ending: "calm" as const };
      expect(narrationLines(sceneOf(calm), []).every((l) => l.role!.range === 1)).toBe(true);
    }
    // The information is quicker than the explanation, and still slower than the acting.
    const skit = made("two-countries");
    const pace = (beat: string) => narrationLines(sceneOf(skit), []).find((l) => l.segmentId === skit.lines.find((x) => x.beat === beat)!.id)!.role!.pace;
    expect(pace("explain")).toBeLessThan(pace("point"));
    expect(pace("point")).toBeLessThan(pace("problem"));

    const at = (s: Skit, ms: number) => {
      const m = { ...s, lines: s.lines.map((l, i) => ({ ...l, startMs: i * 4000, endMs: i * 4000 + 3000, visemes: [] })), endMs: s.lines.length * 4000 };
      return skitStateAt(m, (s.lines.length - 1) * 4000 + ms, 16 / 9);
    };
    const reach = (s: Skit) => { const p = at(s, 1500).members[1].pose; return Math.abs(p.left.x) + Math.abs(p.right.x); };
    expect(reach(skit)).toBeGreaterThan(50);
    expect(at(skit, 2900).camera.zoom).toBeGreaterThan(at(skit, 100).camera.zoom + 0.2);
    expect(at({ ...skit, ending: "calm" }, 2900).camera.zoom).toBeLessThan(1.1);
    expect(cleanSkit({ ...skit, ending: undefined })!.ending).toBe("exciting");
    expect(cleanSkit({ ...skit, ending: "calm" })!.ending).toBe("calm");
  });

  it("nothing changes in the speech Mostafa has already heard and accepted", () => {
    expect({ voice: DEFAULT_VOICE, seed: NARRATION_SEED }).toEqual(APPROVED_WITH);
    for (const [id, approved] of Object.entries(APPROVED)) {
      const now = narrationLines(sceneOf(made(id)), []).map((l) => [l.spoken, Math.round(l.role!.pace * 1000) / 1000, l.role!.pauses, l.role!.range, l.role!.pitch]);
      expect(now, `${id}: a line that was right would be said another way`).toEqual(approved);
    }
  });

  it("the presenter's part has the owner's own voice, and the others keep the studio's", () => {
    const skit = made("know-it-all");
    const scene = sceneOf(skit);
    const lead = skit.cast.find((m) => !m.look)!.id;
    const own = { id: "own:me", styles: [{ id: "style:1", name: "شرح" }] } as unknown as OwnVoice;
    const trained = { id: "MostafaV2", epoch: 300, label: "MostafaV2", medianHz: null };
    const said = (over: Partial<NarratorPicks>, s = scene) => {
      const n = narratorOf({ picked: null, pickedStyle: null, speaking: NATURAL, voices: [DEFAULT_VOICE], mine: [], trained: null, owner: true, ...over });
      const of = (mine: boolean) => [...new Set(narrationLines(s, []).filter((l) => (skit.lines.find((x) => x.id === l.segmentId)!.who === lead) === mine).map((l) => {
        const h = n.lineVoice(s, l);
        return `${h.voice}|${h.style?.id ?? ""}|${h.trained?.id ?? ""}`;
      }))];
      return { presenter: of(true), others: of(false) };
    };
    const others = [`${DEFAULT_VOICE}||`];
    expect(said({ picked: own.id, mine: [own] })).toEqual({ presenter: ["own:me|style:1|"], others });
    expect(said({ trained })).toEqual({ presenter: [`${DEFAULT_VOICE}||MostafaV2`], others });
    expect(said({ mine: [own] })).toEqual({ presenter: ["own:me|style:1|"], others });
    expect(said({})).toEqual({ presenter: others, others });
    // A setting of one line's own does not bring the owner's voice back to somebody else.
    const line = skit.lines.find((l) => l.who !== lead)!.id;
    expect(said({ trained }, { ...scene, lineVoices: { [line]: { kind: "speaking" } } }).others).toEqual(others);
    expect(said({ trained }, { ...scene, lineVoices: { [line]: { kind: "speaking", trained } } }).others).toContain(`${DEFAULT_VOICE}||MostafaV2`);
  });

  it("each line is said in the pitch, pace and voice of who says it", () => {
    let skit = made("parent-child");
    skit = setMember(skit, skit.cast[0].id, { voice: { engine: "Other", pitch: 0, pace: 1 } });
    const scene = sceneOf(skit);
    const lines = narrationLines(scene, []);
    const how = lines.map((l) => ({ ...narrator.lineVoice(scene, l), who: skit.lines.find((x) => x.id === l.segmentId)!.who }));
    const child = skit.cast[1];
    for (const h of how) expect([h.voice, h.pitch]).toEqual(h.who === child.id ? [DEFAULT_VOICE, child.voice.pitch] : ["Other", 0]);
    expect(how[0].speaking.pace).toBeLessThan(1.05);

    const options = voiceOptions(narrator, scene);
    const manner = { voice: options.voice!, speaking: options.speaking, pitchOf: options.pitchOf };
    const takes = lines.map((l) => ({ segmentId: l.segmentId, media: { mediaId: "m", sha256: "b".repeat(64), mimeType: "audio/wav", durationMs: 900 }, voice: narrator.lineVoice(scene, l).voice, speaking: narrator.lineVoice(scene, l).speaking, pitch: narrator.lineVoice(scene, l).pitch }));
    const said = placeNarration(scene, [], takes);
    expect(staleLines(said, narrationLines(said, []), manner)).toEqual([]);
  });
});

describe("acting", () => {
  it("a moment looks the same however the playhead got there", () => {
    const skit = made("two-countries");
    const a = drawn(skit);
    const b = drawn(skit);
    for (let t = 0; t < a.endMs; t += 977) skitStateAt(a, t, 16 / 9);
    for (const t of [0, 1234, 9000, a.endMs - 1]) expect(skitStateAt(b, t, 16 / 9)).toEqual(skitStateAt(a, t, 16 / 9));
  });

  it("nobody jumps from one frame to the next", () => {
    const skit = drawn(made("know-it-all"));
    for (let who = 0; who < skit.cast.length; who++) {
      let last = memberPose(skit, who, 0);
      for (let t = 20; t < skit.endMs; t += 20) {
        const now = memberPose(skit, who, t);
        for (const side of ["left", "right"] as const) expect(Math.hypot(now[side].x - last[side].x, now[side].y - last[side].y), `${who} at ${t}`).toBeLessThan(6);
        expect(Math.abs(now.turn - last.turn)).toBeLessThan(0.2);
        last = now;
      }
    }
  });

  it("hands stay out of the head, the body, each other and the next person, unless the move means it", () => {
    const base = made("waiter");
    const gestures = (Object.keys(HANDS) as Exclude<SkitGesture, "auto">[]).filter((g) => !HANDS[g].touches);
    for (const person of PEOPLE)
      for (const gesture of gestures) {
        const cast = base.cast.map((m) => ({ ...m, look: person.look, energy: 1 }));
        const lines = base.lines.map((l) => ({ ...l, gesture, emotion: "laughing" as const }));
        const skit = drawn({ ...base, cast, lines });
        const body = bodyOf(cast[0]);
        const s = bodyShape(body);
        const [a, b] = stagePlaces(cast.map(bodyOf), 16 / 9);
        const apart = ((b.x - a.x) / 100) * (16 / 9) / (a.height / 100);
        for (let t = 0; t < skit.endMs; t += 230) {
          const poses = cast.map((_, i) => memberPose(skit, i, t));
          const label = `${person.id} ${gesture} at ${t}`;
          for (const p of poses) {
            for (const h of [p.left, p.right]) {
              const inHead = Math.hypot(h.x / (s.headRx + HAND_R), (h.y - s.headY) / (s.headRy + HAND_R));
              expect(inHead, `${label}: head`).toBeGreaterThan(1);
              if (h.y < 70) expect(Math.abs(h.x), `${label}: body`).toBeGreaterThan(s.hip + 0.5);
            }
            expect(p.right.x - p.left.x, `${label}: hands`).toBeGreaterThan(2 * HAND_R);
          }
          expect((apart - poses[0].right.x * body.size + poses[1].left.x * body.size) / 1, `${label}: neighbour`).toBeGreaterThan(2 * HAND_R);
        }
      }
  }, 20_000);

  it("cuts to who laughs after the joke, and shows the card with the information", () => {
    const skit = drawn(made("waiter"));
    const joke = skit.lines.findIndex((l) => l.beat === "joke");
    const laugh = skitStateAt(skit, skit.lines[joke].endMs + 300, 16 / 9);
    expect(laugh.members.find((m) => m.opacity === 1)!.id).toBe(skit.lines[joke + 1].who);
    const point = skit.lines.find((l) => l.beat === "point")!;
    expect(skitStateAt(skit, point.startMs + 900, 16 / 9).card).toMatchObject({ show: 1, text: skit.point, who: point.who });
    expect(skitStateAt({ ...skit, card: false }, point.startMs + 900, 16 / 9).card).toBeNull();
    expect(skitStateAt({ ...skit, camera: "wide", card: false }, point.startMs + 900, 16 / 9).camera.zoom).toBe(1);
  });
});

describe("in the project manifest", () => {
  const compile = (scene: Scene) => compileManifest({ version: 1, scenes: [scene] } as unknown as LessonVideo, { id: "lesson-1", fps: 25, width: 1920, height: 1080 });

  it("is checked, and the author's own camera move wins", () => {
    const manifest = compile(sceneOf(made("know-it-all")));
    expect(parseManifest(serializeManifest(manifest))).toEqual(manifest);
    expect(manifest.scenes[0].skit!.presenter).toBeDefined();
    const joke = manifest.scenes[0].skit!.lines.find((l) => l.beat === "joke")!;
    const t = joke.endMs - 50;
    const close = evaluateProjectAtTime(manifest, t).scenes[0];
    expect(close.skit?.of.cast).toHaveLength(2);
    expect(close.camera.zoom).toBeGreaterThan(1.5);

    const scene = sceneOf(made("know-it-all"));
    const move = { id: "move", kind: "camera", startMs: 0, durationMs: scene.durationMs, sourceInMs: 0, speed: 1, payload: { x: 50, y: 50, zoom: 1.1, inMs: 0, outMs: 0, easing: "linear", source: "manual" } } as unknown as Clip;
    const own = compile({ ...scene, tracks: [...scene.tracks, { ...createTrack("camera", "Camera"), clips: [move] }] });
    expect(evaluateProjectAtTime(own, t).scenes[0].camera.zoom).toBeCloseTo(1.1, 1);
  });

  it("other scenes have none", () => {
    expect(compile(createScene({ title: "Plain" })).scenes[0].skit).toBeUndefined();
  });
});
