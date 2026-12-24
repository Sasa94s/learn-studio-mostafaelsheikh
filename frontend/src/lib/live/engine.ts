/**
 * Makes the live picture and sound in the page: takes the camera, screen, microphone and stage,
 * draws each shape once on a canvas and encodes it once with the Mac's hardware encoder
 * (WebCodecs, H.264 and AAC). The packets go to the Mac app's main process, which sends them to
 * the platforms (desktop/src/live).
 */
import type { DesktopLivePacket, LiveShape } from "@/lib/desktop";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { frameSize } from "@/lib/export/presets";
import { cameraConstraints, describeCaptureError, micConstraints } from "@/lib/recording/session";
import { AUDIO_BITRATE, type LiveQuality } from "./platforms";
import { DEFAULT_SCENE, HOLDING_TEXT, createAudioClock, fitBox, sceneRects, type LiveScene } from "./scene";

const SAMPLE_RATE = 48_000;
/** Seconds between key frames. YouTube asks for 2; Facebook and X accept it. */
const KEY_EVERY_SEC = 2;

export interface LiveSources {
  camera: boolean;
  mic: boolean;
  screen: boolean;
  systemAudio: boolean;
  cameraId?: string;
  micId?: string;
}

/** The stage of the open project, drawn at a lesson time. */
export interface LiveStage {
  width: number;
  height: number;
  durationSec: number;
  /** The playhead's time, shown while the lesson is not playing. */
  restSec: number;
  draw(ctx: CanvasRenderingContext2D, tSec: number): void;
  /** The lesson's sound, mixed; null when it has none. */
  audio(): Promise<AudioBuffer | null>;
  /** Why this stage must not go live, if it must not. */
  blocked?: string;
}

interface Picture {
  shape: LiveShape;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  encoder: VideoEncoder | null;
  config: VideoEncoderConfig | null;
  lastKeyMs: number;
  avcC: ArrayBuffer | null;
}

type TrackProcessor = new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<AudioData> };

function toBuffer(source: AllowSharedBufferSource): ArrayBuffer {
  const view = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  return new Uint8Array(view).buffer;
}

function copyChunk(chunk: EncodedVideoChunk | EncodedAudioChunk): ArrayBuffer {
  const out = new ArrayBuffer(chunk.byteLength);
  chunk.copyTo(out);
  return out;
}

/** The first H.264 setting this computer can encode live, hardware first. */
export async function pickVideoConfig(width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig> {
  for (const hardwareAcceleration of ["prefer-hardware", "no-preference"] as const) {
    // High, Main and Baseline at level 4.0, enough for 1080p at 30.
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"]) {
      for (const bitrateMode of ["constant", "variable"] as const) {
        const config: VideoEncoderConfig = { codec, width, height, framerate: fps, bitrate, bitrateMode, hardwareAcceleration, latencyMode: "realtime", avc: { format: "avc" } };
        const { supported } = await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
        if (supported) return config;
      }
    }
  }
  throw new Error(`This computer has no H.264 encoder for ${width}x${height}. Try 720p.`);
}

/** Ticks from a worker, so a hidden window keeps its pace. */
function startTicks(everyMs: number, onTick: () => void): () => void {
  const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${everyMs})`], { type: "text/javascript" }));
  const worker = new Worker(url);
  worker.onmessage = onTick;
  return () => {
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}

async function videoFor(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  return video;
}

export class LiveEngine {
  scene: LiveScene = { ...DEFAULT_SCENE };
  stage: LiveStage | null = null;
  /** The camera or screen stopped by itself, or an encoder failed. */
  onProblem: ((message: string, fatal: boolean) => void) | null = null;
  onLessonEnd: (() => void) | null = null;

  private streams: MediaStream[] = [];
  private camera: HTMLVideoElement | null = null;
  private screen: HTMLVideoElement | null = null;
  private audio: AudioContext | null = null;
  private mixed: GainNode | null = null;
  private micGain: GainNode | null = null;
  private meter: AnalyserNode | null = null;
  private out: MediaStreamAudioDestinationNode | null = null;
  private pictures: Picture[] = [];
  private picturesKey = "";
  private stageDrawn: { stage: LiveStage; canvas: HTMLCanvasElement; t: number; at: number } | null = null;
  private stageCanvas: HTMLCanvasElement | null = null;
  private stopTicks: (() => void) | null = null;
  private lesson: { node: AudioBufferSourceNode | null; startMs: number } | null = null;
  private lessonRequest = 0;
  private audioEncoder: AudioEncoder | null = null;
  private audioReader: ReadableStreamDefaultReader<AudioData> | null = null;
  private t0: number | null = null;
  private fps = 30;
  private closed = false;
  private micMuted = false;

  get hasMic() {
    return this.micGain !== null;
  }

  get hasCamera() {
    return this.camera !== null;
  }
  get hasScreen() {
    return this.screen !== null;
  }
  get lessonPlaying() {
    return this.lesson !== null;
  }

  /** Opens the devices and starts drawing. Nothing is encoded or sent yet. */
  async open(sources: LiveSources, shapes: LiveShape[], quality: LiveQuality): Promise<void> {
    try {
      this.audio = new AudioContext({ sampleRate: SAMPLE_RATE });
      await this.audio.resume();
      this.out = this.audio.createMediaStreamDestination();
      this.out.channelCount = 2;
      this.mixed = this.audio.createGain();
      this.mixed.connect(this.out);
      // A silent source keeps sound packets flowing: platforms expect a sound track even with the mic off.
      const quiet = this.audio.createConstantSource();
      quiet.offset.value = 0;
      quiet.connect(this.out);
      quiet.start();
      if (sources.screen) {
        const display = await this.take("Screen", () =>
          navigator.mediaDevices.getDisplayMedia({ video: { frameRate: quality.fps }, audio: sources.systemAudio } as DisplayMediaStreamOptions)
        );
        this.screen = await videoFor(new MediaStream(display.getVideoTracks()));
        this.watch(display.getVideoTracks()[0], "The screen is no longer shared.", () => (this.screen = null));
        if (display.getAudioTracks().length) this.audio.createMediaStreamSource(new MediaStream(display.getAudioTracks())).connect(this.mixed);
      }
      if (sources.camera) {
        const cam = await this.take("Camera", () => navigator.mediaDevices.getUserMedia({ video: cameraConstraints(sources.cameraId, 720) as MediaTrackConstraints, audio: false }));
        this.camera = await videoFor(cam);
        this.watch(cam.getVideoTracks()[0], "The camera was disconnected.", () => (this.camera = null));
      }
      if (sources.mic) {
        const mic = await this.take("Microphone", () => navigator.mediaDevices.getUserMedia({ audio: micConstraints(sources.micId, true) as MediaTrackConstraints, video: false }));
        this.micGain = this.audio.createGain();
        this.meter = this.audio.createAnalyser();
        this.meter.fftSize = 1024;
        this.audio.createMediaStreamSource(mic).connect(this.micGain);
        this.micGain.connect(this.mixed);
        this.micGain.connect(this.meter);
        this.setMicMuted(this.micMuted);
        this.watch(mic.getAudioTracks()[0], "The microphone was disconnected. Viewers cannot hear you.", () => undefined);
      }
      if (this.closed) throw new Error("Closed.");
      this.setPictures(shapes, quality);
    } catch (err) {
      this.close();
      throw err;
    }
  }

  private async take(what: string, ask: () => Promise<MediaStream>): Promise<MediaStream> {
    let stream: MediaStream;
    try {
      stream = await ask();
    } catch (err) {
      throw new Error(describeCaptureError(err, what));
    }
    this.streams.push(stream);
    // Closed while macOS or the browser was still asking.
    if (this.closed) for (const t of stream.getTracks()) t.stop();
    return stream;
  }

  private watch(track: MediaStreamTrack | undefined, message: string, gone: () => void) {
    track?.addEventListener("ended", () => {
      if (this.closed) return;
      gone();
      this.onProblem?.(message, false);
    });
  }

  /** Sets which shapes are drawn and their size. Only before going live. */
  setPictures(shapes: LiveShape[], quality: LiveQuality) {
    if (this.t0 !== null) return;
    const wanted: LiveShape[] = shapes.length ? shapes : ["landscape"];
    const key = `${wanted.join()}|${quality.shortSide}|${quality.fps}`;
    if (key === this.picturesKey) return;
    this.picturesKey = key;
    this.fps = quality.fps;
    this.pictures = wanted.map((shape) => {
      const { width, height } = frameSize(shape === "portrait" ? "9:16" : "16:9", quality.shortSide);
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("This browser cannot draw to a canvas.");
      return { shape, canvas, ctx, encoder: null, config: null, lastKeyMs: -Infinity, avcC: null };
    });
    this.stopTicks?.();
    this.stopTicks = startTicks(1000 / this.fps, () => this.tick());
  }

  /** The canvas of a shape, for the panel's preview. */
  picture(shape: LiveShape): HTMLCanvasElement | null {
    return this.pictures.find((p) => p.shape === shape)?.canvas ?? null;
  }

  setMicMuted(muted: boolean) {
    this.micMuted = muted;
    if (this.micGain) this.micGain.gain.value = muted ? 0 : 1;
  }

  /** Changes what viewers see. The holding pictures are silent, so nothing said off air goes out. */
  setScene(scene: LiveScene) {
    this.scene = scene;
    if (this.mixed) this.mixed.gain.value = scene.holding ? 0 : 1;
  }

  /** The microphone's loudness, 0 to 1. */
  level(): number {
    if (!this.meter) return 0;
    const data = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    return Math.min(1, peak);
  }

  /** Plays the open lesson from its start, picture and sound, to viewers and on this Mac. */
  async playLesson(): Promise<void> {
    const stage = this.stage;
    if (!stage || !this.audio || !this.mixed) return;
    this.stopLesson();
    const request = this.lessonRequest;
    const buffer = await stage.audio();
    if (this.closed || request !== this.lessonRequest) return;
    let node: AudioBufferSourceNode | null = null;
    if (buffer) {
      node = this.audio.createBufferSource();
      node.buffer = buffer;
      node.connect(this.mixed);
      node.connect(this.audio.destination);
      node.start();
    }
    this.lesson = { node, startMs: performance.now() };
  }

  stopLesson() {
    this.lessonRequest += 1;
    if (!this.lesson) return;
    this.lesson.node?.stop();
    this.lesson.node?.disconnect();
    this.lesson = null;
    this.onLessonEnd?.();
  }

  private tick() {
    if (this.closed) return;
    this.renderStage();
    for (const p of this.pictures) {
      this.draw(p);
      if (p.encoder?.state === "configured" && this.t0 !== null) {
        // The encoder is behind: leaving a picture out is better than a growing delay.
        if (p.encoder.encodeQueueSize > 3) continue;
        const ms = performance.now() - this.t0;
        const keyFrame = ms - p.lastKeyMs >= KEY_EVERY_SEC * 1000 - 500 / this.fps;
        if (keyFrame) p.lastKeyMs = ms;
        const frame = new VideoFrame(p.canvas, { timestamp: Math.round(ms * 1000) });
        p.encoder.encode(frame, { keyFrame });
        frame.close();
      }
    }
  }

  private renderStage() {
    const s = this.stage;
    if (!s || this.scene.content !== "stage" || this.scene.holding) return;
    let t = s.restSec;
    if (this.lesson) {
      t = (performance.now() - this.lesson.startMs) / 1000;
      if (t >= s.durationSec) {
        this.stopLesson();
        t = s.restSec;
      }
    }
    if (!this.stageCanvas || this.stageCanvas.width !== s.width || this.stageCanvas.height !== s.height) {
      this.stageCanvas = Object.assign(document.createElement("canvas"), { width: s.width, height: s.height });
    }
    // Between lessons nothing on the stage moves, so once a second is enough.
    const now = performance.now();
    const last = this.stageDrawn;
    if (last && last.stage === s && last.canvas === this.stageCanvas && last.t === t && now - last.at < 1000) return;
    const ctx = this.stageCanvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    s.draw(ctx, t);
    this.stageDrawn = { stage: s, canvas: this.stageCanvas, t, at: now };
  }

  private draw({ shape, canvas, ctx }: Picture) {
    const { width: W, height: H } = canvas;
    const tok = BRAND_TOKENS.dark;
    ctx.fillStyle = tok.ground;
    ctx.fillRect(0, 0, W, H);
    if (this.scene.holding) {
      const text = HOLDING_TEXT[this.scene.holding];
      const size = Math.min(W, H) * 0.09;
      const family = getComputedStyle(document.body).fontFamily;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = tok.ink;
      ctx.direction = "rtl";
      ctx.font = `700 ${size}px ${family}`;
      ctx.fillText(text.ar, W / 2, H / 2 - size * 0.6);
      ctx.direction = "ltr";
      ctx.font = `400 ${size * 0.5}px ${family}`;
      ctx.fillText(text.en, W / 2, H / 2 + size * 0.6);
      return;
    }
    const rects = sceneRects(shape, this.scene, this.hasCamera);
    const px = (r: { x: number; y: number; w: number; h: number }) => ({ x: (r.x / 100) * W, y: (r.y / 100) * H, w: (r.w / 100) * W, h: (r.h / 100) * H });
    const content = () => {
      if (!rects.content) return;
      const box = px(rects.content);
      const picture = this.scene.content === "stage" ? this.stageCanvas : this.screen;
      const w = picture instanceof HTMLVideoElement ? picture.videoWidth : picture?.width;
      const h = picture instanceof HTMLVideoElement ? picture.videoHeight : picture?.height;
      if (!picture || !w || !h) return;
      const at = fitBox(w, h, box, "contain");
      ctx.drawImage(picture, at.x, at.y, at.w, at.h);
    };
    const camera = () => {
      const v = this.camera;
      if (!rects.camera || !v || !v.videoWidth) return;
      const box = px(rects.camera);
      const at = fitBox(v.videoWidth, v.videoHeight, box, "cover");
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, (rects.cameraRadius / 100) * box.w);
      ctx.clip();
      ctx.drawImage(v, at.x, at.y, at.w, at.h);
      ctx.restore();
    };
    if (rects.cameraOnTop) {
      content();
      camera();
    } else {
      camera();
      content();
    }
  }

  /**
   * Starts the encoders. Resolves with each shape's configuration once every one has given a
   * first picture and sound, so a computer that cannot encode is found before anyone is live.
   */
  async encode(quality: LiveQuality, send: (packet: DesktopLivePacket) => void): Promise<DesktopLivePacket[]> {
    const Processor = (window as unknown as { MediaStreamTrackProcessor?: TrackProcessor }).MediaStreamTrackProcessor;
    if (!("VideoEncoder" in window) || !("AudioEncoder" in window) || !Processor || !this.out) throw new Error("Live streaming needs the Learn Studio Mac app.");
    const audioConfig: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE };
    if (!(await AudioEncoder.isConfigSupported(audioConfig).catch(() => ({ supported: false }))).supported) throw new Error("This computer has no AAC sound encoder.");
    const configs = await Promise.all(this.pictures.map((p) => pickVideoConfig(p.canvas.width, p.canvas.height, quality.fps, quality.videoBitrate)));
    if (this.closed) throw new Error("Closed.");

    let ready!: (packets: DesktopLivePacket[]) => void;
    let fail!: (err: Error) => void;
    let started = false;
    const done = new Promise<DesktopLivePacket[]>((resolve, reject) => {
      ready = resolve;
      fail = reject;
    });
    const broken = (what: string) => (err: Error) => {
      const message = `The ${what} encoder stopped: ${err.message}`;
      if (started) this.onProblem?.(message, true);
      else fail(new Error(message));
    };
    let asc: ArrayBuffer | null = null;
    const check = () => {
      if (started || !asc || this.pictures.some((p) => !p.avcC)) return;
      started = true;
      ready(this.pictures.map((p) => this.configPacket(p, asc!, quality)));
    };

    const clock = createAudioClock(SAMPLE_RATE);
    this.t0 = performance.now();
    const t0 = this.t0;
    this.pictures.forEach((p, i) => {
      p.config = configs[i];
      p.encoder = new VideoEncoder({
        output: (chunk, meta) => {
          const description = meta?.decoderConfig?.description;
          if (description) {
            const next = toBuffer(description);
            const changed = p.avcC !== null && !sameBytes(p.avcC, next);
            p.avcC = next;
            // A lighter picture can come with a new configuration.
            if (changed && asc) send(this.configPacket(p, asc, quality));
          }
          check();
          send({ kind: "video", shape: p.shape, key: chunk.type === "key", timestamp: chunk.timestamp / 1000, data: copyChunk(chunk) });
        },
        error: broken("picture"),
      });
      p.encoder.configure(configs[i]);
    });
    this.audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig?.description) asc = toBuffer(meta.decoderConfig.description);
        check();
        const timestamp = clock.next(performance.now() - t0);
        if (timestamp !== null) send({ kind: "audio", timestamp, data: copyChunk(chunk) });
      },
      error: broken("sound"),
    });
    this.audioEncoder.configure(audioConfig);
    const reader = new Processor({ track: this.out.stream.getAudioTracks()[0] }).readable.getReader();
    this.audioReader = reader;
    void (async () => {
      let samples = 0;
      for (;;) {
        const { value, done: over } = await reader.read();
        if (over || !value) return;
        if (this.audioEncoder?.state === "configured") {
          // The encoder wants steady times; the real ones are given to its packets.
          const data = new Float32Array(value.numberOfFrames * 2);
          const channel = new Float32Array(value.numberOfFrames);
          for (let c = 0; c < 2; c++) {
            value.copyTo(channel, { planeIndex: Math.min(c, value.numberOfChannels - 1), format: "f32-planar" });
            data.set(channel, c * value.numberOfFrames);
          }
          const steady = new AudioData({ format: "f32-planar", sampleRate: value.sampleRate, numberOfFrames: value.numberOfFrames, numberOfChannels: 2, timestamp: Math.round((samples * 1e6) / value.sampleRate), data });
          samples += value.numberOfFrames;
          this.audioEncoder.encode(steady);
          steady.close();
        }
        value.close();
      }
    })().catch((err) => broken("sound")(err instanceof Error ? err : new Error(String(err))));
    const timer = setTimeout(() => fail(new Error("The encoders did not start.")), 10_000);
    return done.finally(() => clearTimeout(timer));
  }

  private configPacket(p: Picture, asc: ArrayBuffer, quality: LiveQuality): DesktopLivePacket {
    return {
      kind: "config",
      shape: p.shape,
      avcC: p.avcC!,
      asc,
      metadata: { width: p.canvas.width, height: p.canvas.height, framerate: quality.fps, videoBitrate: quality.videoBitrate, audioBitrate: AUDIO_BITRATE, sampleRate: SAMPLE_RATE },
    };
  }

  /** Makes a shape's picture lighter or better while live. */
  setBitrate(shape: LiveShape, bitrate: number) {
    const p = this.pictures.find((x) => x.shape === shape);
    if (!p?.encoder || !p.config || p.encoder.state !== "configured") return;
    p.config = { ...p.config, bitrate };
    p.encoder.configure(p.config);
  }

  /** Stops encoding; the picture stays on for the preview. */
  stopEncoding() {
    this.t0 = null;
    void this.audioReader?.cancel().catch(() => undefined);
    this.audioReader = null;
    if (this.audioEncoder && this.audioEncoder.state !== "closed") this.audioEncoder.close();
    this.audioEncoder = null;
    for (const p of this.pictures) {
      if (p.encoder && p.encoder.state !== "closed") p.encoder.close();
      Object.assign(p, { encoder: null, config: null, avcC: null, lastKeyMs: -Infinity });
    }
  }

  close() {
    this.stopEncoding();
    this.stopLesson();
    this.closed = true;
    this.stopTicks?.();
    this.stopTicks = null;
    for (const s of this.streams) for (const t of s.getTracks()) t.stop();
    this.streams = [];
    this.camera = null;
    this.screen = null;
    void this.audio?.close().catch(() => undefined);
    this.audio = null;
  }
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

