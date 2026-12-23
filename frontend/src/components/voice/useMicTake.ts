"use client";

/** Records one take from the microphone for the voice wizard. The sound is never saved from here. */
import { useCallback, useEffect, useRef, useState } from "react";
import { requestDevicePermissions } from "@/components/recording/recordingController";
import { describeCaptureError, canRecordSelf } from "@/lib/recording/session";

/** The microphone as it is: call processing (echo, noise, gain) changes the voice being copied. */
const RAW_MIC: MediaTrackConstraints = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };

interface Running {
  recorder: MediaRecorder;
  stream: MediaStream;
  context: AudioContext;
  timer: ReturnType<typeof setInterval>;
  done: Promise<Blob>;
}

export function useMicTake() {
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  /** 0 to 1, for the level bar. */
  const [level, setLevel] = useState(0);
  const running = useRef<Running | null>(null);
  /** Raised by every start and stop, so a permission answered late does not start a take. */
  const turn = useRef(0);

  const release = useCallback(() => {
    turn.current++;
    const r = running.current;
    running.current = null;
    setRecording(false);
    setLevel(0);
    if (!r) return null;
    clearInterval(r.timer);
    void r.context.close();
    return r;
  }, []);

  const start = useCallback(async () => {
    release();
    const mine = ++turn.current;
    if (!canRecordSelf()) throw new Error("This browser cannot record here.");
    const refused = await requestDevicePermissions({ camera: false, mic: true });
    if (refused) throw new Error(refused);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: RAW_MIC });
    } catch (err) {
      throw new Error(describeCaptureError(err, "Microphone"));
    }
    if (mine !== turn.current) return stream.getTracks().forEach((t) => t.stop());
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 256_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => void parts.push(e.data);
    const done = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        resolve(new Blob(parts, { type: recorder.mimeType }));
      };
    });
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const from = performance.now();
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      setLevel(Math.min(1, Math.sqrt(samples.reduce((n, v) => n + v * v, 0) / samples.length) * 5));
      setElapsedMs(performance.now() - from);
    }, 100);
    recorder.start(1000);
    running.current = { recorder, stream, context, timer, done };
    setElapsedMs(0);
    setRecording(true);
  }, [release]);

  /** Ends the take and returns it, or null when none was running. */
  const stop = useCallback(async (): Promise<Blob | null> => {
    const r = release();
    if (!r) return null;
    if (r.recorder.state !== "inactive") r.recorder.stop();
    return r.done;
  }, [release]);

  // Closing the wizard turns the microphone off.
  useEffect(() => () => void stop(), [stop]);

  return { recording, elapsedMs, level, start, stop };
}
