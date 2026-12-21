/**
 * Loads library fonts into the page so the stage can draw with them. Browser only.
 */
import type { FontAsset } from "@/types/typography";
import { BUNDLED_CATALOG_FONTS } from "./bundledFonts";
import { DATA_URL_EXT, MAX_FONT_UPLOAD_BYTES, formatFromFileName, sniffFontFormat } from "./fonts";

const loading = new Map<string, Promise<void>>();

function loadStylesheet(font: FontAsset): Promise<void> {
  return new Promise((resolve, reject) => {
    const href = new URL(font.url!).href;
    const existing = document.querySelector<HTMLLinkElement>(`link[data-font-id="${CSS.escape(font.id)}"]`);
    if (existing) return resolve();
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.crossOrigin = "anonymous";
    link.referrerPolicy = "no-referrer";
    link.dataset.fontId = font.id;
    link.onload = () => {
      // The stylesheet only declares faces; ask for one so the stage redraws with it.
      document.fonts.load(`16px "${font.family}"`).then(() => resolve(), () => resolve());
    };
    link.onerror = () => reject(new Error(`Could not load the stylesheet for ${font.family}.`));
    document.head.appendChild(link);
  });
}

async function loadFace(font: FontAsset): Promise<void> {
  let source: string | ArrayBuffer;
  if (font.source === "upload") {
    const res = await fetch(font.dataUrl!);
    source = await res.arrayBuffer();
  } else {
    source = `url(${new URL(font.url!).href})${font.format ? ` format("${font.format}")` : ""}`;
  }
  const face = new FontFace(font.family, source, { display: "swap" });
  await face.load();
  document.fonts.add(face);
}

/** Catalog fonts come from the app bundle, so they load offline. */
async function loadBundled(font: FontAsset, load: () => Promise<unknown>): Promise<void> {
  await load();
  await document.fonts.load(`16px "${font.family}"`).catch(() => undefined);
}

/**
 * Loads a font once. Brand fonts are already loaded by the app layout and catalog fonts come
 * from the app bundle; only fonts added by link need the network.
 */
export function ensureFontLoaded(font: FontAsset): Promise<void> {
  if (typeof document === "undefined" || font.source === "brand") return Promise.resolve();
  if (!loading.has(font.id)) {
    const bundled = font.source === "catalog" ? BUNDLED_CATALOG_FONTS[font.id] : undefined;
    const p = (
      bundled ? loadBundled(font, bundled) : font.source === "catalog" || font.source === "url-css" ? loadStylesheet(font) : loadFace(font)
    ).catch((e) => {
      loading.delete(font.id);
      throw e;
    });
    loading.set(font.id, p);
  }
  return loading.get(font.id)!;
}

/** Reads a picked font file, checks it really is a font, and returns it as a data URL. */
export async function readFontFile(file: File): Promise<{ dataUrl: string; fileName: string }> {
  const byName = formatFromFileName(file.name);
  if (!byName) throw new Error("Pick a .woff2, .woff, .ttf or .otf file.");
  if (file.size > MAX_FONT_UPLOAD_BYTES) {
    throw new Error("The font file is larger than 520 KB. Use a .woff2 file or link the font instead.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffFontFormat(bytes);
  if (!sniffed) throw new Error("This file is not a font.");
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { dataUrl: `data:font/${DATA_URL_EXT[sniffed]};base64,${btoa(binary)}`, fileName: file.name };
}
