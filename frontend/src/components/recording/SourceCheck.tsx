"use client";

import React, { useEffect, useRef, useState } from "react";
import { Ear } from "lucide-react";
import { MediaBox } from "@/components/workspace/MediaBox";
import { cameraRequest, micRequest, readyDevices } from "@/lib/recording/devices";
import { describeCaptureError, type RecordingOptions } from "@/lib/recording/session";
import { MicMeter, useMicMonitor } from "./MicMeter";
import { requestDevicePermissions } from "./recordingController";

const HEAR_MS = 5000;

/** Opens the camera and the microphone to see and hear them before recording. Nothing is saved. */
export function SourceCheck({ options }: { options: Pick<RecordingOptions, "camera" | "mic" | "cameraId" | "micId" | "micCleanup"> }) {
  const { camera, mic, cameraId, micId, micCleanup } = options;
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hearing, setHearing] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const monitor = useMicMonitor(stream);

  useEffect(() => {
    let cancelled = false;
    let opened: MediaStream | null = null;
    void (async () => {
      try {
        const refused = await requestDevicePermissions({ camera, mic });
        if (cancelled) return;
        if (refused) return setError(refused);
        const got = await Promise.allSettled([...(camera ? [cameraRequest({ cameraId })] : []), ...(mic ? [micRequest({ micId, micCleanup })] : [])].map((r) => readyDevices().take(r) as unknown as Promise<MediaStream>));
        opened = new MediaStream(got.flatMap((g) => (g.status === "fulfilled" ? g.value.getTracks() : [])));
        const failed = got.find((g) => g.status === "rejected");
        if (failed) {
          opened.getTracks().forEach((t) => t.stop());
          throw failed.reason;
        }
        if (cancelled) return opened.getTracks().forEach((t) => t.stop());
        setError(null);
        setStream(opened);
      } catch (err) {
        if (!cancelled) setError(describeCaptureError(err, camera && mic ? "Camera and microphone" : camera ? "Camera" : "Microphone"));
      }
    })();
    return () => {
      cancelled = true;
      opened?.getTracks().forEach((t) => t.stop());
      setStream(null);
    };
  }, [camera, mic, cameraId, micId, micCleanup]);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  const hear = () => {
    const ms = monitor?.hearLast(HEAR_MS) ?? 0;
    if (!ms) return;
    setHearing(true);
    setTimeout(() => setHearing(false), ms);
  };

  if (error) return <p className="rounded border border-danger px-2 py-1 text-danger" role="alert">{error}</p>;
  return (
    <div className="space-y-2 rounded-lg border border-line bg-ground p-2">
      {camera && (
        <MediaBox name="your camera" id="check-camera">
          <video ref={video} autoPlay muted playsInline aria-label="Your camera" className="h-full w-full -scale-x-100 bg-black object-cover" />
        </MediaBox>
      )}
      {mic && (
        <>
          <MicMeter monitor={monitor} />
          <button type="button" onClick={hear} disabled={!monitor || hearing} className="flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40">
            <Ear className="h-3.5 w-3.5" /> {hearing ? "Playing…" : "Hear my last 5 seconds"}
          </button>
        </>
      )}
    </div>
  );
}
