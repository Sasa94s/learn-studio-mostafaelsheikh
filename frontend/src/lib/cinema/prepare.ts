/**
 * The timeline's own files, made ready for drawing: video frames at the right moment, pictures,
 * colour looks, and the loudness of the voice. Drawing itself never waits, so whoever draws loads
 * first: the export waits for each frame's pictures, the live preview takes the latest it has.
 * Everything is read from this device.
 */
import type { BlueprintPreset } from "@/types/blueprint";
import type { AudioAnalysis, ChromaKey, RenderGraph } from "@/types/cinema";
import type { Clip, LocalMediaRef } from "@/types/timeline";
import type { Motions, VoiceMotionSettings } from "@/types/voiceMotion";
import { loadLocalAudio } from "@/lib/audio/localAudio";
import { chromaKey } from "@/lib/effects/chromaKey";
import type { FrameAsset } from "@/lib/export/painters";
import type { ExportSource } from "@/lib/export/source";
import { getMediaStore } from "@/lib/media/localStore";
import { assetUrl } from "@/lib/stage/assetStore";
import { resolveStageLayout } from "@/lib/stage/layout";
import { loadMotions } from "@/lib/voiceMotion/motions";
import { analyzeAudio } from "./audioAnalysis";
import { parseCube, type Lut } from "./lut";

export interface CinemaAssets {
  /** Loudness by media id. */
  analysis: ReadonlyMap<string, AudioAnalysis>;
  /** How the voice moves the presenter, by acting clip. */
  motions?: Motions;
  luts: ReadonlyMap<string, Lut>;
  /** Imported stage items by asset id; null when the file is missing. */
  stage: ReadonlyMap<string, FrameAsset | null>;
  /** The pictures of the pages a walkthrough shows, by media id; null when the file is missing. */
  pages: ReadonlyMap<string, FrameAsset | null>;
  /** The picture of each media clip playing now, by clip id; null when the file is missing. */
  frames: ReadonlyMap<string, FrameAsset | null>;
  /** The preview's own: drawing asks for the pictures it needs next, and does not wait. */
  live: boolean;
  /** Gets the pictures of this moment ready. While one load runs, others are skipped when live. */
  load(graph: RenderGraph): Promise<void>;
  dispose(): void;
}

type Resolve = (ref: LocalMediaRef) => Promise<Blob | null>;
const onDevice: Resolve = async (ref) => (await getMediaStore().getMedia(ref.mediaId))?.blob ?? null;

const analyses = new Map<string, Promise<AudioAnalysis | null>>();
/** A file's loudness, worked out once a session. */
function analysisOf(ref: LocalMediaRef): Promise<AudioAnalysis | null> {
  let a = analyses.get(ref.mediaId);
  if (!a) {
    a = loadLocalAudio(ref).then((m) => (m ? analyzeAudio(m.channels, m.sampleRate) : null));
    analyses.set(ref.mediaId, a);
    // A file that is not here yet may still arrive.
    void a.then((r) => r ?? analyses.delete(ref.mediaId));
  }
  return a;
}

const makeCanvas = (w: number, h: number) => (typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h }));

/** Longest side a green screen is worked on at; more pixels cost time and show nothing. */
const MAX_KEY_SIDE = 1920;

/** The picture without its key colour, on a canvas of its own. */
function keyed(pic: FrameAsset, key: ChromaKey): FrameAsset {
  const k = Math.min(1, MAX_KEY_SIDE / Math.max(pic.width, pic.height));
  const w = Math.max(1, Math.round(pic.width * k));
  const h = Math.max(1, Math.round(pic.height * k));
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(pic.image, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  chromaKey(img.data, key);
  ctx.putImageData(img, 0, 0);
  return { image: canvas, width: w, height: h, transparent: true };
}

async function picture(blob: Blob): Promise<FrameAsset> {
  if (!blob.type.includes("svg")) {
    const image = await createImageBitmap(blob);
    return { image, width: image.width, height: image.height, transparent: true };
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { image: img, width: img.naturalWidth || 1600, height: img.naturalHeight || 900, transparent: true };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reads a video's frames by time. Going forward decodes each frame once; a jump starts again from there. */
class VideoReader {
  private frames: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number }, void, unknown> | null = null;
  private now: { canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number } | null = null;
  private next: { canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number } | null = null;
  private constructor(
    private sink: { canvases(start?: number): AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number }, void, unknown> },
    private first: number,
    private close: () => void
  ) {}

  static async open(blob: Blob): Promise<VideoReader> {
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      input.dispose();
      throw new Error("This video cannot be read here.");
    }
    return new VideoReader(new mb.CanvasSink(track, { alpha: true }), await track.getFirstTimestamp(), () => input.dispose());
  }

  async at(sec: number): Promise<FrameAsset | null> {
    const t = Math.max(sec, this.first);
    if (!this.frames || !this.now || t < this.now.timestamp - 1e-4 || t > this.now.timestamp + 2) {
      await this.frames?.return();
      this.frames = this.sink.canvases(t);
      this.now = (await this.frames.next()).value ?? null;
      this.next = (await this.frames.next()).value ?? null;
    }
    while (this.next && this.next.timestamp <= t + 1e-4) {
      this.now = this.next;
      this.next = (await this.frames.next()).value ?? null;
    }
    return this.now && { image: this.now.canvas, width: this.now.canvas.width, height: this.now.canvas.height };
  }

  dispose() {
    void this.frames?.return();
    this.close();
  }
}

const everyClip = (source: ExportSource): Clip[] =>
  (source.cinema?.video.scenes ?? [])
    .filter((s) => !source.cinema!.sceneId || s.id === source.cinema!.sceneId)
    .flatMap((s) => s.tracks.filter((t) => !t.hidden).flatMap((t) => t.clips));

/** The pictures of the pages its walkthroughs show. */
const walkPages = (source: ExportSource): LocalMediaRef[] =>
  (source.cinema?.video.scenes ?? []).filter((s) => !source.cinema!.sceneId || s.id === source.cinema!.sceneId).flatMap((s) => s.walk?.pages.flatMap((p) => (p.media ? [p.media] : [])) ?? []);

/** What the files of a source are, so a change of anything else does not load them again. */
export function cinemaKey(source: ExportSource, preset: BlueprintPreset): string {
  const clips = everyClip(source);
  const ids = clips.flatMap((c) => (c.kind === "audio" || c.kind === "media" ? [c.payload.media.mediaId] : c.kind === "vfx" && c.payload.lut ? [c.payload.lut.mediaId] : []));
  return JSON.stringify([[...new Set(ids)].sort(), needsLoudness(clips), (resolveStageLayout(preset).assets ?? []).map((a) => a.id), [...new Set(walkPages(source).map((m) => m.mediaId))].sort()]);
}

const needsLoudness = (clips: Clip[]) => clips.some((c) => c.kind === "acting" || (c.kind === "vfx" && !!c.payload.react));

export async function prepareCinema(source: ExportSource, preset: BlueprintPreset, opts: { resolveMedia?: Resolve; live?: boolean; /** What the avatar brings; missing leaves the motion model out. */ voiceMotion?: VoiceMotionSettings } = {}): Promise<CinemaAssets> {
  const resolve = opts.resolveMedia ?? onDevice;
  const clips = everyClip(source);
  const analysis = new Map<string, AudioAnalysis>();
  const luts = new Map<string, Lut>();
  const stage = new Map<string, FrameAsset | null>();
  const pages = new Map<string, FrameAsset | null>();
  const jobs: Promise<void>[] = [];
  for (const ref of new Map(walkPages(source).map((m) => [m.mediaId, m])).values()) {
    jobs.push(
      resolve(ref)
        .then(async (b) => void pages.set(ref.mediaId, b ? await picture(b.type ? b : new Blob([b], { type: ref.mimeType })) : null))
        .catch(() => void pages.set(ref.mediaId, null))
    );
  }
  if (needsLoudness(clips)) {
    const sounds = new Map(clips.flatMap((c) => (c.kind === "audio" ? [[c.payload.media.mediaId, c.payload.media] as const] : [])));
    for (const [id, ref] of sounds) jobs.push(analysisOf(ref).then((a) => void (a && analysis.set(id, a))));
  }
  for (const c of clips) {
    if (c.kind !== "vfx" || !c.payload.lut || luts.has(c.payload.lut.mediaId)) continue;
    const ref = c.payload.lut;
    jobs.push(
      resolve(ref)
        .then(async (b) => void (b && luts.set(ref.mediaId, parseCube(await b.text()))))
        .catch(() => undefined)
    );
  }
  for (const a of resolveStageLayout(preset).assets ?? []) {
    // The background is one of the stage's own pictures (lib/export/assets.ts); a video item has no still.
    if (a.kind === "video" || a.role === "background") continue;
    jobs.push(
      assetUrl(a.id)
        .then(async (url) => void stage.set(a.id, url ? await picture(await (await fetch(url)).blob()) : null))
        .catch(() => void stage.set(a.id, null))
    );
  }
  const [motions] = await Promise.all([opts.voiceMotion ? loadMotions(source, opts.voiceMotion) : undefined, ...jobs]);

  const refs = new Map(clips.flatMap((c) => (c.kind === "media" ? [[c.payload.media.mediaId, c.payload.media] as const] : [])));
  const pictures = new Map<string, Promise<FrameAsset | null>>();
  const readers = new Map<string, Promise<VideoReader | null>>();
  const frames = new Map<string, FrameAsset | null>();
  let running: Promise<void> | null = null;

  const fetchFrame = async (m: RenderGraph["scenes"][number]["media"][number]): Promise<FrameAsset | null> => {
    const ref = refs.get(m.assetId);
    if (!ref) return null;
    const chroma = m.video.look?.chroma;
    if (m.video.mediaType === "image") {
      const id = `${m.assetId}|${JSON.stringify(chroma ?? null)}`;
      if (!pictures.has(id))
        pictures.set(
          id,
          resolve(ref)
            .then(async (b) => (b ? (chroma ? keyed(await picture(b), chroma) : picture(b)) : null))
            .catch(() => null)
        );
      return pictures.get(id)!;
    }
    // Each clip has its own reader: two clips of one file play from different places.
    if (!readers.has(m.clipId))
      readers.set(
        m.clipId,
        resolve(ref)
          .then((b) => (b ? VideoReader.open(b) : null))
          .catch(() => null)
      );
    const pic = await (await readers.get(m.clipId)!)?.at(m.sourceMs / 1000).catch(() => null);
    return pic ? (chroma ? keyed(pic, chroma) : pic) : null;
  };

  return {
    analysis,
    motions,
    luts,
    stage,
    pages,
    frames,
    live: !!opts.live,
    load(graph) {
      const media = graph.scenes.flatMap((s) => s.media);
      const on = new Set(media.map((m) => m.clipId));
      const job = async () => {
        await Promise.all(media.map(async (m) => void frames.set(m.clipId, await fetchFrame(m))));
        for (const id of [...frames.keys()]) if (!on.has(id)) frames.delete(id);
        // At most a few videos stay open; one that ended is closed.
        for (const [id, r] of readers) {
          if (on.has(id) || readers.size <= 4) continue;
          readers.delete(id);
          void r.then((x) => x?.dispose());
        }
      };
      if (running && opts.live) return running;
      const mine = (running ?? Promise.resolve()).then(job).finally(() => {
        if (running === mine) running = null;
      });
      running = mine;
      return mine;
    },
    dispose() {
      for (const r of readers.values()) void r.then((x) => x?.dispose());
      readers.clear();
      frames.clear();
    },
  };
}
