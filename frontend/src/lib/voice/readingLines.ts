/**
 * What the owner reads aloud to make a voice. The narrator copies the manner of a clip as well as
 * the voice, so each way of speaking has lines whose words call for that manner. The lines are in
 * Egyptian Arabic with English technical terms, as the lessons are, and take 5 to 12 seconds.
 */
export interface Delivery {
  id: string;
  /** Also the name of the speaking style it makes. */
  label: string;
  /** How to read it. */
  hint: string;
  lines: string[];
}

export const DELIVERIES: Delivery[] = [
  {
    id: "explaining",
    label: "Explaining",
    hint: "As if a colleague asked you a question and you have time to answer.",
    lines: [
      "بص يا سيدي، قبل ما نكتب أي كود، خلينا نفهم المشكلة الأول، لإن نص الحل دايماً في إننا نسأل السؤال الصح.",
      "الـ API ده زي الجرسون في المطعم، إنت بتقوله عايز إيه، وهو بيروح المطبخ ويرجعلك بالطلب، من غير ما تعرف اتعمل إزاي.",
      "لو الـ database بقت بطيئة، ماتزودش سيرفرات على طول، شوف الأول الـ query نفسها، ويمكن ناقصك index واحد بس.",
      "الفرق بين الاتنين بسيط، الأولاني بيستنى الرد قبل ما يكمل، والتاني بيكمل شغله، ولما الرد ييجي بيرجعله.",
    ],
  },
  {
    id: "storytelling",
    label: "Storytelling",
    hint: "As if you are telling friends what happened to you.",
    lines: [
      "كانت الساعة اتنين بالليل، والموبايل رن، ولقيت السيستم كله واقع، وأنا الوحيد اللي صاحي في الفريق كله.",
      "أول مرة نزلت كود على الـ production، إيدي كانت بترتعش، وبعد خمس دقايق بالظبط، اكتشفت إني نسيت أهم سطر.",
      "كان معانا مهندس شاطر جداً، بس عمره ما كتب test واحد، لحد ما جه يوم، والغلطة الصغيرة كلفتنا أسبوع كامل.",
      "فضلنا ندور على المشكلة يومين، وفي الآخر طلعت مسافة زيادة في ملف الإعدادات، مسافة واحدة بس.",
    ],
  },
  {
    id: "excited",
    label: "Excited",
    hint: "As if it just worked and you want to show everyone.",
    lines: [
      "شايفين اللي حصل ده؟ من عشر ثواني لأقل من نص ثانية! وكل اللي عملناه إننا ضفنا سطر واحد!",
      "أهو اشتغل! ومن أول مرة كمان! دلوقتي بقى تعالوا نجرب عليه أصعب حالة ممكن نتخيلها، ونشوف هيستحمل ولا لأ!",
      "دي أحلى حتة في الدرس كله، ركزوا معايا بقى، لإن اللي جاي ده هيغير طريقة شغلكم تماماً!",
      "تخيل إنك تعمل ده كله وإنت قاعد مكانك، من غير سيرفر، ومن غير ما تدفع ولا جنيه! جامدة صح؟",
    ],
  },
  {
    id: "calm",
    label: "Calm",
    hint: "Slowly and quietly, as at the end of a long day.",
    lines: [
      "خد نفس، ومفيش داعي للاستعجال، هنمشي مع بعض خطوة خطوة، ولو في حاجة مش واضحة، نرجع لها تاني براحتنا.",
      "طبيعي جداً إنك ماتفهمش الموضوع من أول مرة، أنا نفسي قعدت فيه كتير، والمهم إنك تفضل مكمل.",
      "كده نكون خلصنا درس النهارده، راجع الكود على مهلك، وجربه بإيدك، وأشوفك إن شاء الله في الدرس الجاي.",
      "سيب الكود على جنب دقيقة، وفكر في الصورة الكبيرة، إحنا بنبني إيه، ولمين، وليه أصلاً محتاجينه.",
    ],
  },
];

/** Said by every new voice before it is kept, so voices and styles can be compared on the same words. */
export const TEST_LINE = "أهلاً بيكم، النهارده هنتكلم عن حاجة مهمة جداً في الـ system design، وهنشوفها على مثال حقيقي.";

/** Read once by the owner before a trained voice: the recorded agreement kept with its recordings. */
export const CONSENT_LINE = "ده صوتي أنا، وأنا موافق إن Learn Studio يدرب موديل على تسجيلاتي، ويستخدمه في الدروس بتاعتي بس.";

/** More lines for the long recording, after the ones above and the lesson's own script. */
const MORE_LINES = [
  "الـ cache معناه إنك تحتفظ بنسخة من الإجابة جنبك، بدل ما تروح تسأل نفس السؤال كل مرة من الأول.",
  "أول ما المستخدم يدوس على الزرار، الطلب بيروح للسيرفر، والسيرفر بيتأكد من هويته، وبعدين يرجعله البيانات.",
  "ماتحفظش الكود، افهم الفكرة اللي وراه، لإن الكود بيتغير كل سنة، لكن الأفكار بتفضل زي ما هي.",
  "لو عندك مليون مستخدم في نفس اللحظة، هتعمل إيه؟ فكر في السؤال ده شوية قبل ما نكمل.",
  "إحنا دلوقتي قدام اختيارين، الأول أسرع بس أغلى، والتاني أرخص بس محتاج صبر، وكل واحد له وقته.",
  "الـ load balancer بيوزع الشغل على السيرفرات بالتساوي، عشان مفيش واحد فيهم يتعب والباقي قاعد فاضي.",
  "سألني واحد من الطلبة، ليه بنكتب tests أصلاً؟ قلتله عشان تنام بالليل وإنت مطمن، ودي أهم ميزة.",
  "لاحظ إن الرقم ده زاد من خمسة وعشرين لتمانية وتلاتين، وده معناه إن في حاجة اتغيرت امبارح.",
  "افتح الـ terminal، واكتب الأمر اللي قدامك ده، واستنى لحد ما يخلص، ولو طلع error ماتقلقش.",
  "النسخة الجديدة من الـ library فيها تغييرات كتير، فاقرا الـ release notes كويس قبل ما تعمل update.",
  "المشكلة مش في اللغة ولا في الـ framework، المشكلة إننا بدأنا نبني قبل ما نتفق على المطلوب.",
  "تعالى نبص على الرسم ده، المربع اللي على الشمال هو المستخدم، واللي في النص هو السيرفر بتاعنا.",
  "كل function المفروض تعمل حاجة واحدة بس، ولو لقيت نفسك بتقول وكمان، يبقى لازم تقسمها اتنين.",
  "الأمان مش خطوة بنعملها في الآخر، الأمان قرار بناخده من أول يوم، وبنراجعه مع كل تغيير.",
  "جربت الحل ده في شركة فيها خمسين مهندس، ونجح جداً، وجربته في فريق من تلاتة، وكان تضييع وقت.",
  "لما تيجي تختار بين SQL و NoSQL، ماتسألش مين أحسن، اسأل البيانات بتاعتك شكلها إيه.",
  "الـ message queue زي طابور العيش، كل واحد بييجي دوره، ومحدش بيضيع، حتى لو الزحمة زادت فجأة.",
  "خلي بالك من النقطة دي، ناس كتير بتقع فيها، وبتاخد منهم ساعات طويلة من غير ما يعرفوا السبب.",
  "في الدرس اللي فات اتكلمنا عن الـ authentication، والنهارده هنكمل ونشوف الـ authorization بالتفصيل.",
  "أنا بحب أبدأ بأبسط نسخة ممكنة، أشغلها، أتأكد إنها سليمة، وبعد كده أضيف حاجة واحدة في كل مرة.",
  "لو السيرفر وقع، المستخدم مايهموش السبب، هو عايز يشوف رسالة واضحة، ويعرف يعمل إيه بعدها.",
  "الـ container بيجمع البرنامج وكل اللي محتاجه في علبة واحدة، فيشتغل على جهازك زي ما هيشتغل على السيرفر.",
  "سؤال سريع، إيه اللي هيحصل لو اتنين مستخدمين حجزوا نفس الكرسي في نفس الثانية بالظبط؟",
  "الموضوع محتاج شوية تدريب، النهارده عشر دقايق، وبكرة عشر دقايق، وبعد شهر هتلاقي فرق كبير.",
];

/**
 * The lines for a long recording: every way of speaking in turn, so the voice hears all of them,
 * then the lesson's script, then the rest. The same text is offered once.
 */
export function trainingLines(lessonLines: string[]): string[] {
  const longest = Math.max(...DELIVERIES.map((d) => d.lines.length));
  const turns = Array.from({ length: longest }, (_, i) => DELIVERIES.flatMap((d) => d.lines.slice(i, i + 1))).flat();
  return [...new Set([...turns, ...lessonLines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean), ...MORE_LINES])];
}

/** The way of speaking a line was written for, or null for any other line. */
export const deliveryOf = (line: string | null) => DELIVERIES.find((d) => line !== null && d.lines.includes(line)) ?? null;

/** Arabic, English, or mixed: two words or more of the other language, and a tenth of the line. */
export function lineLanguage(line: string): "ar" | "en" | "mixed" {
  const count = (script: RegExp) => line.split(/\s+/).filter((w) => script.test(w)).length;
  const ar = count(/\p{Script=Arabic}/u);
  const en = count(/[A-Za-z]/);
  const fewer = Math.min(ar, en);
  if (fewer >= 2 && fewer >= (ar + en) / 10) return "mixed";
  return en > ar ? "en" : "ar";
}
