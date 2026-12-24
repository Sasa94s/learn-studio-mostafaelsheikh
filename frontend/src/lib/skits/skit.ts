/** Reading, checking and changing an acted scene's script. Pure; the timeline side is in scene.ts. */
import type { Skit, SkitAudience, SkitBeat, SkitCamera, SkitEmotion, SkitGesture, SkitLine, SkitMember, SkitPlace } from "@/types/skit";
import type { TalkStyle } from "@/types/cinema";
import { TALK_STYLES } from "@/lib/cinema/talkPresets";
import { reactionById } from "@/lib/reactions/library";
import { cleanLook } from "./looks";

type Options<T extends string> = readonly { id: T; label: string }[];
export const BEATS: Options<SkitBeat> = [
  { id: "setup", label: "Setup" },
  { id: "problem", label: "Problem" },
  { id: "joke", label: "Joke (إفيه)" },
  { id: "reaction", label: "Reaction" },
  { id: "turn", label: "Turn" },
  { id: "explain", label: "Explanation, one step" },
  { id: "point", label: "The information" },
  { id: "recap", label: "Recap" },
];
export const EMOTIONS: Options<SkitEmotion> = [
  { id: "calm", label: "Calm" }, { id: "happy", label: "Happy" }, { id: "laughing", label: "Laughing" }, { id: "surprised", label: "Surprised" }, { id: "confused", label: "Confused" },
  { id: "thinking", label: "Thinking" }, { id: "annoyed", label: "Annoyed" }, { id: "worried", label: "Worried" }, { id: "sad", label: "Sad" }, { id: "proud", label: "Proud" },
];
export const GESTURES: Options<SkitGesture> = [
  { id: "auto", label: "Automatic" }, { id: "still", label: "Hands down" }, { id: "open", label: "Open hands" }, { id: "point", label: "Points at the other" }, { id: "finger", label: "Raised finger" },
  { id: "shrug", label: "Shrug" }, { id: "think", label: "Hand on chin" }, { id: "hips", label: "Hands on hips" }, { id: "facepalm", label: "Facepalm" }, { id: "wave", label: "Wave" },
  { id: "count", label: "Counts" }, { id: "stop", label: "Stop" }, { id: "crossed", label: "Folded arms" }, { id: "heart", label: "Hand on heart" }, { id: "wide", label: "Arms wide" },
];
export const PLACES: Options<SkitPlace> = [
  { id: "studio", label: "The studio's background" }, { id: "home", label: "Home" }, { id: "office", label: "Office" }, { id: "cafe", label: "Café" }, { id: "classroom", label: "Classroom" },
  { id: "street", label: "Street" }, { id: "servers", label: "Server room" }, { id: "court", label: "Court" }, { id: "clinic", label: "Clinic" },
];
export const CAMERAS: Options<SkitCamera> = [
  { id: "cuts", label: "Film cuts, close-up on the joke" },
  { id: "follow", label: "Slides to who speaks" },
  { id: "wide", label: "Whole scene" },
];
/** What suits an audience: how long a line may be, how fast it is said, and a good length for the scene. */
export const AUDIENCES: Record<SkitAudience, { label: string; maxWords: number; pace: number; pause: number; maxSec: number }> = {
  kids: { label: "Children", maxWords: 14, pace: 0.9, pause: 1.35, maxSec: 60 },
  teens: { label: "Teens", maxWords: 20, pace: 0.95, pause: 1.15, maxSec: 90 },
  adults: { label: "Adults", maxWords: 26, pace: 0.95, pause: 1.15, maxSec: 120 },
};

export const MAX_CAST = 4;
export const MAX_LINES = 60;
export const PITCH = { min: -8, max: 10 };
export const PACE = { min: 0.75, max: 1.25 };
/** The quiet a beat needs after it: a joke needs room for the laugh. */
export const BEAT_PAUSE: Record<SkitBeat, number> = { setup: 300, problem: 400, joke: 1300, reaction: 550, turn: 450, explain: 650, point: 900, recap: 500 };

/** How slow the information may be told, against the acting. */
export const TELL_PACE = { min: 0.75, max: 1, usual: 0.8 };
/** How somebody listens when "Listen to the speaker" is turned on. */
export const LISTENING = { camera: 0.5, nods: 0.5 };
/** The lines that teach. They are told like a story, slower and with longer stops than what is acted. */
export const isTold = (beat: SkitBeat) => beat === "explain" || beat === "point";

/** The lines that close the scene and, in an exciting ending, win the viewer over to the idea. */
export const isPitched = (skit: Pick<Skit, "ending">, beat: SkitBeat) => skit.ending === "exciting" && (beat === "point" || beat === "recap");

/** How far the voice rises and falls in an exciting ending, against the narrator's own calm melody. */
const PITCHED_RANGE = 1.45;

/** The pace, the stops inside a line and the width of its melody, for who listens and for what the line does. */
export function deliveryOf(skit: Pick<Skit, "audience" | "tellPace" | "ending">, line: Pick<SkitLine, "beat">): { pace: number; pauses: number; range: number } {
  const { pace, pause } = AUDIENCES[skit.audience];
  // The information still takes its time, with a stop before the words that matter. The last line runs with it.
  if (isPitched(skit, line.beat)) return line.beat === "point" ? { pace: (pace * (1 + skit.tellPace)) / 2, pauses: 2.25, range: PITCHED_RANGE } : { pace: pace * 1.05, pauses: Math.max(1.25, pause), range: PITCHED_RANGE };
  return isTold(line.beat) ? { pace: pace * skit.tellPace, pauses: Math.max(1.75, pause * 1.5), range: 1 } : { pace, pauses: pause, range: 1 };
}

const has = <T extends string>(options: Options<T>, v: unknown): v is T => options.some((o) => o.id === v);
const words = (v: unknown, max: number) => (typeof v === "string" ? Array.from(v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")).slice(0, max).join("") : "");
const within = (v: unknown, r: { min: number; max: number }, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, Math.round(v * 100) / 100)) : fallback);
const ID = /^[A-Za-z0-9_-]{1,60}$/;

function cleanMember(raw: unknown): SkitMember | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID.test(o.id)) return null;
  const v = (o.voice ?? {}) as Record<string, unknown>;
  const engine = words(v.engine, 80);
  return {
    id: o.id,
    name: words(o.name, 40).trim() || "?",
    ...(o.look ? { look: cleanLook(o.look) } : o.asOnStage === true ? { asOnStage: true as const } : {}),
    energy: within(o.energy, { min: 0, max: 1 }, 0.6),
    style: TALK_STYLES.includes(o.style as TalkStyle) ? (o.style as TalkStyle) : "news",
    voice: { ...(engine ? { engine } : {}), pitch: within(v.pitch, PITCH, 0), pace: within(v.pace, PACE, 1) },
  };
}

function cleanLine(raw: unknown, cast: SkitMember[]): SkitLine | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID.test(o.id) || !cast.some((m) => m.id === o.who)) return null;
  const beat = has(BEATS, o.beat) ? o.beat : "setup";
  return {
    id: o.id,
    who: o.who as string,
    text: words(o.text, 600),
    beat,
    emotion: has(EMOTIONS, o.emotion) ? o.emotion : "calm",
    gesture: has(GESTURES, o.gesture) ? o.gesture : "auto",
    to: o.to === "viewer" ? "viewer" : "partner",
    pauseMs: Math.round(within(o.pauseMs, { min: 0, max: 5000 }, BEAT_PAUSE[beat])),
    ...(o.sound === "none" || reactionById(words(o.sound, 60)) ? { sound: o.sound as string } : {}),
  };
}

/** A stored acted scene with only what is known, or undefined when nobody is in it. */
export function cleanSkit(raw: unknown): Skit | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const once = (x: { id: string } | null): x is { id: string } => !!x && !seen.has(x.id) && !!seen.add(x.id);
  let presenter = false;
  const cast = (Array.isArray(o.cast) ? o.cast : [])
    .map(cleanMember)
    .filter((m): m is SkitMember => once(m))
    // The presenter is one person: a second part for them gets a look of its own.
    .map((m) => (m.look || !presenter ? ((presenter ||= !m.look), m) : { ...m, asOnStage: undefined, look: cleanLook(null) }))
    .slice(0, MAX_CAST);
  if (!cast.length) return undefined;
  const listed = (v: unknown) => cast.map((m) => m.id).filter((id) => Array.isArray(v) && v.includes(id));
  const lookers = listed(o.lookAtZoom);
  const heard = (o.listen ?? {}) as Record<string, unknown>;
  const listeners = listed(heard.who);
  return {
    version: 1,
    templateId: words(o.templateId, 60) || "own",
    audience: o.audience === "kids" || o.audience === "teens" ? o.audience : "adults",
    layout: o.layout === "split" && cast.length === 2 ? "split" : "together",
    place: has(PLACES, o.place) ? o.place : "studio",
    place2: has(PLACES, o.place2) ? o.place2 : "office",
    camera: has(CAMERAS, o.camera) ? o.camera : "cuts",
    names: o.names !== false,
    ...(o.sounds === false ? { sounds: false as const } : {}),
    ...(lookers.length ? { lookAtZoom: lookers } : {}),
    ...(listeners.length ? { listen: { who: listeners, camera: within(heard.camera, { min: 0, max: 1 }, LISTENING.camera), nods: within(heard.nods, { min: 0, max: 1 }, LISTENING.nods) } } : {}),
    card: o.card !== false,
    tellPace: within(o.tellPace, TELL_PACE, TELL_PACE.usual),
    ending: o.ending === "calm" ? "calm" : "exciting",
    point: words(o.point, 240),
    cast,
    lines: (Array.isArray(o.lines) ? o.lines : []).map((l) => cleanLine(l, cast)).filter((l): l is SkitLine => once(l)).slice(0, MAX_LINES),
  };
}

// ------------------------------------------------------------------ a script as text

const EMOTION_WORDS: [RegExp, SkitEmotion][] = [
  [/ضح[كٌ]|يضحك|laugh/i, "laughing"], [/مبسوط|فرحان|سعيد|يبتسم|happy|smil/i, "happy"], [/مستغرب|مندهش|متفاجئ|مصدوم|surpris|shock/i, "surprised"], [/مش فاهم|محتار|confus/i, "confused"],
  [/يفكر|بيفكر|think/i, "thinking"], [/متضايق|متعصب|غضبان|زهقان|annoy|angry/i, "annoyed"], [/قلقان|خايف|متوتر|worr|afraid|nervous/i, "worried"], [/زعلان|حزين|\bsad\b/i, "sad"], [/فخور|واثق|proud|confident/i, "proud"],
];
const BEAT_WORDS: [RegExp, SkitBeat][] = [[/إ?ا?فيه|نكتة|joke|punch/i, "joke"], [/شرح|خطوة|explain/i, "explain"], [/معلومة|الخلاصة|the point|information/i, "point"], [/رد فعل|reaction/i, "reaction"], [/تلخيص|recap/i, "recap"], [/مشكلة|problem/i, "problem"], [/تحول|turn/i, "turn"]];
const GESTURE_WORDS: [RegExp, SkitGesture][] = [
  [/بيشاور|يشاور عليه|points at/i, "point"], [/صباع|finger/i, "finger"], [/كتاف|shrug/i, "shrug"], [/على دقن|chin/i, "think"], [/وسط|hips/i, "hips"], [/على وش|على راس|facepalm/i, "facepalm"],
  [/بيسلم|wave/i, "wave"], [/بيعد|counts/i, "count"], [/بيوقفه|بيمنع|stop/i, "stop"], [/مربع إيد|folded/i, "crossed"], [/على قلب|heart/i, "heart"], [/فاتح إيد|arms wide/i, "wide"],
];
const TO_VIEWER = /للكاميرا|للمشاهد|to (the )?(camera|viewer)/i;
const find = <T,>(list: [RegExp, T][], text: string) => list.find(([r]) => r.test(text))?.[1];

export interface ParsedScript {
  names: string[];
  lines: { name: string; text: string; beat?: SkitBeat; emotion?: SkitEmotion; gesture?: SkitGesture; viewer: boolean }[];
}

/**
 * Reads a dialogue written as "name: what they say", one line each. What stands in brackets is a
 * direction and is not said: a mood (بيضحك), a beat [إفيه] or [معلومة], or (للكاميرا). A line with
 * no name goes on from the one before it.
 */
export function parseScript(text: string): ParsedScript {
  const out: ParsedScript = { names: [], lines: [] };
  for (const row of text.split(/\r?\n/)) {
    const clean = row.replace(/[*_`#>]+/g, "").replace(/^\s*(?:[-•]|\d+[.)-])\s*/, "").trim();
    if (!clean) continue;
    const notes: string[] = [];
    const said = clean.replace(/[([]([^()[\]]{1,80})[)\]]/g, (_, n: string) => (notes.push(n), " ")).replace(/\s+/g, " ").trim();
    const m = /^([^:：]{1,40}?)\s*[:：]\s*(.*)$/.exec(said);
    // "الساعة 3:30" is speech, not a name.
    const named = m && !/\d$/.test(m[1]) && m[1].split(" ").length <= 5 ? m : null;
    const note = notes.join(" ");
    const last = out.lines[out.lines.length - 1];
    if (!named) {
      if (last && said) last.text = `${last.text} ${said}`.trim();
      continue;
    }
    const name = named[1].trim();
    if (!named[2].trim()) continue;
    if (!out.names.includes(name)) out.names.push(name);
    const beat = find(BEAT_WORDS, note);
    const emotion = find(EMOTION_WORDS, note);
    const gesture = find(GESTURE_WORDS, note);
    out.lines.push({ name, text: named[2].trim(), ...(beat ? { beat } : {}), ...(emotion ? { emotion } : {}), ...(gesture ? { gesture } : {}), viewer: TO_VIEWER.test(note) });
  }
  return out;
}

/** The scene's dialogue as text that `parseScript` reads back. */
export function scriptText(skit: Skit): string {
  const label: Partial<Record<SkitBeat, string>> = { joke: "إفيه", explain: "شرح", point: "معلومة", reaction: "رد فعل", recap: "تلخيص", problem: "مشكلة", turn: "تحول" };
  const mood: Partial<Record<SkitEmotion, string>> = { laughing: "بيضحك", happy: "مبسوط", surprised: "مستغرب", confused: "محتار", thinking: "بيفكر", annoyed: "متضايق", worried: "قلقان", sad: "زعلان", proud: "واثق" };
  const hands: Partial<Record<SkitGesture, string>> = { point: "بيشاور", finger: "رافع صباعه", shrug: "بيهز كتافه", think: "إيده على دقنه", hips: "إيده في وسطه", facepalm: "إيده على وشه", wave: "بيسلم", count: "بيعد", stop: "بيوقفه", crossed: "مربع إيديه", heart: "إيده على قلبه", wide: "فاتح إيديه" };
  return skit.lines
    .map((l) => `${skit.cast.find((m) => m.id === l.who)!.name}: ${[label[l.beat] && `[${label[l.beat]}]`, l.to === "viewer" && "(للكاميرا)", mood[l.emotion] && `(${mood[l.emotion]})`, hands[l.gesture] && `(${hands[l.gesture]})`, l.text].filter(Boolean).join(" ")}`)
    .join("\n");
}

/**
 * Puts a pasted dialogue in the scene. Names that are in the cast keep their person; new names take
 * the parts nobody speaks any more, in order. A line that was already there stays the same line, so
 * its speech is not made again. Returns why it cannot, when it cannot.
 */
export function withScript(skit: Skit, text: string, newLineId: () => string): { skit: Skit } | { problem: string } {
  const parsed = parseScript(text);
  if (!parsed.lines.length) return { problem: "No lines were found. Write each one as: name: what they say" };
  if (parsed.names.length > MAX_CAST) return { problem: `The dialogue has ${parsed.names.length} speakers (${parsed.names.join("، ")}). A scene holds ${MAX_CAST}.` };
  const known = new Map(skit.cast.map((m) => [m.name, m.id]));
  const free = skit.cast.filter((m) => !parsed.names.includes(m.name));
  let cast = skit.cast;
  for (const name of parsed.names) {
    if (known.has(name)) continue;
    const part = free.shift();
    if (!part) return { problem: `Add a person for "${name}" first: the scene has ${skit.cast.length} people.` };
    cast = cast.map((m) => (m.id === part.id ? { ...m, name } : m));
    known.set(name, part.id);
  }
  const old = [...skit.lines];
  const lines = parsed.lines.slice(0, MAX_LINES).map((l): SkitLine => {
    const beat = l.beat ?? "setup";
    const who = known.get(l.name)!;
    const at = old.findIndex((o) => o.who === who && o.text === l.text);
    const same = at < 0 ? undefined : old.splice(at, 1)[0];
    return { id: same?.id ?? newLineId(), who, text: l.text, beat, emotion: l.emotion ?? (beat === "joke" ? "laughing" : "calm"), gesture: l.gesture ?? "auto", to: l.viewer ? "viewer" : "partner", pauseMs: same?.beat === beat ? same.pauseMs : BEAT_PAUSE[beat], ...(same?.sound ? { sound: same.sound } : {}) };
  });
  const point = lines.filter((l) => l.beat === "point").map((l) => l.text).join(" ");
  return { skit: { ...skit, cast, lines, point: point ? point.slice(0, 240) : skit.point } };
}

// ------------------------------------------------------------------ advice

const count = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** How long a line takes to say, before there is speech. On the short side: speech pushes the rest back. */
export function estimateMs(line: Pick<SkitLine, "text">, pace = 1): number {
  const letters = Array.from(line.text.replace(/[^\p{L}\p{N}]/gu, "")).length;
  return Math.round(Math.max(700, letters * 62 + count(line.text) * 40) / pace);
}

/** What would make the scene teach better, most important first. Nothing here stops anyone. */
export function adviceFor(skit: Skit): string[] {
  const out: string[] = [];
  const a = AUDIENCES[skit.audience];
  const said = skit.lines.filter((l) => l.text.trim());
  if (!said.length) return ["Write the first line."];
  const point = said.findIndex((l) => l.beat === "point");
  const teach = said.findIndex((l) => isTold(l.beat));
  if (point < 0) out.push("No line gives the information yet. Mark one as The information.");
  const joke = said.map((l) => l.beat).lastIndexOf("joke");
  if (teach >= 0 && joke >= 0 && joke < teach && teach - joke > 4) out.push("The joke is far from the information. Start explaining right after the laugh, while everyone is listening.");
  if (point >= 0 && point === said.length - 1 && said.length > 3) out.push("Let the other person say it back in their own words at the end: viewers learn from the one who is learning.");
  said.forEach((l, i) => {
    const n = count(l.text);
    if (n > a.maxWords) out.push(`Line ${i + 1} has ${n} words. For ${a.label.toLowerCase()}, ${a.maxWords} is enough: split it with a reaction.`);
  });
  if (point >= 0 && teach === point) out.push("The information comes without an explanation. Add one or two Explanation lines before it: the steps, or an example with real numbers.");
  for (const m of skit.cast) if (!said.some((l) => l.who === m.id)) out.push(`${m.name} says nothing.`);
  const seconds = Math.round(said.reduce((s, l) => s + estimateMs(l, deliveryOf(skit, l).pace) + l.pauseMs, 0) / 1000);
  if (seconds > a.maxSec) out.push(`About ${seconds} s. Up to ${a.maxSec} s keeps ${a.label.toLowerCase()} watching: one scene, one piece of information.`);
  return out;
}

/** A brief for any writing assistant: it answers with a dialogue that `parseScript` reads. */
export function writingBrief(skit: Skit, shape: { title: string; how: string }, topic: string): string {
  const a = AUDIENCES[skit.audience];
  return [
    `اكتب مشهد تمثيلي قصير بالعامية المصرية، نوعه «${shape.title}».`,
    `الموضوع: ${topic.trim() || "[اكتب الموضوع هنا]"}`,
    `المعلومة اللي لازم توصل: ${skit.point.trim() || "[اكتب المعلومة هنا]"}`,
    `الجمهور: ${{ kids: "أطفال", teens: "مراهقين", adults: "كبار" }[skit.audience]}. أقصى طول للجملة ${a.maxWords} كلمة، والمشهد كله أقل من ${a.maxSec} ثانية.`,
    `الشخصيات بالأسماء دي بالظبط: ${skit.cast.map((m) => m.name).join("، ")}.`,
    `شكل المشهد: ${shape.how}`,
    "القواعد:",
    "- موقف، بعده سوء فهم أو مشكلة، بعده إفيه، وبعد الإفيه حد يسأل السؤال اللي في دماغ المشاهد.",
    "- بعد السؤال شرح من سطرين لأربعة: كل سطر خطوة واحدة، وفيهم مثال بأرقام أو حاجة من الحياة. وبعدها سطر المعلومة لوحده، وفي الآخر الشخص التاني يقولها بكلامه.",
    "- سطور الشرح والمعلومة جمل قصيرة وهادية زي الحكي، من غير هزار جواها.",
    ...(skit.ending === "exciting" ? ["- آخر سطرين (المعلومة، واللي بيقولها بكلامه) مكتوبين بتشويق، كأنهم بيروّجوا للفكرة: يكسبوا المتفرج ويقولوله هيستفيد إيه، من غير مبالغة في الحقيقة."] : []),
    "- الإفيه لازم يكون من الموضوع نفسه ويخدم المعلومة. الضحك على الموقف، مش على جنسية حد ولا لهجته ولا دينه ولا شكله.",
    "- المعلومة صح ودقيقة، والمصطلحات التقنية تفضل بالإنجليزي.",
    "- كل جملة في سطر بالشكل ده: الاسم: الكلام",
    "- قبل الكلام اكتب بين قوسين المزاج لو مهم (مستغرب) (بيضحك) (قلقان) (واثق)، وعلّم سطر الإفيه بـ [إفيه] وسطور الشرح بـ [شرح] وسطر المعلومة بـ [معلومة].",
    "- رجّع الحوار بس، من غير عناوين ولا شرح.",
  ].join("\n");
}
