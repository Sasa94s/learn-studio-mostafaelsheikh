/**
 * Ready page walkthroughs. Each has its pages, its steps and what is said in Egyptian Arabic, so it
 * plays at once and shows how the shape works; the author then puts in their own pages and words. The
 * pages are drawn stand-ins of a site that does not exist, until a picture is given for each.
 */
import type { PageWalk, WalkAction, WalkBox, WalkCard, WalkStep } from "@/types/pageWalk";
import { newId } from "@/lib/timeline/model";
import { HOLD, cleanWalk } from "./walk";

type Draft = Partial<Omit<WalkStep, "id" | "action" | "say">> & { do: WalkAction; say?: string };

export interface WalkTemplate {
  id: string;
  title: string;
  label: string;
  /** What it is good for, shown when choosing. */
  use: string;
  walk: Pick<PageWalk, "layout" | "window" | "presenter" | "color">;
  pages: { id: string; title: string; url: string; blurs?: WalkBox[] }[];
  steps: Draft[];
}

// Parts of the drawn stand-in page (draw.ts).
const HERO: WalkBox = { x: 5, y: 10.5, w: 80, h: 13 };
const BUTTON: WalkBox = { x: 6, y: 25.8, w: 21, h: 4 };
const CARDS: WalkBox = { x: 5, y: 33, w: 90, h: 18.5 };
const MIDDLE_CARD: WalkBox = { x: 35.5, y: 33.5, w: 28.5, h: 17.5 };
const TABLE: WalkBox = { x: 5, y: 54.5, w: 90, h: 34 };
const ROW: WalkBox = { x: 6, y: 64.4, w: 88, h: 5 };
const card = (kind: WalkCard["kind"], title: string, ...items: string[]): WalkCard => ({ kind, title, items });

export const WALK_TEMPLATES: WalkTemplate[] = [
  {
    id: "address-tricks",
    title: "حيل في عنوان الصفحة",
    label: "Tricks, one after the other",
    use: "A short reel: a few tricks on the same site, each typed in the address bar",
    walk: { layout: "auto", window: "browser", presenter: "cartoon", color: "accent" },
    pages: [
      { id: "home", title: "صفحة المشروع", url: "example.com/project" },
      { id: "editor", title: "المشروع جوه المحرر", url: "example.org/project" },
      { id: "plain", title: "الصفحة من غير زحمة", url: "example.com/project?view=plain" },
      { id: "compare", title: "الفرق بين نسختين", url: "example.com/project/compare" },
    ],
    steps: [
      { do: "card", say: "عارف إن *عنوان الصفحة* نفسه فيه حيل بتوفر عليك وقت كتير؟", card: card("title", "3 حيل في عنوان الصفحة", "من غير ما تنزّل أي برنامج"), holdMs: 350 },
      { do: "open", page: "home", say: "دي صفحة المشروع زي ما بنفتحها كل يوم." },
      { do: "type", page: "editor", part: "افتح المحرر في ثانية", say: "غيّر *com* وخليها *org* ودوس Enter." },
      { do: "look", box: CARDS, say: "نفس الصفحة فتحت جوه *محرر كامل*." },
      { do: "box", box: MIDDLE_CARD, label: "تعديل مباشر", say: "ومن هنا تعدّل وتحفظ وإنت في مكانك.", holdMs: 450 },
      { do: "type", page: "plain", part: "صفحة من غير زحمة", say: "زوّد في آخر العنوان *view=plain*." },
      { do: "box", box: HERO, label: "الكلام بس", say: "كل حاجة حوالين الكلام اختفت، وفضل *المهم*.", holdMs: 450 },
      { do: "type", page: "compare", part: "قارن بين نسختين", say: "واكتب في الآخر *compare* عشان تشوف الفرق." },
      { do: "look", box: TABLE, say: "الجدول ده فيه كل اللي *اتغيّر*." },
      { do: "box", box: ROW, label: "السطر اللي اتغيّر", say: "وكل سطر اتغيّر بيبان لوحده.", holdMs: 450 },
      { do: "card", say: "يعني محرر، وصفحة نضيفة، ومقارنة، كله من *عنوان الصفحة*.", card: card("recap", "افتكر الحيل التلاتة"), holdMs: 500 },
      { do: "card", say: "ابعت الفيديو لحد *هيستفيد* منه.", card: card("title", "ابعتها لحد هيستفيد", "وتابعنا عشان الجديد"), holdMs: 600 },
    ],
  },
  {
    id: "setup-steps",
    title: "تجهيز خدمة خطوة بخطوة",
    label: "A setup in numbered steps",
    use: "A longer tutorial: chapters with a number, clicks through the pages, and cards that explain",
    walk: { layout: "wide", window: "plain", presenter: "none", color: "accent" },
    pages: [
      { id: "dash", title: "لوحة التحكم", url: "example.com/dashboard" },
      { id: "keys", title: "مفاتيح الربط", url: "example.com/dashboard/keys", blurs: [{ x: 44, y: 64.6, w: 48, h: 4.6 }] },
      { id: "done", title: "الخدمة شغالة", url: "example.com/dashboard/status" },
    ],
    steps: [
      { do: "card", say: "هنجهز الخدمة من الصفر في *تلات خطوات* بس.", card: card("title", "جهّز الخدمة في 3 خطوات", "من أول حساب لحد أول تشغيل") },
      { do: "card", say: "قبل ما نبدأ، محتاجين حساب ومفتاح ربط. ومش محتاجين كارت بنكي.", card: card("list", "هنحتاج إيه؟", "+ حساب على الخدمة", "+ مفتاح الربط", "- مش محتاجين كارت بنكي") },
      { do: "open", page: "dash", part: "افتح لوحة التحكم", say: "أول خطوة، افتح *لوحة التحكم*." },
      { do: "box", box: BUTTON, label: "ابدأ من هنا", say: "الزرار ده هو بداية كل حاجة." },
      { do: "click", box: BUTTON, page: "keys", part: "اعمل مفتاح الربط", say: "دوس عليه، هتفتح صفحة *المفاتيح*." },
      { do: "look", box: TABLE, say: "كل مفتاح عملته بيبان في الجدول ده." },
      { do: "box", box: ROW, label: "المفتاح سرّي", say: "والمفتاح نفسه *متغطي*، عشان محدش يشوفه.", holdMs: 450 },
      { do: "card", say: "التطبيق بيبعت المفتاح، والخدمة بتتأكد منه، وبعدين ترد.", card: card("flow", "الطلب بيمشي إزاي؟", "التطبيق", "المفتاح", "+ الخدمة ترد") },
      { do: "card", say: "حط المفتاح في ملف الإعدادات، *مش* في الكود.", card: card("code", "settings.env", "# المفتاح مكانه هنا", "SERVICE_KEY=********", "SERVICE_URL=https://example.com/api") },
      { do: "open", page: "done", part: "شغّل وجرّب", say: "آخر خطوة، افتح صفحة *الحالة*." },
      { do: "box", box: HERO, label: "شغالة", say: "لو شفت الكلمة دي، يبقى كله تمام.", holdMs: 450 },
      { do: "card", say: "الرد بيوصل في حوالي *ميتين* ملي ثانية.", card: card("number", "وقت أول رد", "200 ms", "من ساعة ما التطبيق يبعت") },
      { do: "card", say: "قبل كده كانت خطوات كتير بإيدك، دلوقتي مفتاح واحد.", card: card("compare", "قبل وبعد", "قبل | بعد", "خطوات بالإيد | مفتاح واحد", "ساعة شغل | خمس دقايق") },
      { do: "card", say: "افتكر: لوحة التحكم، المفتاح، وبعدين التشغيل.", card: card("recap", "الخطوات التلاتة"), holdMs: 600 },
    ],
  },
  {
    id: "page-tour",
    title: "جولة في صفحة واحدة",
    label: "A tour of one page",
    use: "The shortest one: open a page, show its important part, click once",
    walk: { layout: "auto", window: "browser", presenter: "cartoon", color: "ok" },
    pages: [
      { id: "home", title: "الصفحة الرئيسية", url: "example.com" },
      { id: "next", title: "صفحة التفاصيل", url: "example.com/details" },
    ],
    steps: [
      { do: "open", page: "home", say: "دي الصفحة اللي هنتكلم عنها النهارده." },
      { do: "look", box: CARDS, say: "أهم حاجة فيها *التلات كروت* دول." },
      { do: "box", box: MIDDLE_CARD, label: "ابدأ بده", say: "وأول واحد تبص عليه هو اللي في *النص*.", holdMs: 450 },
      { do: "click", box: MIDDLE_CARD, page: "next", say: "دوس عليه، يفتح لك *التفاصيل*." },
      { do: "card", say: "صفحة واحدة، وأهم جزء فيها، ودوسة واحدة.", card: card("list", "اللي شفناه", "+ الصفحة", "+ أهم جزء", "+ التفاصيل"), holdMs: 500 },
    ],
  },
];

export const walkTemplate = (id: string): WalkTemplate | undefined => WALK_TEMPLATES.find((t) => t.id === id);

/** A walkthrough made from a template, with ids of its own. */
export function walkFromTemplate(t: WalkTemplate): PageWalk {
  const ids = new Map(t.pages.map((p) => [p.id, newId("page")]));
  const made = cleanWalk({
    version: 1,
    templateId: t.id,
    title: t.title,
    ...t.walk,
    sounds: true,
    soundLevel: 0.7,
    pages: t.pages.map((p) => ({ ...p, id: ids.get(p.id), blurs: p.blurs ?? [] })),
    steps: t.steps.map(({ do: action, say, page, ...rest }) => ({ id: newId("step"), action, say: say ?? "", holdMs: HOLD.usual, ...rest, ...(page ? { page: ids.get(page) } : {}) })),
  });
  if (!made) throw new Error(`The ${t.id} template is not a walkthrough.`);
  return made;
}

/** An empty walkthrough to fill in: one page and the step that opens it. */
export function ownWalk(): PageWalk {
  const page = newId("page");
  return cleanWalk({
    version: 1,
    templateId: "own",
    title: "",
    layout: "auto",
    window: "browser",
    presenter: "cartoon",
    color: "accent",
    pages: [{ id: page, title: "Page 1", url: "example.com", blurs: [] }],
    steps: [{ id: newId("step"), action: "open", say: "", page, holdMs: HOLD.usual }],
  })!;
}
