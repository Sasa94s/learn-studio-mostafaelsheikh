/**
 * Renders an export on the author's own device: every frame is drawn on a canvas
 * (lib/export/frame.ts) and encoded with the browser's hardware encoders through WebCodecs.
 * Mediabunny (MPL-2.0, free for any use) writes the MP4 or WebM file; gifenc (MIT) writes GIFs.
 * Nothing is uploaded. Works the same in Chrome, Safari 17+, Edge and the Mac app (Electron).
 */
import type { BlueprintPreset } from "@/types/blueprint";
import type { LessonVideo, LocalMediaRef } from "@/types/timeline";
import { sceneMix } from "@/lib/cinema/audio";
import { graphFor } from "@/lib/cinema/compositor";
import { forgetFontWidths } from "@/lib/cinema/drawSubtitles";
import { prepareCinema } from "@/lib/cinema/prepare";
import { captionLookOf } from "@/lib/cinema/timeline";
import { assertPublishable } from "@/lib/avatars/privateAvatars";
import { drawStageFrame, type StageAssets, type StageFrameOptions } from "./frame";
import { GIF_MAX_SECONDS, frameCount, frameSize, mimeType, videoBitrate, type VideoExportPreset } from "./presets";
import { reflowForAspect } from "./reflow";
import { trimSource, type ExportSource } from "./source";

export interface RenderRequest {
  preset: BlueprintPreset;
  source: ExportSource;
  exportPreset: VideoExportPreset;
  frame: StageFrameOptions;
  assets: StageAssets;
  /** For a thumbnail: the time of the frame. For a GIF: where the loop starts. */
  atSec?: number;
  /** Looks up a file of the timeline; missing means this device's media store. */
  resolveMedia?: (ref: LocalMediaRef) => Promise<Blob | null>;
}

export interface RenderProgress {
  frame: number;
  frames: number;
}

export interface RenderOptions {
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
}

export class ExportCancelled extends Error {
  constructor() {
    super("Export cancelled.");
    this.name = "ExportCancelled";
  }
}

/** Whether this browser can encode video at all (WebCodecs). */
export function supportsVideoEncoding(): boolean {
  return typeof window !== "undefined" && "VideoEncoder" in window;
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D } {
  const canvas: HTMLCanvasElement | OffscreenCanvas =
    typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error("This browser cannot draw to a canvas.");
  return { canvas, ctx };
}

/** Waits for the preset's fonts so the first frames do not draw with a fallback font. */
export async function loadFonts(preset: BlueprintPreset, video?: LessonVideo): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const d = preset.dialogueTheme;
  const subtitles = (video?.scenes ?? []).flatMap((s) => s.tracks.filter((t) => t.kind === "caption").map((t) => captionLookOf(t)?.fontFamily));
  const families = [d.arabicFont, d.latinFont, d.monoFont, ...Object.values(preset.typography ?? {}).map((s) => s?.fontFamily), ...subtitles].filter(
    (f): f is string => Boolean(f)
  );
  // Every weight the drawing uses: a missing one would show the wrong letters until it arrives.
  await Promise.all([...new Set(families)].flatMap((f) => [300, 400, 500, 600, 700, 800, 900].map((w) => document.fonts.load(`${w} 32px "${f}"`, "مرحبا Learn").catch(() => []))));
  await document.fonts.ready;
  forgetFontWidths();
}

/**
 * A request ready to draw: in the export's own shape, with the timeline's files open when it plays
 * a timeline. `at` gets the pictures of a moment ready and draws it.
 */
async function prepare(req: RenderRequest) {
  const { aspect, shortSide } = req.exportPreset;
  const preset = aspect ? reflowForAspect(req.preset, aspect, req.assets.presenterIsCutout) : req.preset;
  const size = frameSize(preset.primaryChar.aspectRatio, shortSide);
  await loadFonts(preset, req.source.cinema?.video);
  const cinema = req.source.cinema ? await prepareCinema(req.source, preset, { resolveMedia: req.resolveMedia }) : null;
  const assets = cinema ? { ...req.assets, cinema } : req.assets;
  return {
    size,
    async draw(ctx: CanvasRenderingContext2D, source: ExportSource, t: number) {
      const graph = cinema && graphFor(source, preset, size, t, cinema);
      if (graph) await cinema!.load(graph);
      drawStageFrame(ctx, preset, source, assets, t, req.frame);
    },
    dispose: () => cinema?.dispose(),
  };
}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new ExportCancelled();
}

const SAMPLE_RATE = 48_000;

/**
 * Mixes the source's audio clips into one buffer, or returns null when there is no audio. A
 * timeline goes through the Audio panel's own mixer, so the file sounds like the studio.
 */
export async function mixAudio(req: Pick<RenderRequest, "source" | "resolveMedia">): Promise<AudioBuffer | null> {
  if (req.source.cinema) return sceneMix(req.source.cinema, req.source.durationSec);
  const clips = req.source.audio;
  if (!clips.length || typeof OfflineAudioContext === "undefined") return null;
  const length = Math.max(1, Math.ceil(req.source.durationSec * SAMPLE_RATE));
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);
  let placed = 0;
  for (const clip of clips) {
    let data: ArrayBuffer | null = null;
    if (clip.url) data = await (await fetch(clip.url)).arrayBuffer();
    else if (clip.media && req.resolveMedia) data = (await (await req.resolveMedia(clip.media))?.arrayBuffer()) ?? null;
    if (!data) continue;
    const buffer = await ctx.decodeAudioData(data);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const gain = ctx.createGain();
    const level = Math.max(0, Math.min(2, clip.gain ?? 1));
    // A clip cut at the front by a trim starts later in its file.
    const startAt = Math.max(0, clip.startSec);
    const offset = (clip.sourceInSec ?? 0) + Math.max(0, -clip.startSec);
    const dur = Math.max(0, (clip.durationSec ?? buffer.duration - (clip.sourceInSec ?? 0)) - Math.max(0, -clip.startSec));
    if (dur <= 0) continue;
    gain.gain.setValueAtTime(clip.fadeInSec ? 0 : level, startAt);
    if (clip.fadeInSec) gain.gain.linearRampToValueAtTime(level, startAt + clip.fadeInSec);
    if (clip.fadeOutSec) {
      gain.gain.setValueAtTime(level, Math.max(startAt, startAt + dur - clip.fadeOutSec));
      gain.gain.linearRampToValueAtTime(0, startAt + dur);
    }
    node.connect(gain).connect(ctx.destination);
    node.start(startAt, offset, dur);
    placed++;
  }
  return placed ? ctx.startRendering() : null;
}

/** One frame as a PNG (thumbnail). */
export async function renderThumbnail(req: RenderRequest): Promise<Blob> {
  assertPublishable(req.preset);
  const stage = await prepare(req);
  const { canvas, ctx } = makeCanvas(stage.size.width, stage.size.height);
  try {
    // The very end of a video shows nothing, so its last frame is taken.
    await stage.draw(ctx, req.source, Math.max(0, Math.min(req.atSec ?? 0, req.source.durationSec - 1 / 30)));
  } finally {
    stage.dispose();
  }
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) => (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error("PNG failed."))), "image/png"));
}

/** A looping GIF, at most GIF_MAX_SECONDS long, from atSec. */
export async function renderGif(req: RenderRequest, opts: RenderOptions = {}): Promise<Blob> {
  assertPublishable(req.preset);
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const stage = await prepare(req);
  const start = req.atSec ?? 0;
  const source = trimSource(req.source, start, start + Math.min(GIF_MAX_SECONDS, req.source.durationSec - start));
  const { fps } = req.exportPreset;
  const { width, height } = stage.size;
  const { ctx } = makeCanvas(width, height);
  const frames = frameCount(source.durationSec, fps);
  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);
  try {
    for (let i = 0; i < frames; i++) {
      checkAbort(opts.signal);
      await stage.draw(ctx, source, i / fps);
      const { data } = ctx.getImageData(0, 0, width, height);
      const palette = quantize(data, 256);
      gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay, repeat: 0 });
      opts.onProgress?.({ frame: i + 1, frames });
      // Let the page breathe between frames.
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    stage.dispose();
  }
  gif.finish();
  return new Blob([gif.bytes() as BlobPart], { type: "image/gif" });
}

/** MP4 (H.264 + AAC) or WebM (VP9 + Opus), frame by frame. */
export async function renderVideo(req: RenderRequest, opts: RenderOptions = {}): Promise<Blob> {
  assertPublishable(req.preset);
  if (!supportsVideoEncoding()) throw new Error("This browser cannot encode video (no WebCodecs). Use Chrome, Edge, Safari 17+ or the Mac app.");
  const mb = await import("mediabunny");
  const fmt = req.exportPreset.format;
  if (fmt !== "mp4" && fmt !== "webm") throw new Error(`renderVideo does not write ${fmt}.`);
  const { fps } = req.exportPreset;
  const { width, height } = frameSize(req.exportPreset.aspect ?? req.preset.primaryChar.aspectRatio, req.exportPreset.shortSide);
  const bitrate = videoBitrate(width, height, fps, req.exportPreset.quality);

  const codec = await mb.getFirstEncodableVideoCodec(fmt === "mp4" ? ["avc", "hevc"] : ["vp9", "vp8", "av1"], { width, height, bitrate });
  if (!codec) throw new Error(`This device has no ${fmt === "mp4" ? "H.264" : "VP9"} encoder for ${width}x${height}. Try a smaller preset.`);

  const audio = await mixAudio(req);
  // Some Chromium builds have no AAC encoder. Opus in an MP4 plays in browsers and VLC, which beats no file.
  const audioCodec = audio ? await mb.getFirstEncodableAudioCodec(fmt === "mp4" ? ["aac", "opus"] : ["opus"], { numberOfChannels: 2, sampleRate: SAMPLE_RATE }) : null;
  if (audio && !audioCodec) throw new Error("This browser cannot encode the sound. Use Chrome, Edge, Safari 17+ or the Mac app.");

  const { canvas, ctx } = makeCanvas(width, height);
  const output = new mb.Output({
    format: fmt === "mp4" ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(),
    target: new mb.BufferTarget(),
  });
  const video = new mb.CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const audioSource = audio && audioCodec ? new mb.AudioBufferSource({ codec: audioCodec, bitrate: 160_000 }) : null;
  if (audioSource) output.addAudioTrack(audioSource);
  const stage = await prepare(req);
  try {
    await output.start();
    if (audioSource && audio) await audioSource.add(audio);
    const frames = frameCount(req.source.durationSec, fps);
    for (let i = 0; i < frames; i++) {
      checkAbort(opts.signal);
      const t = i / fps;
      await stage.draw(ctx, req.source, t);
      await video.add(t, 1 / fps);
      opts.onProgress?.({ frame: i + 1, frames });
    }
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  } finally {
    stage.dispose();
  }
  const buffer = output.target.buffer;
  if (!buffer) throw new Error("The encoder returned no file.");
  return new Blob([buffer], { type: mimeType(fmt) });
}

/** Renders whatever the export preset says (video, GIF or thumbnail). */
export function renderExport(req: RenderRequest, opts: RenderOptions = {}): Promise<Blob> {
  switch (req.exportPreset.format) {
    case "png":
      return renderThumbnail(req);
    case "gif":
      return renderGif(req, opts);
    default:
      return renderVideo(req, opts);
  }
}

/** Saves a file: the browser's download, which the Mac app turns into a native Save dialog. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
