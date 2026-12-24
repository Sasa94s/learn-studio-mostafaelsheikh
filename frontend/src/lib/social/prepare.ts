/**
 * Makes the files of a post on this device, before anything is sent: renders a project's video or
 * still, turns pictures into JPEG, turns WebM into MP4, and puts the result in the local media
 * store, so that what the preview shows is the file that gets posted.
 */
import type { AvatarProfile } from "@/types/avatar";
import type { Lesson } from "@/types/course";
import type { StudioProject } from "@/types/project";
import type { DraftMedia, StoredFile } from "@/types/social";
import { assertPublishable } from "@/lib/avatars/privateAvatars";
import { loadActor, loadPerformer, mediaOnDevice } from "@/lib/avatars/loadPerformer";
import { loadStageAssets } from "@/lib/export/assets";
import { ExportCancelled, renderExport, type RenderOptions } from "@/lib/export/encode";
import { exportPreset, type VideoExportPreset } from "@/lib/export/presets";
import { extensionFor, getMediaStore } from "@/lib/media/localStore";
import { probeMedia } from "@/lib/media/probe";
import { getAssetFile } from "@/lib/stage/assetStore";
import { classifyFile } from "@/lib/stage/importFiles";
import { resolveTheme, themeAvatar } from "@/lib/themes/themes";
import { cuesToVtt, parseCaptions } from "@/lib/captions/format";
import type { CaptionCue } from "@/types/captions";
import { INSTAGRAM_ASPECT, textLanguage } from "./limits";
import { renderSource, type ProjectOutput } from "./outputs";

/** Taken by every platform but Bluesky, which gets a smaller one. */
const MAX_IMAGE = 4.8 * 1024 * 1024;
/** Bluesky's 2,000,000 bytes, with some room. */
const MAX_SMALL = 1_950_000;
const MAX_SIDE = 4096;
/** LinkedIn's limit, the highest of those that take a document. */
const MAX_PDF = 100 * 1024 * 1024;
const CAPTION_CHARS = 42;

export interface ProjectRender {
  project: StudioProject;
  lesson: Lesson;
  avatars: AvatarProfile[];
  /** The project's own theme or its track's. */
  themeId?: string;
}

const newId = () => `m_${crypto.randomUUID().slice(0, 12)}`;

async function renderProject(r: ProjectRender, sceneId: string | null, preset: VideoExportPreset, atSec: number, opts: RenderOptions = {}): Promise<Blob> {
  const theme = resolveTheme(r.themeId);
  const source = renderSource(r.lesson, sceneId);
  // As the stage was last looked at; the badge comes from the review, not from this.
  const tone = r.project.view?.tone ?? "light";
  const presenter = r.project.view?.source === "ai-generated" ? "secondary" : "primary";
  const avatar = themeAvatar(r.project.preset, theme, presenter === "primary" ? "primary-human-3d" : "secondary-cartoon-3d", r.avatars);
  const assets = await loadStageAssets(r.project.preset, avatar, tone, theme);
  const performer = await loadPerformer(source, avatar, async () => assets.presenter);
  const actor = await loadActor(source, themeAvatar(r.project.preset, theme, "secondary-cartoon-3d", r.avatars), avatar);
  return renderExport({ preset: r.project.preset, source, exportPreset: preset, frame: { theme: tone, presenter, reducedMotion: false }, assets: { ...assets, performer, actor }, atSec, resolveMedia: mediaOnDevice }, opts);
}

/** A small picture of the stage at a time, for the picker. */
export const renderPreview = (r: ProjectRender, atSec: number) => renderProject(r, null, { ...exportPreset("png-thumbnail"), shortSide: 240 }, atSec);

interface Size {
  width: number;
  height: number;
}

function drawJpeg(source: CanvasImageSource, from: Size, frame: Size, quality: number): Promise<Blob> {
  const canvas = Object.assign(document.createElement("canvas"), frame);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser cannot draw pictures.");
  // JPEG has no transparency: what is see-through becomes white.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, frame.width, frame.height);
  const k = Math.min(frame.width / from.width, frame.height / from.height);
  ctx.drawImage(source, (frame.width - from.width * k) / 2, (frame.height - from.height * k) / 2, from.width * k, from.height * k);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture could not be written."))), "image/jpeg", quality));
}

async function decode(file: Blob): Promise<{ image: CanvasImageSource } & Size> {
  if (!file.type.includes("svg")) {
    const image = await createImageBitmap(file);
    return { image, width: image.width, height: image.height };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // A drawing has no pixels of its own, so it is drawn large.
    const [w, h] = [img.naturalWidth || 1600, img.naturalHeight || 1600];
    const k = 2048 / Math.max(w, h);
    return { image: img, width: Math.round(w * k), height: Math.round(h * k) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function toJpeg(image: CanvasImageSource, from: Size, aspect?: number, maxBytes = MAX_IMAGE): Promise<{ blob: Blob } & Size> {
  const k = Math.min(1, MAX_SIDE / Math.max(from.width, from.height));
  let [w, h] = [Math.round(from.width * k), Math.round(from.height * k)];
  if (aspect && w / h > aspect) h = Math.round(w / aspect);
  else if (aspect) w = Math.round(h * aspect);
  for (const q of [0.92, 0.85, 0.75, 0.6]) {
    const blob = await drawJpeg(image, from, { width: w, height: h }, q);
    if (blob.size <= maxBytes) return { blob, width: w, height: h };
  }
  for (;;) {
    [w, h] = [Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2))];
    const blob = await drawJpeg(image, from, { width: w, height: h }, 0.85);
    if (blob.size <= maxBytes || w < 200) return { blob, width: w, height: h };
  }
}

/** The aspect Instagram needs for a picture outside its limits, or undefined. */
export function instagramAspect(width: number, height: number): number | undefined {
  const a = width / height;
  return a < INSTAGRAM_ASPECT.min ? INSTAGRAM_ASPECT.min : a > INSTAGRAM_ASPECT.max ? INSTAGRAM_ASPECT.max : undefined;
}

async function store(blob: Blob, name: string, size: { width?: number | null; height?: number | null; durationMs?: number | null } = {}): Promise<StoredFile> {
  const r = await getMediaStore().putMedia(blob, { name, source: "upload", ...size });
  return { file: `${r.sha256}.${extensionFor(r.mime)}`, mime: r.mime, bytes: r.bytes, width: size.width ?? r.width, height: size.height ?? r.height };
}

async function pictureItem(file: Blob, name: string): Promise<DraftMedia> {
  let d;
  try {
    d = await decode(file);
  } catch {
    throw new Error(`${name}: this picture could not be read.`);
  }
  const jpeg = await toJpeg(d.image, d);
  // An animated GIF stays one where it plays; the others get its first frame.
  const isGif = file.type === "image/gif";
  const main = isGif ? await store(file, name, d) : await store(jpeg.blob, name, jpeg);
  const aspect = instagramAspect(d.width, d.height);
  let instagram: StoredFile | undefined;
  if (aspect) {
    const fitted = await toJpeg(d.image, d, aspect);
    instagram = await store(fitted.blob, `${name} (Instagram)`, fitted);
  } else if (isGif) instagram = await store(jpeg.blob, `${name} (picture)`, jpeg);
  let small: StoredFile | undefined;
  if (isGif || jpeg.blob.size > MAX_SMALL) {
    const light = jpeg.blob.size > MAX_SMALL ? await toJpeg(d.image, d, undefined, MAX_SMALL) : jpeg;
    small = await store(light.blob, `${name} (Bluesky)`, light);
  }
  const { thumbDataUrl } = await probeMedia(jpeg.blob);
  return { ...main, id: newId(), kind: "image", name, durationMs: null, caption: "", alt: "", title: "", synthetic: false, thumb: thumbDataUrl ?? null, ...(instagram ? { instagram } : {}), ...(small ? { small } : {}) };
}

/** Turns a subtitle file (VTT or SRT) into the VTT that YouTube and Bluesky take. */
export async function prepareCaptions(file: Blob, name: string): Promise<NonNullable<DraftMedia["captions"]>> {
  const { cues } = parseCaptions(await file.text());
  if (!cues.length) throw new Error(`${name}: no subtitles were found. Use a .vtt or .srt file.`);
  return storeCaptions(cues, name);
}

async function storeCaptions(cues: CaptionCue[], name: string): Promise<NonNullable<DraftMedia["captions"]>> {
  const { file, mime } = await store(new Blob([cuesToVtt(cues, CAPTION_CHARS)], { type: "text/vtt" }), `${name}.vtt`);
  return { file, mime, name, lang: textLanguage(cues.map((c) => c.text).join(" ")) ?? "ar" };
}

async function documentItem(file: Blob, name: string): Promise<DraftMedia> {
  if ((await file.slice(0, 5).text()) !== "%PDF-") throw new Error(`${name}: this is not a PDF.`);
  if (file.size > MAX_PDF) throw new Error(`${name}: documents over 100 MB are too big.`);
  const main = await store(file.type === "application/pdf" ? file : new Blob([file], { type: "application/pdf" }), name);
  return { ...main, id: newId(), kind: "document", name, durationMs: null, caption: "", alt: "", title: "", synthetic: false, thumb: null };
}

/** WebM to MP4 with H.264 and AAC, which every platform takes. */
async function toMp4(file: Blob, opts: RenderOptions): Promise<Blob> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  const conversion = await mb.Conversion.init({ input, output, video: { codec: "avc" }, audio: { codec: "aac" } });
  if (!conversion.isValid) throw new Error("This video could not be turned into an MP4 on this device.");
  // Sound that cannot be converted must not disappear silently.
  if (conversion.discardedTracks.some((t) => t.reason !== "discarded_by_user")) throw new Error("A part of this video (its picture or its sound) could not be converted. Export it as MP4 and add that.");
  conversion.onProgress = (p) => opts.onProgress?.({ frame: Math.round(p * 100), frames: 100 });
  const stop = () => void conversion.cancel();
  opts.signal?.addEventListener("abort", stop);
  try {
    await conversion.execute();
  } catch (err) {
    if (opts.signal?.aborted) throw new ExportCancelled();
    throw err;
  } finally {
    opts.signal?.removeEventListener("abort", stop);
  }
  if (!output.target.buffer) throw new Error("The converted video is empty.");
  return new Blob([output.target.buffer], { type: "video/mp4" });
}

async function videoItem(file: Blob, name: string, opts: RenderOptions): Promise<DraftMedia> {
  const blob = file.type === "video/webm" ? await toMp4(file, opts) : file;
  const probe = await probeMedia(blob);
  if (!probe.width) throw new Error(`${name}: this video could not be read. Use an MP4 (H.264).`);
  const main = await store(blob, name, probe);
  return { ...main, id: newId(), kind: "video", name, durationMs: probe.durationMs ?? null, caption: "", alt: "", title: name.replace(/\.[a-z0-9]{2,5}$/i, ""), synthetic: false, thumb: probe.thumbDataUrl ?? null };
}

const TYPES: Record<string, string> = { mov: "video/quicktime", m4v: "video/mp4", mp4: "video/mp4", webm: "video/webm", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif" };

/** A picture or video file from this device. */
export async function prepareFile(file: Blob, name: string, opts: RenderOptions = {}): Promise<DraftMedia> {
  if (/\.pdf$/i.test(name)) return documentItem(file, name);
  const { kind, reason } = classifyFile(name, file.type, file.size);
  if (!kind) throw new Error(reason?.replace(/, a font or a preset \.json/, "").replace("cannot be imported", "cannot be posted"));
  if (kind === "font" || kind === "preset" || kind === "project") throw new Error(`${name} is not a picture, a video or a PDF.`);
  const typed = file.type ? file : new Blob([file], { type: TYPES[name.split(".").pop()!.toLowerCase()] ?? "" });
  return kind === "video" ? videoItem(typed, name, opts) : pictureItem(typed, name);
}

/** One of a project's outputs, rendered or read from this device. */
export async function prepareOutput(r: ProjectRender, output: ProjectOutput, opts: RenderOptions = {}): Promise<DraftMedia> {
  // Also for a project's own files, which may show the avatar.
  assertPublishable(r.project.preset);
  const { source } = output;
  const name = `${r.project.name}: ${output.label.replace(/^(Scene|Picture): /, "")}`;
  const synthetic = renderSource(r.lesson, null).contentSource !== "human-supervised";
  let item: DraftMedia;
  if (source.type === "render") {
    item = await videoItem(await renderProject(r, source.sceneId, exportPreset("mp4-1080p30"), 0, opts), name, opts);
    item.title = source.sceneId ? output.label.replace(/^Scene: /, "") : r.project.name;
    // The project's own subtitles go with its video.
    const cues = renderSource(r.lesson, source.sceneId).captions.filter((c) => c.text.trim() && c.endSec > c.startSec);
    if (cues.length) item.captions = await storeCaptions(cues.map((c, i) => ({ ...c, id: `c${i}` })), item.title);
  } else if (source.type === "still") {
    item = await pictureItem(await renderProject(r, null, exportPreset("png-thumbnail"), source.atSec), name);
  } else {
    const file = source.type === "asset" ? await getAssetFile(source.asset.id) : await mediaOnDevice(source.ref);
    if (!file) throw new Error(`${output.label} is not on this device.`);
    const type = source.type === "asset" ? source.asset.mimeType : source.ref.mimeType;
    const typed = file.type ? file : new Blob([file], { type });
    item = output.kind === "video" ? await videoItem(typed, name, opts) : await pictureItem(typed, name);
  }
  return { ...item, synthetic };
}
