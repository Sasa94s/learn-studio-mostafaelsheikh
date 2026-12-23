/**
 * The camera and the microphone kept open and ready, so a recording starts the moment it is asked for.
 * Opening a camera takes about a second, so it is done before, and each recording gets its own copy
 * of the track: the copy stops with the recording, and the device stays open for the next one. Nothing is recorded
 * or kept here. Only a window that is there to record keeps devices ready, and it says so.
 */
import { cameraConstraints, micConstraints, type RecordingOptions, type StreamLike, type TrackLike } from "./session";

export type DeviceState = "off" | "opening" | "ready";

type Wanted = Pick<RecordingOptions, "camera" | "mic" | "cameraId" | "micId" | "micCleanup">;
type Kind = "camera" | "mic";

/** What a session asks for, so what is kept ready is what it gets. */
export const cameraRequest = (o: Pick<RecordingOptions, "cameraId">) => ({ video: cameraConstraints(o.cameraId), audio: false });
export const micRequest = (o: Pick<RecordingOptions, "micId" | "micCleanup">) => ({ audio: micConstraints(o.micId, o.micCleanup), video: false });

/** An open Bluetooth microphone makes everything heard in the same headset sound like a phone call. */
const SPOILS_SOUND = /airpods|bluetooth|buds|hands-?free|headset \(/i;

interface Kept {
  key: string;
  opening: Promise<StreamLike | null>;
  stream: StreamLike | null;
}

const isLive = (s: StreamLike | null): s is StreamLike => !!s && s.getTracks().length > 0 && s.getTracks().every((t) => t.readyState !== "ended");
const stopAll = (s: StreamLike | null) => s?.getTracks().forEach((t) => t.stop());

export class ReadyDevices {
  private kept = new Map<Kind, Kept>();
  private listeners = new Set<() => void>();

  constructor(
    private readonly open: (request: Record<string, unknown>) => Promise<StreamLike>,
    private readonly copy: (stream: StreamLike) => StreamLike
  ) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private changed() {
    for (const l of this.listeners) l();
  }

  /** Opens what is wanted and lets go of the rest. A device that cannot open is left for the recording to report. */
  keep(o: Wanted) {
    const want = new Map<Kind, Record<string, unknown>>();
    if (o.camera) want.set("camera", cameraRequest(o));
    if (o.mic) want.set("mic", micRequest(o));
    for (const kind of ["camera", "mic"] as const) {
      const request = want.get(kind);
      const key = request ? JSON.stringify(request) : "";
      const now = this.kept.get(kind);
      if (now && now.key === key && (!now.stream || isLive(now.stream))) continue;
      this.drop(kind);
      if (!request) continue;
      const mine: Kept = { key, stream: null, opening: Promise.resolve(null) };
      mine.opening = this.open(request).then(
        (stream) => {
          // Not wanted any more by the time it opened.
          if (this.kept.get(kind) !== mine) {
            stopAll(stream);
            return null;
          }
          mine.stream = stream;
          for (const t of stream.getTracks())
            t.addEventListener?.("ended", () => {
              if (this.kept.get(kind) === mine) this.drop(kind);
            });
          if (kind === "mic" && stream.getTracks().some((t: TrackLike) => SPOILS_SOUND.test(t.label ?? ""))) this.drop(kind);
          this.changed();
          return isLive(stream) ? stream : null;
        },
        () => {
          if (this.kept.get(kind) === mine) this.drop(kind);
          return null;
        }
      );
      this.kept.set(kind, mine);
    }
    this.changed();
  }

  private drop(kind: Kind) {
    const was = this.kept.get(kind);
    if (!was) return;
    this.kept.delete(kind);
    stopAll(was.stream);
    this.changed();
  }

  /** Closes everything. */
  letGo() {
    this.drop("camera");
    this.drop("mic");
  }

  /** getUserMedia for a recording: a copy of what is ready or already opening, or else the device itself. */
  async take(request: Record<string, unknown>): Promise<StreamLike> {
    const key = JSON.stringify(request);
    const mine = [...this.kept.values()].find((k) => k.key === key);
    const stream = mine ? (mine.stream ?? (await mine.opening)) : null;
    return isLive(stream) ? this.copy(stream) : this.open(request);
  }

  state(kind: Kind): DeviceState {
    const k = this.kept.get(kind);
    return !k ? "off" : isLive(k.stream) ? "ready" : "opening";
  }

  stream(kind: Kind): StreamLike | null {
    return this.kept.get(kind)?.stream ?? null;
  }
}

let shared: ReadyDevices | null = null;
export function readyDevices(): ReadyDevices {
  return (shared ??= new ReadyDevices(
    (c) => navigator.mediaDevices.getUserMedia(c as MediaStreamConstraints) as unknown as Promise<StreamLike>,
    (s) => (s as unknown as MediaStream).clone() as unknown as StreamLike
  ));
}
