/**
 * The grammar the speech model cannot see in the letters. Arabic writes the dual and the plural the same
 * way (مختلفين), so the model guesses, and it guessed the plural for two numbers. What a word goes with
 * decides it here, and the word is given with the vowel of its real meaning. Captions keep the script's
 * spelling. Why and what was measured: docs/Egyptian-Pronunciation.md, "Grammar".
 */

const FATHA = "\u064E";
const bare = (w: string) => w.replace(/[^\u0621-\u064A]/g, "");
/** A sentence or clause ends after this word, so the next one does not describe it. */
const STOP = /[.،,؛;:!؟?…)"»”\]]$/;

/** Things that lessons and scenes count in twos, so "رقمين" is known from a plural such as "مهندسين". */
const COUNTED =
  "رقم نوع بلد يوم شهر وقت توقيت شخص راجل ولد جهاز ملف سيرفر سيستم نظام برنامج تطبيق موقع مكان عنوان سطر عمود جدول حقل سؤال جواب حل سبب مثال شكل لون حجم طريق باب بيت كتاب درس فصل جزء جزئ جزأ قسم مستوى حرف سعر مبلغ حساب طلب زرار شرط هدف مشروع فريق خيار اختيار مفتاح قرص طرف جانب اتجاه خط رأي معنى اسم رمز كود مسار مصدر عنصر كائن نص فيديو مشهد صوت تاريخ معاد ميعاد اجتماع حدث طابور قفل بنك عالم منهج مبدأ مفهوم تعريف قرار دور";
const COUNTED_TA =
  "نسخة ساعة سنة مرة دقيقة ثانية دولة مدينة لغة كلمة جملة فكرة طريقة قاعدة صورة شاشة صفحة خطوة مرحلة نقطة قيمة نتيجة مجموعة رسالة عملية مشكلة خدمة شبكة شركة قائمة خانة غلطة معلومة حالة لحظة مكتبة دالة بنت عربية حاجة شخصية منطقة درجة جهة زاوية";
const duals = new Set([
  ...COUNTED.split(" ").map((w) => (/ى$/.test(w) ? `${w.slice(0, -1)}يين` : `${w}ين`)),
  ...COUNTED_TA.split(" ").map((w) => `${w.replace(/ة$/, "")}${w === "بنت" ? "" : "ت"}ين`),
]);
const isDual = (word: string) => {
  const w = bare(word);
  return duals.has(w) || duals.has(w.replace(/^[وف]?(?:[بكل]?ال|لل|[بكل])/, "")) || duals.has(w.replace(/^[وف]/, ""));
};

/** Words that compare the two, and still describe them with a word between: نوعين تخزين مختلفين. */
const OF_BOTH = /^(?:ال)?(?:مختلف|متشابه|متساوي|متطابق|منفصل|متتالي|متوازي|متعاكس|متقابل)ين$/;
/** A describing word of the learned kind (مفتوحين, مطلوبين). Everyday ones (حلوين, كويسين) stay plural after a dual. */
const DESCRIBES = /^(?:ال)?م[\u0621-\u064A]{3,}ين$/;

/** `words[i]`, with the dual's vowel written when it describes two things: برقمين مختلفَين. */
export function agree(words: string[], i: number): string {
  const word = words[i];
  if (!/ين[^\p{L}\p{M}]*$/u.test(word) || /\p{M}/u.test(word)) return word;
  const w = bare(word);
  const [near, far] = [words[i - 1], words[i - 2]];
  if (!near || STOP.test(near) || isDual(word)) return word;
  const two = (DESCRIBES.test(w) && isDual(near)) || (OF_BOTH.test(w) && far !== undefined && !STOP.test(far) && isDual(far));
  return two ? word.replace(/ين([^\p{L}]*)$/u, `${FATHA}ين$1`) : word;
}
