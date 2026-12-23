/**
 * Ready acted scenes. Each has its people, its place and a whole script in Egyptian Arabic, so it
 * plays at once and shows how the shape works; the author then changes the words to their own
 * topic. All of them go the same way: a situation, a misunderstanding, a joke that comes from the
 * topic itself, the information right after the laugh, then the other person says it back.
 * The laugh is on the situation, never on where somebody is from, how they talk or how they look.
 */
import { newId } from "@/lib/timeline/model";
import type { CharacterLook, Skit, SkitAudience, SkitCamera, SkitLayout, SkitPlace } from "@/types/skit";
import { personById } from "./looks";
import { cleanSkit, withScript } from "./skit";

interface Part {
  name: string;
  /** Someone from PEOPLE, or the presenter on the stage. */
  person: string | "presenter";
  energy?: number;
  /** What differs from that person. */
  look?: Partial<CharacterLook>;
}

export interface SkitTemplate {
  id: string;
  title: string;
  label: string;
  /** What it is good for, shown when choosing. */
  use: string;
  /** The shape of the scene, for whoever writes a new script. */
  how: string;
  audience: SkitAudience;
  layout?: SkitLayout;
  place: SkitPlace;
  place2?: SkitPlace;
  camera?: SkitCamera;
  cast: Part[];
  point: string;
  script: string;
}

export const SKIT_TEMPLATES: SkitTemplate[] = [
  {
    id: "parent-child",
    title: "أب بينصح ابنه",
    label: "Parent and child",
    use: "Advice for children and the family",
    how: "الطفل فخور بحاجة عملها غلط، والأب يضحك معاه من غير ما يحرجه، وبعدين يديله قاعدة بسيطة فيها تشبيه من البيت.",
    audience: "kids",
    place: "home",
    cast: [{ name: "الأب", person: "father", energy: 0.5 }, { name: "آدم", person: "boy", energy: 0.9 }],
    point: "كلمة السر زي فرشة السنان: بتاعتك لوحدك، وطويلة.",
    script: `آدم: (مبسوط) بابا! عملت كلمة سر محدش هيعرفها أبدا.
الأب: (مبسوط) شاطر يا حبيبي. وهي إيه بقى؟
آدم: (واثق) (بيعد) واحد، اتنين، تلاتة، أربعة!
الأب: [مشكلة] (مستغرب) دي أول حاجة أي حد هيجربها يا آدم.
آدم: [إفيه] (محتار) طب أخليها أربعة، تلاتة، اتنين، واحد؟
الأب: [رد فعل] (بيضحك) كده الحرامي هيتعب ثانية كمان!
الأب: [معلومة] (رافع صباعه) كلمة السر زي فرشة السنان: بتاعتك لوحدك، وماتديهاش لحد من صحابك. وخليها طويلة.
آدم: [تلخيص] (مبسوط) يعني كلمة طويلة، وسر بيني وبين بابا وماما بس!`,
  },
  {
    id: "two-countries",
    title: "اتنين من بلدين",
    label: "Two people from two countries",
    use: "A misunderstanding between two places that is really a technical one",
    how: "اتنين من بلدين مختلفين، كل واحد فيهم صح من عنده، وسوء الفهم سببه التكنولوجيا مش الناس. الإفيه يطلع لما يكتشفوا السبب.",
    audience: "adults",
    place: "cafe",
    cast: [{ name: "كريم", person: "developer" }, { name: "ماركو", person: "visitor", energy: 0.8 }],
    point: "خزّن الوقت بـ UTC، واعرضه لكل واحد بتوقيت بلده.",
    script: `ماركو: [مشكلة] (متضايق) كريم! استنيتك امبارح في الاجتماع ساعة كاملة.
كريم: (مستغرب) أنا اللي استنيتك! قلنا الساعة تلاتة، ودخلت تلاتة بالثانية.
ماركو: (محتار) وأنا كمان دخلت تلاتة بالثانية.
كريم: (بيفكر) ثانية واحدة. تلاتة بتاعة مين؟
ماركو: (بيهز كتافه) بتاعة البرازيل طبعا. أنا كنت في البيت.
كريم: [إفيه] (بيضحك) يعني إحنا الاتنين جينا في معادنا، والاجتماع هو اللي تاه في السكة!
ماركو: [رد فعل] (بيضحك) عشان كده كنت بكلم نفسي!
كريم: [معلومة] (رافع صباعه) السيستم يخزن الوقت بـ UTC، ويعرضه لكل واحد بتوقيت بلده. وفي أي دعوة، اكتب الـ time zone جنب الساعة.
ماركو: [تلخيص] (مبسوط) يعني وقت واحد متخزن، وكل واحد يشوفه بساعته.`,
  },
  {
    id: "know-it-all",
    title: "الخبير وأبو العرّيف",
    label: "The expert and the know-it-all",
    use: "Correcting a wrong idea many people have. The presenter on your stage plays the expert.",
    how: "واحد واثق جدا من معلومة غلط منتشرة، والخبير يسأله سؤال واحد يوقّعها، وبعدين يصححها بهدوء.",
    audience: "adults",
    place: "office",
    cast: [{ name: "الخبير", person: "presenter", energy: 0.6 }, { name: "سامي", person: "teen", energy: 1 }],
    point: "الـ incognito بيخفي نشاطك عن جهازك، مش عن النت.",
    script: `سامي: (واثق) أنا فاتح incognito. دلوقتي أنا شبح، محدش شايفني!
الخبير: (بيفكر) ولا حتى مدير الشبكة بتاعة الشركة؟
سامي: [مشكلة] (واثق) ولا أي حد. أنا كمان لابس نضارة شمس وأنا بفتحه.
الخبير: [إفيه] (مبسوط) طب سلّم على مدير الشبكة. باعتلك ماسدج بيقولك النضارة حلوة!
سامي: [رد فعل] (مستغرب) (إيده على وشه) شافني إزاي؟!
الخبير: [معلومة] الـ incognito بيمسح الـ history والـ cookies من جهازك إنت بس. الموقع وشبكة الشركة وشركة النت لسه شايفين إنت رايح فين.
سامي: [تلخيص] (محتار) يعني بيخبيني من اللي هيستخدم اللاب توب بعدي، مش من النت كله.`,
  },
  {
    id: "waiter",
    title: "الزبون والجرسون",
    label: "Customer and waiter",
    use: "Explaining a technical part with something from daily life",
    how: "كل شخصية بتمثل جزء من النظام في موقف يومي معروف، والمصطلحات التقنية بتطلع في وسط الكلام العادي.",
    audience: "adults",
    place: "cafe",
    cast: [{ name: "الزبون", person: "upper-egypt", energy: 0.7 }, { name: "الجرسون", person: "waiter", energy: 0.8 }],
    point: "الـ API بياخد طلبك من المنيو، ويرجعلك بالرد.",
    script: `الزبون: (قلقان) أنا جعان جدا. هدخل المطبخ أطلب من الشيف بنفسي!
الجرسون: [مشكلة] (بيوقفه) لا يا فندم، المطبخ ممنوع. قولي أنا، وأنا أوصل.
الزبون: طب عايز بيتزا.
الجرسون: (مبسوط) موجودة. 200 OK!
الزبون: (مبسوط) وعايز معاها شاحن موبايل.
الجرسون: [إفيه] (واثق) 404، Not Found!
الزبون: [رد فعل] (بيضحك) إنت جرسون ولا سيرفر؟
الجرسون: [معلومة] (رافع صباعه) أنا الـ API! بتطلب مني من المنيو، أوصل طلبك للمطبخ، وأرجعلك بالرد. وإنت مش محتاج تعرف جوه بيحصل إيه.
الزبون: [تلخيص] (مبسوط) يعني المنيو هو اللي أقدر أطلبه، وإنت اللي بتوصل. طب هات البيتزا!`,
  },
  {
    id: "interview",
    title: "مقابلة شغل",
    label: "Job interview",
    use: "Good habits at work, and questions that come up in interviews",
    how: "المدير يسأل سؤال عادي، والمتقدم يرد بثقة بعادة غلط كلنا عملناها، والإفيه يوضح ليه هي غلط.",
    audience: "adults",
    place: "office",
    cast: [{ name: "المديرة", person: "manager", energy: 0.4 }, { name: "يوسف", person: "developer", energy: 0.8 }],
    point: "رسالة الـ commit تقول إيه اللي اتغير، وليه.",
    script: `المديرة: آخر commit عملته، كتبت فيه إيه؟
يوسف: (واثق) كتبت final.
المديرة: (مبسوط) جميل. يعني خلصت؟
يوسف: [مشكلة] (قلقان) لا، بعده فيه final 2، وبعده final final.
المديرة: [إفيه] (بيفكر) وآخر واحد فيهم اسمه إيه؟ والله العظيم final؟
يوسف: [رد فعل] (مستغرب) حضرتك فتحتي الـ repo بتاعي؟!
المديرة: [معلومة] (رافع صباعه) رسالة الـ commit بتقول إيه اللي اتغير وليه. بعد ست شهور، هي اللي هتشرحلك إنت كنت بتفكر في إيه.
يوسف: [تلخيص] (مبسوط) يعني بدل final، أكتب: صلّحت حساب الضريبة عشان كان بيتحسب مرتين.`,
  },
  {
    id: "detective",
    title: "المحقق والمشكلة",
    label: "Detective and the bug",
    use: "Finding the cause of a problem step by step",
    how: "المشكلة جريمة، والمحقق يسأل عن الزمن والأدلة لحد ما السبب يبان، والمتهم يطلع عادة غلط مش شخص.",
    audience: "adults",
    place: "servers",
    cast: [{ name: "المحقق", person: "detective", energy: 0.6 }, { name: "هنا", person: "engineer", energy: 0.8 }],
    point: "نزّل تغييرات صغيرة، بدري، وخطة الرجوع جاهزة.",
    script: `المحقق: (بيفكر) السيستم وقع الساعة خمسة وخمسة. كنتي فين ساعتها؟
هنا: (قلقان) كنت مروّحة يا فندم. أنا بريئة!
المحقق: [مشكلة] (بيشاور) وقبلها بخمس دقايق؟
هنا: (قلقان) عملت deploy صغير كده. تلات شهور شغل بس.
المحقق: [إفيه] (واثق) يوم الخميس، الساعة خمسة، وتلات شهور مرة واحدة. دي مش مشكلة، دي جريمة مع سبق الإصرار!
هنا: [رد فعل] (بيضحك) (إيده على وشه) خلاص، هعترف!
المحقق: [معلومة] (بيعد) نزّلي تغييرات صغيرة، في وقت الفريق كله فيه موجود، وخطة الـ rollback تكون جاهزة قبل ما تدوسي.
هنا: [تلخيص] (مبسوط) يعني لو حاجة وقعت، أعرف هي إيه، وأرجع في دقيقة.`,
  },
  {
    id: "things-talk",
    title: "الأجهزة بتتكلم",
    label: "Things that talk",
    use: "Showing how two parts of a system work together, as if they were people",
    how: "كل شخصية جزء من النظام بيشتكي من التاني زي اتنين زمايل في الشغل، والحل هو المعلومة.",
    audience: "teens",
    place: "servers",
    cast: [{ name: "المتصفح", person: "teen", energy: 1 }, { name: "السيرفر", person: "worker", energy: 0.6 }],
    point: "الـ cache نسخة قريبة منك، ومعاها معاد صلاحية.",
    script: `المتصفح: (بيسلم) صباح الخير! ممكن اللوجو لو سمحت؟
السيرفر: [مشكلة] (متضايق) (إيده في وسطه) دي عاشر مرة تطلبه النهارده!
المتصفح: (قلقان) ما أنا بنساه كل ما حد يفتح الصفحة.
السيرفر: [إفيه] (متضايق) اللوجو ما اتغيرش من عشر سنين. أنا اللي شكلي اتغير من كتر ما بجيبه!
المتصفح: [رد فعل] (بيضحك) طب أعمل إيه؟
السيرفر: [معلومة] (رافع صباعه) خلّي نسخة منه عندك، دي اسمها cache. وأنا هكتبلك عليها معاد صلاحية، لما يخلص تعالى اسألني.
المتصفح: [تلخيص] (مبسوط) يعني الصفحة تفتح أسرع، وإنت ترتاح. اتفقنا!`,
  },
  {
    id: "doctor",
    title: "الدكتور والمريض",
    label: "Doctor and patient",
    use: "Symptoms, diagnosis, then the treatment and its side effect",
    how: "صاحب المشكلة بيحكي أعراض تقنية كأنها مرض، والدكتور يشخّص ويكتب روشتة، ويقول الأعراض الجانبية للحل.",
    audience: "adults",
    place: "clinic",
    cast: [{ name: "الدكتور", person: "doctor", energy: 0.5 }, { name: "ليلى", person: "engineer", energy: 0.8 }],
    point: "الـ index زي فهرس الكتاب: بحث أسرع، وكتابة أبطأ شوية.",
    script: `ليلى: (قلقان) الحقني يا دكتور. الـ query عندي بياخد أربعين ثانية.
الدكتور: (بيفكر) سلامته. وبيدور على العميل إزاي؟
ليلى: [مشكلة] (محتار) بيعدّي على الجدول صف صف، من أول واحد لآخر واحد.
الدكتور: [إفيه] (مستغرب) يعني عشان تلاقي الأستاذ محمد، بتصحّي البلد كلها؟!
ليلى: [رد فعل] (بيضحك) والأستاذ محمد طلع ساكن في آخر شارع!
الدكتور: [معلومة] (رافع صباعه) هكتبلك index. زي فهرس الكتاب، يوديكي للصفحة على طول. الأعراض الجانبية: الكتابة تبقى أبطأ شوية، فماتحطيهوش على كل عمود.
ليلى: [تلخيص] (مبسوط) يعني index على اللي بدور بيه كتير بس. شكرا يا دكتور!`,
  },
  {
    id: "me-from-tomorrow",
    title: "أنا من بكرة",
    label: "Me from tomorrow",
    use: "What you would tell yourself before the mistake",
    how: "نفس الشخص مرتين: واحد لسه ماعملش الغلطة، والتاني جاي من بعدها يحذره.",
    audience: "adults",
    place: "office",
    cast: [{ name: "أنا النهارده", person: "developer", energy: 0.6 }, { name: "أنا بكرة", person: "developer", energy: 0.9, look: { color: "brick", color2: "charcoal" } }],
    point: "قاعدة 3-2-1: تلات نسخ، على نوعين مختلفين، وواحدة في مكان تاني.",
    script: `أنا بكرة: (قلقان) (بيوقفه) استنى! أنا إنت، بس جاي من بكرة الصبح.
أنا النهارده: (مستغرب) بجد؟ طب عملت إيه في الـ presentation؟
أنا بكرة: [مشكلة] (زعلان) الهارد مات، ومعاه شغل سنة كاملة.
أنا النهارده: (محتار) بس أنا واخد نسخة backup!
أنا بكرة: [إفيه] (متضايق) على نفس الهارد يا ذكي! عملتلهم جنازة واحدة!
أنا النهارده: [رد فعل] (بيضحك) (إيده على وشه) أنا كنت بوفّر.
أنا بكرة: [معلومة] (بيعد) قاعدة تلاتة اتنين واحد: تلات نسخ من شغلك، على نوعين تخزين مختلفين، وواحدة منهم في مكان تاني.
أنا النهارده: [تلخيص] (مبسوط) يعني اللاب توب، وهارد بره، ونسخة على الـ cloud. هعملها حالا!`,
  },
  {
    id: "court",
    title: "محكمة",
    label: "In court (three people)",
    use: "Two sides of a question, and a verdict",
    how: "تلات شخصيات: متهم بعادة شائعة، ودفاع يبررها، وقاضي يحكم بالمعلومة الصح.",
    audience: "adults",
    place: "court",
    cast: [{ name: "الدفاع", person: "manager", energy: 0.8 }, { name: "القاضي", person: "judge", energy: 0.5 }, { name: "المتهم", person: "developer", energy: 0.7 }],
    point: "انسخ كود براحتك، بس افهمه وجرّبه الأول.",
    script: `القاضي: المتهم متهم بنسخ كود من النت من غير ما يقراه.
الدفاع: (واثق) يا سيادة القاضي، الكود كان عليه ألف لايك!
القاضي: [مشكلة] (بيشاور) وعمل إيه الكود ده؟
المتهم: (قلقان) مسح الـ database يا فندم. بس مسحها بسرعة جدا!
الدفاع: [إفيه] (واثق) الـ performance كان ممتاز!
القاضي: [رد فعل] (بيضحك) (إيده على وشه) ده دفاع ولا اعتراف؟
القاضي: [معلومة] (رافع صباعه) حكمت المحكمة: النسخ مش جريمة. الجريمة إنك تشغّل كود مش فاهمه. اقراه، وجرّبه على نسخة اختبار، وبعدين استخدمه.
المتهم: [تلخيص] (مبسوط) أفهم، أجرّب، وبعدين أنسخ. تحيا العدالة!`,
  },
  {
    id: "wrong-right",
    title: "الغلط والصح",
    label: "Wrong way, right way",
    use: "The same moment played twice, so the difference is seen",
    how: "الموقف يتمثل غلط الأول بشكل مبالغ فيه، وواحد فيهم يقول نعيد المشهد، ويتمثل صح.",
    audience: "adults",
    place: "office",
    cast: [{ name: "نور", person: "engineer", energy: 0.8 }, { name: "زياد", person: "developer", energy: 0.7 }],
    point: "علّق على الكود مش على الشخص، وقول السبب واقترح حل.",
    script: `زياد: (مبسوط) نور، ممكن تراجعي الكود بتاعي؟
نور: [مشكلة] (متضايق) (مربع إيديه) الكود ده وحش.
زياد: (زعلان) وحش إزاي يعني؟
نور: [إفيه] (متضايق) وحش بالـ dark mode وبالـ light mode!
زياد: [رد فعل] (بيضحك) استني استني. نعيد المشهد من الأول.
نور: [تحول] (مبسوط) الدالة دي بتعمل تلات حاجات، فصعب نختبرها. إيه رأيك نقسمها؟
زياد: (مبسوط) آه، كده أوضح. هقسمها حالا.
نور: [معلومة] (للكاميرا) علّق على الكود مش على اللي كتبه، قول السبب، واقترح حل.
زياد: [تلخيص] (مبسوط) نفس الملاحظة، بس المرة دي عرفت أعمل بيها حاجة.`,
  },
  {
    id: "phone-call",
    title: "مكالمة تليفون",
    label: "Phone call (split screen)",
    use: "Two people in two places. Good for safety and customer support.",
    how: "كل واحد في مكان، والشاشة مقسومة. واحد بيحاول يخدع التاني أو يساعده، واللي شكله الأضعف يطلع هو الأذكى.",
    audience: "adults",
    layout: "split",
    place: "home",
    place2: "street",
    cast: [{ name: "الجدة", person: "grandmother", energy: 0.5 }, { name: "المتصل", person: "caller", energy: 0.9 }],
    point: "البنك عمره ما يطلب منك الـ OTP. اقفل، وكلّم الرقم اللي على ضهر الكارت.",
    script: `المتصل: (واثق) مساء الخير يا حاجة. مع حضرتك خدمة عملاء البنك.
الجدة: (مبسوط) أهلا يا ابني. خير؟
المتصل: [مشكلة] (قلقان) حسابك هيتقفل حالا! قوليلي الكود اللي وصلك في رسالة.
الجدة: [إفيه] (بيفكر) البنك واقف يعدّ معايا الفلوس بالساعة، وإنت مستعجل كده؟ يبقى إنت مش البنك!
المتصل: [رد فعل] (مستغرب) لا لا، أنا البنك والله!
الجدة: [معلومة] (للكاميرا) (رافع صباعه) البنك عمره ما هيطلب الكود ده، لا في تليفون ولا في رسالة. اقفل السكة، وكلّم الرقم اللي على ضهر الكارت.
المتصل: (زعلان) طب مع السلامة يا حاجة.
الجدة: [تلخيص] (بيضحك) مع السلامة يا بنك!`,
  },
  {
    id: "grandparent",
    title: "الجد والحفيدة",
    label: "Grandparent and grandchild",
    use: "Why things happen, for curious children",
    how: "الطفل يسأل ليه، ويقترح تفسير مضحك من خياله، والجد ياخد التفسير نفسه ويوصل بيه للعلم.",
    audience: "kids",
    place: "home",
    cast: [{ name: "الجد", person: "grandfather", energy: 0.4 }, { name: "سلمى", person: "girl", energy: 1 }],
    point: "الضوء أسرع من الصوت بكتير، فبنشوف البرق قبل ما نسمع الرعد.",
    script: `سلمى: (مستغرب) جدو! شفت البرق؟ نوّر السما كلها!
الجد: (مبسوط) شفته. دلوقتي عدّي معايا: واحد، اتنين، تلاتة.
سلمى: [مشكلة] (خايف) الرعد! هو ليه دايما بييجي متأخر؟
سلمى: [إفيه] (بيفكر) هو بيدوّر على الجزمة بتاعته؟
الجد: [رد فعل] (بيضحك) والبرق بينزل حافي عشان مستعجل!
الجد: [تحول] (مبسوط) الاتنين بيحصلوا في نفس اللحظة.
الجد: [معلومة] (رافع صباعه) بس الضوء أسرع من الصوت بكتير، فبنشوف البرق الأول، وبعدين نسمع الرعد.
سلمى: [تلخيص] (مبسوط) يعني الاتنين نزلوا سوا، بس الضوء كسب السباق!`,
  },
];

export const skitTemplate = (id: string) => SKIT_TEMPLATES.find((t) => t.id === id);
/** The shape told to a writing assistant when the scene is not from a template. */
export const OWN_SHAPE = { title: "حوار بين شخصين", how: "واحد عنده سؤال أو فكرة غلط، والتاني يوضحها له من خلال موقف." };

/** A new acted scene from a template, with ids of its own. */
export function skitFromTemplate(t: SkitTemplate): Skit {
  const bare = cleanSkit({
    templateId: t.id,
    audience: t.audience,
    layout: t.layout,
    place: t.place,
    place2: t.place2,
    camera: t.camera,
    point: t.point,
    cast: t.cast.map((c) => {
      const who = c.person === "presenter" ? null : personById(c.person);
      return { id: newId("role"), name: c.name, ...(who ? { look: { ...who.look, ...c.look }, voice: who.voice } : {}), energy: c.energy };
    }),
    lines: [],
  })!;
  const made = withScript(bare, t.script, () => newId("line"));
  if ("problem" in made) throw new Error(`${t.id}: ${made.problem}`);
  return { ...made.skit, point: t.point };
}
