import JSZip from "jszip";
import type { Concept, Lesson, QuizQuestion } from "@/types/course";
import { AI_BADGE_AR, AI_BADGE_EN, HUMAN_BADGE_AR, HUMAN_BADGE_EN, ZIP_ENTRY_DATE } from "@/lib/bundle/compile";
import { interactionsForConcept } from "@/lib/interactive/timeline";
import { SCORM_PLAYER_JS } from "./playerScript";

/**
 * SCORM 1.2 export of one lesson: a zip any learning management system can import. It holds
 * imsmanifest.xml, a self-contained player (index.html, player.js, styles.css) and the lesson
 * as data (lesson.js). The player plays the timed script, stops at in-video quizzes, shows
 * hotspots, chapters and a searchable transcript, and reports the score to the LMS.
 *
 * Same lesson and options always give the same bytes. The content-source badge goes with it:
 * an AI-generated lesson says مولّد بالذكاء الاصطناعي inside the LMS too.
 */

export interface ScormOptions {
  /** 0 to 100. Set it to report passed or failed; leave it out to report completed. */
  masteryScore?: number;
  /** Organization name in the manifest. */
  organization?: string;
}

export interface ScormQuestion {
  id: string;
  prompt: string;
  multi: boolean;
  options: { id: string; text: string; explanation: string }[];
  correct: string[];
}

export interface ScormConcept {
  id: string;
  title: string;
  reading: string;
  video?: {
    durationSec: number;
    segments: { id: string; startSec: number; endSec: number; text: string }[];
    chapters: { id: string; atSec: number; title: string }[];
    quizzes: { id: string; atSec: number; title: string; required: boolean; questions: ScormQuestion[] }[];
    hotspots: {
      id: string;
      startSec: number;
      endSec: number;
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      pause: boolean;
      action: { kind: "seek"; toSec: number } | { kind: "chapter"; chapterId: string } | { kind: "link"; url: string };
    }[];
  };
  quiz?: { questions: ScormQuestion[] };
}

export interface ScormLesson {
  id: string;
  title: string;
  titleEn: string;
  contentSource: Lesson["contentSource"];
  badgeAr: string;
  badgeEn: string;
  masteryScore: number | null;
  concepts: ScormConcept[];
}

function question(q: QuizQuestion): ScormQuestion {
  return {
    id: q.id,
    prompt: q.prompt,
    multi: q.multiSelect,
    options: q.options.map((o) => ({ id: o.id, text: o.text, explanation: o.explanation })),
    correct: [...q.correctOptionIds],
  };
}

function concept(lesson: Lesson, c: Concept): ScormConcept {
  const out: ScormConcept = { id: c.id, title: c.title, reading: c.readingMarkdown };
  if (c.videoMeta && (c.type === "video-reading" || c.type === "project-overview")) {
    const i = interactionsForConcept(lesson, c);
    out.video = {
      durationSec: c.videoMeta.durationSec,
      segments: c.videoMeta.scriptSegments.map((s) => ({ id: s.id, startSec: s.startSec, endSec: s.endSec, text: s.spokenText })),
      chapters: i.chapters.map((ch) => ({ id: ch.id, atSec: ch.atSec, title: ch.title })),
      quizzes: i.quizzes.map((q) => ({ id: q.id, atSec: q.atSec, title: q.title, required: q.required, questions: q.questions.map(question) })),
      hotspots: i.hotspots.map((h) => ({
        id: h.id,
        startSec: h.startSec,
        endSec: h.endSec,
        label: h.label,
        x: h.x,
        y: h.y,
        w: h.w,
        h: h.h,
        pause: h.pauseUntilClicked,
        action: h.action,
      })),
    };
  }
  if (c.type === "quiz" && c.quizQuestions?.length) out.quiz = { questions: c.quizQuestions.map(question) };
  return out;
}

export function scormLessonData(lesson: Lesson, options: ScormOptions = {}): ScormLesson {
  const human = lesson.contentSource === "human-supervised";
  const mastery = options.masteryScore;
  return {
    id: lesson.id,
    title: lesson.titleAr || lesson.titleEn,
    titleEn: lesson.titleEn,
    contentSource: lesson.contentSource,
    badgeAr: human ? HUMAN_BADGE_AR : AI_BADGE_AR,
    badgeEn: human ? HUMAN_BADGE_EN : AI_BADGE_EN,
    masteryScore: mastery == null || Number.isNaN(mastery) ? null : Math.max(0, Math.min(100, Math.round(mastery))),
    concepts: lesson.concepts.map((c) => concept(lesson, c)),
  };
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Control characters other than tab, newline and carriage return are not allowed in XML 1.0.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

/** An identifier the manifest accepts (xs:ID: starts with a letter, no spaces). */
export function manifestId(raw: string): string {
  const clean = raw.replace(/[^A-Za-z0-9_.-]/g, "_");
  return /^[A-Za-z_]/.test(clean) ? clean : `_${clean}`;
}

export const SCORM_FILES = ["index.html", "player.js", "lesson.js", "styles.css"] as const;

export function buildImsManifest(data: ScormLesson, options: ScormOptions = {}): string {
  const id = manifestId(`ls_${data.id}`);
  const org = escapeXml(options.organization ?? "Mostafa ElSheikh | Learn Studio");
  const title = escapeXml(data.title);
  const mastery = data.masteryScore == null ? "" : `\n        <adlcp:masteryscore>${data.masteryScore}</adlcp:masteryscore>`;
  const files = SCORM_FILES.map((f) => `      <file href="${f}"/>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${id}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="org_${id}">
    <organization identifier="org_${id}">
      <title>${org}</title>
      <item identifier="item_${id}" identifierref="res_${id}" isvisible="true">
        <title>${title}</title>${mastery}
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="res_${id}" type="webcontent" adlcp:scormtype="sco" href="index.html">
${files}
    </resource>
  </resources>
</manifest>
`;
}

/** lesson.js: the lesson as a script, safe to inline (no "</script>" or line separators). */
export function buildLessonScript(data: ScormLesson): string {
  const json = JSON.stringify(data, null, 2)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `window.LS_LESSON = ${json};\n`;
}

export function buildIndexHtml(data: ScormLesson): string {
  const title = escapeXml(data.title);
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'">
<title>${title}</title>
<link rel="stylesheet" href="styles.css">
</head>
<body>
<div id="app"></div>
<noscript>This lesson needs JavaScript.</noscript>
<script src="lesson.js"></script>
<script src="player.js"></script>
</body>
</html>
`;
}

/**
 * Colors copied from the brand tokens (light theme, with the dark accent on the dark stage), so
 * the package needs no network. No blue or purple.
 */
export const SCORM_STYLES_CSS = `:root { --ink: #161713; --body: #3a3d34; --muted: #4e5248; --ground: #f3f2eb; --surface: #fbfbf7; --line: #ddd9cc; --accent: #7a4e0d; --accent-ink: #fffaf3; --stage-accent: #e4b15a; --stage-ink: #f2f3ee; --stage: #0e0f0c; --ok: #145c45; --bad: #8f1d1d; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif; background: var(--ground); color: var(--body); }
#app { display: grid; grid-template-columns: 220px 1fr; grid-template-rows: auto 1fr; min-height: 100vh; }
.top { grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: var(--stage); color: var(--stage-ink); }
.title { font-size: 16px; margin: 0; flex: 1; }
.badge { font-size: 12px; padding: 2px 8px; border-radius: 999px; border: 1px solid currentColor; }
.badge.ai { color: var(--stage-accent); }
.badge.human { color: #b7e0c8; }
.score { font-family: ui-monospace, monospace; font-size: 12px; }
.concepts { padding: 12px; border-inline-end: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
.nav { text-align: start; background: none; border: 1px solid transparent; border-radius: 6px; padding: 6px 8px; cursor: pointer; color: var(--body); font: inherit; font-size: 13px; }
.nav.active, .nav:hover { border-color: var(--line); background: var(--surface); color: var(--ink); }
.body { padding: 16px; display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); align-content: start; max-width: 960px; }
.concept-title { margin: 0; color: var(--ink); font-size: 18px; }
.stage { position: relative; aspect-ratio: 16 / 9; background: var(--stage); border-radius: 12px; overflow: hidden; }
.caption { position: absolute; inset-inline: 5%; bottom: 6%; margin: 0; padding: 8px 12px; background: rgb(14 15 12 / 0.8); color: var(--stage-ink); border-radius: 8px; font-size: 15px; text-align: center; }
.caption:empty { display: none; }
.hotspots { position: absolute; inset: 0; }
.hotspot { position: absolute; border: 2px solid var(--stage-accent); background: rgb(228 177 90 / 0.18); color: var(--stage-ink); border-radius: 8px; cursor: pointer; font: inherit; font-size: 12px; }
.hotspot:focus-visible, button:focus-visible { outline: 3px solid var(--stage-accent); outline-offset: 2px; }
.overlay { position: absolute; inset: 0; background: rgb(14 15 12 / 0.85); display: flex; align-items: center; justify-content: center; padding: 16px; overflow: auto; }
.overlay[hidden] { display: none; }
.quiz { background: var(--surface); color: var(--body); border-radius: 12px; padding: 16px; max-width: 560px; width: 100%; }
.quiz h2 { margin: 0 0 8px; font-size: 15px; color: var(--ink); }
.question { border: 1px solid var(--line); border-radius: 8px; margin: 0 0 8px; padding: 8px 12px; }
.question legend { font-weight: 700; color: var(--ink); padding: 0 4px; }
.option { display: block; padding: 4px 0; font-size: 13px; cursor: pointer; }
.explain { display: block; font-size: 12px; }
.explain.ok { color: var(--ok); }
.explain.bad { color: var(--bad); }
.hint { font-size: 12px; color: var(--muted); margin: 0 0 4px; }
.status { font-family: ui-monospace, monospace; font-size: 12px; }
.controls { display: flex; align-items: center; gap: 8px; }
.controls input[type=range] { flex: 1; accent-color: var(--accent); }
.clock { font-family: ui-monospace, monospace; font-size: 12px; color: var(--muted); direction: ltr; }
.primary { background: var(--accent); color: var(--accent-ink); border: 0; border-radius: 6px; padding: 6px 12px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; margin-inline-end: 8px; }
.link { background: none; border: 0; color: var(--ink); text-align: start; padding: 4px 0; font: inherit; font-size: 13px; cursor: pointer; text-decoration: underline; text-decoration-color: var(--line); }
.side { display: flex; flex-direction: column; gap: 6px; }
.side h2 { font-size: 13px; margin: 8px 0 0; color: var(--ink); }
.side input[type=search] { padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; font: inherit; font-size: 13px; }
.toc, .transcript { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow: auto; }
.seg.active { font-weight: 700; text-decoration-color: var(--accent); }
.reading { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; line-height: 1.7; white-space: pre-wrap; }
.pager { display: flex; justify-content: space-between; }
@media (max-width: 760px) { #app { grid-template-columns: 1fr; } .concepts { flex-direction: row; overflow-x: auto; border: 0; } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;

export function compileScormFiles(lesson: Lesson, options: ScormOptions = {}): Record<string, string> {
  const data = scormLessonData(lesson, options);
  return {
    "imsmanifest.xml": buildImsManifest(data, options),
    "index.html": buildIndexHtml(data),
    "player.js": SCORM_PLAYER_JS,
    "lesson.js": buildLessonScript(data),
    "styles.css": SCORM_STYLES_CSS,
  };
}

export async function buildScormZip(lesson: Lesson, options: ScormOptions = {}): Promise<{ bytes: Uint8Array; files: Record<string, string> }> {
  const files = compileScormFiles(lesson, options);
  const zip = new JSZip();
  const entryOptions = { date: ZIP_ENTRY_DATE, createFolders: false };
  // imsmanifest.xml must sit at the root of the zip.
  for (const path of Object.keys(files)) zip.file(path, files[path], entryOptions);
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 }, platform: "UNIX" });
  return { bytes, files };
}

export function scormFileName(lesson: Lesson): string {
  return `${lesson.slug || manifestId(lesson.id)}_scorm12.zip`;
}

export async function exportScormPackage(lesson: Lesson, options: ScormOptions = {}): Promise<{ filename: string; bytes: number }> {
  const { bytes } = await buildScormZip(lesson, options);
  const filename = scormFileName(lesson);
  const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { filename, bytes: bytes.length };
}
