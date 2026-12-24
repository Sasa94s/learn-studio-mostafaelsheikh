/** The designer's preview: the avatar says a line without sound, with the studio's own acting. */
import type { AvatarTrackData, SubtitleWord } from "@/types/cinema";
import type { Frame } from "../animationScript";
import { avatarStateAt } from "@/lib/cinema/avatar";
import { visemesFromWords } from "@/lib/cinema/lips";

const LINE = "أهلاً بيكم في الدرس بتاعنا. النهارده هنفهم الفكرة خطوة بخطوة، وبعدين هنجربها مع بعض.";
const PAUSE_MS = { ".": 800, "،": 350 } as Record<string, number>;

const words: SubtitleWord[] = [];
let end = 300;
for (const text of LINE.split(" ")) {
  const ms = 90 + text.replace(/[^ء-ي]/g, "").length * 62;
  words.push({ text, startMs: end, endMs: end + ms });
  end += ms + 40 + (PAUSE_MS[text.at(-1)!] ?? 0);
}
/** The line starts over after this long. */
export const PREVIEW_MS = end + 600;

const DATA: AvatarTrackData = { avatarId: "designer", audioClipId: null, audioClipIds: [], lipSyncMode: "viseme", visemes: visemesFromWords(words), expressions: [], blinkSeed: 7, idleMotionIntensity: 0.8, frame: "none", groundShadow: false };

const level = (t: number, windowMs: number) => (words.some((w) => t + windowMs / 2 > w.startMs && t - windowMs / 2 < w.endMs) ? 0.6 : 0);

/** The preview's frame at a time; `talking` false leaves only breathing, blinking and the eyes. */
export function previewFrame(timeMs: number, talking = true): Frame {
  // Only the line repeats. The head, the eyes and the breath go on, so nothing jumps between two times.
  const from = Math.floor(timeMs / PREVIEW_MS) * PREVIEW_MS;
  const visemes = talking ? DATA.visemes.map((v) => ({ ...v, timeMs: v.timeMs + from })) : [];
  return avatarStateAt("designer", { ...DATA, visemes }, timeMs, talking ? (t, windowMs) => level(t - from, windowMs) : () => 0).channels;
}
