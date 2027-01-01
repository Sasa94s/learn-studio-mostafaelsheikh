import { describe, expect, it } from "vitest";
import type { Clip, Scene } from "@/types/timeline";
import { addClip, createScene, createTrack } from "@/lib/timeline";
import { compileManifest } from "../compile";
import { evaluateProjectAtTime } from "../evaluate";
import { manifestProblems } from "../manifest";
import { sceneIsCinematic } from "../timeline";
import { drawPhrase, phraseBounds } from "./draw";
import { PHRASE_LOOKS, PHRASE_LOOK_IDS, cleanPhrase, phraseLook, splitNumber, type PhraseParams } from "./looks";
import { STORY_PHRASES, familiesOf } from "./story";
import { addPhrase, cueOfText, phraseClips, setPhrase } from "./timeline";
import { cueChoices, cueIndex, phraseMoveMs, phrasePose, sceneWords, timePhrase } from "./timing";

const SAID = ["المجموعة", "التانية", "كان", "مسموح", "بالقلق", "لمدة", "15", "دقيقة", "فقط"];
/** A scene whose narrator says nine words, one every 400 ms from 1 s. */
function spokenScene(): Scene {
  let s = { ...createScene({ title: "Worry", durationMs: 8000 }), id: "scene-1", tracks: [], markers: [] } as Scene;
  const track = { ...createTrack("audio", "voice"), id: "track-voice" };
  s = { ...s, tracks: [track] };
  const words = SAID.map((text, i) => ({ text, startMs: i * 400, endMs: i * 400 + 300 }));
  return addClip(s, track.id, {
    id: "clip-voice", kind: "audio", startMs: 1000, durationMs: 4000, sourceInMs: 0, speed: 1,
    payload: { media: { mediaId: "voice", sha256: "0".repeat(64), durationMs: 4000, mimeType: "audio/wav" }, volume: 1, fadeInMs: 0, fadeOutMs: 0 },
    narration: { segmentId: "seg-1", spoken: SAID.join(" "), voice: "v", words },
  } as unknown as Clip);
}

/** A canvas that writes down what it is asked to draw. Letters are half as wide as they are tall. */
function fakeCanvas(width = 1280, height = 720) {
  const calls: string[] = [];
  let font = "10px x";
  let depth = 0;
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, key: string) {
      if (key === "canvas") return { width, height };
      if (key === "font") return font;
      if (key === "measureText") return (text: string) => ({ width: Array.from(text).length * parseFloat(/([\d.]+)px/.exec(font)![1]) * 0.5 });
      return (...args: unknown[]) => {
        if (key === "save") depth += 1;
        if (key === "restore") depth -= 1;
        calls.push(`${key}(${args.map((a) => (typeof a === "number" ? a.toFixed(2) : String(a))).join(",")})`);
      };
    },
    set(_t, key: string, value) {
      if (key === "font") font = String(value);
      calls.push(`${key}=${String(value)}`);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, depth: () => depth };
}

const FRAME = { x: 0, y: 0, w: 1280, h: 720 };
const phrase = (look: string, text: string, more: Partial<PhraseParams> = {}): PhraseParams => ({ text, look, showMs: 2600, seed: 3, ...more });

describe("key phrase looks", () => {
  it("a new stamp starts 250 ms ahead of its word, so its slam lands on the word", () => {
    expect(phraseLook("stamp").lead).toBe(250);
    const scene = { ...createScene({ title: "Worry", durationMs: 8000 }), id: "scene-1", tracks: [], markers: [] } as Scene;
    const { scene: next, clipId } = addPhrase(scene, "stamp", 2000, {});
    const clip = next.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId) as Clip<"phrase">;
    expect(clip.payload.leadMs).toBe(250);
    expect(phraseLook("ribbon").lead).toBeUndefined();
  });


  it("has the six looks of the reel, each with its own way in", () => {
    expect(PHRASE_LOOK_IDS).toEqual(["stamp", "ribbon", "tag", "number", "note", "two-tone"]);
    expect(new Set(PHRASE_LOOKS.map((l) => l.entry)).size).toBe(6);
  });

  it("keeps stored values in range and drops what is not a phrase", () => {
    expect(cleanPhrase({ look: "sticker", text: "x" })).toBeNull();
    const p = cleanPhrase({ look: "two-tone", text: "  سيناريوهات \n سوداوية ", size: 9, tilt: -80, leadMs: 5000, accent: 7, color: "#ff00ff", arrow: "sideways", x: 140, y: -3, cue: { wordIndex: 2, word: "سوداوية" } })!;
    expect(p).toEqual({ look: "two-tone", text: "سيناريوهات سوداوية", size: 2.5, tilt: -30, leadMs: 1000, x: 100, y: 0, cue: { wordIndex: 2, word: "سوداوية" } });
  });

  it("finds the number of a phrase and what it counts", () => {
    expect(splitNumber("15 دقيقة فقط")).toEqual({ number: "15", unit: "دقيقة فقط" });
    expect(splitNumber("القلق نزل 60%")).toEqual({ number: "60%", unit: "القلق نزل" });
    expect(splitNumber("٨٠٪ اختفت")).toEqual({ number: "٨٠٪", unit: "اختفت" });
  });
});

describe("the word that brings a phrase in", () => {
  const scene = spokenScene();
  const words = sceneWords(scene);

  it("reads the scene's words in the scene's time", () => {
    expect(words.map((w) => w.text)).toEqual(SAID);
    expect(words[3].startMs).toBe(1000 + 3 * 400);
  });

  it("comes in when its word is said, not when its clip starts", () => {
    const clip = { id: "c", startMs: 2000, durationMs: 2600 };
    const { inMs, phrase: p } = timePhrase(clip, cleanPhrase({ look: "stamp", text: "مسموح", cue: { wordIndex: 3, word: "مسموح" } })!, words);
    expect(inMs).toBe(200);
    expect(p.showMs).toBe(2400);
    // A lead starts it that much before the word.
    expect(timePhrase(clip, cleanPhrase({ look: "stamp", text: "مسموح", leadMs: 120, cue: { wordIndex: 3, word: "مسموح" } })!, words).inMs).toBe(80);
  });

  it("lands where the picture hears the word, when the sound moved it", () => {
    const heard = words.map((w) => (w.text === "مسموح" ? { ...w, startMs: w.startMs + 90 } : w));
    expect(timePhrase({ id: "c", startMs: 2000, durationMs: 2600 }, cleanPhrase({ look: "stamp", text: "مسموح", cue: { wordIndex: 3, word: "مسموح" } })!, words, heard).inMs).toBe(290);
  });

  it("still finds its word after the voice was made again with a word more", () => {
    const remade = [{ text: "و" }, ...words];
    expect(cueIndex({ wordIndex: 3, word: "مسموح" }, remade)).toBe(4);
    expect(cueIndex({ wordIndex: 3, word: "غائب" }, remade)).toBe(-1);
  });

  it("comes in with its clip when its word is not said while the clip is on", () => {
    const early = timePhrase({ id: "c", startMs: 0, durationMs: 900 }, cleanPhrase({ look: "ribbon", text: "مسموح", cue: { wordIndex: 3, word: "مسموح" } })!, words);
    expect(early.inMs).toBe(0);
    expect(timePhrase({ id: "c", startMs: 500, durationMs: 2000 }, cleanPhrase({ look: "ribbon", text: "مسموح" })!, words).inMs).toBe(0);
  });

  it("brings each word of a note when the voice says it", () => {
    const { inMs, phrase: p } = timePhrase({ id: "c", startMs: 2000, durationMs: 3000 }, cleanPhrase({ look: "note", text: "مسموح بالقلق!", cue: { wordIndex: 3, word: "مسموح" } })!, words);
    expect(inMs).toBe(200);
    expect(p.wordMs).toEqual([0, 400]);
    // Words the voice does not say keep the look's own pace.
    expect(timePhrase({ id: "c", startMs: 2000, durationMs: 3000 }, cleanPhrase({ look: "note", text: "مسموح تماما", cue: { wordIndex: 3, word: "مسموح" } })!, words).phrase.wordMs).toBeUndefined();
  });

  it("offers the words said while the clip is on", () => {
    expect(cueChoices(scene, { startMs: 2000, durationMs: 1000 }).map((c) => c.word)).toEqual(["مسموح", "بالقلق"]);
  });
});

describe("how a phrase moves", () => {
  it("shows nothing before its word and after its time", () => {
    for (const look of PHRASE_LOOK_IDS) {
      expect(phrasePose(phrase(look, "كلمة"), -1, 1).hidden).toBe(true);
      expect(phrasePose(phrase(look, "كلمة"), 2600, 1).hidden).toBe(true);
      const rest = phrasePose(phrase(look, "كلمة كلمة"), 1800, 2);
      expect(rest.hidden).toBe(false);
      for (const key of ["alpha", "scale", "reveal", "text", "line"] as const) expect(rest[key], `${look} ${key}`).toBeCloseTo(1, 3);
      for (const key of ["rotate", "dx", "dy"] as const) expect(rest[key], `${look} ${key}`).toBeCloseTo(0, 3);
      expect(rest.words.every((w) => w.alpha === 1 && w.dy === 0 && w.reveal === 1)).toBe(true);
    }
  });

  it("never jumps between two frames at 30 pictures a second", () => {
    for (const look of PHRASE_LOOK_IDS) {
      let before = phrasePose(phrase(look, "كلمة كلمة"), 0, 2);
      for (let t = 33; t < 2600; t += 33) {
        const now = phrasePose(phrase(look, "كلمة كلمة"), t, 2);
        expect(Math.abs(now.scale - before.scale), `${look} scale at ${t}`).toBeLessThan(0.35);
        expect(Math.abs(now.reveal - before.reveal), `${look} reveal at ${t}`).toBeLessThan(0.35);
        expect(Math.abs(now.line - before.line), `${look} line at ${t}`).toBeLessThan(0.35);
        before = now;
      }
    }
  });

  it("is the same picture however the playhead got there", () => {
    const at = (t: number) => {
      const c = fakeCanvas();
      drawPhrase(c.ctx, t, phrase("stamp", "قلبت الموازين"), FRAME);
      return c.calls.join("\n");
    };
    const first = at(500);
    at(0);
    at(1200);
    expect(at(500)).toBe(first);
  });

  it("says how long each look moves, for the still-picture check", () => {
    for (const l of STORY_PHRASES.looks) expect(l.ms).toBeGreaterThan(200);
    expect(phraseMoveMs("note", "مسموح بالقلق!")).toBeGreaterThan(phraseMoveMs("stamp", "مسموح بالقلق!"));
  });
});

describe("drawing a phrase", () => {
  it("draws every look, and leaves the canvas as it found it", () => {
    for (const look of PHRASE_LOOK_IDS)
      for (const t of [-50, 40, 200, 900, 2500, 3000]) {
        const c = fakeCanvas();
        drawPhrase(c.ctx, t, phrase(look, "15 دقيقة فقط"), FRAME);
        expect(c.depth(), `${look} at ${t}`).toBe(0);
        expect(c.calls.some((x) => x.startsWith("fillText")), `${look} at ${t}`).toBe(t >= 0 && t < 2600 && !(look === "ribbon" && t === 40));
      }
  });

  it("is never cut by the frame, wherever it is put, wide or tall", () => {
    for (const frame of [FRAME, { x: 0, y: 0, w: 720, h: 1280 }, { x: 200, y: 300, w: 640, h: 360 }])
      for (const look of PHRASE_LOOK_IDS)
        for (const [x, y] of [[0, 0], [100, 100], [100, 0], [50, 50]]) {
          const c = fakeCanvas(1280, 1280);
          const b = phraseBounds(c.ctx, phrase(look, "المجموعة 1: قمع الأفكار كلها", { x, y, size: 1.6 }), frame)!;
          expect(b.x, `${look} left`).toBeGreaterThanOrEqual(frame.x);
          expect(b.y, `${look} top`).toBeGreaterThanOrEqual(frame.y);
          expect(b.x + b.w, `${look} right`).toBeLessThanOrEqual(frame.x + frame.w + 0.01);
          expect(b.y + b.h, `${look} bottom`).toBeLessThanOrEqual(frame.y + frame.h + 0.01);
        }
  });

  it("gives the second colour to the chosen word only", () => {
    const fills = (accent?: number) => {
      const c = fakeCanvas();
      drawPhrase(c.ctx, 2000, phrase("two-tone", "سيناريوهات سوداوية جدا", accent === undefined ? {} : { accent }), FRAME);
      const out: Record<string, string> = {};
      c.calls.forEach((x, i) => {
        if (x.startsWith("fillText")) out[x.slice(9).split(",")[0]] = c.calls.slice(0, i).reverse().find((y) => y.startsWith("fillStyle="))!.slice(10);
      });
      return out;
    };
    const last = fills();
    expect(last["جدا"]).not.toBe(last["سيناريوهات"]);
    expect(last["سوداوية"]).toBe(last["سيناريوهات"]);
    const first = fills(0);
    expect(first["سيناريوهات"]).toBe(last["جدا"]);
    expect(first["سوداوية"]).toBe(first["جدا"]);
  });

  it("draws a picture story's phrase from what a shot gives", () => {
    const c = fakeCanvas();
    STORY_PHRASES.draw(c.ctx, 800, { text: "فشل المقاومة", look: "ribbon", showMs: 2000, font: '"Cairo", "Inter", sans-serif', ground: "dark" }, { x: 100, y: 200, w: 800, h: 450 });
    expect(c.calls.filter((x) => x.startsWith("fillText")).length).toBe(2);
    expect(c.calls.some((x) => x.startsWith("font=") && x.includes('"Cairo", "Inter"'))).toBe(true);
    expect(STORY_PHRASES.looks.map((l) => l.id)).toEqual([...PHRASE_LOOK_IDS]);
    expect(familiesOf("'Noto Kufi Arabic', system-ui, sans-serif")).toEqual(["Noto Kufi Arabic"]);
  });
});

describe("a phrase on the timeline", () => {
  it("is added at the playhead, waits for the word said there, and makes the scene cinematic", () => {
    const scene = spokenScene();
    expect(sceneIsCinematic(scene)).toBe(false);
    const made = addPhrase(scene, "note", 2100, { text: "مسموح بالقلق!" });
    const [clip] = phraseClips(made.scene);
    expect(clip).toMatchObject({ id: made.clipId, kind: "phrase", startMs: 2100, durationMs: 2600, payload: { look: "note", cue: { wordIndex: 3, word: "مسموح" } } });
    expect(sceneIsCinematic(made.scene)).toBe(true);
    // A second phrase at the same time gets a track of its own.
    const two = addPhrase(made.scene, "stamp", 2100);
    expect(two.scene.tracks.filter((t) => t.kind === "phrase").length).toBe(2);
    expect(setPhrase(two.scene, two.clipId, (p) => ({ ...p, size: 40 })).tracks.flatMap((t) => t.clips).find((c) => c.id === two.clipId)).toMatchObject({ payload: { size: 2.5 } });
    expect(cueOfText(scene, "15 دقيقة", 0)).toEqual({ wordIndex: 6, word: "15" });
    // In the middle of a word, it waits for the next one: the word being said started before the clip.
    expect(phraseClips(addPhrase(scene, "stamp", 2250).scene)[0].payload.cue).toEqual({ wordIndex: 4, word: "بالقلق" });
  });

  it("is in the manifest, and the picture has it from its word on", () => {
    const made = addPhrase(spokenScene(), "stamp", 2000, { text: "مسموح", cue: { wordIndex: 3, word: "مسموح" }, leadMs: 0 });
    const m = compileManifest({ version: 1, scenes: [made.scene] }, { id: "p", width: 1280, height: 720 });
    expect(manifestProblems(m)).toEqual([]);
    const at = (t: number) => evaluateProjectAtTime(m, t).scenes[0].phrases;
    expect(at(1900)).toEqual([]);
    const [before] = at(2100);
    expect(before.localMs - before.inMs).toBe(-100);
    const [after] = at(2300);
    expect(after.localMs - after.inMs).toBe(100);
    expect(after.phrase).toMatchObject({ text: "مسموح", look: "stamp", showMs: 2400 });
    expect(at(4700)).toEqual([]);
    // Seeking back and forth gives the same answer.
    expect(at(2300)).toEqual([after]);
  });

  it("refuses a manifest whose phrase is not one", () => {
    const made = addPhrase(spokenScene(), "stamp", 2000);
    const m = JSON.parse(JSON.stringify(compileManifest({ version: 1, scenes: [made.scene] }, { id: "p", width: 1280, height: 720 })));
    const clip = m.tracks.flatMap((t: { clips: { overlay?: { kind: string; phrase?: unknown } }[] }) => t.clips).find((c: { overlay?: { kind: string } }) => c.overlay?.kind === "phrase");
    clip.overlay.phrase = { text: 5 };
    expect(manifestProblems(m).join(" ")).toContain("is not a key phrase");
  });
});
