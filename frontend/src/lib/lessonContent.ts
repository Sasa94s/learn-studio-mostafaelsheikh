import type { Lesson } from "@/types/course";

/** JSON with sorted keys and undefined fields left out, so equal content gives equal text. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

/** The lesson without its review fields: what a reviewer actually approves. */
export function lessonContentText(lesson: Lesson): string {
  const { contentSource: _s, reviewerSignoff: _r, ...content } = lesson;
  void _s;
  void _r;
  return stableStringify(content);
}

export function sameLessonContent(a: Lesson, b: Lesson): boolean {
  return lessonContentText(a) === lessonContentText(b);
}
