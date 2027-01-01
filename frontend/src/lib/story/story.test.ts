import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import type { Story, StoryBox, StoryShot } from "@/types/story";
import type { Clip, LessonVideo, LocalMediaRef } from "@/types/timeline";
import { compileManifest } from "@/lib/cinema/compile";
import { evaluateProjectAtTime } from "@/lib/cinema/evaluate";
import { sceneIsCinematic } from "@/lib/cinema/timeline";
import { parseManifest, serializeManifest } from "@/lib/cinema/manifest";
import { addClip, clipEnd, createTrack } from "@/lib/timeline";
import { normalizeScene } from "@/lib/timeline/model";
import { narrationLines, placeNarration } from "@/lib/voice/narration";
import { drawStory, shotLayout } from "./draw";
import { STORY_PARTS, optionOf, standIns } from "./parts";
import { FADE_MS, moveSpans, stillSpans, storyAdvice, storyData, storyStateAt, wordTime } from "./play";
import { applyRules, beatOf, findWord, keyPhrase, numberIn, plain, splitScript, wordsOf } from "./rules";
import { editStory, layoutStory, sceneFromStory, shotSpans, STORY_LEAD_MS } from "./scene";
import { FIGURE_REACH, STAND_IN_FIGURES } from "./standins";
import { BEATS, MAX_SHOTS, STILL_MS, addShot, chooseAgain, cleanStory, moveShot, newStory, parseStoryScript, removeShot, setShotPart, setShotText, setStory, splitShot, storyBrief, storyScript, withStoryScript } from "./story";

/** A story of our own words, with every part of the way of teaching in it. */
const SCRIPT = [
  "تجربة بسيطة قلبت طريقة المذاكرة.",
  "طلبة عندهم قلق من الامتحانات، وبيذاكروا كل حاجة آخر ليلة.",
  "المجموعة الأولى ذاكرت المنهج كله ورا بعض.",
  "المجموعة التانية كان ليها شرط واحد بس.",
  "مسموح تذاكر 20 دقيقة كل يوم.",
  "بعد شهر، المجموعة التانية افتكرت 80% من المنهج.",
  "المخ عامل زي عضلة، بتقوى بالتمرين المتكرر مش بالحمل التقيل.",
  "زمان كان الحفّاظ بيراجعوا ورد صغير كل يوم.",
  "إنت كمان جرب ده في يومك.",
  "الخطوة الأولى: حدد ميعاد ثابت كل يوم.",
].join("\n");

let ids = 0;
const nextId = () => `s${ids++}`;
const made = (script = SCRIPT, base: Story = newStory()): Story => {
  const out = withStoryScript(base, script, nextId);
  if ("problem" in out) throw new Error(out.problem);
  return out.story;
};
const sceneOf = (story: Story) => sceneFromStory(story, { title: "Picture story" });
const timed = (story: Story) => storyData(sceneOf(story), story);
const shot = (story: Story, i: number): StoryShot => story.shots[i];

/** A canvas stand-in that writes down every call, and how far the plain drawing calls reach. */
function recorder() {
  const log: string[] = [];
  const reach = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const see = (x: number, y: number, r = 0) => {
    reach.minX = Math.min(reach.minX, x - r);
    reach.maxX = Math.max(reach.maxX, x + r);
    reach.minY = Math.min(reach.minY, y - r);
    reach.maxY = Math.max(reach.maxY, y + r);
  };
  const show = (v: unknown) => (typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v));
  const make = (name: string): unknown => {
    const fn = (() => undefined) as unknown as object;
    return new Proxy(fn, {
      get(_t, k) {
        if (k === Symbol.toPrimitive) return () => 0;
        if (typeof k === "symbol") return undefined;
        return make(`${name}.${k}`);
      },
      set(_t, k, v) {
        log.push(`${name}.${String(k)}=${show(v)}`);
        return true;
      },
      apply(_t, _self, args: number[]) {
        log.push(`${name}(${args.map(show).join(",")})`);
        if (name === "ctx.moveTo" || name === "ctx.lineTo") see(args[0], args[1]);
        if (name === "ctx.arc") see(args[0], args[1], args[2]);
        if (name === "ctx.ellipse") see(args[0], args[1], Math.max(args[2], args[3]));
        if (name === "ctx.rect") {
          see(args[0], args[1]);
          see(args[0] + args[2], args[1] + args[3]);
        }
        return make(`${name}()`);
      },
    });
  };
  return { ctx: make("ctx") as CanvasRenderingContext2D, log, reach };
}

const FRAMES: [string, StoryBox][] = [
  ["16:9", { x: 0, y: 0, w: 1280, h: 720 }],
  ["1:1", { x: 0, y: 0, w: 1080, h: 1080 }],
  ["9:16", { x: 0, y: 0, w: 720, h: 1280 }],
];
const PAINT = { theme: "light" as const, font: "sans-serif" };

describe("cutting the script", () => {
  it("makes a shot of every line and every sentence", () => {
    expect(splitScript("جملة أولى قصيرة هنا. وجملة تانية بعدها هنا!\nوسطر جديد لوحده كده", 10)).toEqual(["جملة أولى قصيرة هنا.", "وجملة تانية بعدها هنا!", "وسطر جديد لوحده كده"]);
  });

  it("cuts a long sentence at its comma, and never leaves a shot longer than asked", () => {
    const long = "الطالب اللي بيذاكر كل يوم شوية صغيرين، بيفتكر أكتر بكتير من اللي بيذاكر كل حاجة مرة واحدة في آخر ليلة قبل الامتحان";
    for (const max of [5, 8, 10, 14]) {
      const pieces = splitScript(long, max);
      expect(pieces.join(" ")).toBe(long);
      for (const p of pieces) expect(wordsOf(p).length).toBeLessThanOrEqual(max);
      for (const p of pieces) expect(wordsOf(p).length).toBeGreaterThanOrEqual(2);
    }
    expect(splitScript(long, 10)[0].endsWith("،")).toBe(true);
  });

  it("joins a scrap of one or two words to the sentence before it", () => {
    expect(splitScript("ده اللي حصل فعلا في التجربة. بجد! وبعدين كملنا الشغل عادي.", 10)).toEqual(["ده اللي حصل فعلا في التجربة. بجد!", "وبعدين كملنا الشغل عادي."]);
  });
});

describe("the rules", () => {
  const story = made();

  it("reads what every sentence does in the story", () => {
    expect(story.shots.map((s) => s.beat)).toEqual(["hook", "problem", "groups", "groups", "number", "number", "metaphor", "story", "viewer", "steps"]);
    // A sentence that says nothing goes on with the part it is in, and a number does not start a part.
    expect(beatOf("وبعدين كملوا عادي", 4, "groups")).toBe("groups");
    expect(beatOf("وبعدين كملوا عادي", 1, "hook")).toBe("hook");
    expect(beatOf("وبعدين كملوا عادي", 3, "hook")).toBe("problem");
  });

  it("finds a word behind its article and its joining letters, and not inside another word", () => {
    expect(findWord(wordsOf("وبالمخ ده هنفهم"), ["مخ"])).toBe(0);
    expect(findWord(wordsOf("المخبز قريب"), ["مخ"])).toBe(-1);
    expect(findWord(wordsOf("هو مش عارف يعمل إيه"), ["مش عارف"])).toBe(1);
    expect(plain("«الحفّاظ»،")).toBe("الحفاظ");
  });

  it("shows a number alone, with what it counts", () => {
    expect(shot(story, 4).number).toMatchObject({ kind: "timer", value: 20, unit: "دقيقة", word: 2 });
    expect(shot(story, 5).number).toMatchObject({ kind: "bar", value: 80, unit: "%" });
    expect(shot(story, 4).figures).toEqual([]);
    expect(shot(story, 4).phrase).toBeUndefined();
    expect(numberIn(wordsOf("القلق قل ٦٠٪ في شهر"))).toMatchObject({ value: 60, unit: "%", kind: "bar", word: 2 });
    expect(numberIn(wordsOf("نزل 7.5 في المية"))).toMatchObject({ value: 7.5, unit: "%" });
    expect(numberIn(wordsOf("مفيش أرقام هنا"))).toBeNull();
  });

  it("gives every acted shot a whole figure, a place, and key words from its own sentence", () => {
    story.shots.forEach((s) => {
      if (s.number) return;
      expect(s.figures).toHaveLength(1);
      expect(s.phrase).toBeDefined();
      const words = wordsOf(s.phrase!.text);
      expect(words.length).toBeGreaterThanOrEqual(1);
      expect(words.length).toBeLessThanOrEqual(4);
      expect(wordsOf(s.text).map(plain).join(" ")).toContain(words.map(plain).join(" "));
      expect(plain(wordsOf(s.text)[s.phrase!.word])).toBe(plain(words[0]));
    });
    // Every id is one the pieces know.
    for (const s of story.shots) {
      expect(STORY_PARTS.places.items.map((p) => p.id)).toContain(s.place);
      for (const f of s.figures) {
        expect(STORY_PARTS.figures.looks.map((o) => o.id)).toContain(f.look);
        expect(STORY_PARTS.figures.poses.map((o) => o.id)).toContain(f.pose);
      }
      for (const p of s.props) expect(optionOf(STORY_PARTS.props.items, p.prop).motions.map((m) => m.id)).toContain(p.motion);
    }
  });

  it("picks things, places and looks from the words of the sentence", () => {
    expect(shot(story, 1).props.map((p) => p.prop)).toContain("cloud");
    expect(shot(story, 6).props[0]).toMatchObject({ prop: "brain", word: 0 });
    expect(shot(story, 7).place).toBe("old-room");
    expect(shot(story, 7).figures[0].look).toBe("silhouette");
    expect(shot(story, 8).place).toBe("stage");
    expect(shot(story, 1).figures[0]).toMatchObject({ feeling: "worried", side: "right" });
    // The same part of the story does not hold one pose for two shots in a row.
    expect(shot(story, 3).figures[0].pose).not.toBe(shot(story, 2).figures[0].pose);
  });

  it("picks key words that do not start or end on a small word", () => {
    expect(keyPhrase(wordsOf("المخ عامل زي عضلة بتقوى بالتمرين المتكرر"))?.text).toBe("بتقوى بالتمرين المتكرر");
    expect(keyPhrase(wordsOf("في من على"))).toBeNull();
    expect(keyPhrase(wordsOf("عندهم قلق من الامتحانات، وبيذاكروا كتير"))?.text).not.toContain("،");
    expect(keyPhrase(wordsOf("ده مهم"))).toEqual({ text: "مهم", word: 1 });
  });

  it("gives the same shots for the same script", () => {
    const strip = (s: Story) => s.shots.map(({ id: _id, ...rest }) => (void _id, rest));
    expect(strip(made())).toEqual(strip(made()));
    expect(applyRules(story)).toEqual(story);
  });
});

describe("by hand", () => {
  it("keeps what the author set when the sentence changes, and chooses the rest again", () => {
    let story = made();
    const id = shot(story, 1).id;
    story = setShotPart(story, id, "place", { place: "lab" });
    story = setShotPart(story, id, "figures", { figures: [{ look: "hoodie", pose: "sit", feeling: "sad", side: "left" }] });
    story = setShotText(story, id, "المخ بيتعب من المذاكرة الكتير");
    const s = shot(story, 1);
    expect(s.place).toBe("lab");
    expect(s.figures).toEqual([{ look: "hoodie", pose: "sit", feeling: "sad", side: "left" }]);
    expect(s.props[0].prop).toBe("brain");
    expect(s.byHand).toEqual(["figures", "place"]);
    // One part goes back to the rules, then all of them.
    story = chooseAgain(story, id, "place");
    expect(shot(story, 1).byHand).toEqual(["figures"]);
    expect(shot(story, 1).place).not.toBe("lab");
    story = chooseAgain(story, id);
    expect(shot(story, 1).byHand).toBeUndefined();
    expect(shot(story, 1).figures[0].look).not.toBe("hoodie");
  });

  it("follows a new kind of shot, and the shots after it follow too", () => {
    let story = made("أول جملة في الحكاية دي\nجملة عادية بعدها كده\nوجملة كمان زي دي بالظبط");
    expect(story.shots.map((s) => s.beat)).toEqual(["hook", "hook", "metaphor"]);
    story = setShotPart(story, shot(story, 1).id, "beat", { beat: "story" });
    expect(shot(story, 1)).toMatchObject({ beat: "story", place: "old-room" });
    story = setShotPart(story, shot(story, 2).id, "phrase", { phrase: undefined });
    expect(shot(story, 2).phrase).toBeUndefined();
    expect(shot(story, 2).byHand).toEqual(["phrase"]);
    // The author took the phrase away: a new sentence does not bring one back.
    story = setShotText(story, shot(story, 2).id, "وجملة جديدة خالص مكانها");
    expect(shot(story, 2).phrase).toBeUndefined();
  });

  it("adds, moves, splits and removes shots", () => {
    let story = made();
    const n = story.shots.length;
    story = addShot(story, nextId, shot(story, 0).id);
    expect(story.shots).toHaveLength(n + 1);
    expect(shot(story, 1).text).toBe("");
    story = removeShot(story, shot(story, 1).id);
    const second = shot(story, 1).id;
    story = moveShot(story, second, 1);
    expect(shot(story, 2).id).toBe(second);
    story = moveShot(story, second, -1);
    const before = shot(story, 1).text;
    story = splitShot(story, second, 6, nextId);
    expect(story.shots).toHaveLength(n + 1);
    expect(`${shot(story, 1).text} ${shot(story, 2).text}`).toBe(before);
    expect(shot(story, 1).id).toBe(second);
    // A split that leaves nothing on one side does nothing.
    expect(splitShot(story, second, 0, nextId)).toBe(story);
    expect(splitShot(story, second, 99, nextId)).toBe(story);
  });

  it("follows the story's own choices where the rules chose", () => {
    const story = setStory(made(), { lead: "jacket", place: "lab" });
    expect(shot(story, 2).figures[0].look).toBe("jacket");
    expect(shot(story, 2).place).toBe("lab");
    // A place the sentence names still wins.
    expect(shot(story, 7).place).toBe("old-room");
  });
});

describe("the script as text", () => {
  it("reads marks for the kind of shot and the key words", () => {
    const rows = parseStoryScript("[رقم] القلق قل «60%» في شهر\n- [Steps] حدد ميعاد ثابت\nجملة من غير علامات", 10);
    expect(rows).toEqual([{ text: "القلق قل 60% في شهر", beat: "number", phrase: "60%" }, { text: "حدد ميعاد ثابت", beat: "steps" }, { text: "جملة من غير علامات" }]);
    expect(BEATS.every((b) => parseStoryScript(`[${b.tag}] كلام`, 10)[0].beat === b.id)).toBe(true);
  });

  it("writes the story back as the same script, and reading it changes nothing", () => {
    const story = made();
    expect(storyScript(story)).toBe(SCRIPT);
    const again = withStoryScript(story, storyScript(story), nextId);
    expect("story" in again && again.story).toEqual(story);
  });

  it("keeps a marked phrase and kind by hand, and shows them in the script", () => {
    const story = made("[قاعدة] مسموح لك تذاكر «ربع ساعة بس» كل يوم\nوبعدها كمل يومك عادي");
    expect(shot(story, 0)).toMatchObject({ beat: "rule", byHand: ["beat", "phrase"], phrase: { text: "ربع ساعة بس", word: 3, accent: 2 } });
    expect(STORY_PARTS.phrases.looks.map((l) => l.id)).toContain(shot(story, 0).phrase!.look);
    expect(storyScript(story)).toBe("[قاعدة] مسموح لك تذاكر «ربع ساعة بس» كل يوم\nوبعدها كمل يومك عادي");
  });

  it("keeps the shot of a sentence that did not change, and makes new ones for the rest", () => {
    const story = setShotPart(made(), made().shots[0].id, "place", { place: "lab" });
    const lines = SCRIPT.split("\n");
    const first = made();
    const next = withStoryScript(first, [lines[0], "جملة جديدة خالص هنا", ...lines.slice(2)].join("\n"), nextId);
    if (!("story" in next)) throw new Error("no story");
    expect(next.story.shots.map((s) => s.id).filter((id) => first.shots.some((s) => s.id === id))).toHaveLength(lines.length - 1);
    expect(next.story.shots[1].text).toBe("جملة جديدة خالص هنا");
    expect(story.shots[0].place).toBe("lab");
  });

  it("says why a script cannot be put in", () => {
    expect(withStoryScript(newStory(), "  \n ", nextId)).toHaveProperty("problem");
    const many = Array.from({ length: MAX_SHOTS + 1 }, (_, i) => `جملة رقم ${i} في السكريبت`).join("\n");
    expect(withStoryScript(newStory(), many, nextId)).toHaveProperty("problem");
  });

  it("writes a brief that asks for this shape", () => {
    const brief = storyBrief({ ...newStory(), idea: "المذاكرة القصيرة كل يوم أحسن" }, "المذاكرة");
    expect(brief).toContain("المذاكرة القصيرة كل يوم أحسن");
    for (const b of BEATS) expect(brief).toContain(`[${b.tag}]`);
    expect(brief).toContain("« »");
  });
});

describe("a stored story", () => {
  it("comes back the same", () => {
    const story = setShotPart(made(), made().shots[0].id, "place", { place: "lab" });
    expect(cleanStory(JSON.parse(JSON.stringify(story)))).toEqual(story);
    const scene = sceneOf(story);
    expect(normalizeScene(JSON.parse(JSON.stringify(scene)))?.story).toEqual(story);
  });

  it("is repaired or refused when its values are wrong", () => {
    expect(cleanStory(null)).toBeNull();
    expect(cleanStory({ version: 2, shots: [] })).toBeNull();
    const story = cleanStory({ version: 1, maxStillMs: 99, maxWords: 500, pace: 9, change: "spin", lead: "no such look!", shots: [{ id: "a", text: "x".repeat(900), beat: "dance", figures: [{ look: "plain", pose: "stand", feeling: "bored", side: "up" }, 7], props: [{ prop: "clock", motion: "appear", word: 40 }], place: 5, pauseMs: -4, byHand: ["place", "hat"], phrase: { text: "", look: "stamp" }, number: { kind: "bar", value: Infinity } }, { id: "a", text: "again" }, { text: "no id" }] })!;
    expect(story).toMatchObject({ maxStillMs: STILL_MS.min, maxWords: 20, pace: 1.2, change: "cut", lead: STORY_PARTS.figures.looks[0].id });
    expect(story.shots).toHaveLength(1);
    expect(story.shots[0]).toMatchObject({ beat: "problem", figures: [{ feeling: "calm", side: "middle" }], props: [{ word: 0, side: "left" }], pauseMs: 0, byHand: ["place"] });
    expect(story.shots[0].text).toHaveLength(400);
    expect(story.shots[0].phrase).toBeUndefined();
    expect(story.shots[0].number).toBeUndefined();
  });

  it("opens and draws with a figure, a prop or a look this build does not have", () => {
    const base = made();
    const odd: Story = { ...base, lead: "astronaut", shots: base.shots.map((s) => ({ ...s, place: "moon", figures: s.figures.map((f) => ({ ...f, look: "astronaut", pose: "float" })), props: [{ prop: "rocket", motion: "launch", word: 0, side: "left" as const }], ...(s.phrase ? { phrase: { ...s.phrase, look: "neon-sign" } } : {}), ...(s.number ? { number: { ...s.number, kind: "pie" } } : {}) })) };
    expect(cleanStory(JSON.parse(JSON.stringify(odd)))).toEqual(odd);
    const data = timed(odd);
    for (const s of data.shots) {
      const { ctx, log } = recorder();
      expect(() => drawStory(ctx, data, storyStateAt(data, s.untilMs - 1), s.untilMs - 1, FRAMES[0][1], PAINT)).not.toThrow();
      expect(log.length).toBeGreaterThan(10);
    }
    expect(stillSpans(data)).toBeDefined();
  });
});

describe("on the timeline", () => {
  const take = (segmentId: string, durationMs: number, words?: { text: string; startMs: number; endMs: number }[]) => ({ segmentId, voice: null, media: { mediaId: `m-${segmentId}`, name: "a.wav", mimeType: "audio/wav", sizeBytes: 10, durationMs, sha256: segmentId } as LocalMediaRef, ...(words ? { words } : {}) });

  it("places the shots one after the other, and keeps the sentences off the picture", () => {
    const story = made();
    const scene = sceneOf(story);
    const spans = shotSpans(scene);
    expect(spans.map((s) => s.id)).toEqual(story.shots.map((s) => s.id));
    expect(spans[0].startMs).toBe(STORY_LEAD_MS);
    spans.slice(1).forEach((s, i) => expect(s.startMs).toBe(spans[i].endMs + story.shots[i].pauseMs));
    expect(scene.durationMs).toBeGreaterThan(spans[spans.length - 1].endMs);
    const captions = scene.tracks.find((t) => t.storyLines)!;
    expect(captions.hidden).toBe(true);
    expect(captions.clips.map((c) => c.storyShot)).toEqual(story.shots.map((s) => s.id));
    // The presenter, the drone and the board leave the picture to the story.
    expect(scene.tracks.every((t) => t.hidden)).toBe(true);
    expect(sceneIsCinematic(scene)).toBe(true);
    expect(layoutStory(scene, story)).toEqual(scene);
    const shown = editStory(scene, (s) => setStory(s, { subtitles: true }));
    expect(shown.tracks.find((t) => t.storyLines)!.hidden).toBe(false);
  });

  it("gives every sentence to the narrator, at the story's pace", () => {
    const story = made();
    const lines = narrationLines(sceneOf(story), []);
    expect(lines.map((l) => l.segmentId)).toEqual(story.shots.map((s) => s.id));
    expect(lines.every((l) => l.role === undefined && l.pace === undefined)).toBe(true);
    const slow = setStory(story, { pace: 0.9 });
    expect(narrationLines(sceneOf(slow), []).every((l) => l.pace === 0.9)).toBe(true);
    expect(sceneOf(slow).durationMs).toBeGreaterThan(sceneOf(story).durationMs);
  });

  it("follows the speech: a longer take pushes the later shots, and the words bring the parts in", () => {
    const story = made();
    const scene = sceneOf(story);
    const before = shotSpans(scene);
    const id = story.shots[4].id;
    const words = wordsOf(story.shots[4].text).map((text, i) => ({ text, startMs: 300 + i * 900, endMs: 300 + i * 900 + 500 }));
    const voiced = placeNarration(scene, [], [take(id, 6000, words)]);
    const after = shotSpans(voiced);
    expect(after[4].endMs - after[4].startMs).toBe(6000);
    expect(after[5].startMs).toBe(after[4].endMs + story.shots[4].pauseMs);
    expect(after[3]).toEqual(before[3]);
    const data = storyData(voiced, story);
    // "20" is the third word: the timer comes in when it is said.
    expect(wordTime(data.shots[4], story.shots[4].number!.word)).toBe(after[4].startMs + 300 + 2 * 900);
    expect(data.shots[4].wordMs).toHaveLength(words.length);
    expect(data.shots[4].untilMs).toBe(data.shots[5].startMs);
  });

  it("moves what the author added with the shot it was put on, and makes speech again at a new pace", () => {
    const story = made();
    let scene = sceneOf(story);
    const spans = shotSpans(scene);
    const music = createTrack("audio", "music");
    scene = { ...scene, tracks: [...scene.tracks, music] };
    scene = addClip(scene, music.id, { id: "sting", kind: "audio", startMs: spans[6].startMs + 200, durationMs: 400, sourceInMs: 0, speed: 1, payload: { media: { mediaId: "x", name: "x.wav", mimeType: "audio/wav", sizeBytes: 1, durationMs: 400, sha256: "x" }, volume: 1, fadeInMs: 0, fadeOutMs: 0 } } as Clip<"audio">);
    scene = placeNarration(scene, [], [take(story.shots[2].id, 9000)]);
    const moved = shotSpans(scene);
    const sting = scene.tracks.find((t) => t.id === music.id)!.clips[0];
    expect(sting.startMs).toBe(moved[6].startMs + 200);
    expect(clipEnd(sting)).toBeLessThanOrEqual(scene.durationMs);
    const slower = editStory(scene, (s) => setStory(s, { pace: 0.85 }));
    expect(slower.tracks.flatMap((t) => t.clips).some((c) => c.kind === "audio" && c.narration)).toBe(false);
    expect(slower.tracks.find((t) => t.id === music.id)!.clips).toHaveLength(1);
  });
});

describe("the picture", () => {
  const story = made();
  const video = (s: Story): LessonVideo => ({ version: 1, scenes: [sceneOf(s)] });
  const manifest = (s: Story, size = { width: 1280, height: 720 }) => compileManifest(video(s), { id: "v", ...size, effects: undefined as never });

  it("goes through the project manifest and shows one shot at a time, the same at the same time", () => {
    const m = manifest(story);
    expect(parseManifest(serializeManifest(m))).toEqual(m);
    const of = m.scenes[0].story!;
    expect(of.shots).toHaveLength(story.shots.length);
    const seen: number[] = [];
    for (let t = 0; t < m.durationMs; t += 100) {
      const state = evaluateProjectAtTime(m, t).scenes[0].story!.state;
      expect(evaluateProjectAtTime(m, t).scenes[0].story!.state).toEqual(state);
      if (seen[seen.length - 1] !== state.shot) seen.push(state.shot);
    }
    expect(seen).toEqual([-1, ...story.shots.map((_, i) => i)]);
    expect(storyStateAt(of, of.shots[3].startMs + 50)).toEqual({ shot: 3, localMs: 50 });
  });

  it("fades only when the story asks for it", () => {
    const of = timed(setStory(story, { change: "fade" }));
    expect(storyStateAt(of, of.shots[2].startMs + FADE_MS / 2).fade).toBeCloseTo(0.5);
    expect(storyStateAt(of, of.shots[2].startMs + FADE_MS).fade).toBeUndefined();
    expect(storyStateAt(of, of.shots[0].startMs + 10).fade).toBeUndefined();
  });

  it.each(FRAMES)("keeps every part inside a %s picture, and a figure whole on its side", (_name, box) => {
    const inside = (b: StoryBox) => {
      expect(b.x).toBeGreaterThanOrEqual(box.x - 1e-6);
      expect(b.y).toBeGreaterThanOrEqual(box.y - 1e-6);
      expect(b.x + b.w).toBeLessThanOrEqual(box.x + box.w + 1e-6);
      expect(b.y + b.h).toBeLessThanOrEqual(box.y + box.h + 1e-6);
      expect(b.w).toBeGreaterThan(box.w * 0.1);
      expect(b.h).toBeGreaterThan(box.h * 0.1);
    };
    const sides = ["left", "middle", "right"] as const;
    const figure = (side: (typeof sides)[number]) => ({ look: "plain", pose: "stand", feeling: "calm" as const, side });
    const prop = (side: (typeof sides)[number]) => ({ prop: "clock", motion: "appear", word: 0, side });
    const phrase = { text: "كلمتين مهمين", look: "stamp", word: 0 };
    const number = { kind: "count", value: 5, unit: "", label: "", word: 0 };
    for (const f1 of [null, ...sides]) {
      for (const f2 of [null, ...sides]) {
        for (const p1 of [null, ...sides]) {
          for (const p2 of [null, ...sides]) {
            for (const withNumber of [false, true]) {
              const s = { figures: [f1, f2].flatMap((x) => (x ? [figure(x)] : [])), props: [p1, p2, p2].flatMap((x) => (x ? [prop(x)] : [])), phrase, ...(withNumber ? { number } : {}) };
              const layout = shotLayout(s, box);
              expect(layout.figures).toHaveLength(s.figures.length);
              expect(layout.props).toHaveLength(s.props.length);
              [...layout.figures, ...layout.props, layout.phrase!, ...(layout.number ? [layout.number] : [])].forEach(inside);
              expect(!!layout.number).toBe(withNumber);
              // The phrase has the top band to itself.
              for (const b of [...layout.figures, ...layout.props]) expect(b.y).toBeGreaterThanOrEqual(layout.phrase!.y + layout.phrase!.h - 1e-6);
            }
          }
        }
      }
    }
  });

  it("never lets the stand-in figure leave its box, in any pose, look or moment", () => {
    const box = { x: 100, y: 50, w: 260, h: 400 };
    const narrow = { x: 100, y: 50, w: 120, h: 400 };
    for (const b of [box, narrow]) {
      for (const look of STAND_IN_FIGURES.looks) {
        for (const pose of STAND_IN_FIGURES.poses) {
          for (const from of [undefined, "cheer", "push"]) {
            for (const t of [0, 90, 225, 450, 700, 1234, 3300]) {
              const { ctx, reach } = recorder();
              STAND_IN_FIGURES.draw(ctx, t, { look: look.id, pose: pose.id, feeling: "dizzy", side: "middle", speaking: false, ground: "light", ...(from ? { from } : {}) }, b);
              expect(reach.minX).toBeGreaterThanOrEqual(b.x - 0.5);
              expect(reach.maxX).toBeLessThanOrEqual(b.x + b.w + 0.5);
              expect(reach.minY).toBeGreaterThanOrEqual(b.y - 0.5);
              expect(reach.maxY).toBeLessThanOrEqual(b.y + b.h + 0.5);
            }
          }
        }
      }
    }
    expect(FIGURE_REACH).toBeLessThan(0.5);
  });

  it("draws the same picture at the same time, and another while something moves", () => {
    const data = timed(story);
    const at = (t: number) => {
      const { ctx, log } = recorder();
      drawStory(ctx, data, storyStateAt(data, t), t, FRAMES[2][1], PAINT);
      return log.join("\n");
    };
    for (const s of data.shots) {
      const mid = s.startMs + 120;
      expect(at(mid)).toBe(at(mid));
      expect(at(mid).length).toBeGreaterThan(200);
    }
    // While a move runs the picture changes from moment to moment.
    const moves = moveSpans(data).filter((m) => m.toMs - m.fromMs > 200);
    expect(moves.length).toBeGreaterThan(data.shots.length);
    for (const m of moves) expect(at(m.fromMs + 40)).not.toBe(at(m.fromMs + 160));
    // Before the first sentence only the place is there.
    expect(at(0)).toBe(at(100));
  });
});

describe("the still-picture check", () => {
  const long = "الجملة دي طويلة جدا ومقصودة عشان الصورة تفضل واقفة من غير أي حركة لحد آخر كلمة فيها خالص";

  it("is quiet for a story cut by the rules", () => {
    const data = timed(made());
    expect(stillSpans(data)).toEqual([]);
    expect(storyAdvice(data, { minSec: 10, maxSec: 150 })).toEqual([]);
  });

  it("warns where nothing moves for longer than the limit, and stops when something is added", () => {
    const base: Story = { ...newStory(), maxWords: 20 };
    let story = made(`${SCRIPT.split("\n")[0]}\n${long}\nالخطوة الأولى: حدد ميعاد ثابت كل يوم.`, base);
    const id = story.shots[1].id;
    // Everything comes in with the shot, and then the narrator goes on over a still picture.
    story = setShotPart(story, id, "props", { props: [] });
    story = setShotPart(story, id, "phrase", { phrase: { ...story.shots[1].phrase!, word: 0 } });
    let data = timed(story);
    const still = stillSpans(data);
    expect(still).toHaveLength(1);
    expect(still[0].shot).toBe(1);
    expect(still[0].toMs - still[0].fromMs).toBeGreaterThan(story.maxStillMs);
    expect(still[0].toMs).toBe(data.shots[2].startMs);
    const advice = storyAdvice(data, { minSec: 1, maxSec: 150 });
    expect(advice[0]).toMatchObject({ shot: 1 });
    expect(advice[0].text).toMatch(/^Shot 2: the picture stands still for \d+\.\d s/);

    // Things that come in on later words break the stillness.
    const words = wordsOf(long).length;
    story = setShotPart(story, id, "props", { props: [1, 2].map((k) => ({ prop: "clock", motion: "appear", word: Math.round((words * k) / 3), side: "left" as const })) });
    data = timed(story);
    expect(stillSpans(data)).toEqual([]);

    // A stricter limit finds it again; a looser one lets the first case pass.
    expect(stillSpans({ ...data, maxStillMs: STILL_MS.min }).length).toBeGreaterThan(0);
    story = setShotPart(story, id, "props", { props: [] });
    expect(stillSpans(timed(setStory(story, { maxStillMs: STILL_MS.max })))).toEqual([]);
  });

  it("counts a move for as long as its piece says it takes", () => {
    const data = timed(made());
    for (const m of moveSpans(data)) expect(m.toMs).toBeGreaterThanOrEqual(m.fromMs);
    const s = data.shots[4];
    const timer = optionOf(STORY_PARTS.numbers.kinds, "timer");
    expect(moveSpans(data)).toContainEqual({ fromMs: wordTime(s, s.number!.word), toMs: Math.min(s.untilMs, wordTime(s, s.number!.word) + timer.ms) });
    // A move that keeps going fills the shot.
    const loops = { ...STORY_PARTS, phrases: { ...STORY_PARTS.phrases, looks: STORY_PARTS.phrases.looks.map((l) => ({ ...l, loops: true as const })) } };
    const first = data.shots[0];
    expect(moveSpans(data, loops)).toContainEqual({ fromMs: wordTime(first, first.phrase!.word), toMs: first.untilMs });
  });

  it("asks for the parts a story of this kind should have", () => {
    const data = timed(made("جملة واحدة بس في الأول\nوجملة تانية بعدها على طول\nوتالتة كمان\nورابعة في الآخر"));
    const texts = storyAdvice(data, { minSec: 45, maxSec: 150 }).map((a) => a.text);
    expect(texts.some((t) => t.includes("number"))).toBe(true);
    expect(texts.some((t) => t.includes("viewer"))).toBe(true);
    expect(texts.some((t) => t.includes("End on what to do"))).toBe(true);
    expect(texts.some((t) => t.includes("From 45 s"))).toBe(true);
    expect(storyAdvice(timed(newStory()), { minSec: 45, maxSec: 150 })).toHaveLength(1);
  });
});

describe("the pieces", () => {
  it("says which are still stand-ins", () => {
    expect(standIns()).toEqual(["figures", "key phrases"]);
    expect(standIns({ ...STORY_PARTS, figures: { ...STAND_IN_FIGURES } })).toEqual(["key phrases"]);
  });

  it("has a length for every move, and ids a shot can store", () => {
    const id = /^[A-Za-z0-9_-]{1,60}$/;
    const all = [...STORY_PARTS.figures.looks, ...STORY_PARTS.figures.poses, ...STORY_PARTS.props.items, ...STORY_PARTS.places.items, ...STORY_PARTS.phrases.looks, ...STORY_PARTS.numbers.kinds];
    for (const o of all) expect(o.id).toMatch(id);
    for (const m of [...STORY_PARTS.props.items.flatMap((p) => p.motions), ...STORY_PARTS.phrases.looks, ...STORY_PARTS.numbers.kinds]) expect(m.ms).toBeGreaterThan(0);
    expect(STORY_PARTS.figures.moveMs).toBeGreaterThan(0);
    expect(STORY_PARTS.places.items.filter((p) => p.dark).map((p) => p.id)).toEqual(["board", "stage"]);
  });
});
