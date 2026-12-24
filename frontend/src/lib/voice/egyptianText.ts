/**
 * Gets a script line ready to be spoken in Egyptian Arabic. The speech model reads letters, not
 * digits or symbols, so numbers, times, percentages, prices and identifiers such as `pay_9481`
 * become words here. Every written word keeps the list of spoken words it turned into, so the
 * aligner's word times (which are for the spoken text) can be put back on the written words.
 */

import { agree } from "./grammar";
import { egyptianWord } from "./pronunciation";
import { bySense, type Readings } from "./senses";

export interface SpokenWord {
  /** The word as the script writes it. */
  text: string;
  /** What is said for it; empty for a bare symbol such as a dash. */
  spoken: string[];
}

const ONES = ["صفر", "واحد", "اتنين", "تلاتة", "أربعة", "خمسة", "ستة", "سبعة", "تمانية", "تسعة", "عشرة"];
const TEENS = ["حداشر", "اتناشر", "تلتاشر", "أربعتاشر", "خمستاشر", "ستاشر", "سبعتاشر", "تمنتاشر", "تسعتاشر"];
const TENS = ["", "", "عشرين", "تلاتين", "أربعين", "خمسين", "ستين", "سبعين", "تمانين", "تسعين"];
const HUNDREDS = ["", "مية", "ميتين", "تلتمية", "ربعمية", "خمسمية", "ستمية", "سبعمية", "تمنمية", "تسعمية"];
/** 3 to 10 before a counted plural: خمس ثواني. */
const SHORT: Record<number, string> = { 3: "تلات", 4: "أربع", 5: "خمس", 6: "ست", 7: "سبع", 8: "تمن", 9: "تسع", 10: "عشر" };

/** Units that take the long form after 3 to 10: خمسة جنيه. */
const LONG_FORM_UNITS = new Set(["جنيه", "دولار", "يورو", "ريال", "درهم", "كيلو", "متر", "سنتي", "لتر", "جيجا", "ميجا", "مليون", "مليار"]);
/** Words after a number that it does not count. */
const NOT_COUNTED = new Set(["في", "من", "على", "عن", "الى", "إلى", "لحد", "أو", "او", "ده", "دي", "دول", "هو", "هي", "يبقى", "كان", "بس", "مش", "لو", "زي", "مع", "عند", "بعد", "قبل", "ثم", "يعني"]);

const CURRENCY: Record<string, string> = { $: "دولار", "€": "يورو", "£": "جنيه استرليني" };

/** Whole numbers from 0 to 999,999,999,999 as Egyptian words. */
export function numberWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 1e12) return [...String(n)].map((d) => ONES[Number(d)] ?? "").filter(Boolean).join(" ");
  if (n <= 10) return ONES[n];
  const parts: string[] = [];
  let rest = n;
  for (const [size, one, two] of [
    [1e9, "مليار", "اتنين مليار"],
    [1e6, "مليون", "اتنين مليون"],
    [1e3, "ألف", "ألفين"],
  ] as const) {
    const count = Math.floor(rest / size);
    rest %= size;
    if (!count) continue;
    if (count === 1) parts.push(one);
    else if (count === 2) parts.push(two);
    else if (size === 1e3 && count <= 10) parts.push(`${SHORT[count]} تلاف`);
    else parts.push(`${numberWords(count)} ${one}`);
  }
  const hundreds = Math.floor(rest / 100);
  rest %= 100;
  if (hundreds) parts.push(HUNDREDS[hundreds]);
  let compound = false;
  if (rest) {
    if (rest <= 10) parts.push(ONES[rest]);
    else if (rest < 20) parts.push(TEENS[rest - 11]);
    else {
      const ones = rest % 10;
      compound = ones > 0;
      parts.push(ones ? `${ONES[ones]} و${TENS[Math.floor(rest / 10)]}` : TENS[rest / 10]);
    }
  }
  if (parts.length < 2) return parts.join(" ");
  const last = parts.pop()!;
  // Only the last part takes و, and "خمسة وعشرين" already has its own.
  return `${parts.join(" ")} ${compound ? last : `و${last}`}`;
}

const digitWords = (digits: string) => [...digits].map((d) => ONES[Number(d)]).join(" ");

function decimalWords(whole: string, fraction: string): string {
  const w = numberWords(Number(whole));
  if (fraction === "5") return Number(whole) === 0 ? "نص" : `${w} ونص`;
  if (/^0+$/.test(fraction)) return w;
  return `${w} فاصلة ${fraction.startsWith("0") || fraction.length > 2 ? digitWords(fraction) : numberWords(Number(fraction))}`;
}

function timeWords(h: number, m: number): string {
  const hour = (n: number) => (((n + 11) % 12) + 1 === 1 ? "واحدة" : numberWords(((n + 11) % 12) + 1));
  if (m === 0) return hour(h);
  if (m === 15) return `${hour(h)} وربع`;
  if (m === 30) return `${hour(h)} ونص`;
  if (m === 45) return `${hour(h + 1)} إلا ربع`;
  return `${hour(h)} و${numberWords(m)} دقيقة`;
}

/** Arabic-Indic and Persian digits and separators as ASCII. */
export function asciiDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/\u066B/g, ".")
    .replace(/\u066C/g, ",")
    .replace(/\u066A/g, "%");
}

const PROCLITIC = /^(و|ب|ل|ف|ال|بال|وال|لل)(?=[\d$€£])/;
const letters = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "");

function countedForm(value: number, next: string | undefined): string {
  if (!next) return numberWords(value);
  const word = next.replace(/[^\u0621-\u064A]/g, "");
  // مية is ميت before what it counts: ميت جنيه, تلتميت مرة.
  if (value >= 100 && value % 100 === 0 && value % 1000 && word && word === letters(next) && !NOT_COUNTED.has(word) && !word.startsWith("ال")) return numberWords(value).replace(/مية$/, "ميت");
  if (!SHORT[value]) return numberWords(value);
  if (!word || word !== letters(next) || NOT_COUNTED.has(word) || LONG_FORM_UNITS.has(word) || word.startsWith("ال")) return numberWords(value);
  return SHORT[value];
}

/** Latin identifiers and paths: `pay_9481` is "pay" and its digits one by one, `/pay` is "slash pay". */
function identifierWords(core: string): string {
  return core
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\//g, " slash ")
    .replace(/@/g, " at ")
    .replace(/\.(?=\p{L})/gu, " dot ")
    .replace(/[_\-:.=#{}()[\]<>`"'*+&|\\]+/g, " ")
    .replace(/\d+/g, (d) => ` ${d.length <= 2 && !d.startsWith("0") ? numberWords(Number(d)) : digitWords(d)} `)
    .replace(/\s+/g, " ")
    .trim();
}

function spokenFor(raw: string, next: string | undefined, before: string | undefined): string {
  const word = asciiDigits(raw);
  // Punctuation the model uses for its pauses stays on the last spoken word.
  const tail = /[.،,؛;:!؟?…]+$/.exec(word)?.[0] ?? "";
  const ending = /[!؟?.…،,؛;:]/.exec(tail)?.[0] ?? "";
  let core = word.slice(0, word.length - tail.length).replace(/^[("'«“[]+|[)"'»”\]]+$/g, "");
  if (!/[\p{L}\p{N}]/u.test(core)) return "";
  const prefix = PROCLITIC.exec(core)?.[1] ?? "";
  if (prefix) core = core.slice(prefix.length);

  let said: string | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(core)) && Number(m[1]) < 24) said = timeWords(Number(m[1]), Number(m[2]));
  else if ((m = /^([$€£]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(%|[$€£])?$/.exec(core))) {
    const digits = m[2].replace(/,/g, "");
    const plain = !m[1] && !m[4] && !m[3];
    if (plain && digits.length > 1 && digits.startsWith("0")) said = digitWords(digits);
    else said = m[3] !== undefined ? decimalWords(digits, m[3]) : plain ? countedForm(Number(digits), next) : numberWords(Number(digits));
    const unit = m[4] === "%" ? "في المية" : CURRENCY[m[1] || m[4] || ""];
    if (unit) said += ` ${unit}`;
  } else if (/[A-Za-z]/.test(core) && /[\d_/@:.=#-]/.test(core)) said = identifierWords(core);
  else if (/\d/.test(core)) said = core.replace(/\d+/g, (d) => ` ${numberWords(Number(d))} `).replace(/\s+/g, " ").trim();
  if (said === null) said = core;
  // One word at a time; a number that became several only meets the next word with its last one.
  const each = said.split(" ");
  said = each.map((w, i) => egyptianWord(w, i ? each[i - 1] : before, tail ? undefined : (each[i + 1] ?? next))).join(" ");
  return prefix + said + ending;
}

/** A script line as written words, each with what is said for it. `picked`: how the author reads a word with two readings. */
export function speakableWords(text: string, picked?: Readings): SpokenWord[] {
  const written = text.split(/\s+/).filter(Boolean);
  // The meaning first: it writes the vowels that the letters leave open.
  const meant = written.map((_, i) => bySense(written, i, picked));
  return written.map((w, i) => ({ text: w, spoken: spokenFor(agree(meant, i), written[i + 1], written[i - 1]).split(/\s+/).filter(Boolean) }));
}

/** The text sent to the speech model. */
export function speakableText(words: SpokenWord[]): string {
  return words.flatMap((w) => w.spoken).join(" ");
}
