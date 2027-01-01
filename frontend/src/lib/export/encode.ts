/**
 * Renders an export on the author's own device: every frame is drawn on a canvas
 * (lib/export/frame.ts) and encoded with the browser's hardware encoders through WebCodecs.
 * Mediabunny (MPL-2.0, free for any use) writes the MP4 or WebM file; gifenc (MIT) writes GIFs.
 * Nothing is uploaded. Works the same in Chrome, Safari 17+, Edge and the Mac app (Electron).
 */
import { loadPhraseFonts } from "@/lib/cinema/labels/fonts";
import type { BlueprintPreset } from "@/types/blueprint";
import type { LessonVideo, LocalMediaRef } from "@/types/timeline";
import { sceneMix } from "@/lib/cinema/audio";
import { graphFor } from "@/lib/cinema/compositor";
import { forgetFontWidths } from "@/lib/cinema/drawSubtitles";
import { prepareCinema } from "@/lib/cinema/prepare";
import { captionLookOf } from "@/lib/cinema/timeline";
import { assertPublishable } from "@/lib/avatars/privateAvatars";
import type { EncodedPacket, VideoCodec } from "mediabunny";
import { PART_SEC, digest, exportedParts, loudnessThatShows, sameEncoder, type EncodedPart } from "./reuse";
import { drawStageFrame, type StageAssets, type StageFrameOptions } from "./frame";
import { GIF_MAX_SECONDS, frameCount, frameSize, mimeType, videoBitrate, type VideoExportPreset } from "./presets";
import { reflowForAspect } from "./reflow";
import { trimSource, type ExportSource } from "./source";
import { STORY_ASPECT, allowsNeon, drawFramedScene, sceneRatio, sceneSize, storyFrameOf } from "@/lib/storyFrame";
import { loadStoryFonts } from "@/lib/storyFrame/fonts";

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
  /**
   * Names the pictures in `assets` (avatar, model, light, background), which are loaded anew each time.
   * With it, parts of the video that look the same as in an earlier export are used again.
   */
  assetsKey?: string;
}

export interface RenderProgress {
  frame: number;
  frames: number;
  /** Frames taken from an earlier export. */
  reused?: number;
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
  await loadPhraseFonts(video, [d.arabicFont, d.latinFont].filter(Boolean));
  await document.fonts.ready;
  forgetFontWidths();
}

/**
 * A request ready to draw: in the export's own shape, with the timeline's files open when it plays
 * a timeline. `at` gets the pictures of a moment ready and draws it.
 */
async function prepare(req: RenderRequest) {
  const { shortSide } = req.exportPreset;
  // In a story frame the page is upright and the scene keeps its own shape inside the window.
  const story = storyFrameOf(req.preset);
  const aspect = story ? undefined : req.exportPreset.aspect;
  const preset = aspect ? reflowForAspect(req.preset, aspect, req.assets.presenterIsCutout) : req.preset;
  const page = frameSize(exportAspect(req), shortSide);
  const ratio = sceneRatio(preset.primaryChar.aspectRatio);
  /** The size the scene itself is drawn at: the window's in a story frame, otherwise the whole picture. */
  const size = story ? sceneSize(story, page, ratio) : page;
  await loadFonts(preset, req.source.cinema?.video);
  if (story) await loadStoryFonts(story);
  const cinema = req.source.cinema ? await prepareCinema(req.source, preset, { resolveMedia: req.resolveMedia, voiceMotion: req.assets.voiceMotion }) : null;
  const assets = cinema ? { ...req.assets, cinema } : req.assets;
  let loudness: ReturnType<typeof loudnessThatShows> | undefined;
  return {
    size: page,
    async draw(ctx: CanvasRenderingContext2D, source: ExportSource, t: number) {
      const graph = cinema && graphFor(source, preset, size, t, cinema);
      if (graph) await cinema!.load(graph);
      if (!story) return drawStageFrame(ctx, preset, source, assets, t, req.frame);
      drawFramedScene(ctx, t * 1000, story, (scene) => drawStageFrame(scene, preset, source, assets, t, req.frame), { allowNeon: allowsNeon(preset), reducedMotion: req.frame.reducedMotion, sceneRatio: ratio });
    },
    /** What frames `from` to `to` show, as text; the same text is the same picture. Null when it is not known. */
    shows(source: ExportSource, from: number, to: number, fps: number): string | null {
      if (!cinema) return null;
      const still = { ...cinema, analysis: (loudness ??= loudnessThatShows(source, cinema.analysis)) };
      const graphs = [];
      for (let i = from; i < to; i++) graphs.push(graphFor(source, preset, size, i / fps, still));
      return JSON.stringify(graphs);
    },
    dispose: () => cinema?.dispose(),
  };
}

/** The shape of the file: upright in a story frame, otherwise the export preset's or the project's own. */
export function exportAspect(req: Pick<RenderRequest, "preset" | "exportPreset">): string {
  return storyFrameOf(req.preset) ? STORY_ASPECT : (req.exportPreset.aspect ?? req.preset.primaryChar.aspectRatio);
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
  const { width, height } = frameSize(exportAspect(req), req.exportPreset.shortSide);
  const bitrate = videoBitrate(width, height, fps, req.exportPreset.quality);

  const codec = await mb.getFirstEncodableVideoCodec(fmt === "mp4" ? ["avc", "hevc"] : ["vp9", "vp8", "av1"], { width, height, bitrate });
  if (!codec) throw new Error(`This device has no ${fmt === "mp4" ? "H.264" : "VP9"} encoder for ${width}x${height}. Try a smaller preset.`);

  const audio = await mixAudio(req);
  // Some Chromium builds have no AAC encoder. Opus in an MP4 plays in browsers and VLC, which beats no file.
  const audioCodec = audio ? await mb.getFirstEncodableAudioCodec(fmt === "mp4" ? ["aac", "opus"] : ["opus"], { numberOfChannels: 2, sampleRate: SAMPLE_RATE }) : null;
  if (audio && !audioCodec) throw new Error("This browser cannot encode the sound. Use Chrome, Edge, Safari 17+ or the Mac app.");

  const { canvas, ctx } = makeCanvas(width, height);
  const frames = frameCount(req.source.durationSec, fps);
  const perPart = Math.max(1, Math.round(fps * PART_SEC));
  const partCount = Math.ceil(frames / perPart);
  const stage = await prepare(req);
  try {
    const keys = await partKeys(req, stage, { frames, perPart, fps, codec, width, height, bitrate });
    const draw = async (reuse: boolean): Promise<EncodedPart[]> => {
      const parts: (EncodedPart | undefined)[] = Array.from({ length: partCount }, (_, p) => (reuse && keys[p] ? exportedParts.get(keys[p]!) : undefined));
      const framesOf = (p: number) => Math.min(frames, (p + 1) * perPart) - p * perPart;
      const reused = parts.reduce((n, part, p) => n + (part ? framesOf(p) : 0), 0);
      let done = reused;
      if (reused) opts.onProgress?.({ frame: done, frames, reused });
      for (let p = 0; p < partCount; p++) {
        if (parts[p]) continue;
        // Parts next to each other go through one encoder.
        let end = p;
        while (end < partCount && !parts[end]) end++;
        const made = await encodeRun(mb, { canvas, codec, bitrate, fps, perPart, from: p * perPart, to: Math.min(frames, end * perPart) }, async (i) => {
          checkAbort(opts.signal);
          await stage.draw(ctx, req.source, i / fps);
        }, () => opts.onProgress?.({ frame: ++done, frames, reused }));
        made.forEach((part, k) => {
          parts[p + k] = part;
          const key = keys[p + k];
          if (key) exportedParts.set(key, part);
        });
        p = end - 1;
      }
      return parts as EncodedPart[];
    };
    let parts = await draw(true);
    // The browser changed its encoder since the earlier export.
    if (!parts.every((p) => sameEncoder(p.meta, parts[0].meta))) {
      exportedParts.clear();
      parts = await draw(false);
    }
    checkAbort(opts.signal);

    const output = new mb.Output({
      format: fmt === "mp4" ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(),
      target: new mb.BufferTarget(),
    });
    const video = new mb.EncodedVideoPacketSource(codec);
    output.addVideoTrack(video, { frameRate: fps });
    const audioSource = audio && audioCodec ? new mb.AudioBufferSource({ codec: audioCodec, bitrate: 160_000 }) : null;
    if (audioSource) output.addAudioTrack(audioSource);
    try {
      await output.start();
      const sound = audioSource && audio ? audioSource.add(audio).then(() => audioSource.close()) : null;
      for (const part of parts) for (const packet of part.packets) await video.add(packet, part.meta);
      video.close();
      await sound;
      await output.finalize();
    } catch (err) {
      await output.cancel().catch(() => {});
      throw err;
    }
    const buffer = output.target.buffer;
    if (!buffer) throw new Error("The encoder returned no file.");
    return new Blob([buffer], { type: mimeType(fmt) });
  } finally {
    stage.dispose();
  }
}

/** A name for what each part of the video shows, or null for parts that cannot be used again. */
async function partKeys(req: RenderRequest, stage: Awaited<ReturnType<typeof prepare>>, how: { frames: number; perPart: number; fps: number; codec: VideoCodec; width: number; height: number; bitrate: number }): Promise<(string | null)[]> {
  const count = Math.ceil(how.frames / how.perPart);
  if (req.assetsKey === undefined || !req.source.cinema) return Array(count).fill(null);
  const { cinema: _cinema, audio: _audio, durationSec: _length, ...source } = req.source;
  void [_cinema, _audio, _length];
  const all = JSON.stringify([req.assetsKey, req.preset, req.exportPreset, req.frame, source, how.codec, how.width, how.height, how.bitrate]);
  const keys: (string | null)[] = [];
  for (let p = 0; p < count; p++) {
    const from = p * how.perPart;
    const to = Math.min(how.frames, from + how.perPart);
    const shows = stage.shows(req.source, from, to, how.fps);
    keys.push(shows && (await digest(`${all}|${from}-${to}|${shows}`)));
  }
  return keys;
}

/** Draws and encodes frames `from` to `to`, and gives them back in parts that each start with a key frame. */
async function encodeRun(
  mb: typeof import("mediabunny"),
  run: { canvas: HTMLCanvasElement | OffscreenCanvas; codec: VideoCodec; bitrate: number; fps: number; perPart: number; from: number; to: number },
  draw: (frame: number) => Promise<void>,
  onFrame: () => void
): Promise<EncodedPart[]> {
  const packets: EncodedPacket[] = [];
  let meta: EncodedVideoChunkMetadata | undefined;
  // The file itself is thrown away; only the encoded frames are taken from it.
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.NullTarget() });
  const source = new mb.CanvasSource(run.canvas, {
    codec: run.codec,
    bitrate: run.bitrate,
    keyFrameInterval: PART_SEC,
    onEncodedPacket: (packet, m) => {
      packets.push(packet);
      if (m?.decoderConfig) meta ??= m;
    },
  });
  output.addVideoTrack(source, { frameRate: run.fps });
  try {
    await output.start();
    for (let i = run.from; i < run.to; i++) {
      await draw(i);
      await source.add(i / run.fps, 1 / run.fps, { keyFrame: (i - run.from) % run.perPart === 0 });
      onFrame();
    }
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  if (!meta) throw new Error("The encoder returned no picture.");
  const parts: EncodedPart[] = [];
  for (const packet of packets) {
    const p = Math.floor((Math.round(packet.timestamp * run.fps) - run.from) / run.perPart);
    if (!parts[p] && packet.type !== "key") throw new Error("The encoder did not start a part with a whole picture.");
    (parts[p] ??= { packets: [], meta }).packets.push(packet);
  }
  return parts;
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
