/**
 * Title templates (Camtasia parity, PR N): intros, outros, lower thirds and chapter cards as
 * reusable library items. A title item stores only its text and the template id; the look comes
 * from the brand tokens (CSS variables), so a title always follows the active theme and can never
 * bring in blue or purple neon. Whole-stage templates are a different thing
 * (lib/stage/templates.ts).
 */
import type { TitleContent } from "@/types/media";

export type TitleKind = "intro" | "outro" | "lower-third" | "chapter";

export interface TitleTemplate {
  id: string;
  kind: TitleKind;
  label: string;
  hint: string;
  /** How long the title shows by default, in ms. */
  defaultDurationMs: number;
  /** Where it sits on the 16:9 stage, in percent of the frame. */
  box: { x: number; y: number; w: number; h: number };
  headingMax: number;
  subheadingMax: number;
  /** "panel": a surface card; "band": an accent band; "plain": text over the stage. */
  look: "panel" | "band" | "plain";
  headingScale: number;
}

/**
 * Lower thirds keep clear of the caption band (the background domain's captionSafeBottomPercent
 * is at most 40 percent; captions sit in the bottom 2 to 40 percent), so they start at 62 percent
 * and end above 80 percent.
 */
export const TITLE_TEMPLATES: TitleTemplate[] = [
  {
    id: "intro-card",
    kind: "intro",
    label: "Intro",
    hint: "Lesson title and the track or module name, centred",
    defaultDurationMs: 4000,
    box: { x: 15, y: 30, w: 70, h: 40 },
    headingMax: 80,
    subheadingMax: 120,
    look: "panel",
    headingScale: 2.4,
  },
  {
    id: "outro-card",
    kind: "outro",
    label: "Outro",
    hint: "Closing line and what comes next",
    defaultDurationMs: 5000,
    box: { x: 15, y: 30, w: 70, h: 40 },
    headingMax: 80,
    subheadingMax: 160,
    look: "panel",
    headingScale: 2,
  },
  {
    id: "lower-third",
    kind: "lower-third",
    label: "Lower third",
    hint: "Name and role, or a term and its meaning, above the captions",
    defaultDurationMs: 5000,
    box: { x: 4, y: 62, w: 46, h: 17 },
    headingMax: 48,
    subheadingMax: 80,
    look: "band",
    headingScale: 1.3,
  },
  {
    id: "chapter-card",
    kind: "chapter",
    label: "Chapter",
    hint: "A chapter number and name between parts of the lesson",
    defaultDurationMs: 3000,
    box: { x: 10, y: 38, w: 80, h: 24 },
    headingMax: 60,
    subheadingMax: 40,
    look: "plain",
    headingScale: 2,
  },
];

export function titleTemplate(id: string): TitleTemplate | undefined {
  return TITLE_TEMPLATES.find((t) => t.id === id);
}

/** Reasons the title text does not fit its template. */
export function titleProblems(title: TitleContent): string[] {
  const tpl = titleTemplate(title.templateId);
  if (!tpl) return ["Unknown title template."];
  const problems: string[] = [];
  if (!title.heading.trim()) problems.push("Write the title text.");
  if (title.heading.length > tpl.headingMax) problems.push(`${tpl.label} titles are at most ${tpl.headingMax} characters.`);
  if ((title.subheading ?? "").length > tpl.subheadingMax) problems.push(`The second line is at most ${tpl.subheadingMax} characters.`);
  return problems;
}

/** Arabic letters in the text: the title reads right to left. */
export function guessDirection(text: string): "rtl" | "ltr" {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text) ? "rtl" : "ltr";
}

/** The CSS for a title on a stage `stageWidth` px wide. Colours are brand tokens only. */
export function titleStyle(tpl: TitleTemplate, stageWidth: number): {
  box: Record<string, string>;
  heading: Record<string, string>;
  subheading: Record<string, string>;
} {
  const base = Math.max(8, stageWidth / 64);
  const box: Record<string, string> = {
    position: "absolute",
    left: `${tpl.box.x}%`,
    top: `${tpl.box.y}%`,
    width: `${tpl.box.w}%`,
    minHeight: `${tpl.box.h}%`,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: `${base * 0.4}px`,
    padding: `${base * 0.6}px ${base * 1.4}px`,
    borderRadius: `${base * 0.8}px`,
    textAlign: tpl.look === "band" ? "start" : "center",
  };
  if (tpl.look === "panel") {
    box.background = "color-mix(in srgb, var(--surface) 92%, transparent)";
    box.border = "1px solid var(--edge)";
    box.boxShadow = "var(--shadow)";
  } else if (tpl.look === "band") {
    box.background = "color-mix(in srgb, var(--surface) 94%, transparent)";
    box.borderInlineStart = `${Math.max(3, base * 0.35)}px solid var(--accent)`;
  }
  return {
    box,
    heading: {
      color: "var(--ink)",
      fontWeight: "700",
      fontSize: `${base * tpl.headingScale}px`,
      lineHeight: "1.25",
    },
    subheading: {
      color: tpl.look === "plain" ? "var(--accent)" : "var(--ink-body)",
      fontWeight: "500",
      fontSize: `${base * 1.05}px`,
      lineHeight: "1.4",
    },
  };
}
