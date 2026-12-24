import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import { normalizeScene } from "@/lib/timeline/model";
import { sceneFromSkit } from "@/lib/skits/scene";
import { SKIT_TEMPLATES, skitFromTemplate } from "@/lib/skits/templates";
import { speakableText, speakableWords } from "./egyptianText";
import { narrationLines } from "./narration";
import { SENSES, bySense, doubtsIn, withReading } from "./senses";

const say = (t: string) => speakableText(speakableWords(t));

describe("words written the same and said in two ways", () => {
  it("reads every example from its own sentence, without asking", () => {
    for (const s of SENSES) {
      expect(say(s.example).replace(/[.،؟!]/g, "").split(" "), `${s.word}: ${s.example}`).toContain(s.spoken);
      expect(doubtsIn(s.example), s.example).toEqual([]);
      // The caption keeps the script's spelling.
      expect(speakableWords(s.example).map((w) => w.text).join(" ")).toBe(s.example);
    }
  });
  it("never holds the ص of خصمت, whoever deducted", () => {
    expect(say("أنا خصمت المبلغ")).toBe("أنا خَصَمْت المبلغ");
    expect(say("نضمن إن المبلغ ما يتخصمش مرتين؟")).toBe("نضمن إن المبلغ ما يتخِصِمش مرتين؟");
    expect(say("إحنا خصمنا الفلوس")).toBe("إحنا خَصَمنا الفلوس");
    expect(say("عليها خصم عشرة في المية")).toBe("عليها خصم عشرة في المية");
  });
  it("tells moving from acting on something by the words around", () => {
    for (const [t, spoken] of [
      ["هدخل المطبخ أطلب من الشيف", "هدخل"],
      ["العميل وصل البيت", "وصل"],
      ["البرق بينزل حافي", "بينزل"],
      ["استنى لحد ما يخلص، ولو طلع error ماتقلقش", "طلع"],
      ["والأستاذ محمد طلع ساكن في آخر شارع", "طلع"],
      ["كل واحد بييجي دوره", "دوره"],
      ["ممكن تعرفها على الفريق الجديد", "تعَرَّفها"],
      ["محدش هيعرفها أبدا", "هيعرفها"],
      ["الدرس ده في علم النفس", "علم"],
      ["فضلنا ندور على المشكلة يومين", "ندَوَّر"],
      ["السيرفر بيتأكد من هويته، وبعدين يرجعله البيانات", "يرَجَّعله"],
    ])
      expect(say(t).replace(/[.،؟!]/g, "").split(" "), t).toContain(spoken);
  });
  it("lets the author's own mark decide, and gives the narrator its vowels", () => {
    expect(say("قولي أنا، وأنا أوصّل.")).toBe("قولي أنا، وأنا أوَصَّل.");
    expect(say("وأنا أوصِل.")).toBe("وأنا أوصِل.");
    expect(doubtsIn("قولي أنا، وأنا أوصّل.")).toEqual([]);
  });
  it("says it is unsure instead of guessing, and keeps what the author picks for that line", () => {
    const text = "قولي أنا، وأنا أوصل.";
    expect(say(text)).toBe(text);
    expect(doubtsIn(text)).toMatchObject([{ word: "أوصل", plain: { en: "arrives" }, held: { en: "delivers" } }]);
    expect(doubtsIn(text)[0]).not.toHaveProperty("picked");
    expect(bySense(text.split(" "), 3, { أوصل: true })).toBe("أوَصَّل.");

    const skit = skitFromTemplate(SKIT_TEMPLATES[0]);
    const scene = sceneFromSkit({ ...skit, lines: [{ ...skit.lines[0], text }] }, { title: "Scene" });
    const id = scene.skit!.lines[0].id;
    const picked = normalizeScene(JSON.parse(JSON.stringify(withReading(scene, id, "أوصل", true))))!;
    expect(picked.readings).toEqual({ [id]: { أوصل: true } });
    expect(narrationLines(picked, [])[0].spoken).toBe("قولي أنا، وأنا أوَصَّل.");
    expect(doubtsIn(text, picked.readings![id])[0].picked).toBe(true);
  });
});
