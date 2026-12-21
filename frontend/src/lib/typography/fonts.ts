/**
 * Font library: the brand fonts (locked defaults), a catalog of free fonts loaded on demand,
 * and fonts the team adds by uploading a file or linking one.
 *
 * Links are https only. A link to a font file is loaded with the FontFace API, which reads
 * only font data. A stylesheet link is accepted only from known font hosts, because a
 * stylesheet can restyle the whole studio.
 */
import type { FontAsset, FontFormat, FontScript } from "@/types/typography";

/** Hosts whose stylesheets only declare fonts. Anything else must be a direct font file link. */
export const FONT_CSS_HOSTS = ["fonts.googleapis.com", "fonts.bunny.net", "api.fontshare.com"] as const;

export const FONT_FILE_EXTENSIONS: Record<string, FontFormat> = {
  woff2: "woff2",
  woff: "woff",
  ttf: "truetype",
  otf: "opentype",
};

/** Largest stored upload, as a data URL: about 520 KB of font, inside Firestore's 1 MiB document limit. */
export const MAX_FONT_DATA_URL_CHARS = 700_000;
export const MAX_FONT_UPLOAD_BYTES = 520 * 1024;

const T = "2026-12-21T00:00:00Z";

/** Loaded by the app layout on every page, from the app bundle: the brand's three typefaces. */
export const BRAND_FONTS: FontAsset[] = [
  { id: "brand-ibm-plex-sans-arabic", family: "IBM Plex Sans Arabic", source: "brand", script: "arabic", locked: true, updatedAt: T },
  { id: "brand-plus-jakarta-sans", family: "Plus Jakarta Sans", source: "brand", script: "latin", locked: true, updatedAt: T },
  { id: "brand-jetbrains-mono", family: "JetBrains Mono", source: "brand", script: "mono", locked: true, updatedAt: T },
];

function google(family: string, weights = "400;500;600;700"): string {
  return `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${weights}&display=swap`;
}

/**
 * Free fonts (SIL Open Font License), loaded only when picked. They ship inside the app
 * (bundledFonts.ts), so they work offline; `url` names the same family on Google Fonts and is
 * used only if a family is missing from the bundle.
 */
export const CATALOG_FONTS: FontAsset[] = (
  [
    ["Cairo", "arabic"],
    ["Readex Pro", "arabic"],
    ["Tajawal", "arabic", "400;500;700;800"],
    ["Almarai", "arabic", "400;700;800"],
    ["Noto Kufi Arabic", "arabic"],
    ["Noto Naskh Arabic", "arabic"],
    ["IBM Plex Sans", "latin"],
    ["Inter", "latin"],
    ["Manrope", "latin"],
    ["IBM Plex Mono", "mono", "400;500;600;700"],
    ["Fira Code", "mono"],
  ] as [string, FontScript, string?][]
).map(([family, script, weights]) => ({
  id: `catalog-${family.toLowerCase().replace(/ /g, "-")}`,
  family,
  source: "catalog" as const,
  script,
  locked: true,
  url: google(family, weights),
  updatedAt: T,
}));

export const BUILT_IN_FONTS: FontAsset[] = [...BRAND_FONTS, ...CATALOG_FONTS];

export function isBuiltInFontId(id: string): boolean {
  return id.startsWith("brand-") || id.startsWith("catalog-");
}

export type FontLinkKind = { kind: "css"; family?: string } | { kind: "file"; format: FontFormat };

/** Says what an https link points at, or throws with a reason the owner can act on. */
export function classifyFontUrl(raw: string): FontLinkKind {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("That is not a valid link.");
  }
  if (url.protocol !== "https:") throw new Error("Font links must start with https://.");
  if (url.username || url.password) throw new Error("Font links cannot carry a user name or password.");
  const ext = url.pathname.split(".").pop()?.toLowerCase() ?? "";
  if (FONT_FILE_EXTENSIONS[ext]) return { kind: "file", format: FONT_FILE_EXTENSIONS[ext] };
  if ((FONT_CSS_HOSTS as readonly string[]).includes(url.hostname)) {
    return { kind: "css", family: familyFromCssUrl(url) };
  }
  throw new Error(
    `Use a direct link to a .woff2, .woff, .ttf or .otf file, or a stylesheet from ${FONT_CSS_HOSTS.join(", ")}.`
  );
}

/** First family named in a Google Fonts or Bunny Fonts stylesheet link. */
export function familyFromCssUrl(url: URL): string | undefined {
  const fam = url.searchParams.get("family");
  if (!fam) return undefined;
  const name = fam.split(":")[0].split("|")[0].replace(/\+/g, " ").trim();
  return name || undefined;
}

/** Font family names go into CSS; keep them to letters, digits, spaces and a few marks. */
export function safeFamilyName(name: string): string {
  return name.replace(/[^A-Za-z0-9 _-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
}

/** Checks a font file's first bytes: WOFF2, WOFF, TrueType or OpenType. */
export function sniffFontFormat(bytes: Uint8Array): FontFormat | null {
  const tag = String.fromCharCode(...bytes.slice(0, 4));
  if (tag === "wOF2") return "woff2";
  if (tag === "wOFF") return "woff";
  if (tag === "OTTO") return "opentype";
  if (tag === "true" || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)) return "truetype";
  return null;
}

export const DATA_URL_EXT: Record<FontFormat, string> = { woff2: "woff2", woff: "woff", truetype: "ttf", opentype: "otf" };

export function formatFromFileName(name: string): FontFormat | null {
  return FONT_FILE_EXTENSIONS[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/** Uploads are stored as data:font/<ext>;base64,... built by the studio itself. */
export const FONT_DATA_URL = /^data:font\/(woff2|woff|ttf|otf);base64,[A-Za-z0-9+/=]+$/;

/** Problems that stop a font from being saved. Empty means it can be saved. */
export function validateFont(font: FontAsset): string[] {
  const problems: string[] = [];
  if (font.locked || isBuiltInFontId(font.id)) problems.push("Brand and catalog fonts are read-only.");
  if (!safeFamilyName(font.family) || safeFamilyName(font.family) !== font.family) {
    problems.push("Use a family name with letters, digits, spaces, dashes or underscores.");
  }
  if (font.source === "upload") {
    if (!font.dataUrl || !FONT_DATA_URL.test(font.dataUrl)) problems.push("The uploaded file is not a font.");
    else if (font.dataUrl.length > MAX_FONT_DATA_URL_CHARS) problems.push("The font file is too large to store (about 520 KB at most).");
  } else if (font.source === "url-file" || font.source === "url-css") {
    try {
      const kind = classifyFontUrl(font.url ?? "");
      if ((kind.kind === "css") !== (font.source === "url-css")) problems.push("The link type does not match.");
    } catch (e) {
      problems.push(e instanceof Error ? e.message : String(e));
    }
  } else {
    problems.push("Only uploaded and linked fonts can be added.");
  }
  return problems;
}

/** Built-in fonts first, then the team's fonts by name. Stored copies of built-in ids are ignored. */
export function mergeWithBuiltIns(stored: FontAsset[]): FontAsset[] {
  const custom = stored
    .filter((f) => !isBuiltInFontId(f.id))
    .map((f) => ({ ...f, locked: false }))
    .sort((a, b) => a.family.localeCompare(b.family));
  return [...BUILT_IN_FONTS, ...custom];
}

function newId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `font_${Date.now().toString(36)}_${rand}`;
}

/** A library entry for a link. Throws if the link is not allowed. */
export function fontFromUrl(url: string, family: string, script: FontScript, now = new Date().toISOString()): FontAsset {
  const kind = classifyFontUrl(url);
  const name = safeFamilyName(family || (kind.kind === "css" ? kind.family ?? "" : ""));
  if (!name) throw new Error("Give the font a family name.");
  return {
    id: newId(),
    family: name,
    source: kind.kind === "css" ? "url-css" : "url-file",
    script,
    locked: false,
    url: url.trim(),
    format: kind.kind === "file" ? kind.format : undefined,
    updatedAt: now,
  };
}

/** A library entry for an uploaded file, already read as a data URL. */
export function fontFromUpload(
  fileName: string,
  dataUrl: string,
  family: string,
  script: FontScript,
  now = new Date().toISOString()
): FontAsset {
  const format = formatFromFileName(fileName);
  if (!format) throw new Error("Pick a .woff2, .woff, .ttf or .otf file.");
  const name = safeFamilyName(family || fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
  return { id: newId(), family: name, source: "upload", script, locked: false, dataUrl, format, fileName, updatedAt: now };
}
