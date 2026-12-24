import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import type { AvatarState } from "@/types/cinema";
import type { ManifestSkit, Skit, SkitGesture } from "@/types/skit";
import type { Clip, LessonVideo, LocalMediaRef, Scene } from "@/types/timeline";
import { compileManifest, skitData } from "@/lib/cinema/compile";
import { evaluateProjectAtTime } from "@/lib/cinema/evaluate";
import { visemesFromWords } from "@/lib/cinema/lips";
import { parseManifest, serializeManifest } from "@/lib/cinema/manifest";
import { DEFAULT_VOICE, NARRATION_SEED } from "@/lib/voice/engine";
import { APPROVED, APPROVED_WITH } from "@/lib/voice/approvedSpeech";
import { narrationLines, placeNarration, staleLines } from "@/lib/voice/narration";
import { narratorOf, voiceOptions, type NarratorPicks } from "@/lib/voice/narrator";
import type { OwnVoice } from "@/lib/voice/ownVoices";
import { NATURAL } from "@/lib/voice/speaking";
import { clipEnd, createScene, createTrack } from "@/lib/timeline";
import type { CameraSpan } from "@/lib/motion/camera";
import { cleanCameraPayload } from "@/lib/motion/timeline";
import { normalizeScene } from "@/lib/timeline/model";
import { HANDS, bodyOf, memberPose, skitStateAt } from "./acting";
import { addLine, addMember, castAs, ownSkit, removeMember, setLine, setMember } from "./edit";
import { HAND_R, bodyShape } from "./figure";
import { HAIR_COLORS, LOOK_COLORS, PEOPLE } from "./looks";
import { cartoonActs, editSkit, lineSpans, presenterActs, sceneFromSkit } from "./scene";
import { BEAT_PAUSE, MAX_CAST, adviceFor, cleanSkit, isPitched, isTold, parseScript, scriptText, withScript, writingBrief } from "./skit";
import { focusFor, turnHead } from "./focus";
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

describe("who is in the frame", () => {
  const LAYOUTS = (["cuts", "follow", "wide"] as const).flatMap((camera) => [16 / 9, 1, 9 / 16].map((aspect) => ({ camera, aspect })));

  it.each(SKIT_TEMPLATES.map((t) => [t.id]))("%s: nobody disappears or comes back while the camera moves, only on a cut", (id) => {
    const whole = drawn(made(id));
    for (const layout of ["together", "split"] as const)
      for (const { camera, aspect } of layout === "split" ? LAYOUTS.slice(0, 3) : LAYOUTS) {
        const skit = { ...whole, camera, layout };
        const seen = (t: number) => skitStateAt(skit, t, aspect);
        const who = (t: number) => seen(t).members.map((m) => m.opacity).join();
        for (let t = 0; t < skit.endMs; t += 50) {
          expect(who(t)).toMatch(/^[01](,[01])*$/);
          if (layout === "split") expect(who(t)).not.toMatch(/0/);
          if (who(t) === who(t + 50)) continue;
          let [from, to] = [t, t + 50];
          while (to - from > 1) {
            const mid = (from + to) / 2;
            if (who(mid) === who(from)) from = mid;
            else to = mid;
          }
          const [a, b] = [seen(from).camera, seen(to).camera];
          expect(Math.abs(Math.log(a.zoom / b.zoom)) + Math.abs(a.x - b.x) / 50, `${camera} ${aspect.toFixed(2)} at ${Math.round(to)} ms`).toBeGreaterThan(0.1);
        }
      }
  }, 60_000);

  it("the exciting ending closes in until the frame itself has left the other person out", () => {
    for (const aspect of [16 / 9, 1, 9 / 16]) {
      const skit = drawn(made("know-it-all"));
      const recap = skit.lines.find((l) => l.beat === "recap")!;
      const { camera, members } = skitStateAt(skit, recap.endMs, aspect);
      expect(members.every((m) => m.opacity === 1)).toBe(true);
      const places = stagePlaces(skit.cast.map(bodyOf), aspect);
      const side = (34 * places[0].height) / aspect;
      skit.cast.forEach((m, i) => {
        const gap = Math.abs(places[i].x - camera.x) - 50 / camera.zoom;
        if (m.id === recap.who) expect(gap).toBeLessThan(-side * 0.7);
        else expect(gap).toBeGreaterThan(side - 0.1);
      });
    }
  });
});

describe("focus on a character", () => {
  const clip = (over: object = {}) => ({ startMs: 1000, durationMs: 3500, payload: { x: 50, y: 50, zoom: 2, inMs: 1100, outMs: 700, easing: "ease-in-out", source: "manual", focus: { on: "", lookers: [] as string[] }, ...over } }) as CameraSpan;
  const filmed = (id: string, on: number, lookers: number[], aspect = 16 / 9) => {
    const skit = made(id);
    const scene = sceneOf(skit);
    const span = clip({ focus: { on: skit.cast[on].id, lookers: lookers.map((i) => skit.cast[i].id) } });
    const move = { id: "move", kind: "camera", sourceInMs: 0, speed: 1, ...span } as unknown as Clip;
    const manifest = compileManifest({ version: 1, scenes: [normalizeScene({ ...scene, tracks: [...scene.tracks, { ...createTrack("camera", "Camera"), clips: [move] }] })] } as unknown as LessonVideo, { id: "lesson-1", fps: 25, width: Math.round(1080 * aspect), height: 1080 });
    expect(parseManifest(serializeManifest(manifest))).toEqual(manifest);
    return { skit, at: (t: number) => evaluateProjectAtTime(manifest, t).scenes[0] };
  };

  it.each(SKIT_TEMPLATES.filter((t) => made(t.id).layout !== "split").map((t) => [t.id]))("%s: heads turn first, then the frame leaves the others outside, and nobody vanishes", (id) => {
    for (const aspect of [16 / 9, 1, 9 / 16]) {
      const n = made(id).cast.length;
      for (const on of [0, n - 1]) {
        const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== on);
        const { skit, at } = filmed(id, on, others, aspect);
        // The heads have begun to turn while the camera still shows everyone.
        const early = at(1300);
        expect(early.camera.zoom).toBeCloseTo(1, 2);
        const turned = at(1500);
        for (const i of others) {
          const side = Math.sign(on - i);
          if (skit.cast[i].look) expect(turned.skit!.state.members[i].pose.turn * side).toBeGreaterThan(0.85);
          // The presenter's own left is the right of the frame.
          else expect(turned.avatar!.channels["head.yaw"] * side).toBeGreaterThan(0.45);
        }
        const held = at(3000);
        const places = stagePlaces(skit.cast.map(bodyOf), aspect);
        expect(Math.abs(places[on].x - held.camera.x)).toBeLessThan(50 / held.camera.zoom);
        if (n === 2) for (const i of others) expect(Math.abs(places[i].x - held.camera.x)).toBeGreaterThan(50 / held.camera.zoom);
        for (let t = 1000; t < 4500; t += 40) expect(at(t).skit!.state.members.every((m) => m.opacity === 1)).toBe(true);
      }
    }
  });

  it("only those who were picked turn, and a zoom with no person stays as it was", () => {
    const { at } = filmed("know-it-all", 0, []);
    const { at: looked } = filmed("know-it-all", 0, [1]);
    const turn = (s: ReturnType<typeof at>) => (made("know-it-all").cast[1].look ? s.skit!.state.members[1].pose.turn : s.avatar!.channels["head.yaw"]);
    expect(turn(looked(2500))).not.toBeCloseTo(turn(at(2500)), 1);
    expect(cleanCameraPayload({ x: 30, y: 40, zoom: 2, focus: { on: 3 } })).not.toHaveProperty("focus");
    expect(cleanCameraPayload({ focus: { on: "a", lookers: ["b", "a", "b", 4] } })!.focus).toEqual({ on: "a", lookers: ["b"] });
  });

  it("the closing zoom: they look only when it is on, while the frame still has them, and never vanish", () => {
    const skit = made("know-it-all");
    const me = skit.cast.findIndex((m) => !m.look);
    const film = (look: boolean) => compileManifest({ version: 1, scenes: [sceneOf({ ...skit, ...(look ? { lookAtZoom: [skit.cast[me].id] } : {}) })] } as unknown as LessonVideo, { id: "lesson-1", fps: 25, width: 1920, height: 1080 });
    const [off, on] = [film(false), film(true)];
    expect(parseManifest(serializeManifest(on))).toEqual(on);
    const recap = on.scenes[0].skit!.lines.find((l) => l.beat === "recap")!;
    const yaw = (m: typeof on, t: number) => evaluateProjectAtTime(m, t).scenes[0].avatar!.channels["head.yaw"];
    const place = stagePlaces(skit.cast.map(bodyOf), 16 / 9)[me].x;
    const side = Math.sign(skit.cast.findIndex((m) => m.id === recap.who) - me);
    const looked = recap.startMs + 500;
    const { camera } = evaluateProjectAtTime(on, looked).scenes[0];
    expect(Math.abs(place - camera.x)).toBeLessThan(50 / camera.zoom);
    expect(yaw(on, looked) * side).toBeGreaterThan(0.45);
    expect(Math.abs(yaw(off, looked))).toBeLessThan(0.3);
    expect(yaw(on, recap.startMs - 500)).toBe(yaw(off, recap.startMs - 500));
    let last = yaw(on, recap.startMs);
    for (let t = recap.startMs; t < recap.endMs; t += 20) {
      for (const m of [off, on]) expect(evaluateProjectAtTime(m, t).scenes[0].skit!.state.members.every((x) => x.opacity === 1)).toBe(true);
      const now = yaw(on, t);
      expect(Math.abs(now - last)).toBeLessThan(0.08);
      last = now;
    }
  });

  it("starts on whoever speaks at the playhead, with nobody looking yet", () => {
    const scene = sceneOf(made("know-it-all"));
    const second = lineSpans(scene)[1];
    const who = scene.skit!.lines.find((l) => l.id === second.id)!.who;
    expect(focusFor(scene, second.startMs + 10)!.focus).toEqual({ on: who, lookers: [] });
  });
});

describe("listen to the speaker", () => {
  const on = (skit: Skit, how: object = {}): Skit => ({ ...skit, listen: { who: skit.cast.map((m) => m.id), camera: 0.5, nods: 0.5, ...how } });
  const film = (skit: Skit) => {
    const manifest = compileManifest({ version: 1, scenes: [sceneOf(skit)] } as unknown as LessonVideo, { id: "lesson-1", fps: 25, width: 1920, height: 1080 });
    expect(parseManifest(serializeManifest(manifest))).toEqual(manifest);
    const at = (t: number) => evaluateProjectAtTime(manifest, t).scenes[0];
    /** Where somebody's head is: 1 is turned to the right of the frame. */
    const turn = (i: number, t: number) => (skit.cast[i].look ? at(t).skit!.state.members[i].pose.turn / 0.85 : at(t).avatar!.channels["head.yaw"] / 0.5);
    return { lines: manifest.scenes[0].skit!.lines, endMs: manifest.scenes[0].skit!.endMs, at, turn };
  };

  it("is off until somebody turns it on, and survives saving", () => {
    const skit = made("co-presenters");
    expect(skit.listen).toBeUndefined();
    expect(cleanSkit({ ...skit, listen: { who: ["nobody"], camera: 1, nods: 1 } })!.listen).toBeUndefined();
    expect(cleanSkit({ ...on(skit), listen: { who: [skit.cast[1].id, "x"], camera: 7 } })!.listen).toEqual({ who: [skit.cast[1].id], camera: 1, nods: 0.5 });
    expect(removeMember(on(skit), skit.cast[0].id).listen!.who).toEqual([skit.cast[1].id]);
  });

  it("the silent one turns to the speaker a moment after they begin, and faces the camera before their own words", () => {
    const skit = on(made("co-presenters"), { camera: 0 });
    const { lines, turn, at } = film(skit);
    lines.forEach((l, n) => {
      const me = skit.cast.findIndex((m) => m.id !== l.who);
      const side = Math.sign(skit.cast.findIndex((m) => m.id === l.who) - me);
      expect(Math.abs(turn(me, l.startMs + 300))).toBeLessThan(0.35);
      expect(turn(me, l.startMs + 1000) * side).toBeGreaterThan(0.8);
      if (skit.cast[me].look) expect(at(l.startMs + 1000).skit!.state.members[me].pose.face.open).toBeLessThan(0.05);
      else expect(at(l.startMs + 1000).avatar!.mouth.filter((m) => m.shape !== "rest")).toEqual([]);
      const next = lines[n + 1];
      if (next) expect(Math.abs(turn(me, next.startMs))).toBeLessThan(0.35);
    });
  });

  it("looks back at the camera and nods as often as it is set to, and only then", () => {
    const { lines, turn, at } = film(on(made("co-presenters"), { camera: 1, nods: 1 }));
    const still = film(on(made("co-presenters"), { camera: 0, nods: 0 }));
    const drawnOne = made("co-presenters").cast.findIndex((m) => m.look);
    const long = lines.filter((l) => l.who !== lines[1].who && l.endMs - l.startMs > 4000);
    expect(long.length).toBeGreaterThan(0);
    const mid = (l: (typeof lines)[number]) => Array.from({ length: Math.floor((l.endMs - l.startMs - 1000) / 40) }, (_, i) => l.startMs + 1000 + i * 40);
    expect(long.some((l) => mid(l).some((t) => Math.abs(turn(drawnOne, t)) < 0.2))).toBe(true);
    const nods = (f: typeof still) => Math.max(...long.flatMap((l) => mid(l).map((t) => f.at(t).skit!.state.members[drawnOne].pose.nod)));
    expect(nods({ ...still, at })).toBeGreaterThan(nods(still) + 0.1);
    for (const l of still.lines.filter((x) => x.who !== still.lines[1].who)) for (const t of mid(l).filter((x) => x < l.endMs - 700)) expect(Math.abs(still.turn(drawnOne, t))).toBeGreaterThan(0.75);
  });

  it.each(SKIT_TEMPLATES.filter((t) => made(t.id).layout !== "split").map((t) => [t.id]))("%s: no head jumps", (id) => {
    const skit = on(made(id), { camera: 1, nods: 1 });
    const { endMs, turn } = film(skit);
    skit.cast.forEach((_, i) => {
      let last = turn(i, 0);
      for (let t = 20; t < endMs; t += 20) {
        const now = turn(i, t);
        expect(Math.abs(now - last), `${i} at ${t}`).toBeLessThan(0.17);
        last = now;
      }
    });
  }, 60_000);
});

describe("how the presenter's face turns", () => {
  const rest = { clipId: "c", channels: { "head.yaw": 0, "head.pitch": 0, "head.roll": 0, "body.twist": 0 }, moods: [], mouth: [], frame: "none", groundShadow: false } as unknown as AvatarState;
  const at = (share: number, side = 1) => turnHead(rest, side, share).channels;

  it("the eyes go first, the lids close in the middle and the head dips, and it ends level", () => {
    expect(at(0.15)["face.eyeLookOutLeft"]).toBeGreaterThan(at(1)["face.eyeLookOutLeft"] * 0.45);
    expect(at(0.15)["head.yaw"]).toBeLessThan(at(1)["head.yaw"] * 0.2);
    expect(at(0.5)["face.eyeBlinkLeft"]).toBe(1);
    expect(at(0.5)["head.pitch"]).toBeGreaterThan(0.05);
    for (const share of [0, 1]) {
      expect(at(share)["face.eyeBlinkLeft"]).toBe(0);
      expect(at(share)["head.pitch"]).toBeCloseTo(0, 5);
    }
  });

  it("is the same to both sides, and never so far that the far eye leaves the face", () => {
    for (const share of [0.3, 1]) {
      expect(at(share, -1)["head.yaw"]).toBeCloseTo(-at(share)["head.yaw"], 5);
      expect(at(share, -1)["face.eyeLookOutRight"]).toBeCloseTo(at(share)["face.eyeLookOutLeft"], 5);
    }
    expect(at(1)["head.yaw"]).toBeLessThanOrEqual(0.52);
  });
});

describe("the lips of a drawn character", () => {
  it.each([["ب", "كباب", "press"], ["م", "سمك", "press"], ["ف", "تفاح", "bite"], ["س", "رسمه", "teeth"], ["ش", "رشه", "teeth"], ["و", "صوره", "round"], ["ه", "نهار", "open"], ["ح", "نحل", "open"], ["خ", "نخله", "open"]] as const)("shows %s in %s", (_, word, part) => {
    const skit = drawn(made("know-it-all"));
    const who = skit.cast.findIndex((m) => m.look);
    const line = { ...skit.lines[0], who: skit.cast[who].id, startMs: 0, endMs: 1300, visemes: visemesFromWords([{ text: "يا", startMs: 0, endMs: 400 }, { text: word, startMs: 420, endMs: 820 }]) };
    const alone = { ...skit, lines: [line] };
    for (const phase of [0, 11, 22]) {
      const seen = Array.from({ length: 14 }, (_, i) => memberPose(alone, who, 400 + phase + i * (1000 / 30)).face[part]);
      expect(Math.max(...seen)).toBeGreaterThan(part === "open" ? 0.3 : 0.8);
    }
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
    // Their camera has none of the scene's cuts, so nobody is left out of any shot.
    for (let at = 0; at < scene.durationMs; at += 250) expect(evaluateProjectAtTime(own, at).scenes[0].skit!.state.members.every((m) => m.opacity === 1)).toBe(true);
  });

  it("other scenes have none", () => {
    expect(compile(createScene({ title: "Plain" })).scenes[0].skit).toBeUndefined();
  });
});
