"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { readyDevices, type DeviceState } from "@/lib/recording/devices";
import type { RecordingOptions } from "@/lib/recording/session";
import { devicesAllowed } from "./recordingController";

/** Nobody touched the window for this long: the camera and the microphone are closed until someone does. */
const REST_MS = 120_000;

/**
 * Keeps the devices of the next recording open while a window that records is open, so it starts at once. They open by
 * themselves only when that was allowed before, and close with the window, when the page is hidden, and after two quiet minutes.
 */
export function useReadyDevices(options: Pick<RecordingOptions, "camera" | "mic" | "cameraId" | "micId" | "micCleanup">, on: boolean, busy: boolean): { state: DeviceState; camera: MediaStream | null } {
  const devices = readyDevices();
  const { camera, mic, cameraId, micId, micCleanup } = options;
  const [resting, setResting] = useState(false);

  useEffect(() => {
    if (!on || busy) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setResting(true), REST_MS);
      setResting(document.hidden);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    for (const e of events) window.addEventListener(e, wake, true);
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wake, true);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [on, busy]);

  const open = on && (!resting || busy);
  useEffect(() => {
    if (!open) return devices.letGo();
    // The recording opens what is not ready; opening it twice would only slow it down.
    if (busy) return;
    let live = true;
    // After a recording was allowed once, the next ones are ready too.
    void devicesAllowed({ camera, mic }).then((ok) => {
      if (live && ok) devices.keep({ camera, mic, cameraId, micId, micCleanup });
    });
    return () => {
      live = false;
    };
  }, [devices, open, busy, camera, mic, cameraId, micId, micCleanup]);
  useEffect(() => () => devices.letGo(), [devices]);

  const state = useSyncExternalStore(
    devices.subscribe,
    () => {
      const states = [...(camera ? [devices.state("camera")] : []), ...(mic ? [devices.state("mic")] : [])];
      return states.includes("off") ? "off" : states.includes("opening") ? "opening" : "ready";
    },
    () => "off" as const
  );
  const stream = useSyncExternalStore(devices.subscribe, () => devices.stream("camera"), () => null);
  return { state, camera: stream as unknown as MediaStream | null };
}
