import { describe, expect, it } from "vitest";
import { autoStyle, kindOfLine, kindOfName } from "./autoStyle";
import type { OwnVoice, VoiceStyle } from "./ownVoices";

const voice = (...names: string[]): OwnVoice => ({ id: "own:1", name: "صوتي", styles: names.map((name) => ({ id: `style:${name}`, name }) as VoiceStyle) });
const kind = (written: string, expression?: Parameters<typeof kindOfLine>[0]["expression"]) => kindOfLine({ written, expression });

describe("a way of speaking for each line", () => {
  it("reads the manner from what the line says", () => {
    expect(kind("ليه السيرفر بيعمل كده؟")).toBe("question");
    expect(kind("خلّينا نفترض إن عندنا خدمة بتعالج المدفوعات. العميل بعت الطلب والشبكة قطعت. نعمل إيه؟")).toBe("story");
    expect(kind("الخلاصة إن كل طلب ليه مفتاح لوحده.")).toBe("calm");
    expect(kind("يلا نجرّب!")).toBe("lively");
    expect(kind("كل طلب ليه مفتاح لوحده.")).toBe("explain");
    expect(kind("كل طلب ليه مفتاح لوحده.", "focused_problem")).toBe("calm");
  });

  it("knows the manners by their Arabic and English names", () => {
    expect(["هادي", "حيوي", "حكي", "سؤال", "شرح", "Storytelling", "Explaining", "Copilot"].map(kindOfName)).toEqual(["calm", "lively", "story", "question", "explain", "story", "explain", null]);
  });

  it("picks only what the voice has: the manner itself, the nearest one, or its first", () => {
    const ask = { written: "ليه؟" };
    expect(autoStyle(voice("شرح", "حيوي", "سؤال"), ask).name).toBe("سؤال");
    expect(autoStyle(voice("شرح", "حيوي"), ask).name).toBe("حيوي");
    // A solution said with confidence is not told as a story.
    expect(autoStyle(voice("حكي", "شرح"), { written: "الحل العملي بسيط.", expression: "confident_solution" }).name).toBe("شرح");
    expect(autoStyle(voice("مقطع 3", "هادي"), ask).name).toBe("مقطع 3");
  });

  it("never picks a singing style for speech", () => {
    const v = voice("سؤال", "شرح");
    v.styles[0].kind = "singing";
    expect(autoStyle(v, { written: "ليه؟" }).name).toBe("شرح");
  });
});
