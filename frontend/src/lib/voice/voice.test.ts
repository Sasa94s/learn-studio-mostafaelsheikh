import { describe, expect, it, vi } from "vitest";
import type { Concept, Lesson, ScriptSegment } from "@/types/course";
import type { Clip, Scene } from "@/types/timeline";
import "@/lib/timeline/kinds";
import { clipEnd, normalizeScene, rippleInsertTime } from "@/lib/timeline";
import { sceneFromScript } from "@/lib/stage/scriptScenes";
import { base64ToBytes, decodeWav, encodeWav } from "@/lib/audio/voicePreview";
import { resetMediaStoreForTests } from "@/lib/media/localStore";
import { captionTracks } from "@/lib/captions/timeline";
import { numberWords, speakableText, speakableWords } from "./egyptianText";
import { HEARD } from "./pronunciation";
import { alignWords, engineStatus, speak, VoiceEngineOffError, writeWords, type EngineRequest, type EngineTransport } from "./engine";
import { STYLE_IDEAS, addOwnVoice, addVoiceStyle, loadOwnVoices, parseOwnVoices, referenceWav, removeOwnVoice, removeVoiceStyle, styleNamed, voiceReference } from "./ownVoices";
import { NATURAL, SPEAKING_STYLES, parseSpeaking, heldLetters, styleOf, withLightEndings, withPauses } from "./speaking";
import { LINE_GAP_MS, hasAiNarration, makeNarration, narratedTimeline, narrationClips, narrationLines, placeNarration, staleLines, timeWrittenWords, unvoicedLines, withLineStyle, type NarrationTake } from "./narration";

const say = (t: string) => speakableText(speakableWords(t));
const enc = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v)).buffer as ArrayBuffer;
const speech = (...parts: [ms: number, level: number][]) =>
  Float32Array.from(parts.flatMap(([ms, level]) => Array.from({ length: ms * 24 }, (_, i) => Math.sin(i / 10) * level)));
const WAV = encodeWav(speech([100, 0.5]), 24000).buffer as ArrayBuffer;

const segment = (id: string, shotCode: string, startSec: number, endSec: number, spokenText: string): ScriptSegment =>
  ({ id, shotCode, startSec, endSec, spokenText, visualNote: "", droneCue: "calm_idle", expression: "warm_explaining" }) as ScriptSegment;
const concept = {
  id: "c1",
  title: "Pay once",
  videoMeta: {
    durationSec: 12,
    audioPath: "path-a-human-recording",
    scriptSegments: [segment("s1", "S01", 1, 5, "عندنا 3 طلبات"), segment("s2", "S02", 5, 9, "المفتاح pay_94 بس"), segment("s3", "S03", 9, 12, "خلاص")],
  },
} as unknown as Concept;
const scene = () => sceneFromScript(concept)!;
const take = (segmentId: string, durationMs: number, extra: Partial<NarrationTake> = {}): NarrationTake => ({
  segmentId,
  voice: "Mostafa",
  media: { mediaId: `med_${segmentId}`, sha256: "a".repeat(64), durationMs, mimeType: "audio/wav" },
  ...extra,
});
const starts = (s: Scene) => narrationClips(s).map((c) => c.startMs);

describe("Egyptian text for speech", () => {
  it("says numbers the Egyptian way", () => {
    expect([0, 11, 25, 100, 105, 125, 1000, 2500, 3000, 1250000].map(numberWords)).toEqual([
      "صفر", "حداشر", "خمسة وعشرين", "مية", "مية وخمسة", "مية خمسة وعشرين", "ألف", "ألفين وخمسمية", "تلات تلاف", "مليون وميتين وخمسين ألف",
    ]);
  });
  it("says ث as Egyptians do: the unit of time with س, the order and the everyday words with ت", () => {
    expect(say("ودخلت تلاتة بالثانية.")).toBe("ودخلت تلاتة بِالسَّنْيَة.");
    expect(say("ثانية واحدة، بعدها ثانيتين وثواني")).toBe("سانية واحدة، بعدها سانيتين وسواني");
    expect(say("المرة الثانية")).toBe("المرة التانية");
    expect(say("في الثانية الواحدة")).toBe("في السَّنْيَة الواحدة");
    expect(say("ثابت مثلا، بس كثير وأكثر من ثلاثة")).toBe("سابت مسلا، بس كتير وأكتر من تلاتة");
    // The caption keeps the author's spelling.
    expect(speakableWords("بالثانية").map((w) => w.text)).toEqual(["بالثانية"]);
  });
  it("says every mistake that was heard the right way, and no lesson loses it", () => {
    for (const h of HEARD) expect(say(h.written), h.written).toBe(h.said);
    // The caption keeps the author's spelling, and the word times find their letters again.
    for (const h of HEARD) expect(speakableWords(h.written).map((w) => w.text).join(" ")).toBe(h.written);
  });
  it("says يعدّي with a light ع wherever it means passes, and leaves its neighbours alone", () => {
    expect(say("ليلى بيعدّي على الجدول صف صف")).toContain("بيعَدّي على");
    expect(say("الطلب بيعدي على السيرفر")).toContain("بيعَدّي على");
    // Measured: the narrator says هعدّي right by itself, and a written vowel makes its ع heavier.
    expect(say("أنا هعدّي عليك بكرة الصبح")).toContain("هعدّي عليك");
    // "Infects", "after me" and "count" are other words.
    expect(say("المرض بيعدي الناس")).toContain("بيعدي الناس");
    expect(say("هييجي بعدي على طول")).toContain("بعدي على");
    expect(say("عدّي معايا")).toBe("عدّي معايا");
    expect(say("ممكن يودّي الطلب ويغطّي كل الحالات")).toBe("ممكن يودّي الطلب ويغطّي كل الحالات");
  });
  it("tells two from many by what the word describes, and leaves the rest alone", () => {
    expect(say("في بلدين مختلفين، وساعتين متتاليتين ونسختين")).toContain("بلدين مختلفَين،");
    expect(say("على نوعين تخزين مختلفين، والملفين المفتوحين")).toBe("على نوعين تخزين مختلفَين، والملفين المفتوحَين");
    // Many people, everyday words, a new sentence and a vowel the author wrote stay as they are.
    for (const t of ["المهندسين المصريين مختلفين", "إحنا الاتنين مختلفين", "اتنين مستخدمين", "يومين حلوين", "بعد يومين. مختلفين في الرأي", "رقمين مختلفِين", "ناس كتير مختلفين"]) expect(say(t), t).toBe(t);
  });
  it("holds a doubled letter with the vowels around it, marked or not, and only where it is one", () => {
    expect(say("بيخزن ويسجل وهنغيرها ومابيفكرش")).toBe("بيخَزِّن ويسَجِّل وهنغَيَّرها ومابيفَكَّرش");
    expect(say("خزّن بيحوّلها نزّلي بيدوّر")).toBe("خَزِّن بيحَوِّلها نَزِّلي بيدَوَّر");
    // Goes down, faster, clearer, sugar, all of them, and what the author already wrote out.
    for (const same of ["بينزل", "أسرع", "أوضح", "سكّر", "كلّهم", "تخزين", "تخيّل", "اتغيّر", "بيخُزّن", "بيدخل"]) expect(say(same)).toBe(same);
  });
  it("says an hour of the day the Egyptian way, from digits too", () => {
    expect(say("الساعة 10 الصبح، أو سبعة المغرب")).toBe("الساعة عَشرا الصبح، أو سَبعا المغرب");
    expect(say("عشرة، الصبح. تلاتة العصر. عشرة في المية")).toBe("عشرة، الصبح. تلاتة العصر. عشرة في المية");
  });
  it("counts hundreds and days as Egyptians do", () => {
    expect(say("100 جنيه و300 مرة")).toBe("ميت جنيه وتلتميت مرة");
    expect(say("نسبة 100 من 200")).toBe("نسبة مية من ميتين");
    expect(say("5 أيام وتلات أيام، بس كل الأيام")).toBe("خمس تيام وتلات تيام، بس كل الأيام");
  });
  it("uses the short form before a counted noun only", () => {
    expect(say("استنى 5 ثواني")).toBe("استنى خمس سواني");
    expect(say("رقم 5 في القايمة")).toBe("رقم خمسة في القايمة");
    expect(say("بـ 5 جنيه")).toBe("بـ خمسة جنيه");
  });
  it("reads digits in any script, percentages, prices, decimals and times", () => {
    expect(say("٢٥% و$10")).toBe("خمسة وعشرين في المية وعشرة دولار");
    expect(say("3.5 الساعة 10:45")).toBe("تلاتة ونص الساعة حداشر إلا ربع");
    expect(say("1,200 مرة.")).toBe("ألف وميتين مرة.");
  });
  it("spells identifiers and paths, and leaves plain words alone", () => {
    expect(say("POST /pay بالمفتاح pay_9481؟")).toBe("POST slash pay بالمفتاح pay تسعة أربعة تمانية واحد؟");
    expect(say("نفس الـ Client — تاني")).toBe("نفس الـ Client تاني");
  });
});

describe("voice engine client", () => {
  const answer = (body: unknown, status = 200): EngineTransport => async () => ({ status, body: body instanceof ArrayBuffer ? body : enc(body) });
  it("reports the engine as off, without its voice, or ready", async () => {
    expect(await engineStatus(async () => Promise.reject(new VoiceEngineOffError()))).toEqual({ state: "off" });
    expect(await engineStatus(answer({ data: [{ id: "other" }] }))).toEqual({ state: "no-voice" });
    const ready: EngineTransport = async (r) => ({ status: 200, body: enc(r.path.startsWith("/v1/models") ? { data: [{ id: "narrator" }, { id: "aligner" }] } : { voices: ["Mostafa"] }) });
    expect(await engineStatus(ready)).toEqual({ state: "ready", voices: ["Mostafa"], canAlign: true, canListen: false });
  });
  it("asks for Egyptian Arabic and takes only a WAV", async () => {
    let sent: EngineRequest | null = null;
    const t: EngineTransport = async (r) => ((sent = r), { status: 200, body: WAV });
    expect((await speak("أهلاً", { voice: "Mostafa" }, t)).byteLength).toBe(WAV.byteLength);
    expect(sent!.json).toMatchObject({ model: "narrator", input: "أهلاً", voice: "Mostafa", language: "arz" });
    await expect(speak("أهلاً", { voice: null }, answer("<html>"))).rejects.toThrow(/not a WAV/);
    await expect(speak("أهلاً", { voice: null }, answer({ error: { message: "out of memory" } }, 503))).rejects.toThrow(/503.*out of memory/);
  });
  it("reads word times and drops broken ones", async () => {
    const words = [{ word: "أهلاً", start: 0.1, end: 0.52 }, { word: "x", start: 2, end: 1 }];
    expect(await alignWords(WAV, "أهلاً", answer({ words }))).toEqual([{ text: "أهلاً", startMs: 100, endMs: 520 }]);
  });
  it("asks again while another window keeps the engine busy, until it answers, stops or takes too long", async () => {
    vi.useFakeTimers();
    try {
      const busy = { status: 503, body: enc({ error: { message: "every loaded model is busy; retry later", type: "server_busy" } }) };
      let asked = 0;
      const after = (refusals: number): EngineTransport => async () => (++asked <= refusals ? busy : { status: 200, body: enc({ words: [{ word: "أهلاً", start: 0, end: 0.5 }] }) });
      const timed = alignWords(WAV, "أهلاً", after(3));
      await vi.advanceTimersByTimeAsync(3000);
      expect(await timed).toHaveLength(1);
      expect(asked).toBe(4);

      const stop = new AbortController();
      const stopped = expect(alignWords(WAV, "أهلاً", async () => busy, stop.signal)).rejects.toThrow();
      stop.abort();
      await vi.advanceTimersByTimeAsync(1000);
      await stopped;

      const never = expect(alignWords(WAV, "أهلاً", async () => busy)).rejects.toThrow(/503.*busy/);
      await vi.advanceTimersByTimeAsync(121_000);
      await never;
    } finally {
      vi.useRealTimers();
    }
  });
  it("writes what is said in a recording", async () => {
    let sent: EngineRequest | null = null;
    expect(await writeWords(WAV, async (r) => ((sent = r), { status: 200, body: enc({ text: " نعمل API " }) }))).toBe("نعمل API");
    expect(sent!.form!.fields).toEqual({ model: "listener", language: "ar" });
    await expect(writeWords(WAV, answer({ error: { message: "no model" } }, 500))).rejects.toThrow(/500.*no model/);
  });
});

describe("voice and speaking are separate settings", () => {
  const [calm, lively] = [SPEAKING_STYLES[1].speaking, SPEAKING_STYLES[2].speaking];
  const sentFor = async (opts: Parameters<typeof speak>[1]) => {
    let sent: EngineRequest | null = null;
    await speak("أهلاً", opts, async (r) => ((sent = r), { status: 200, body: WAV }));
    return sent!.json as Record<string, unknown>;
  };

  it("sends any way of speaking with any voice, and nothing extra for Natural", async () => {
    const reference = { wavBase64: "UklGRg==", text: "كلام التسجيل" };
    expect(await sentFor({ voice: "Karim", speaking: calm })).toMatchObject({ voice: "Karim", speed: calm.pace });
    const own = await sentFor({ voice: "own:1", reference, speaking: lively });
    expect(own).toMatchObject({ voice_ref: { type: "base64", data: "UklGRg==" }, reference_text: "كلام التسجيل", speed: lively.pace });
    expect(own).not.toHaveProperty("voice");
    expect(Object.keys(await sentFor({ voice: "Karim", speaking: NATURAL })).sort()).toEqual(["input", "language", "model", "seed", "voice"]);
  });

  it("keeps settings in range and names the ones that match a style", () => {
    expect(parseSpeaking({ pace: 9, pauses: -1 })).toEqual({ pace: 1.25, pauses: 0.5 });
    expect(parseSpeaking({ pace: "fast" })).toEqual(NATURAL);
    for (const s of SPEAKING_STYLES) expect(styleOf(parseSpeaking(JSON.parse(JSON.stringify(s.speaking))))?.id).toBe(s.id);
    expect(styleOf({ pace: 0.8, pauses: 1 })).toBeNull();
    expect(SPEAKING_STYLES.map((x) => x.id)).toEqual(["natural", "calm", "lively", "rapid", "slow-burn", "heavy", "dry"]);
  });

  it("changes only the quiet between phrases, never the words", () => {
    // Quiet, a phrase, a pause, a phrase, a gap too short to be a pause, a phrase, quiet.
    const line = speech([300, 0], [500, 0.5], [400, 0], [500, 0.4], [60, 0], [500, 0.5], [200, 0]);
    const wav = encodeWav(line, 24000).buffer as ArrayBuffer;
    const ms = (b: ArrayBuffer) => decodeWav(new Uint8Array(b)).samples.length / 24;
    expect(withPauses(wav, 1)).toBe(wav);
    for (const [pauses, added] of [[2, 400], [1.5, 200], [0.5, -200]]) {
      const out = withPauses(wav, pauses);
      expect(Math.abs(ms(out) - ms(wav) - added)).toBeLessThanOrEqual(10);
      const [spoken, before] = [out, wav].map((b) => decodeWav(new Uint8Array(b)).samples.filter((x) => x !== 0));
      expect(spoken.length).toBe(before.length);
      expect(spoken.every((x, i) => Math.abs(x - before[i]) < 1e-3)).toBe(true);
    }
    expect(ms(withPauses(encodeWav(new Float32Array(2400), 24000).buffer as ArrayBuffer, 2))).toBe(100);
  });

  it("makes lines again when only the way of speaking changed; older narration counts as Natural", () => {
    const lines = narrationLines(scene(), [concept]);
    const s = placeNarration(scene(), [concept], [take("s1", 3000), take("s2", 2000, { speaking: calm }), take("s3", 1000, { speaking: NATURAL })]);
    expect(staleLines(s, lines, { voice: "Mostafa" }).map((l) => l.segmentId)).toEqual(["s2"]);
    expect(staleLines(s, lines, { voice: "Mostafa", speaking: calm }).map((l) => l.segmentId)).toEqual(["s1", "s3"]);
  });

  it("adds the owner's voice only with consent, a transcript and a clip that suits the engine", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    resetMediaStoreForTests();
    const tone = (sec: number) => ({ channels: [Float32Array.from({ length: sec * 48000 }, (_, i) => Math.sin(i / 20) / 2)], sampleRate: 48000 });
    const file = new File(["x"], "me.m4a");
    const input = { name: "صوتي", style: "Explaining", text: "أهلاً  بيكم", ownVoice: true, file };
    await expect(addOwnVoice({ ...input, ownVoice: false }, async () => tone(5))).rejects.toThrow(/own voice/);
    await expect(addOwnVoice({ ...input, text: " " }, async () => tone(5))).rejects.toThrow(/what is said/);
    await expect(addOwnVoice(input, async () => tone(2))).rejects.toThrow(/3 to 15 seconds/);
    expect(() => referenceWav([new Float32Array(48000 * 5)], 48000)).toThrow(/silent/);
    expect(loadOwnVoices()).toEqual([]);

    const voice = await addOwnVoice(input, async () => tone(5));
    expect(loadOwnVoices()).toEqual([voice]);
    const [explaining] = voice.styles;
    expect(parseOwnVoices([{ ...voice, styles: [{ ...explaining, consent: {} }] }, { ...voice, id: "Karim" }])).toEqual([]);
    const ref = await voiceReference(voice, explaining.id);
    expect(ref.text).toBe("أهلاً بيكم");
    const wav = decodeWav(base64ToBytes(ref.wavBase64));
    expect([wav.sampleRate, wav.samples.length]).toEqual([24000, 5 * 24000]);

    // Another way of speaking is another clip, with its own consent, on the same voice.
    const story = { style: "Storytelling", text: "كان فيه مرة", ownVoice: true, file };
    await expect(addVoiceStyle(voice.id, { ...story, ownVoice: false }, async () => tone(4))).rejects.toThrow(/own voice/);
    await expect(addVoiceStyle(voice.id, { ...story, style: "explaining" }, async () => tone(4))).rejects.toThrow(/already has/);
    const both = await addVoiceStyle(voice.id, story, async () => tone(4));
    expect(both.styles.map((s) => s.name)).toEqual(["Explaining", "Storytelling"]);
    expect((await voiceReference(both, both.styles[1].id)).text).toBe("كان فيه مرة");
    expect([styleNamed(both, "storytelling").name, styleNamed(both, "Gone").name]).toEqual(["Storytelling", "Explaining"]);
    await removeVoiceStyle(voice.id, both.styles[1].id);
    await expect(voiceReference({ ...both, styles: [both.styles[1]] }, both.styles[1].id)).rejects.toThrow(/not on this device/);
    await removeVoiceStyle(voice.id, explaining.id);
    expect(loadOwnVoices()).toEqual([voice]);

    await removeOwnVoice(voice.id);
    expect(loadOwnVoices()).toEqual([]);
    await expect(voiceReference(voice, explaining.id)).rejects.toThrow(/not on this device/);
    vi.unstubAllGlobals();
  });

  it("reads a voice saved with one clip as a voice with one style", () => {
    const clip = { text: "أهلاً", mediaId: "m1", sha256: "x", durationMs: 5000, consent: { ownVoice: true, confirmedAt: "2026-12-22T00:00:00Z" } };
    expect(parseOwnVoices([{ id: "own:1", name: "صوتي", ...clip }])).toEqual([{ id: "own:1", name: "صوتي", styles: [{ id: "style:1", name: STYLE_IDEAS[0], ...clip }] }]);
  });

  it("says each line in its own style, and makes only the lines whose style changed again", async () => {
    const lines = narrationLines(scene(), [concept]);
    let s = withLineStyle(scene(), "s2", "Storytelling");
    expect(normalizeScene(JSON.parse(JSON.stringify(s)))!.lineStyles).toEqual({ s2: "Storytelling" });
    const styleOf = (l: { segmentId: string }) => `style:${s.lineStyles?.[l.segmentId] ?? "Explaining"}`;
    const texts: unknown[] = [];
    const transport: EngineTransport = async (r) => (texts.push((r.json as Record<string, unknown>).reference_text), { status: 200, body: WAV });
    const referenceFor = async (id: string) => ({ wavBase64: "UklGRg==", text: id });
    const { takes } = await makeNarration(lines, { voice: "own:1", styleOf, referenceFor, canAlign: false, transport, save: async () => take("x", 1000).media });
    expect(texts).toEqual(["style:Explaining", "style:Storytelling", "style:Explaining"]);
    s = placeNarration(s, [concept], takes);
    expect(staleLines(s, lines, { voice: "own:1", styleOf })).toEqual([]);
    s = withLineStyle(s, "s2", null);
    expect(s).not.toHaveProperty("lineStyles");
    expect(staleLines(s, lines, { voice: "own:1", styleOf }).map((l) => l.segmentId)).toEqual(["s2"]);
  });
});

describe("how a phrase ends", () => {
  const rate = 24000;
  /** A piece of sound: v is a voice at 120 Hz, p a puff of breath as in ت or ك, a dot is quiet. */
  const wavOf = (...parts: ["v" | "p" | ".", number][]) => {
    let noise = 1;
    const samples = parts.flatMap(([kind, ms]) =>
      Array.from({ length: (ms / 1000) * rate }, (_, i) => {
        noise = (noise * 16807) % 2147483647;
        const t = (i / rate) * 2 * Math.PI * 120;
        return kind === "v" ? 0.3 * (Math.sin(t) + 0.5 * Math.sin(2 * t) + 0.3 * Math.sin(3 * t)) : kind === "p" ? 0.06 * (noise / 1073741824 - 1) : 0;
      }),
    );
    return encodeWav(Float32Array.from(samples), rate).buffer as ArrayBuffer;
  };
  const holds = (wav: ArrayBuffer) => {
    const { samples, sampleRate } = decodeWav(new Uint8Array(wav));
    return heldLetters(samples, sampleRate).map((h) => (h.to - h.from) * 10);
  };
  const lengthMs = (wav: ArrayBuffer) => Math.round((decodeWav(new Uint8Array(wav)).samples.length / rate) * 1000);

  it("says a last ت or ك right after its word, at the end of a line and before a pause", () => {
    // "على جهازك، مش عن النت": the narrator waited 240 and 300 ms before the last letter.
    const line = wavOf([".", 100], ["v", 400], [".", 240], ["p", 60], [".", 500], ["v", 500], [".", 300], ["p", 60], [".", 200]);
    expect(holds(line)).toHaveLength(2);
    const light = withLightEndings(line);
    expect(holds(light)).toEqual([]);
    expect(lengthMs(line) - lengthMs(light)).toBeGreaterThan(330);
    expect(lengthMs(line) - lengthMs(light)).toBeLessThan(420);
  });
  it("keeps real pauses, voiced words and letters that are already quick", () => {
    for (const line of [
      wavOf(["v", 400], [".", 300], ["v", 120], [".", 300], ["v", 400]),
      wavOf(["v", 400], [".", 70], ["p", 60], [".", 300]),
      wavOf(["v", 400], [".", 300], ["p", 60], ["v", 300], [".", 100]),
      wavOf(["v", 400], [".", 700], ["p", 60], [".", 300]),
    ])
      expect(withLightEndings(line)).toBe(line);
  });
  it("never lets the slow pauses of an explanation pull a word apart", async () => {
    const said = wavOf([".", 100], ["v", 500], [".", 300], ["p", 60], [".", 400], ["v", 500], [".", 200]);
    const out = await speak("مش عن النت. تمام", { voice: null, speaking: { pace: 0.85, pauses: 2.25 } }, async () => ({ status: 200, body: said }));
    const { samples } = decodeWav(new Uint8Array(out));
    const loud = Array.from({ length: Math.floor(samples.length / 240) }, (_, i) => samples.subarray(i * 240, i * 240 + 240).some((v) => Math.abs(v) > 0.01));
    const voiceEnds = loud.indexOf(false, loud.indexOf(true));
    const letter = loud.indexOf(true, voiceEnds);
    // The Egyptian dubs hold a last letter for 60 to 180 ms.
    expect((letter - voiceEnds) * 10).toBeLessThanOrEqual(160);
    const pause = loud.indexOf(true, loud.indexOf(false, letter)) - loud.indexOf(false, letter);
    expect(pause * 10).toBeGreaterThan(800);
  });
});

describe("narration on the timeline", () => {
  it("puts one clip per line at the segment's start and labels it AI-generated", () => {
    const s = placeNarration(scene(), [concept], [take("s1", 3000), take("s2", 2000), take("s3", 1000)]);
    expect(starts(s)).toEqual([1000, 5000, 9000]);
    expect(s.durationMs).toBe(12_000);
    expect(narrationClips(s).every((c) => c.narration.contentSource === "ai-generated")).toBe(true);
    expect(hasAiNarration({ video: { version: 1, scenes: [s] } } as Pick<Lesson, "video">, "c1")).toBe(true);
    expect(hasAiNarration({ video: { version: 1, scenes: [scene()] } } as Pick<Lesson, "video">)).toBe(false);
  });

  it("pushes the rest of the scene back when speech is longer than its place", () => {
    const s = placeNarration(scene(), [concept], [take("s1", 6000), take("s2", 2000), take("s3", 5000)]);
    const push = 1000 + 6000 + LINE_GAP_MS - 5000;
    expect(starts(s)).toEqual([1000, 5000 + push, 9000 + push]);
    expect(s.markers.map((m) => m.timeMs)).toEqual([1000, 5000 + push, 9000 + push]);
    const cues = s.tracks.find((t) => t.kind === "caption")!.clips;
    expect(cues.map((c) => c.startMs)).toEqual([1000, 5000 + push, 9000 + push]);
    expect(clipEnd(cues[0])).toBe(7000);
    expect(s.durationMs).toBe(9000 + push + 5000 + LINE_GAP_MS);
    // The stage stays full to the end.
    for (const t of s.tracks.filter((x) => x.kind === "stage-layer")) {
      expect(clipEnd(t.clips[t.clips.length - 1])).toBe(s.durationMs);
      t.clips.slice(1).forEach((c, i) => expect(c.startMs).toBe(clipEnd(t.clips[i])));
    }
  });

  it("keeps finished lines, and finds the ones whose text or voice changed", () => {
    let s = placeNarration(scene(), [concept], [take("s1", 3000), take("s2", 2000)]);
    const lines = narrationLines(s, [concept]);
    expect(staleLines(s, lines, { voice: "Mostafa" }).map((l) => l.segmentId)).toEqual(["s3"]);
    expect(staleLines(s, lines, { voice: "Karim" })).toHaveLength(3);
    const first = narrationClips(s)[0].id;
    s = placeNarration(s, [concept], [take("s2", 4500)]);
    expect(narrationClips(s)[0].id).toBe(first);
    expect(narrationClips(s)).toHaveLength(2);
    expect(s.tracks.filter((t) => t.kind === "audio")).toHaveLength(1);
    expect(normalizeScene(JSON.parse(JSON.stringify(s)))!.tracks.flatMap((t) => t.clips).filter((c) => c.narration)).toHaveLength(2);
  });

  it("knows which lines nobody says, unless the owner recorded the scene", () => {
    const lines = narrationLines(scene(), [concept]);
    expect(unvoicedLines(scene(), lines)).toHaveLength(3);
    const s = placeNarration(scene(), [concept], [take("s1", 3000)]);
    expect(unvoicedLines(s, lines).map((l) => l.segmentId)).toEqual(["s2", "s3"]);
    // The same clip without its narration is a recording; on a music track it says nothing.
    const recorded = { ...s, tracks: s.tracks.map((t) => (t.kind === "audio" ? { ...t, clips: t.clips.map((c) => ({ ...c, narration: undefined })) } : t)) };
    expect(unvoicedLines(recorded, lines)).toEqual([]);
    const music = { ...recorded, tracks: recorded.tracks.map((t) => (t.kind === "audio" ? { ...t, audioTrack: { ...t.audioTrack!, role: "music" as const } } : t)) };
    expect(unvoicedLines(music, lines)).toHaveLength(3);
  });

  it("puts spoken word times back on the written words and on the captions", () => {
    const words = speakableWords("المفتاح pay_94 بس");
    const timed = ["المفتاح", "pay", "أربعة", "وتسعين", "بس"].map((text, i) => ({ text, startMs: i * 100, endMs: i * 100 + 90 }));
    const written = timeWrittenWords(words, timed)!;
    expect(written).toEqual([
      { text: "المفتاح", startMs: 0, endMs: 90 },
      { text: "pay_94", startMs: 100, endMs: 390 },
      { text: "بس", startMs: 400, endMs: 490 },
    ]);
    expect(timeWrittenWords(words, timed.slice(1))).toBeUndefined();
    // Times shared out by spelling, not heard in the audio, are refused.
    let at = 0;
    const guessed = timed.map(({ text }) => ({ text, startMs: at, endMs: (at += (text.length + 1) * 77) }));
    expect(timeWrittenWords(words, guessed)).toBeUndefined();
    const s = placeNarration(scene(), [concept], [take("s2", 2000, { words: written })]);
    const cue = captionTracks(s)[0].cues[1];
    expect(cue.text).toBe("المفتاح pay_94 بس");
    expect(cue.words![1].startSec).toBeCloseTo(5.1);
  });

  it("keeps what was made when the engine fails half way, and works without word times", async () => {
    let n = 0;
    const transport: EngineTransport = async (r) => {
      if (r.path.includes("alignments")) return { status: 500, body: enc({ error: "no" }) };
      if (++n === 3) throw new VoiceEngineOffError();
      return { status: 200, body: WAV };
    };
    const save = async () => take("x", 1000).media;
    const lines = narrationLines(scene(), [concept]);
    const failed = await makeNarration(lines, { voice: null, canAlign: true, transport, save });
    expect(failed.takes.map((t) => t.segmentId)).toEqual(["s1", "s2"]);
    expect(failed.error).toBeInstanceOf(VoiceEngineOffError);
    n = -10;
    const ok = await makeNarration(lines, { voice: null, canAlign: true, transport, save });
    expect([ok.takes.length, ok.untimed, ok.error]).toEqual([3, 3, undefined]);
  });

  it("moves the lesson preview to where the lines are spoken", () => {
    const { scriptSegments } = concept.videoMeta!;
    const timeline = { id: "c1", title: "", durationSec: 12, segments: scriptSegments };
    expect(narratedTimeline(timeline, scene())).toBe(timeline);
    const s = placeNarration(scene(), [concept], [take("s1", 6000)]);
    const moved = narratedTimeline(timeline, s);
    expect(moved.segments.map((x) => x.startSec)).toEqual([1, 7.15, 11.15]);
    expect(moved.segments[0].endSec).toBe(moved.segments[1].startSec);
    expect(moved.durationSec).toBeCloseTo(14.15);
  });
});

describe("adding time to a scene", () => {
  it("moves later clips, stretches what is showing, and leaves locked tracks and sound lengths alone", () => {
    const s = placeNarration(scene(), [concept], [take("s1", 3000)]);
    const locked = { ...s, tracks: s.tracks.map((t) => (t.kind === "caption" ? { ...t, locked: true } : t)) };
    const out = rippleInsertTime(locked, 2000, 500);
    expect((narrationClips(out)[0] as Clip).durationMs).toBe(3000);
    expect(out.tracks.find((t) => t.kind === "caption")).toEqual(locked.tracks.find((t) => t.kind === "caption"));
    expect(out.durationMs).toBe(12_500);
    expect(rippleInsertTime(s, 2000, 0)).toBe(s);
  });
});
